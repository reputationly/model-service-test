import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export interface SecretEnvelope {
  algorithm: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

function decodeKey(keyBase64: string): Buffer {
  if (!keyBase64) {
    throw new Error('Master key is not configured');
  }
  const key = Buffer.from(keyBase64, 'base64');
  if (key.length !== 32) {
    throw new Error('Master key must be 32 bytes encoded as base64');
  }
  return key;
}

export function encryptSecret(plaintext: string, keyBase64: string): SecretEnvelope {
  const key = decodeKey(keyBase64);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    algorithm: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function decryptSecret(envelope: unknown, keyBase64: string): string {
  const key = decodeKey(keyBase64);
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Encrypted secret is invalid');
  }
  const secret = envelope as Partial<SecretEnvelope>;
  if (secret.algorithm !== 'aes-256-gcm' || !secret.iv || !secret.tag || !secret.ciphertext) {
    throw new Error('Encrypted secret is invalid');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(secret.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(secret.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(secret.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export function secretHint(secret: string): string {
  return secret.length > 4 ? `••••${secret.slice(-4)}` : '••••';
}
