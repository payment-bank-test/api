import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configureApp } from '../../src/app';
import { AppModule } from '../../src/app.module';
import { CHECKOUT } from '../../src/checkout/infrastructure/transactions.controller';
import { world } from '../support/checkout';
import { contractErrors } from '../support/contract';

let w: Awaited<ReturnType<typeof world>>;
let app: INestApplication<App>;
let productId: string;

beforeAll(async () => {
  w = await world('checkout-http');
  productId = await w.product(5);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CHECKOUT)
    .useValue(w.deps)
    .compile();
  app = module.createNestApplication();
  configureApp(app);
  await app.init();
});
afterAll(() => app.close());

const body = () => ({
  product_id: productId,
  customer: { full_name: 'Ana Rojas', email: 'ana@example.com', phone: '3001234567' },
  delivery: { address_line: 'Calle 45 # 12-30', city: 'Bogotá', region: 'Cundinamarca' },
});
const payment = {
  payment_method: { type: 'CARD', card_token: 'tok_prueba_0000', installments: 1 },
  acceptance_token: 'aceptacion',
  personal_data_token: 'datos',
};
const create = (input: object = body(), key: string = randomUUID()) =>
  request(app.getHttpServer()).post('/v1/transactions').set('Idempotency-Key', key).send(input);

describe('compra por HTTP', () => {
  it('crea, paga y consulta como dice el contrato', async () => {
    const created = await create();
    expect(created.status).toBe(201);
    expect(contractErrors('/transactions', 201, created.body, 'post')).toEqual([]);
    const { transaction, access_token } = created.body.data;

    const paid = await request(app.getHttpServer())
      .post(`/v1/transactions/${transaction.id}/payment`)
      .set('X-Transaction-Token', access_token)
      .set('Idempotency-Key', randomUUID())
      .send(payment);
    expect(paid.status).toBe(202);
    expect(paid.body.data).toMatchObject({ status: 'APPROVED', payment_submitted: true });
    expect(
      contractErrors('/transactions/{transaction_id}/payment', 202, paid.body, 'post'),
    ).toEqual([]);

    const read = await request(app.getHttpServer())
      .get(`/v1/transactions/${transaction.id}`)
      .set('X-Transaction-Token', access_token);
    expect(read.status).toBe(200);
    expect(contractErrors('/transactions/{transaction_id}', 200, read.body)).toEqual([]);
    // El correo del comprador no sale en la compra.
    expect(JSON.stringify(read.body)).not.toContain('ana@example.com');
  });

  it('sin clave responde 401, y con la de otra compra 404', async () => {
    const [one, two] = [await create(), await create()];
    const url = `/v1/transactions/${one.body.data.transaction.id}`;

    const missing = await request(app.getHttpServer()).get(url);
    const foreign = await request(app.getHttpServer())
      .get(url)
      .set('X-Transaction-Token', two.body.data.access_token);

    expect(missing.status).toBe(401);
    expect(foreign.status).toBe(404);
    expect(contractErrors('/transactions/{transaction_id}', 401, missing.body)).toEqual([]);
  });

  it('pagar con la clave de otra compra es 404 aunque el cuerpo esté mal', async () => {
    const [one, two] = [await create(), await create()];

    const response = await request(app.getHttpServer())
      .post(`/v1/transactions/${one.body.data.transaction.id}/payment`)
      .set('X-Transaction-Token', two.body.data.access_token)
      .send({});

    expect(response.status).toBe(404);
  });

  it.each([
    ['un campo de más', { ...body(), total_in_cents: 1 }],
    ['un teléfono inválido', { ...body(), customer: { ...body().customer, phone: '123' } }],
  ])('rechaza %s con 422 y dice dónde', async (_name, input) => {
    const response = await create({ ...input, product_id: productId });

    expect(response.status).toBe(422);
    expect(response.body.errors.length).toBeGreaterThan(0);
    expect(contractErrors('/transactions', 422, response.body, 'post')).toEqual([]);
  });

  it('exige una clave de idempotencia UUID v4', async () => {
    const response = await create(body(), 'no-es-uuid');

    expect(response.status).toBe(400);
  });

  it('traduce los errores del caso de uso', async () => {
    const empty = await w.product(0);
    const response = await create({ ...body(), product_id: empty });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('OUT_OF_STOCK');
    expect(contractErrors('/transactions', 409, response.body, 'post')).toEqual([]);
  });

  it('un identificador mal formado es 400', async () => {
    const response = await request(app.getHttpServer()).get('/v1/transactions/abc');

    expect(response.status).toBe(400);
  });
});
