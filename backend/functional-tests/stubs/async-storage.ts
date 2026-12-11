// AsyncStorage em memória (inspecionável pelos testes).
export const asyncStore = new Map<string, string>();
const AsyncStorage = {
  async getItem(k: string) {
    return asyncStore.has(k) ? asyncStore.get(k)! : null;
  },
  async setItem(k: string, v: string) {
    asyncStore.set(k, v);
  },
  async removeItem(k: string) {
    asyncStore.delete(k);
  },
};
export default AsyncStorage;
