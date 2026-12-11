// expo-secure-store em memória. Valida o nome da chave como o nativo faz
// (só letras, números, ".", "-" e "_"): nome inválido lança erro.
export const secureStore = new Map<string, string>();
const VALID = /^[A-Za-z0-9._-]+$/;
function check(k: string) {
  if (!VALID.test(k)) throw new Error(`Invalid key provided to SecureStore: ${k}`);
}
export async function getItemAsync(k: string) {
  check(k);
  return secureStore.has(k) ? secureStore.get(k)! : null;
}
export async function setItemAsync(k: string, v: string) {
  check(k);
  secureStore.set(k, v);
}
export async function deleteItemAsync(k: string) {
  check(k);
  secureStore.delete(k);
}
