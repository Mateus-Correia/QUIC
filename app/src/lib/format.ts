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
export function formatPhone(digits: string) {
  const d = digits.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
