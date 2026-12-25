import { createHmac, timingSafeEqual } from 'node:crypto';

/** Clave de una compra: HMAC de su id. No se guarda en ningún sitio (ADR-0005). */
export const accessToken = (secret: string, transactionId: string) =>
  createHmac('sha256', secret).update(transactionId).digest('base64url');

export const matchesToken = (secret: string, transactionId: string, given: string) => {
  const expected = Buffer.from(accessToken(secret, transactionId));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};
