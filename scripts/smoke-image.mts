// Arranca la imagen de Lambda con su emulador y le pide la sonda. Uso: node scripts/smoke-image.mts <imagen>
import { execFileSync } from 'node:child_process';

const image = process.argv[2] ?? 'api:lambda';
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
// Valores de relleno: la sonda no toca la base ni los secretos.
const env = {
  PRODUCTS_TABLE: 'smoke',
  TRANSACTIONS_TABLE: 'smoke',
  CUSTOMERS_TABLE: 'smoke',
  DELIVERIES_TABLE: 'smoke',
  IDEMPOTENCY_TABLE: 'smoke',
  BASE_FEE_IN_CENTS: '0',
  DELIVERY_FEE_IN_CENTS: '0',
  ALLOWED_ORIGINS: 'https://example.test',
};
const flags = Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`]);
const id = docker('run', '-d', '--rm', '-p', '127.0.0.1:9000:8080', ...flags, image);

const event = {
  version: '2.0',
  routeKey: '$default',
  rawPath: '/v1/health',
  rawQueryString: '',
  headers: { host: 'example.test' },
  requestContext: {
    http: { method: 'GET', path: '/v1/health', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1' },
  },
  isBase64Encoded: false,
};
const invoke = async () => {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(
        'http://127.0.0.1:9000/2015-03-31/functions/function/invocations',
        {
          method: 'POST',
          body: JSON.stringify(event),
        },
      );
      return (await response.json()) as { statusCode?: number };
    } catch (error) {
      if (attempt === 20) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
};

try {
  const { statusCode } = await invoke();
  if (statusCode !== 200)
    throw new Error(`La imagen respondió ${statusCode}\n${docker('logs', id)}`);
  // La imagen solo lleva el archivo empaquetado.
  const files = docker('exec', id, 'ls', '-A', '/var/task');
  if (files !== 'index.js') throw new Error(`Sobran archivos en la imagen: ${files}`);
  console.log('La imagen responde 200 y solo contiene index.js.');
} finally {
  docker('rm', '-f', id);
}
