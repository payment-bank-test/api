import { loadConfig } from '../../src/shared/infrastructure/config';

const env = {
  PRODUCTS_TABLE: 'products',
  BASE_FEE_IN_CENTS: '300000',
  DELIVERY_FEE_IN_CENTS: '0',
};

describe('configuración', () => {
  it('lee tabla y tarifas', () => {
    expect(loadConfig(env)).toEqual({
      productsTable: 'products',
      dynamoEndpoint: undefined,
      fees: { baseFeeInCents: 300_000, deliveryFeeInCents: 0 },
    });
  });

  it.each([
    ['PRODUCTS_TABLE', undefined],
    ['BASE_FEE_IN_CENTS', undefined],
    ['BASE_FEE_IN_CENTS', ''],
    ['DELIVERY_FEE_IN_CENTS', '-1'],
    ['DELIVERY_FEE_IN_CENTS', '10.5'],
  ])('no arranca si %s vale %p', (name, value) => {
    expect(() => loadConfig({ ...env, [name]: value })).toThrow(name);
  });
});
