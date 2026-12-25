import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configureApp } from '../../src/app';
import { AppModule } from '../../src/app.module';
import { CHECKOUT } from '../../src/checkout/infrastructure/transactions.controller';
import { card, world } from '../support/checkout';
import { contractErrors } from '../support/contract';

let w: Awaited<ReturnType<typeof world>>;
let app: INestApplication<App>;

beforeAll(async () => {
  w = await world('queries');
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CHECKOUT)
    .useValue(w.deps)
    .compile();
  app = module.createNestApplication();
  configureApp(app);
  await app.init();
});
afterAll(() => app.close());

const buy = async () => {
  const productId = await w.product(3);
  const response = await request(app.getHttpServer())
    .post('/v1/transactions')
    .set('Idempotency-Key', randomUUID())
    .send({
      product_id: productId,
      customer: { full_name: 'Ana Rojas', email: 'ana@example.com', phone: '3001234567' },
      delivery: { address_line: 'Calle 45 # 12-30', city: 'Bogotá', region: 'Cundinamarca' },
    });
  const { transaction, access_token } = response.body.data;
  return { productId, transaction, token: access_token as string };
};
const get = (path: string, token?: string) => {
  const call = request(app.getHttpServer()).get(`/v1${path}`);
  return token ? call.set('X-Transaction-Token', token) : call;
};

describe('consultas de cliente y entrega', () => {
  it('devuelve el cliente enmascarado, como dice el contrato', async () => {
    const { transaction, token } = await buy();
    const response = await get(`/customers/${transaction.customer_id}`, token);

    expect(response.status).toBe(200);
    expect(contractErrors('/customers/{customer_id}', 200, response.body)).toEqual([]);
    expect(response.body.data).toMatchObject({
      full_name: 'Ana Rojas',
      email_masked: 'a***@example.com',
      phone_masked: '******4567',
    });
    expect(response.text).not.toMatch(/ana@example|3001234567/);
  });

  it('la entrega no expone la dirección y muestra el producto al aprobarse', async () => {
    const { productId, transaction, token } = await buy();
    const path = `/deliveries/${transaction.delivery_id}`;

    const before = await get(path, token);
    expect(before.body.data).toMatchObject({ status: 'AWAITING_PAYMENT', city: 'Bogotá' });
    expect(contractErrors('/deliveries/{delivery_id}', 200, before.body)).toEqual([]);

    await request(app.getHttpServer())
      .post(`/v1/transactions/${transaction.id}/payment`)
      .set('X-Transaction-Token', token)
      .set('Idempotency-Key', randomUUID())
      .send({
        payment_method: { type: 'CARD', card_token: card.method.cardToken, installments: 1 },
        acceptance_token: 'a',
        personal_data_token: 'p',
      });

    const after = await get(path, token);
    expect(after.body.data).toMatchObject({ status: 'ASSIGNED', product_id: productId });
    expect(contractErrors('/deliveries/{delivery_id}', 200, after.body)).toEqual([]);
    expect(after.text).not.toContain('Calle 45');
  });

  it.each(['customers', 'deliveries'])(
    '%s: sin clave 401; ajena o inexistente 404',
    async (kind) => {
      const [one, two] = [await buy(), await buy()];
      const id = kind === 'customers' ? one.transaction.customer_id : one.transaction.delivery_id;

      expect((await get(`/${kind}/${id}`)).status).toBe(401);
      expect((await get(`/${kind}/${id}`, two.token)).status).toBe(404);
      expect((await get(`/${kind}/${randomUUID()}`, one.token)).status).toBe(404);
      expect((await get(`/${kind}/abc`, one.token)).status).toBe(400);
    },
  );
});
