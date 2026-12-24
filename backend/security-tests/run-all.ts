// O Node 22 não expande diretório em `node --test <dir>`: resolve o diretório como
// módulo (package.json "main") e cai aqui. Este arquivo apaga sobras de execuções
// interrompidas e carrega todos os testes num processo só (um único `supabase status`).
// Em versões do Node que expandem o diretório, este arquivo é ignorado (não casa com
// *.test.ts) e cada arquivo de teste roda sozinho.
import { loadEnv, purgeLeftovers } from './helpers.ts';

const env = await loadEnv();
if (env.skip) console.log(`# testes de segurança que usam o Supabase serão pulados: ${env.skip}`);
else await purgeLeftovers(env);

await import('./repo.test.ts');
await import('./auth.test.ts');
await import('./anon-e-funcoes.test.ts');
await import('./rls.test.ts');
await import('./conta.test.ts');
await import('./notificacoes.test.ts');
await import('./edge-functions.test.ts');
await import('./match-privacy.test.ts');
