import { fail, notFound, type AppError } from '../../shared/domain/errors';
import { chain, err, ok, type Result } from '../../shared/domain/result';
import { decide, type PaymentMethod, type Transaction } from '../domain/transaction';
import type { ChargeRequest } from './payment-gateway';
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

/** Señal interna, no un código de la API: el cobro ya se envió y no se vuelve a enviar. */
type AlreadySent = { code: 'ALREADY_SENT'; tx?: Transaction };

const alreadySent = (tx?: Transaction): AlreadySent => ({ code: 'ALREADY_SENT', tx });

/** Lo que solo entrega la reserva: sin esto no se puede cobrar. */
type Reserved = { sent: Transaction; method: ChargeRequest['method'] };

export const payTransaction = async (
  deps: CheckoutDeps,
  id: string,
  idempotencyKey: string,
  input: PayInput,
): Promise<Result<Transaction, AppError>> => {
  const keyHash = sha256(idempotencyKey);

  const findPurchase = async () => {
    const tx = await deps.transactions.find(id);
    return tx ? ok(tx) : err(notFound);
  };

  const onlyUnsent = (tx: Transaction) =>
    tx.paymentStartedAt || tx.status !== 'PENDING' ? err(alreadySent(tx)) : ok(tx);

  const reserve = async (tx: Transaction): Promise<Result<Reserved, AppError | AlreadySent>> => {
    const method = strategies[input.method.type].prepare(input.method);
    // Si las llaves no cargan, falla aquí, antes de apartar nada.
    await deps.gateway.ready();

    const started = await deps.transactions.startPayment(tx, keyHash, deps.now());
    if (started === 'out-of-stock') return err(fail('OUT_OF_STOCK'));
    if (started === 'busy') return err(fail('IDEMPOTENCY_IN_PROGRESS'));
    // Otra petición ganó la reserva: la compra que se leyó ya no vale.
    if (started === 'already-started') return err(alreadySent());
    const sent = {
      ...tx,
      paymentStartedAt: deps.now().toISOString(),
      paymentKeyHash: keyHash,
    };
    return ok({ sent, method });
  };

  // Desde aquí el cobro puede existir: nada de lo que falle devuelve error.
  const send = async ({ sent, method }: Reserved): Promise<Result<Transaction, never>> => {
    try {
      const outcome = await deps.gateway.charge({
        reference: sent.id,
        amountInCents: sent.amounts.totalInCents,
        customerEmail: sent.customerEmail,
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

  const replayIfSent = async (
    error: AppError | AlreadySent,
  ): Promise<Result<Transaction, AppError>> => {
    if (error.code !== 'ALREADY_SENT') return err(error);
    const tx = error.tx ?? (await deps.transactions.find(id));
    return tx ? replay(tx, keyHash) : err(notFound);
  };

  return chain(findPurchase())
    .andThen(onlyUnsent)
    .andThen(reserve)
    .andThen(send)
    .orElse(replayIfSent)
    .done();
};
