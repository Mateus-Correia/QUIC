export function brl(value: number) {
  return `R$ ${value.toFixed(0)}`;
}

export function brlCents(value: number) {
  return `R$ ${value.toFixed(2).replace('.', ',')}`;
}

export function walk(meters: number) {
  if (meters === 0) return 'Na sua porta, sem caminhar';
  const min = Math.max(1, Math.round(meters / 80));
  return `${meters} m · ${min} min a pé`;
}

/** Formata dígitos como (48) 99999-9999 */
/**
 * Só os 11 dígitos de DDD + número. Autopreenchimento e colar costumam trazer o +55
 * ("+55 48 99111-1111" = 13 dígitos): tira o código do país. Digitando, o campo para em 11.
 */
export function phoneDigits(value: string) {
  return value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '').slice(0, 11);
}

export function formatPhone(digits: string) {
  const d = phoneDigits(digits);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/**
 * Nome público: primeiro nome + inicial do último sobrenome ("Ana Ribeiro" → "Ana R.").
 * Mesma regra do banco (public.public_name) e do match-search.
 */
export function publicName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1].replace(/\.$/, '');
  return `${parts[0]} ${last.charAt(0).toUpperCase()}.`;
}

const RESERVED = /(click|suporte|support|admin|moderador|moderacao|moderação|equipe|oficial)/i;

/** Confere o nome completo com as mesmas regras do banco. Devolve a mensagem de erro ou null. */
export function fullNameError(value: string): string | null {
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 3) return 'Digite seu nome e sobrenome.';
  if (name.length > 80) return 'Nome muito longo (até 80 letras).';
  if (!/^[\p{L}'.-]+( [\p{L}'.-]+)+$/u.test(name)) {
    return name.includes(' ') ? 'Use só letras, sem números ou símbolos.' : 'Digite também o sobrenome.';
  }
  if (name.split(' ')[0].length > 30) return 'Primeiro nome muito longo.';
  if (RESERVED.test(name)) return 'Esse nome não pode ser usado. Digite o seu nome.';
  return null;
}

/** E-mail com formato plausível (a confirmação de verdade é o código enviado). */
export function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
