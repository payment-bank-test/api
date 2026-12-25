import { randomUUID } from 'node:crypto';
import type { Transaction } from '../../src/checkout/domain/transaction';

export const aTransaction = (change: Partial<Transaction> = {}): Transaction => ({
  id: randomUUID(),
  number: 'TX-TEST0001',
  status: 'PENDING',
  productId: randomUUID(),
  customerId: randomUUID(),
  deliveryId: randomUUID(),
  customerEmail: 'ana@example.com',
  amounts: {
    productInCents: 4_200_000,
    baseFeeInCents: 300_000,
    deliveryFeeInCents: 800_000,
    totalInCents: 5_300_000,
  },
  createdAt: '2026-12-25T09:59:00.000Z',
  updatedAt: '2026-12-25T09:59:00.000Z',
  ...change,
});
