// Stub mínimo de react-native para módulos puros do app rodarem no Node.
export const Platform = {
  get OS(): string {
    return (globalThis as any).__RN_OS ?? 'ios';
  },
};
export const AppState = { addEventListener: () => ({ remove() {} }) };
