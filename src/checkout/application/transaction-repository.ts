import type {
  Customer,
  Delivery,
  FinalStatus,
  StoredDelivery,
  Transaction,
} from '../domain/transaction';

export type IdempotencyRecord = {
  keyHash: string;
  bodyHash: string;
  transactionId: string;
  /** Segundos desde 1970: DynamoDB borra la clave sola al pasar. */
  expiresAt: number;
};

export type NewPurchase = {
  transaction: Transaction;
  customer: Customer;
  delivery: Delivery;
  idempotency: IdempotencyRecord;
};

/**
 * Puerto de almacenamiento de las compras. Cada escritura es atómica y condicional;
 * `busy` significa que otra escritura chocó con esta y no cambió nada.
 */
export abstract class TransactionRepository {
  abstract find(id: string): Promise<Transaction | null>;
  abstract findCustomer(id: string): Promise<Customer | null>;
  abstract findDelivery(id: string): Promise<StoredDelivery | null>;
  abstract findKey(keyHash: string, now: Date): Promise<IdempotencyRecord | null>;
  abstract create(
    purchase: NewPurchase,
    now: Date,
  ): Promise<'created' | 'key-taken' | 'out-of-stock' | 'busy'>;
  /** Marca el cobro como enviado y aparta una unidad, a la vez. */
  abstract startPayment(
    tx: Transaction,
    keyHash: string,
    now: Date,
  ): Promise<'started' | 'already-started' | 'out-of-stock' | 'busy'>;
  abstract markRejected(id: string, reason: string): Promise<void>;
  /** Único camino a un estado final: compra, stock y entrega juntos, solo si sigue pendiente. */
  abstract settle(
    tx: Transaction,
    result: { status: FinalStatus; message?: string; notFound?: boolean },
    now: Date,
  ): Promise<'settled' | 'already-final' | 'busy'>;
  /** Turno para preguntar a la pasarela: como mucho uno cada `minIntervalMs`. */
  abstract claimCheck(id: string, now: Date, minIntervalMs: number): Promise<boolean>;
  /** Ids de lo que toca mirar, lo más antiguo primero. */
  abstract dueChecks(now: Date, limit: number): Promise<string[]>;
  abstract postpone(id: string, until: Date): Promise<void>;
  abstract closeRecheck(id: string): Promise<void>;
}
