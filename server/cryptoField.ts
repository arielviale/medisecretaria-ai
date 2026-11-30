import crypto from 'node:crypto';
import { getEnvConfig } from './env.js';

const ENC_PREFIX = 'enc:v1:';

function parseKeyHex(keyHex: string): Buffer | null {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    return null;
  }
  return Buffer.from(keyHex, 'hex');
}

export function isFieldEncryptionEnabled(overrideKeyHex?: string): boolean {
  const keyHex = overrideKeyHex ?? getEnvConfig().dataEncryptionKey;
  return parseKeyHex(keyHex) !== null;
}

/**
 * Cifra un texto sensible con AES-256-GCM. Si no hay clave configurada, devuelve el texto intacto.
 */
export function encryptField(value: string | undefined, overrideKeyHex?: string): string | undefined {
  if (value === undefined || value === '') return value;
  if (value.startsWith(ENC_PREFIX)) return value;

  const key = parseKeyHex(overrideKeyHex ?? getEnvConfig().dataEncryptionKey);
  if (!key) return value;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Descifra un campo cifrado con AES-256-GCM. Si no tiene prefijo enc:v1:, lo retorna sin cambios.
 */
export function decryptField(value: string | undefined, overrideKeyHex?: string): string | undefined {
  if (value === undefined || !value.startsWith(ENC_PREFIX)) return value;

  const key = parseKeyHex(overrideKeyHex ?? getEnvConfig().dataEncryptionKey);
  if (!key) return value;

  const parts = value.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return value;

  try {
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '[DATO CIFRADO NO LEGIBLE CON LA CLAVE ACTUAL]';
  }
}
