import type { APIGatewayProxyEventV2 } from 'aws-lambda';

/** Lo que entrega API Gateway (HTTP API, formato 2.0) para GET /v1/health. */
export const healthEvent = {
  version: '2.0',
  routeKey: '$default',
  rawPath: '/v1/health',
  rawQueryString: '',
  headers: { host: 'example.test' },
  requestContext: {
    http: { method: 'GET', path: '/v1/health', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1' },
  },
  isBase64Encoded: false,
} as unknown as APIGatewayProxyEventV2;
