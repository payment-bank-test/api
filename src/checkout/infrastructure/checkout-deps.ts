import { Logger } from '@nestjs/common';
import { DynamoProductRepository } from '../../catalog/infrastructure/dynamo-product.repository';
import { loadConfig } from '../../shared/infrastructure/config';
import { createDocumentClient } from '../../shared/infrastructure/dynamo';
import type { CheckoutDeps } from '../application/dependencies';
import { DynamoTransactionRepository } from './dynamo-transaction.repository';
import { HttpPaymentGateway } from './http-payment.gateway';
import { secretsLoader } from './secrets';

/** Une los puertos con sus adaptadores. */
export const checkoutDeps = (env: Record<string, string | undefined>): CheckoutDeps => {
  const config = loadConfig(env);
  const db = createDocumentClient(config.dynamoEndpoint);
  const secrets = secretsLoader(env);
  const logger = new Logger('Checkout');
  return {
    transactions: new DynamoTransactionRepository(db, {
      products: config.productsTable,
      ...config.checkoutTables,
    }),
    products: new DynamoProductRepository(db, config.productsTable),
    gateway: new HttpPaymentGateway(secrets),
    fees: config.fees,
    tokenSecret: async () => (await secrets()).tokenSecret,
    now: () => new Date(),
    // El nombre del suceso va primero: las alarmas lo buscan en los registros.
    alert: (event, transactionId, detail) =>
      logger.error(`${event} ${transactionId}${detail ? ` ${detail}` : ''}`),
  };
};
