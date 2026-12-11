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
