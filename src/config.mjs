import path from 'node:path';
import { openSync, fstatSync, readSync, closeSync } from 'node:fs';
import { TextDecoder } from 'node:util';
import { z } from 'zod';

const MAX_LEGAL_BYTES = 256 * 1024;
function containsForbiddenControl(value) {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127 || (code >= 0x202A && code <= 0x202E) || (code >= 0x2066 && code <= 0x2069)) return true;
  }
  return false;
}
const plainText = (min, max) => z.string().transform(value => value.replace(/\r\n?/g, '\n').trim()).pipe(
  z.string().min(min).max(max).refine(value => !containsForbiddenControl(value), 'O conteúdo deve ser texto simples sem caracteres de controle.'),
);
const legalDocumentSchema = z.object({ version: plainText(1, 100), text: plainText(100, 50000) }).strict();
const legalContentSchema = z.object({
  status: z.literal('approved'),
  approvedBy: plainText(2, 200),
  approvedAt: z.string().datetime({ offset: true }),
  documents: z.object({ privacy: legalDocumentSchema, terms: legalDocumentSchema, returns: legalDocumentSchema }).strict(),
}).strict();

export function loadLegalContent(filename) {
  if (!filename) return Object.freeze({ ready: false, documents: null });
  let descriptor;
  try {
    descriptor = openSync(path.resolve(filename), 'r');
    const metadata = fstatSync(descriptor);
    if (!metadata.isFile() || metadata.size > MAX_LEGAL_BYTES) throw new Error('Arquivo deve ter até 256 KB.');
    // A leitura limitada também cobre crescimento do arquivo entre stat e leitura.
    const buffer = Buffer.alloc(MAX_LEGAL_BYTES + 1);
    let bytes = 0;
    while (bytes < buffer.length) {
      const read = readSync(descriptor, buffer, bytes, buffer.length - bytes, bytes);
      if (!read) break;
      bytes += read;
    }
    if (bytes > MAX_LEGAL_BYTES) throw new Error('Arquivo deve ter até 256 KB.');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytes));
    const validated = legalContentSchema.parse(JSON.parse(text));
    const documents = Object.fromEntries(Object.entries(validated.documents).map(([key, value]) => [key, Object.freeze(value)]));
    // Identidade da pessoa que aprovou o documento fica restrita ao arquivo operacional.
    return Object.freeze({ ready: true, documents: Object.freeze(documents) });
  } catch {
    throw new Error('LEGAL_CONTENT_PATH inválido. Verifique o arquivo JSON aprovado, a codificação UTF-8, os campos obrigatórios e o limite de 256 KB.');
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

const boolean = (value, fallback = false) => value === undefined ? fallback : value === 'true';
const integer = (value, fallback, min, max) => {
  const parsed = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error('Configuração numérica inválida.');
  return parsed;
};

export function getConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const demoMode = boolean(env.DEMO_MODE);
  const port = integer(env.PORT, 3000, 1, 65535);
  if (env.TRUST_PROXY && !['false', 'loopback'].includes(env.TRUST_PROXY)) throw new Error('TRUST_PROXY aceita apenas false ou loopback.');
  const origin = env.APP_ORIGIN || `http://127.0.0.1:${port}`;
  const parsedOrigin = new URL(origin);
  if (parsedOrigin.origin !== origin || parsedOrigin.username || parsedOrigin.password) throw new Error('APP_ORIGIN deve conter apenas a origem da loja.');
  if (production && (demoMode || parsedOrigin.protocol !== 'https:')) throw new Error('Produção exige HTTPS e DEMO_MODE=false.');
  if (env.ENCRYPTION_KEY && Buffer.from(env.ENCRYPTION_KEY, 'base64').length !== 32) throw new Error('ENCRYPTION_KEY deve conter 32 bytes em base64.');
  if (production && !env.ENCRYPTION_KEY) throw new Error('Defina ENCRYPTION_KEY antes de iniciar produção.');
  if (production && env.MERCADO_PAGO_ACCESS_TOKEN && env.PAYMENT_MODE !== 'live') throw new Error('Pagamentos em produção exigem PAYMENT_MODE=live.');
  const smtp = {
    host: env.SMTP_HOST || '',
    port: integer(env.SMTP_PORT, 587, 1, 65535),
    secure: boolean(env.SMTP_SECURE),
    user: env.SMTP_USER || '',
    password: env.SMTP_PASSWORD || '',
    from: env.SMTP_FROM || '',
  };
  if (production && (!smtp.host || !smtp.from)) throw new Error('Produção exige SMTP configurado para recuperação de acesso.');
  return Object.freeze({
    production, demoMode, port, origin, trustProxy: env.TRUST_PROXY === 'loopback' ? 'loopback' : false,
    databasePath: path.resolve(env.DATABASE_PATH || 'data/biare.sqlite'),
    uploadsPath: path.resolve(env.UPLOADS_PATH || 'data/uploads'),
    sessionTtlSeconds: integer(env.SESSION_TTL_SECONDS, 43200, 300, 86400),
    encryptionKey: env.ENCRYPTION_KEY || '',
    company: {
      name: env.COMPANY_NAME || 'Biarê', legalName: env.COMPANY_LEGAL_NAME || '',
      taxId: env.COMPANY_TAX_ID || '', email: env.COMPANY_EMAIL || '',
      phone: env.COMPANY_PHONE || '', address: env.COMPANY_ADDRESS || '',
    },
    smtp,
    payment: { accessToken: env.MERCADO_PAGO_ACCESS_TOKEN || '', webhookSecret: env.MERCADO_PAGO_WEBHOOK_SECRET || '', sandbox: env.PAYMENT_MODE !== 'live' },
    shipping: { enabled: boolean(env.SHIPPING_ENABLED), flatCents: integer(env.SHIPPING_FLAT_CENTS, 0, 0, 10000000) },
    legal: loadLegalContent(env.LEGAL_CONTENT_PATH),
    seo: { indexingEnabled: env.SEO_INDEXING_ENABLED === 'true' },
  });
}
