import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import { DynamoProductRepository } from '../../src/catalog/infrastructure/dynamo-product.repository';
import { ensureProductsTable } from '../../src/catalog/infrastructure/local-table';
import type { CheckoutDeps } from '../../src/checkout/application/dependencies';
import {
  PaymentGateway,
  type ChargeOutcome,
  type ChargeRequest,
} from '../../src/checkout/application/payment-gateway';
import type { GatewayCharge } from '../../src/checkout/domain/transaction';
import { DynamoTransactionRepository } from '../../src/checkout/infrastructure/dynamo-transaction.repository';
import { ensureCheckoutTables } from '../../src/checkout/infrastructure/local-table';
import { client } from './table';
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

const names = (suite: string) => ({
  products: `${suite}-products`,
  transactions: `${suite}-transactions`,
  customers: `${suite}-customers`,
  deliveries: `${suite}-deliveries`,
  idempotency: `${suite}-idempotency`,
});

/** Pasarela falsa: registra cada envío y deja decidir qué contesta. */
export class FakeGateway extends PaymentGateway {
  sent: ChargeRequest[] = [];
  searches = 0;
  answer: 'APPROVED' | 'DECLINED' | 'PENDING' | 'rejected' | 'unknown' = 'APPROVED';
  found: GatewayCharge[] | Error = [];

  charged(request: ChargeRequest, status: GatewayCharge['status']): GatewayCharge {
    const { reference, amountInCents } = request;
    return { id: `g-${this.sent.length}`, status, reference, amountInCents, currency: 'COP' };
  }

  ready() {
    return Promise.resolve();
  }

  charge(request: ChargeRequest): Promise<ChargeOutcome> {
    this.sent.push(request);
    if (this.answer === 'unknown') return Promise.resolve({ kind: 'unknown' });
    if (this.answer === 'rejected') {
      return Promise.resolve({ kind: 'rejected', reason: 'Token inválido' });
    }
    return Promise.resolve({ kind: 'created', charge: this.charged(request, this.answer) });
  }

  findByReference() {
    this.searches++;
    return this.found instanceof Error ? Promise.reject(this.found) : Promise.resolve(this.found);
  }
}

/** Dependencias reales sobre DynamoDB Local, con tablas propias de cada archivo de prueba. */
export const world = async (suite: string) => {
  const tables = names(suite);
  const db = client();
  for (const TableName of Object.values(tables)) {
    await db.send(new DeleteTableCommand({ TableName })).catch((error: Error) => {
      if (error.name !== 'ResourceNotFoundException') throw error;
    });
  }
  await ensureProductsTable(db, tables.products);
  await ensureCheckoutTables(db, tables);

  const gateway = new FakeGateway();
  const alerts: string[] = [];
  const clock = { now: new Date('2026-12-25T10:00:00.000Z') };
  const deps: CheckoutDeps = {
    transactions: new DynamoTransactionRepository(db, tables),
    products: new DynamoProductRepository(db, tables.products),
    gateway,
    fees: { baseFeeInCents: 300_000, deliveryFeeInCents: 800_000 },
    tokenSecret: () => Promise.resolve('secreto-de-prueba'),
    now: () => clock.now,
    alert: (event) => void alerts.push(event),
  };

  const product = async (units: number) => {
    const id = randomUUID();
    await db.send(
      new PutCommand({
        TableName: tables.products,
        Item: {
          id,
          name: 'Café',
          description: 'Prueba',
          image_url: '/x.avif',
          price_in_cents: 4_200_000,
          available_units: units,
          reserved_units: 0,
        },
      }),
    );
    return id;
  };

  const item = async (table: keyof typeof tables, key: Record<string, string>) =>
    (await db.send(new GetCommand({ TableName: tables[table], Key: key, ConsistentRead: true })))
      .Item;

  const stock = async (id: string) => {
    const found = (await item('products', { id }))!;
    return [found.available_units, found.reserved_units, found.sold_units ?? 0];
  };

  const forward = (ms: number) => (clock.now = new Date(clock.now.getTime() + ms));

  return { deps, gateway, alerts, clock, forward, product, stock, item, tables };
};

export const purchaseInput = (productId: string) => ({
  productId,
  customer: { fullName: 'Ana Rojas', email: 'ana@example.com', phone: '3001234567' },
  delivery: { addressLine: 'Calle 45 # 12-30', city: 'Bogotá', region: 'Cundinamarca' },
});

export const card = {
  method: { type: 'CARD' as const, cardToken: 'tok_prueba_0000', installments: 1 },
  acceptanceToken: 'aceptacion',
  personalDataToken: 'datos',
};
