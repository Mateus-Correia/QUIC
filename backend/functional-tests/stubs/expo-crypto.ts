// Subconjunto de expo-crypto (AES-GCM) usado por secure-session-storage.ts,
// implementado com node:crypto. Entrada/saída string = base64, como no expo-crypto.
// Formato "combined": IV (12 bytes) + texto cifrado + tag (16 bytes).
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export class AESEncryptionKey {
  bytes: Buffer;
  constructor(bytes: Buffer) {
    this.bytes = bytes;
  }
  static async generate(bits = 256) {
    return new AESEncryptionKey(randomBytes(bits / 8));
  }
  static async import(value: string, encoding: 'hex' | 'base64') {
    const b = Buffer.from(value, encoding);
    if (![16, 24, 32].includes(b.length)) throw new Error('tamanho de chave inválido');
    return new AESEncryptionKey(b);
  }
  async encoded(encoding: 'hex' | 'base64') {
    return this.bytes.toString(encoding);
  }
}

export class AESSealedData {
  iv: Buffer;
  ciphertext: Buffer;
  tag: Buffer;
  constructor(iv: Buffer, ciphertext: Buffer, tag: Buffer) {
    this.iv = iv;
    this.ciphertext = ciphertext;
    this.tag = tag;
  }
  static fromCombined(combined: string) {
    const b = Buffer.from(combined, 'base64');
    if (b.length < 28) throw new Error('dado selado inválido');
    return new AESSealedData(b.subarray(0, 12), b.subarray(12, b.length - 16), b.subarray(b.length - 16));
  }
  async combined(encoding: 'base64' | 'hex' = 'base64') {
    return Buffer.concat([this.iv, this.ciphertext, this.tag]).toString(encoding);
  }
}

export async function aesEncryptAsync(plaintextB64: string, key: AESEncryptionKey) {
  const iv = randomBytes(12);
  const c = createCipheriv(`aes-${key.bytes.length * 8}-gcm`, key.bytes, iv);
  const ct = Buffer.concat([c.update(Buffer.from(plaintextB64, 'base64')), c.final()]);
  return new AESSealedData(iv, ct, c.getAuthTag());
}

export async function aesDecryptAsync(sealed: AESSealedData, key: AESEncryptionKey, opts: { output?: 'base64' | 'bytes' } = {}) {
  const d = createDecipheriv(`aes-${key.bytes.length * 8}-gcm`, key.bytes, sealed.iv);
  d.setAuthTag(sealed.tag);
  const pt = Buffer.concat([d.update(sealed.ciphertext), d.final()]);
  return opts.output === 'base64' ? pt.toString('base64') : new Uint8Array(pt);
}

export function randomUUID() {
  return crypto.randomUUID();
}
