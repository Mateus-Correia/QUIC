// Stub de app/src/lib/supabase.ts para os testes: o teste injeta um cliente
// supabase-js já autenticado (ou null = modo demonstração, sem servidor).
// Binding "live": api.ts/driver-api.ts leem `supabase` na hora da chamada.
export let supabase: any = null;
export let supabaseEnabled = false;

export function __setClient(c: any) {
  supabase = c;
  supabaseEnabled = Boolean(c);
}

export function toE164(digits: string) {
  return `+55${digits.replace(/\D/g, '')}`;
}
