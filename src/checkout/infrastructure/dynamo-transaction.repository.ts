import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import {
  TransactionRepository,
  type IdempotencyRecord,
  type NewPurchase,
} from '../application/transaction-repository';
import {
  settlementEffects,
  type DeliveryStatus,
  type FinalStatus,
  type Transaction,
} from '../domain/transaction';
import { fromItem, toItem } from './transaction.item';

export type CheckoutTables = {
  products: string;
  transactions: string;
  customers: string;
  deliveries: string;
  idempotency: string;
};

export const PENDING_INDEX = 'pending-index';
const FIRST_CHECK_MS = 30_000;
const NEXT_CHECK_MS = 60_000;
const RECHECK_MS = 24 * 3600_000;
const ATTEMPTS = 4;

type Items = NonNullable<TransactWriteCommandInput['TransactItems']>;

const at = (now: Date, ms = 0) => new Date(now.getTime() + ms).toISOString();

export class DynamoTransactionRepository extends TransactionRepository {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly tables: CheckoutTables,
  ) {
    super();
  }

  /**
   * Devuelve qué condiciones fallaron, por posición. Un choque entre escrituras no es una regla
   * de negocio: se reintenta y, si persiste, es `busy`.
   */
  private async write(items: Items): Promise<'ok' | 'busy' | boolean[]> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.db.send(new TransactWriteCommand({ TransactItems: items }));
        return 'ok';
      } catch (error) {
        const { name, CancellationReasons: reasons = [] } = error as {
          name: string;
          CancellationReasons?: { Code?: string }[];
        };
        if (name !== 'TransactionCanceledException' && name !== 'TransactionConflictException') {
          throw error;
        }
        const failed = reasons.map((reason) => reason.Code === 'ConditionalCheckFailed');
        if (failed.some(Boolean)) return failed;
        const transient = reasons.every(
          (r) => !r.Code || r.Code === 'None' || r.Code === 'TransactionConflict',
        );
        if (!transient) throw error;
        if (attempt === ATTEMPTS) return 'busy';
        await new Promise((resolve) => setTimeout(resolve, attempt * 25 + Math.random() * 50));
      }
    }
  }

  private async get(table: string, key: Record<string, string>) {
    const { Item } = await this.db.send(
      new GetCommand({ TableName: table, Key: key, ConsistentRead: true }),
    );
    return Item;
  }

  async find(id: string) {
    const item = await this.get(this.tables.transactions, { id });
    return item ? fromItem(item) : null;
  }

  async findCustomer(id: string) {
    const item = await this.get(this.tables.customers, { id });
    // Los anteriores a las consultas no saben de qué compra son: no se pueden autorizar.
    if (!item?.transaction_id) return null;
    return {
      id,
      transactionId: String(item.transaction_id),
      fullName: String(item.full_name),
      email: String(item.email),
      phone: String(item.phone),
    };
  }

  async findDelivery(id: string) {
    const item = await this.get(this.tables.deliveries, { id });
    if (!item) return null;
    return {
      id,
      transactionId: String(item.transaction_id),
      addressLine: String(item.address_line),
      city: String(item.city),
      region: String(item.region),
      status: item.status as DeliveryStatus,
      productId: typeof item.product_id === 'string' ? item.product_id : undefined,
    };
  }

  async findKey(keyHash: string, now: Date): Promise<IdempotencyRecord | null> {
    const item = await this.get(this.tables.idempotency, { key_hash: keyHash });
    // El borrado por caducidad no es inmediato.
    if (!item || Number(item.expires_at) <= now.getTime() / 1000) return null;
    return {
      keyHash,
      bodyHash: String(item.body_hash),
      transactionId: String(item.transaction_id),
      expiresAt: Number(item.expires_at),
    };
  }

  async create({ transaction, customer, delivery, idempotency }: NewPurchase, now: Date) {
    const fresh = 'attribute_not_exists(id)';
    const result = await this.write([
      {
        Put: {
          TableName: this.tables.idempotency,
          Item: {
            key_hash: idempotency.keyHash,
            body_hash: idempotency.bodyHash,
            transaction_id: idempotency.transactionId,
            expires_at: idempotency.expiresAt,
          },
          ConditionExpression: 'attribute_not_exists(key_hash) OR expires_at <= :now',
          ExpressionAttributeValues: { ':now': Math.floor(now.getTime() / 1000) },
        },
      },
      {
        ConditionCheck: {
          TableName: this.tables.products,
          Key: { id: transaction.productId },
          ConditionExpression: 'available_units > :zero',
          ExpressionAttributeValues: { ':zero': 0 },
        },
      },
      {
        Put: {
          TableName: this.tables.transactions,
          Item: toItem(transaction),
          ConditionExpression: fresh,
        },
      },
      {
        Put: {
          TableName: this.tables.customers,
          Item: {
            id: customer.id,
            transaction_id: customer.transactionId,
            full_name: customer.fullName,
            email: customer.email,
            phone: customer.phone,
          },
          ConditionExpression: fresh,
        },
      },
      {
        Put: {
          TableName: this.tables.deliveries,
          Item: {
            id: delivery.id,
            transaction_id: delivery.transactionId,
            status: 'AWAITING_PAYMENT',
            address_line: delivery.addressLine,
            city: delivery.city,
            region: delivery.region,
            notes: delivery.notes,
          },
          ConditionExpression: fresh,
        },
      },
    ]);
    if (result === 'ok') return 'created';
    if (result === 'busy') return 'busy';
    return result[0] ? 'key-taken' : 'out-of-stock';
  }

  async startPayment(tx: Transaction, keyHash: string, now: Date) {
    const result = await this.write([
      {
        Update: {
          TableName: this.tables.transactions,
          Key: { id: tx.id },
          UpdateExpression:
            'SET payment_started_at = :now, payment_key_hash = :key, updated_at = :now, pending = :flag, next_check_at = :next',
          ConditionExpression: '#status = :pending AND attribute_not_exists(payment_started_at)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':now': at(now),
            ':key': keyHash,
            ':flag': '1',
            ':next': at(now, FIRST_CHECK_MS),
            ':pending': 'PENDING',
          },
        },
      },
      {
        Update: {
          TableName: this.tables.products,
          Key: { id: tx.productId },
          UpdateExpression:
            'SET available_units = available_units - :one, reserved_units = reserved_units + :one',
          ConditionExpression: 'available_units >= :one',
          ExpressionAttributeValues: { ':one': 1 },
        },
      },
    ]);
    if (result === 'ok') return 'started';
    if (result === 'busy') return 'busy';
    return result[0] ? 'already-started' : 'out-of-stock';
  }

  async markRejected(id: string, reason: string) {
    // Si otra petición ya la cerró, no hay nada que anotar.
    await this.updateIf({
      TableName: this.tables.transactions,
      Key: { id },
      UpdateExpression: 'SET rejected_reason = :reason, next_check_at = :now',
      ConditionExpression: 'attribute_exists(pending)',
      ExpressionAttributeValues: {
        ':reason': reason.slice(0, 200),
        ':now': new Date().toISOString(),
      },
    });
  }

  async settle(
    tx: Transaction,
    { status, message, notFound }: { status: FinalStatus; message?: string; notFound?: boolean },
    now: Date,
  ) {
    const effects = settlementEffects(status);
    const sold = effects.unit === 'sold';
    const assigned = effects.delivery === 'ASSIGNED';
    // Sin rastro del cobro: se deja en el índice para volver a mirar en 24 h.
    const index = notFound ? 'SET next_check_at = :next,' : 'REMOVE pending, next_check_at SET';
    const result = await this.write([
      {
        Update: {
          TableName: this.tables.transactions,
          Key: { id: tx.id },
          UpdateExpression: `${index} #status = :status, status_message = :message, updated_at = :now`,
          ConditionExpression: '#status = :pending AND attribute_exists(payment_started_at)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':status': status,
            ':message': message?.slice(0, 200) ?? null,
            ':now': at(now),
            ':pending': 'PENDING',
            ...(notFound ? { ':next': at(now, RECHECK_MS) } : {}),
          },
        },
      },
      {
        Update: {
          TableName: this.tables.products,
          Key: { id: tx.productId },
          UpdateExpression: sold
            ? 'SET reserved_units = reserved_units - :one ADD sold_units :one'
            : 'SET reserved_units = reserved_units - :one, available_units = available_units + :one',
          ConditionExpression: 'reserved_units >= :one',
          ExpressionAttributeValues: { ':one': 1 },
        },
      },
      {
        Update: {
          TableName: this.tables.deliveries,
          Key: { id: tx.deliveryId },
          UpdateExpression: assigned
            ? 'SET #status = :delivery, product_id = :product'
            : 'SET #status = :delivery',
          ConditionExpression: 'attribute_exists(id)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: assigned
            ? { ':delivery': effects.delivery, ':product': tx.productId }
            : { ':delivery': effects.delivery },
        },
      },
    ]);
    if (result === 'ok') return 'settled';
    if (result === 'busy') return 'busy';
    if (result[0]) return 'already-final';
    throw new Error(`Las reservas no cuadran al cerrar la compra ${tx.id}`);
  }

  private async updateIf(input: ConstructorParameters<typeof UpdateCommand>[0]) {
    try {
      await this.db.send(new UpdateCommand(input));
      return true;
    } catch (error) {
      if ((error as Error).name === 'ConditionalCheckFailedException') return false;
      // Otra escritura está en curso sobre el ítem: ya habrá otro turno.
      if ((error as Error).name === 'TransactionConflictException') return false;
      throw error;
    }
  }

  claimCheck(id: string, now: Date, minIntervalMs: number) {
    return this.updateIf({
      TableName: this.tables.transactions,
      Key: { id },
      UpdateExpression: 'SET last_checked_at = :now, next_check_at = :next',
      ConditionExpression:
        'attribute_exists(pending) AND #status = :pending AND (attribute_not_exists(last_checked_at) OR last_checked_at <= :since)',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: {
        ':now': at(now),
        ':next': at(now, NEXT_CHECK_MS),
        ':since': at(now, -minIntervalMs),
        ':pending': 'PENDING',
      },
    });
  }

  async dueChecks(now: Date, limit: number) {
    const { Items = [] } = await this.db.send(
      new QueryCommand({
        TableName: this.tables.transactions,
        IndexName: PENDING_INDEX,
        KeyConditionExpression: 'pending = :flag AND next_check_at <= :now',
        ExpressionAttributeValues: { ':flag': '1', ':now': at(now) },
        Limit: limit,
      }),
    );
    return Items.map((item) => String(item.id));
  }

  async postpone(id: string, until: Date) {
    await this.updateIf({
      TableName: this.tables.transactions,
      Key: { id },
      UpdateExpression: 'SET next_check_at = :until',
      ConditionExpression: 'attribute_exists(pending)',
      ExpressionAttributeValues: { ':until': at(until) },
    });
  }

  async closeRecheck(id: string) {
    await this.updateIf({
      TableName: this.tables.transactions,
      Key: { id },
      UpdateExpression: 'REMOVE pending, next_check_at',
      ConditionExpression: '#status <> :pending',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':pending': 'PENDING' },
    });
  }
}
