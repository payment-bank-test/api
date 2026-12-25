import type { ProductRepository } from '../../catalog/application/product-repository';
import type { Fees } from '../../catalog/domain/product';
import type { PaymentGateway } from './payment-gateway';
import type { TransactionRepository } from './transaction-repository';

export type Alert = 'STUCK_TRANSACTION' | 'AMOUNT_MISMATCH' | 'LATE_CHARGE' | 'CHECK_FAILED';

export type CheckoutDeps = {
  transactions: TransactionRepository;
  products: ProductRepository;
  gateway: PaymentGateway;
  fees: Fees;
  tokenSecret: () => Promise<string>;
  now: () => Date;
  /** Deja en los registros lo que alguien tiene que mirar. Sin datos del comprador. */
  alert: (event: Alert, transactionId: string, detail?: string) => void;
};
