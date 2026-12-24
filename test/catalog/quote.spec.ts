import { quote } from '../../src/catalog/domain/product';

describe('importes de la compra', () => {
  it('suma producto, tarifa base y envío', () => {
    expect(quote(3_200_000, { baseFeeInCents: 300_000, deliveryFeeInCents: 800_000 })).toEqual({
      productInCents: 3_200_000,
      baseFeeInCents: 300_000,
      deliveryFeeInCents: 800_000,
      totalInCents: 4_300_000,
    });
  });
});
