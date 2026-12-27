import { randomBytes } from 'node:crypto';

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED';
export type FinalStatus = Exclude<TransactionStatus, 'PENDING'>;

/** Una variante por método de pago, sin formatos del proveedor (ADR-0008). */
export type PaymentMethod = { type: 'CARD'; cardToken: string; installments: number };

export type Amounts = {
  productInCents: number;
  baseFeeInCents: number;
  deliveryFeeInCents: number;
  totalInCents: number;
};

export type Transaction = {
  id: string;
  number: string;
  status: TransactionStatus;
  statusMessage?: string;
  productId: string;
  customerId: string;
  deliveryId: string;
  customerEmail: string;
  amounts: Amounts;
  createdAt: string;
  updatedAt: string;
  /** Presente desde que se envía el cobro: a partir de ahí no se vuelve a enviar. */
  paymentStartedAt?: string;
  paymentKeyHash?: string;
  /** La pasarela rechazó el envío de forma definitiva; falta confirmar que no hay cobro. */
  rejectedReason?: string;
};

export type Customer = {
  id: string;
  transactionId: string;
  fullName: string;
  email: string;
  phone: string;
};

export type Delivery = {
  id: string;
  transactionId: string;
  addressLine: string;
  city: string;
  region: string;
  notes?: string;
};

export type DeliveryStatus = 'AWAITING_PAYMENT' | 'ASSIGNED' | 'CANCELLED';
export type StoredDelivery = Delivery & { status: DeliveryStatus; productId?: string };

export type GatewayCharge = {
  id: string;
  /** `UNKNOWN`: un estado que no conocemos nunca se interpreta. */
  status: TransactionStatus | 'UNKNOWN';
  reference: string;
  amountInCents: number;
  currency: string;
  statusMessage?: string;
};

export type Decision =
  | { type: 'settle'; status: FinalStatus; message?: string; notFound?: boolean }
  | { type: 'wait' }
  | { type: 'mismatch' };

/** Con el cobro enviado o la compra cerrada no se vuelve a cobrar. */
export const isSent = (tx: Transaction) => Boolean(tx.paymentStartedAt) || tx.status !== 'PENDING';

export const markSent = (tx: Transaction, keyHash: string, now: Date): Transaction => ({
  ...tx,
  paymentStartedAt: now.toISOString(),
  paymentKeyHash: keyHash,
});

export const isSameAttempt = (tx: Transaction, keyHash: string) => tx.paymentKeyHash === keyHash;

/** Qué pasa con la unidad apartada y con la entrega al cerrar. */
export const settlementEffects = (status: FinalStatus) =>
  status === 'APPROVED'
    ? ({ unit: 'sold', delivery: 'ASSIGNED' } as const)
    : ({ unit: 'released', delivery: 'CANCELLED' } as const);

/** Sin rastro en la pasarela pasado este tiempo, el cobro no llegó. */
export const NOT_FOUND_AFTER_MS = 15 * 60_000;

/** Qué hacer con una compra pendiente según los cobros que la pasarela tiene con su referencia. */
export const decide = (tx: Transaction, charges: GatewayCharge[], now: Date): Decision => {
  const charge =
    charges.find((c) => c.status === 'APPROVED') ??
    charges.find((c) => c.status !== 'PENDING' && c.status !== 'UNKNOWN') ??
    charges[0];

  if (!charge) {
    const expired = now.getTime() - Date.parse(tx.paymentStartedAt ?? '') >= NOT_FOUND_AFTER_MS;
    if (!tx.rejectedReason && !expired) return { type: 'wait' };
    return {
      type: 'settle',
      status: 'ERROR',
      message: tx.rejectedReason ?? 'El cobro no llegó a la pasarela',
      notFound: !tx.rejectedReason,
    };
  }
  if (
    charge.reference !== tx.id ||
    charge.amountInCents !== tx.amounts.totalInCents ||
    charge.currency !== 'COP'
  ) {
    return { type: 'mismatch' };
  }
  if (charge.status === 'PENDING' || charge.status === 'UNKNOWN') return { type: 'wait' };
  return { type: 'settle', status: charge.status, message: charge.statusMessage };
};

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Número legible para el comprador; el identificador real es el `id`. */
export const newNumber = () =>
  `TX-${Array.from(randomBytes(8), (byte) => ALPHABET[byte % 32]).join('')}`;
