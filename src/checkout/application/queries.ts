import { notFound, type AppError } from '../../shared/domain/errors';
import { chain, err, ok, type Result } from '../../shared/domain/result';
import { matchesToken } from '../domain/access-token';
import type { Customer, StoredDelivery, Transaction } from '../domain/transaction';
import { checkTransaction } from './check-transaction';
import type { CheckoutDeps } from './dependencies';

/** Con una clave ajena la compra ni se lee; si sigue pendiente, se concilia antes de responder. */
export const getTransaction = async (
  deps: CheckoutDeps,
  id: string,
  token: string,
): Promise<Result<Transaction, AppError>> => {
  const owned = matchesToken(await deps.tokenSecret(), id, token) ? ok(id) : err(notFound);
  const find = async () => {
    const tx = await deps.transactions.find(id);
    return tx ? ok(tx) : err(notFound);
  };

  return chain(owned)
    .andThen(find)
    .andThen(async (tx) => ok(await checkTransaction(deps, tx)))
    .done();
};

/** Lo que cuelga de una compra: inexistente y ajeno responden igual. */
const owned = async <T extends { transactionId: string }>(
  deps: CheckoutDeps,
  token: string,
  load: () => Promise<T | null>,
): Promise<Result<T, AppError>> => {
  const [found, secret] = await Promise.all([load(), deps.tokenSecret()]);
  return found && matchesToken(secret, found.transactionId, token) ? ok(found) : err(notFound);
};

export const getCustomer = (
  deps: CheckoutDeps,
  id: string,
  token: string,
): Promise<Result<Customer, AppError>> =>
  owned(deps, token, () => deps.transactions.findCustomer(id));

export const getDelivery = (
  deps: CheckoutDeps,
  id: string,
  token: string,
): Promise<Result<StoredDelivery, AppError>> =>
  owned(deps, token, () => deps.transactions.findDelivery(id));
