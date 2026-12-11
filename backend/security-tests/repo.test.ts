// Higiene do repositório (T9): nenhum segredo versionado, nenhuma chave secreta no bundle
// do app, só variáveis EXPO_PUBLIC_ que podem ser públicas, e funções sem log de dados
// pessoais. Não depende do Supabase local.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, test } from 'node:test';

import { REPO, decodeJwt } from './helpers.ts';

function gitFiles(): string[] {
  try {
    return execSync('git ls-files -z', { cwd: REPO }).toString().split('\0').filter(Boolean);
  } catch {
    return [];
  }
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const TEXT = /\.(ts|tsx|js|jsx|json|jsonc|sql|md|toml|yml|yaml|env|example|txt|html|css)$|(^|\/)\.[a-z]*ignore$/i;

/** Achados de segredo num texto: chave secreta nova, JWT service_role, chave privada. */
function secretsIn(text: string): string[] {
  const found: string[] = [];
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(text)) found.push('chave sb_secret_');
  if (/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text)) found.push('chave privada');
  for (const jwt of text.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) ?? []) {
    try {
      if (decodeJwt(jwt).role === 'service_role') found.push('JWT service_role');
    } catch {
      /* não é JWT */
    }
  }
  if (/(SERVICE_ROLE_KEY|SECRET_KEY|JWT_SECRET)\s*=\s*["']?[A-Za-z0-9_.-]{20,}/.test(text)) found.push('variável de segredo preenchida');
  return found;
}

describe('repositório e bundle do app', () => {
  const files = gitFiles();

  test('nenhum segredo nos arquivos versionados', { skip: files.length ? false : 'git indisponível' }, () => {
    const hits: string[] = [];
    for (const f of files) {
      if (!TEXT.test(f) || f.endsWith('package-lock.json')) continue;
      const p = join(REPO, f);
      if (!existsSync(p)) continue;
      for (const s of secretsIn(readFileSync(p, 'utf8'))) hits.push(`${f}: ${s}`);
    }
    assert.deepEqual(hits, []);
  });

  test('app/.env.local (chaves locais) está no .gitignore e não é versionado', () => {
    assert.ok(!files.includes('app/.env.local'));
    let ignored = '';
    try {
      ignored = execSync('git check-ignore app/.env.local', { cwd: REPO }).toString().trim();
    } catch {
      /* exit 1 = não ignorado */
    }
    assert.equal(ignored, 'app/.env.local');
  });

  test('o app só lê EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', () => {
    const src = join(REPO, 'app', 'src');
    const vars = new Set<string>();
    const bad: string[] = [];
    for (const f of walk(src).filter((p) => /\.(ts|tsx|js)$/.test(p))) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/process\.env\.([A-Z0-9_]+)/g)) vars.add(m[1]);
      if (/service_role|SERVICE_ROLE|sb_secret_|SECRET_KEY/.test(text)) bad.push(relative(REPO, f));
      bad.push(...secretsIn(text).map((s) => `${relative(REPO, f)}: ${s}`));
    }
    assert.deepEqual(bad, []);
    assert.deepEqual([...vars].sort(), ['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'EXPO_PUBLIC_SUPABASE_URL']);
  });

  test('a chave do app/.env.local é a publicável (nunca a secreta/service_role)', (t) => {
    const p = join(REPO, 'app', '.env.local');
    if (!existsSync(p)) return t.skip('app/.env.local ausente');
    const key = readFileSync(p, 'utf8').match(/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY\s*=\s*"?([^"\r\n]+)/)?.[1] ?? '';
    assert.ok(!key.startsWith('sb_secret_'), 'chave secreta no app');
    if (key.startsWith('eyJ')) assert.notEqual(decodeJwt(key).role, 'service_role');
  });

  test('app.json não carrega segredo em "extra"/plugins', () => {
    const text = readFileSync(join(REPO, 'app', 'app.json'), 'utf8');
    assert.deepEqual(secretsIn(text), []);
    assert.doesNotMatch(text, /sb_publishable_|sb_secret_|apiKey|api_key/i);
  });

  test('Edge Functions não registram corpo da requisição, telefone, token ou coordenadas em log', () => {
    const dir = join(REPO, 'backend', 'supabase', 'functions');
    const hits: string[] = [];
    for (const f of walk(dir).filter((p) => p.endsWith('.ts'))) {
      const lines = readFileSync(f, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        if (/console\.(log|info|debug|warn|error)\(/.test(line) && /(body|req\b|auth|token|phone|userId|routine|origin|lat|lng)/i.test(line)) {
          hits.push(`${relative(REPO, f)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    assert.deepEqual(hits, []);
  });
});
