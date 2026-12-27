import type { SSMClient } from '@aws-sdk/client-ssm';
import { createHash } from 'node:crypto';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { DynamoTransactionRepository } from '../../src/checkout/infrastructure/dynamo-transaction.repository';
import { HttpPaymentGateway } from '../../src/checkout/infrastructure/http-payment.gateway';
import { secretsLoader, type PaymentSecrets } from '../../src/checkout/infrastructure/secrets';
import { aTransaction } from '../support/checkout';

const secrets: PaymentSecrets = {
  apiUrl: 'https://pasarela.example.test/v1',
  publicKey: 'publica',
  privateKey: 'privada',
  integritySecret: 'integridad',
  tokenSecret: 'token',
};
const charge = {
  reference: 'ref-1',
  amountInCents: 5_300_000,
  customerEmail: 'ana@example.com',
  method: { type: 'CARD' as const, cardToken: 'tok_x', installments: 2 },
  acceptanceToken: 'a',
  personalDataToken: 'p',
};
const wire = {
  id: 'g1',
  status: 'PENDING',
  reference: 'ref-1',
  amount_in_cents: 5_300_000,
  currency: 'COP',
  status_message: null,
};
const answering = (status: number, body: unknown) => {
  const http = jest.fn<Promise<Response>, [string | URL | Request, RequestInit?]>(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
  return { http, gateway: new HttpPaymentGateway(() => Promise.resolve(secrets), http) };
};

describe('adaptador de la pasarela', () => {
  it('cobra con la llave pública y firma referencia, importe y moneda', async () => {
    const { http, gateway } = answering(201, { data: wire });

    await expect(gateway.charge(charge)).resolves.toMatchObject({
      kind: 'created',
      charge: { status: 'PENDING', amountInCents: 5_300_000 },
    });
    const [url, init] = http.mock.calls[0]!;
    expect(url).toBe('https://pasarela.example.test/v1/transactions');
    expect(init?.headers).toMatchObject({ authorization: 'Bearer publica' });
    expect(init?.redirect).toBe('error');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      signature: createHash('sha256').update('ref-15300000COPintegridad').digest('hex'),
      payment_method: { type: 'CARD', token: 'tok_x', installments: 2 },
      acceptance_token: 'a',
      accept_personal_auth: 'p',
    });
  });

  it.each([
    [422, 'rejected'],
    [401, 'rejected'],
    [429, 'unknown'],
    [503, 'unknown'],
  ])('un %i al cobrar es «%s», sin reintentar', async (status, kind) => {
    const { http, gateway } = answering(status, { error: { type: 'X' } });

    await expect(gateway.charge(charge)).resolves.toMatchObject({ kind });
    expect(http).toHaveBeenCalledTimes(1);
  });

  it('un corte al cobrar es «unknown»', async () => {
    const gateway = new HttpPaymentGateway(
      () => Promise.resolve(secrets),
      () => Promise.reject(new Error('timeout')),
    );

    await expect(gateway.ready()).resolves.toBeUndefined();
    await expect(gateway.charge(charge)).resolves.toEqual({ kind: 'unknown' });
  });

  it('busca con la llave privada y no interpreta estados desconocidos', async () => {
    const { http, gateway } = answering(200, { data: [{ ...wire, status: 'NUEVO' }] });

    await expect(gateway.findByReference('ref-1')).resolves.toMatchObject([{ status: 'UNKNOWN' }]);
    expect(http.mock.calls[0]![1]?.headers).toMatchObject({ authorization: 'Bearer privada' });
  });

  it('una búsqueda fallida lanza en lugar de decir «no hay»', async () => {
    const { gateway } = answering(401, { error: {} });

    await expect(gateway.findByReference('ref-1')).rejects.toThrow('401');
  });
});

describe('secretos', () => {
  const env = {
    PAYMENT_API_URL: 'u',
    PAYMENT_PUBLIC_KEY: 'a',
    PAYMENT_PRIVATE_KEY: 'b',
    PAYMENT_INTEGRITY_SECRET: 'c',
    TOKEN_SECRET: 'd',
  };

  it('en local salen del entorno', async () => {
    await expect(secretsLoader(env)()).resolves.toMatchObject({ publicKey: 'a', tokenSecret: 'd' });
    await expect(secretsLoader({})()).rejects.toThrow('PAYMENT_API_URL');
  });

  it('rechaza una llave con espacios dentro y quita los de los extremos', async () => {
    await expect(secretsLoader({ ...env, PAYMENT_PRIVATE_KEY: 'a\nb' })()).rejects.toThrow(
      'PAYMENT_PRIVATE_KEY',
    );
    await expect(secretsLoader({ ...env, TOKEN_SECRET: ' d\n' })()).resolves.toMatchObject({
      tokenSecret: 'd',
    });
  });

  it('en AWS salen de Parameter Store, se guardan 5 minutos y un fallo no se guarda', async () => {
    const names = ['payment/api-url', 'payment/public-key', 'payment/private-key'];
    const all = [...names, 'payment/integrity-secret', 'token-secret'];
    const send = jest.fn().mockResolvedValue({
      Parameters: all.map((name) => ({ Name: `/app/${name}`, Value: name })),
    });
    send.mockRejectedValueOnce(new Error('sin permiso'));
    let now = 0;
    const load = secretsLoader(
      { SECRETS_PREFIX: '/app' },
      { send } as unknown as SSMClient,
      () => now,
    );

    await expect(load()).rejects.toThrow('sin permiso');
    await expect(load()).resolves.toMatchObject({ privateKey: 'payment/private-key' });
    await load();
    expect(send).toHaveBeenCalledTimes(2);
    now = 5 * 60_000;
    await load();
    expect(send).toHaveBeenCalledTimes(3);
    // Si refrescar falla, sirve la última lectura.
    send.mockRejectedValueOnce(new Error('caído'));
    now = 10 * 60_000;
    await expect(load()).resolves.toMatchObject({ publicKey: 'payment/public-key' });
  });
});

describe('choques entre escrituras', () => {
  const tables = {
    products: 'p',
    transactions: 't',
    customers: 'c',
    deliveries: 'd',
    idempotency: 'i',
  };
  const cancelled = (...codes: string[]) =>
    Object.assign(new Error('x'), {
      name: 'TransactionCanceledException',
      CancellationReasons: codes.map((Code) => ({ Code })),
    });
  const repository = (send: jest.Mock) =>
    new DynamoTransactionRepository({ send } as unknown as DynamoDBDocumentClient, tables);
  const start = (send: jest.Mock) =>
    repository(send).startPayment(aTransaction(), 'hash', new Date());

  it('un choque se reintenta: no es «sin unidades»', async () => {
    const send = jest.fn().mockResolvedValue({});
    send.mockRejectedValueOnce(cancelled('None', 'TransactionConflict'));

    await expect(start(send)).resolves.toBe('started');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('si el choque persiste, responde «ocupado» sin decidir nada', async () => {
    const send = jest.fn().mockRejectedValue(cancelled('TransactionConflict', 'None'));

    await expect(start(send)).resolves.toBe('busy');
    expect(send).toHaveBeenCalledTimes(4);
  });

  it('otro fallo de la base se propaga', async () => {
    await expect(
      start(jest.fn().mockRejectedValue(cancelled('ValidationError'))),
    ).rejects.toThrow();
    await expect(start(jest.fn().mockRejectedValue(new Error('caída')))).rejects.toThrow('caída');
  });
});

describe('lo que se escribe al cerrar una compra', () => {
  const tx = aTransaction({
    id: 't',
    productId: 'p',
    deliveryId: 'd',
    paymentStartedAt: '2026-12-25T10:00:00.000Z',
  });
  const tables = {
    products: 'p',
    transactions: 't',
    customers: 'c',
    deliveries: 'd',
    idempotency: 'i',
  };

  it.each([
    ['aprobada', { status: 'APPROVED' as const }],
    ['rechazada', { status: 'DECLINED' as const, message: 'Fondos insuficientes' }],
    ['sin rastro', { status: 'ERROR' as const, notFound: true }],
  ])('%s', async (_name, result) => {
    const send = jest.fn().mockResolvedValue({});
    const db = { send } as unknown as DynamoDBDocumentClient;
    await new DynamoTransactionRepository(db, tables).settle(
      tx,
      result,
      new Date('2026-12-25T10:05:00.000Z'),
    );

    expect(send.mock.calls[0]![0].input).toMatchSnapshot();
  });
});
