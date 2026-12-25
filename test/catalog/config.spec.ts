import { loadConfig } from '../../src/shared/infrastructure/config';

const env = {
  PRODUCTS_TABLE: 'products',
  TRANSACTIONS_TABLE: 't',
  CUSTOMERS_TABLE: 'c',
  DELIVERIES_TABLE: 'd',
  IDEMPOTENCY_TABLE: 'i',
  BASE_FEE_IN_CENTS: '300000',
  DELIVERY_FEE_IN_CENTS: '0',
  ALLOWED_ORIGINS: 'https://web.example.test, http://localhost:5173',
};

describe('configuración', () => {
  it('lee tabla y tarifas', () => {
    expect(loadConfig(env)).toEqual({
      productsTable: 'products',
      checkoutTables: { transactions: 't', customers: 'c', deliveries: 'd', idempotency: 'i' },
      dynamoEndpoint: undefined,
      fees: { baseFeeInCents: 300_000, deliveryFeeInCents: 0 },
      allowedOrigins: ['https://web.example.test', 'http://localhost:5173'],
    });
  });

  it.each([
    ['PRODUCTS_TABLE', undefined],
    ['BASE_FEE_IN_CENTS', undefined],
    ['BASE_FEE_IN_CENTS', ''],
    ['DELIVERY_FEE_IN_CENTS', '-1'],
    ['DELIVERY_FEE_IN_CENTS', '10.5'],
    ['ALLOWED_ORIGINS', undefined],
    ['ALLOWED_ORIGINS', '*'],
    ['ALLOWED_ORIGINS', 'http://web.example.test'],
    ['ALLOWED_ORIGINS', 'https://web.example.test/ruta'],
    ['ALLOWED_ORIGINS', 'https://web.example.test,'],
  ])('no arranca si %s vale %p', (name, value) => {
    expect(() => loadConfig({ ...env, [name]: value })).toThrow(name);
  });
});
