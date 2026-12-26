import { createHash, randomUUID } from 'node:crypto';
import { quote, type Product } from '../../catalog/domain/product';
import { fail, notFound, type AppError } from '../../shared/domain/errors';
import { chain, err, ok, type Result } from '../../shared/domain/result';
import { accessToken } from '../domain/access-token';
import { newNumber, type Customer, type Delivery, type Transaction } from '../domain/transaction';
import type { CheckoutDeps } from './dependencies';
import type { NewPurchase } from './transaction-repository';

export type CreateInput = {
  productId: string;
  customer: Omit<Customer, 'id' | 'transactionId'>;
  delivery: Omit<Delivery, 'id' | 'transactionId'>;
};

export type Created = { transaction: Transaction; accessToken: string };

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const KEY_TTL_SECONDS = 24 * 3600;

export const createTransaction = async (
  deps: CheckoutDeps,
  idempotencyKey: string,
  input: CreateInput,
): Promise<Result<Created, AppError>> => {
  const keyHash = sha256(idempotencyKey);
  // El orden de las propiedades lo fija el validador: el mismo cuerpo da el mismo hash.
  const bodyHash = sha256(JSON.stringify(input));
  const now = deps.now();
  const secret = await deps.tokenSecret();
  const created = (transaction: Transaction) =>
    ok({ transaction, accessToken: accessToken(secret, transaction.id) });

  const replay = async () => {
    const record = await deps.transactions.findKey(keyHash, now);
    if (!record) return null;
    if (record.bodyHash !== bodyHash) return err(fail('IDEMPOTENCY_KEY_REUSED'));
    const transaction = await deps.transactions.find(record.transactionId);
    return transaction ? created(transaction) : err(fail('IDEMPOTENCY_IN_PROGRESS'));
  };

  const findProduct = async () => {
    const product = await deps.products.find(input.productId);
    return product ? ok(product) : err(notFound);
  };

  const buildPurchase = (product: Product): Result<NewPurchase, never> => {
    const id = randomUUID();
    const transaction: Transaction = {
      id,
      number: newNumber(),
      status: 'PENDING',
      productId: product.id,
      customerId: randomUUID(),
      deliveryId: randomUUID(),
      customerEmail: input.customer.email,
      amounts: quote(product.priceInCents, deps.fees),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    return ok({
      transaction,
      customer: { id: transaction.customerId, transactionId: id, ...input.customer },
      delivery: { id: transaction.deliveryId, transactionId: id, ...input.delivery },
      idempotency: {
        keyHash,
        bodyHash,
        transactionId: id,
        expiresAt: Math.floor(now.getTime() / 1000) + KEY_TTL_SECONDS,
      },
    });
  };

  const save = async (purchase: NewPurchase) => {
    const outcome = await deps.transactions.create(purchase, now);
    if (outcome === 'created') return created(purchase.transaction);
    if (outcome === 'out-of-stock') return err(fail('OUT_OF_STOCK'));
    // Otra petición con la misma clave ganó la carrera.
    if (outcome === 'key-taken') return (await replay()) ?? err(fail('IDEMPOTENCY_IN_PROGRESS'));
    return err(fail('IDEMPOTENCY_IN_PROGRESS'));
  };

  // Una clave ya usada responde sin volver a crear nada.
  return (await replay()) ?? chain(findProduct()).andThen(buildPurchase).andThen(save).done();
};
