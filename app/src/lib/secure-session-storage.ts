import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Armazenamento da sessão do Supabase (docs/seguranca/checklist-mvp.md e
 * modelo-de-ameacas.md: "sessão guardada com expo-secure-store").
 *
 * O SecureStore (Keychain no iOS, Keystore no Android) pode recusar valores
 * grandes, e a sessão do Supabase passa de 2 KB. Por isso:
 *   - a cada gravação, uma chave AES-256 nova é gerada e guardada no SecureStore;
 *   - a sessão vai cifrada (AES-GCM) para o AsyncStorage.
 * Quem copiar o AsyncStorage (backup, root) leva só texto cifrado.
 *
 * No navegador não existe SecureStore: lá a sessão fica no AsyncStorage
 * (localStorage), como antes. A versão web é só para desenvolvimento.
 */

/** Nomes do SecureStore aceitam só letras, números, ".", "-" e "_". */
function keyName(key: string) {
  return `click.k.${key.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

/** Texto (UTF-8) → base64, que é o formato de entrada do aesEncryptAsync. */
function utf8ToBase64(text: string) {
  const binary = encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
  return btoa(binary);
}

function base64ToUtf8(b64: string) {
  const escaped = Array.from(atob(b64), (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`);
  return decodeURIComponent(escaped.join(''));
}

const encryptedStorage = {
  async getItem(key: string): Promise<string | null> {
    const sealed = await AsyncStorage.getItem(key);
    if (!sealed) return null;
    const keyHex = await SecureStore.getItemAsync(keyName(key));
    try {
      if (!keyHex) throw new Error('chave ausente');
      const aesKey = await AESEncryptionKey.import(keyHex, 'hex');
      const plain = await aesDecryptAsync(AESSealedData.fromCombined(sealed), aesKey, { output: 'base64' });
      return base64ToUtf8(plain as string);
    } catch {
      // Sessão antiga sem cifra, chave perdida ou dado adulterado: descarta e pede login de novo.
      await encryptedStorage.removeItem(key);
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    const aesKey = await AESEncryptionKey.generate(256);
    const sealed = await aesEncryptAsync(utf8ToBase64(value), aesKey);
    await SecureStore.setItemAsync(keyName(key), await aesKey.encoded('hex'));
    await AsyncStorage.setItem(key, (await sealed.combined('base64')) as string);
  },

  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(keyName(key));
  },
};

export const authStorage = Platform.OS === 'web' ? AsyncStorage : encryptedStorage;
