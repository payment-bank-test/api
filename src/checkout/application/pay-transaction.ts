import { fail, notFound, type AppError } from '../../shared/domain/errors';
import { err, ok, type Result } from '../../shared/domain/result';
import { decide, type PaymentMethod, type Transaction } from '../domain/transaction';
import { checkTransaction } from './check-transaction';
import { sha256 } from './create-transaction';
import type { CheckoutDeps } from './dependencies';
import { strategies } from './payment-method-strategy';

export type PayInput = {
  method: PaymentMethod;
  acceptanceToken: string;
  personalDataToken: string;
};

/** Repetir con la misma clave devuelve el estado; con otra, no se vuelve a cobrar. */
const replay = (tx: Transaction, keyHash: string): Result<Transaction, AppError> =>
  tx.paymentKeyHash === keyHash ? ok(tx) : err(fail('PAYMENT_ALREADY_STARTED'));

export const payTransaction = async (
  deps: CheckoutDeps,
  id: string,
  idempotencyKey: string,
  input: PayInput,
): Promise<Result<Transaction, AppError>> => {
  const tx = await deps.transactions.find(id);
  if (!tx) return err(notFound);
  const keyHash = sha256(idempotencyKey);
  if (tx.paymentStartedAt || tx.status !== 'PENDING') return replay(tx, keyHash);

  const method = strategies[input.method.type].prepare(input.method);
  // Si las llaves no cargan, falla aquí, antes de apartar nada.
  await deps.gateway.ready();

  const started = await deps.transactions.startPayment(tx, keyHash, deps.now());
  if (started === 'out-of-stock') return err(fail('OUT_OF_STOCK'));
  if (started === 'busy') return err(fail('IDEMPOTENCY_IN_PROGRESS'));
  if (started === 'already-started') {
    const current = await deps.transactions.find(id);
    return current ? replay(current, keyHash) : err(notFound);
  }
  const sent: Transaction = {
    ...tx,
    paymentStartedAt: deps.now().toISOString(),
    paymentKeyHash: keyHash,
  };

  // A partir de aquí el cobro puede existir: nada de lo que falle devuelve error.
  try {
    const outcome = await deps.gateway.charge({
      reference: tx.id,
      amountInCents: tx.amounts.totalInCents,
      customerEmail: tx.customerEmail,
      method,
      acceptanceToken: input.acceptanceToken,
      personalDataToken: input.personalDataToken,
    });
    if (outcome.kind === 'rejected') {
      await deps.transactions.markRejected(id, outcome.reason);
      // Se confirma ya que no hay cobro: esperar a la tarea dejaría la unidad apartada sin motivo.
      const rejected = await deps.transactions.find(id);
      if (rejected) return ok(await checkTransaction(deps, rejected));
    }
    if (outcome.kind === 'created') {
      const decision = decide(sent, [outcome.charge], deps.now());
      if (decision.type === 'settle') await deps.transactions.settle(sent, decision, deps.now());
      if (decision.type === 'mismatch') deps.alert('AMOUNT_MISMATCH', id);
    }
    return ok((await deps.transactions.find(id)) ?? sent);
  } catch (error) {
    deps.alert('CHECK_FAILED', id, (error as Error).name);
    return ok(sent);
  }
};
