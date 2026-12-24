export type Product = {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  priceInCents: number;
  availableUnits: number;
  reservedUnits: number;
};

export type Fees = { baseFeeInCents: number; deliveryFeeInCents: number };

/** Lo que se cobra por una unidad. Lo calcula siempre el servidor. */
export const quote = (priceInCents: number, fees: Fees) => ({
  productInCents: priceInCents,
  ...fees,
  totalInCents: priceInCents + fees.baseFeeInCents + fees.deliveryFeeInCents,
});
