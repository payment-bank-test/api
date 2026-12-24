import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../src/app';
import { AppModule } from '../../src/app.module';
import { ProductRepository } from '../../src/catalog/application/product-repository';
import { seedProducts, SEED } from '../../src/catalog/infrastructure/seed-products';
import { contractErrors } from '../support/contract';
import { freshTable } from '../support/table';

const TABLE = 'test-http';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('catálogo por HTTP', () => {
  let app: INestApplication;
  const [product] = SEED;
  const get = (url: string) => request(app.getHttpServer()).get(url);

  beforeAll(async () => {
    process.env.PRODUCTS_TABLE = TABLE;
    await seedProducts(await freshTable(TABLE), TABLE);
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(() => app.close());

  it('lista los productos con sus importes, según el contrato', async () => {
    const { body } = await get('/v1/products').expect(200);

    expect(contractErrors('/products', 200, body)).toEqual([]);
    expect(body.data).toHaveLength(SEED.length);
    expect(body.data[0].checkout.total_in_cents).toBe(body.data[0].price_in_cents + 1_100_000);
  });

  it('devuelve un producto y su stock', async () => {
    const found = await get(`/v1/products/${product!.id}`).expect(200);
    expect(contractErrors('/products/{product_id}', 200, found.body)).toEqual([]);

    const stock = await get(`/v1/stock/${product!.id}`).expect(200);
    expect(contractErrors('/stock/{product_id}', 200, stock.body)).toEqual([]);
    expect(stock.body.data).toEqual({
      product_id: product!.id,
      available_units: product!.availableUnits,
      reserved_units: 0,
    });
  });

  it.each([
    ['/products/{product_id}', `/v1/products/${UNKNOWN}`, 404, 'NOT_FOUND'],
    ['/stock/{product_id}', `/v1/stock/${UNKNOWN}`, 404, 'NOT_FOUND'],
    ['/products/{product_id}', '/v1/products/1', 400, 'INVALID_REQUEST'],
    ['/stock/{product_id}', '/v1/stock/abc', 400, 'INVALID_REQUEST'],
  ])('%s responde %s con problem+json', async (path, url, status, code) => {
    const response = await get(url).expect(status);

    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.code).toBe(code);
    expect(contractErrors(path, status, response.body)).toEqual([]);
  });

  it('también usa problem+json en rutas que no existen y en JSON mal formado', async () => {
    const missing = await get('/v1/nada').expect(404);
    expect(missing.body.code).toBe('NOT_FOUND');

    const broken = await request(app.getHttpServer())
      .post('/v1/products')
      .set('content-type', 'application/json')
      .send('{')
      .expect(400);
    expect(broken.body.code).toBe('INVALID_REQUEST');

    const huge = await request(app.getHttpServer())
      .post('/v1/products')
      .send({ x: 'a'.repeat(200_000) })
      .expect(413);
    expect(huge.body.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('un fallo de la base no muestra detalles internos', async () => {
    const repository = app.get(ProductRepository);
    const spy = jest.spyOn(repository, 'list').mockRejectedValueOnce(new Error('clave secreta'));

    const response = await get('/v1/products').expect(500);

    expect(response.body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('secreta');
    expect(contractErrors('/products', 500, response.body)).toEqual([]);
    spy.mockRestore();
  });
});
