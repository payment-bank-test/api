// Arranca el archivo empaquetado como lo hará Lambda y le pide la sonda.
import { createRequire } from 'node:module';

// La sonda no toca la base: valores de relleno para que la configuración cargue.
Object.assign(process.env, {
  PRODUCTS_TABLE: 'smoke',
  TRANSACTIONS_TABLE: 'smoke',
  CUSTOMERS_TABLE: 'smoke',
  DELIVERIES_TABLE: 'smoke',
  IDEMPOTENCY_TABLE: 'smoke',
  BASE_FEE_IN_CENTS: '0',
  DELIVERY_FEE_IN_CENTS: '0',
  ALLOWED_ORIGINS: 'https://example.test',
});
const require = createRequire(import.meta.url);
const { handler } = require('../dist-lambda/index.js');
const response = await handler(
  {
    version: '2.0',
    routeKey: '$default',
    rawPath: '/v1/health',
    rawQueryString: '',
    headers: { host: 'example.test' },
    requestContext: {
      http: { method: 'GET', path: '/v1/health', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1' },
    },
    isBase64Encoded: false,
  },
  {},
);
if (response.statusCode !== 200) {
  console.error(`El paquete respondió ${response.statusCode}`);
  process.exit(1);
}
console.log('El paquete arranca sin require(esm) y responde 200.');
process.exit(0);
