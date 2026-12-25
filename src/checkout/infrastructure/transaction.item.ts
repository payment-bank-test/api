import type { Transaction, TransactionStatus } from '../domain/transaction';

/** Forma del ítem en la tabla: `snake_case`, igual que el contrato. */
export const toItem = (tx: Transaction) => ({
  id: tx.id,
  number: tx.number,
  status: tx.status,
  product_id: tx.productId,
  customer_id: tx.customerId,
  delivery_id: tx.deliveryId,
  customer_email: tx.customerEmail,
  amounts: {
    product_in_cents: tx.amounts.productInCents,
    base_fee_in_cents: tx.amounts.baseFeeInCents,
    delivery_fee_in_cents: tx.amounts.deliveryFeeInCents,
    total_in_cents: tx.amounts.totalInCents,
  },
  created_at: tx.createdAt,
  updated_at: tx.updatedAt,
});

export const fromItem = (item: Record<string, unknown>): Transaction => {
  const broken = () => new Error(`Transacción inválida en la tabla: ${String(item.id)}`);
  const text = (value: unknown) => {
    if (typeof value !== 'string' || !value) throw broken();
    return value;
  };
  const optional = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
  const amounts = (item.amounts ?? {}) as Record<string, unknown>;
  const count = (value: unknown) => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw broken();
    return value;
  };

  return {
    id: text(item.id),
    number: text(item.number),
    status: text(item.status) as TransactionStatus,
    statusMessage: optional(item.status_message),
    productId: text(item.product_id),
    customerId: text(item.customer_id),
    deliveryId: text(item.delivery_id),
    customerEmail: text(item.customer_email),
    amounts: {
      productInCents: count(amounts.product_in_cents),
      baseFeeInCents: count(amounts.base_fee_in_cents),
      deliveryFeeInCents: count(amounts.delivery_fee_in_cents),
      totalInCents: count(amounts.total_in_cents),
    },
    createdAt: text(item.created_at),
    updatedAt: text(item.updated_at),
    paymentStartedAt: optional(item.payment_started_at),
    paymentKeyHash: optional(item.payment_key_hash),
    rejectedReason: optional(item.rejected_reason),
  };
};
