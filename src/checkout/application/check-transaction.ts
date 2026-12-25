import { decide, type Transaction } from '../domain/transaction';
import type { CheckoutDeps } from './dependencies';

const MIN_INTERVAL_MS = 3_000;
const STUCK_AFTER_MS = 60 * 60_000;

/** Concilia una compra pendiente con la pasarela. Devuelve cómo quedó. */
export const checkTransaction = async (
  deps: CheckoutDeps,
  tx: Transaction,
): Promise<Transaction> => {
  const now = deps.now();
  if (tx.status !== 'PENDING' || !tx.paymentStartedAt) return tx;
  if (!(await deps.transactions.claimCheck(tx.id, now, MIN_INTERVAL_MS))) return tx;

  try {
    const decision = decide(tx, await deps.gateway.findByReference(tx.id), now);
    if (decision.type === 'settle') {
      await deps.transactions.settle(tx, decision, now);
      return (await deps.transactions.find(tx.id)) ?? tx;
    }
    if (decision.type === 'mismatch') deps.alert('AMOUNT_MISMATCH', tx.id);
  } catch (error) {
    deps.alert('CHECK_FAILED', tx.id, (error as Error).message);
  }
  if (now.getTime() - Date.parse(tx.paymentStartedAt) >= STUCK_AFTER_MS) {
    deps.alert('STUCK_TRANSACTION', tx.id);
  }
  return tx;
};

/** Revisión de las 24 h: un cobro que apareció después de dar la compra por perdida. */
const recheck = async (deps: CheckoutDeps, tx: Transaction) => {
  try {
    const charges = await deps.gateway.findByReference(tx.id);
    if (charges.some((charge) => charge.status === 'APPROVED')) deps.alert('LATE_CHARGE', tx.id);
    await deps.transactions.closeRecheck(tx.id);
  } catch (error) {
    deps.alert('CHECK_FAILED', tx.id, (error as Error).message);
  }
};

const BATCH = 10;
const PARALLEL = 5;

/** Lo que hace la tarea de cada minuto. */
export const reconcilePending = async (deps: CheckoutDeps) => {
  const due = await deps.transactions.dueChecks(deps.now(), BATCH);
  for (let start = 0; start < due.length; start += PARALLEL) {
    await Promise.all(
      due.slice(start, start + PARALLEL).map(async ({ id }) => {
        // El índice puede ir atrasado: se relee antes de actuar.
        const tx = await deps.transactions.find(id);
        if (!tx) return;
        if (tx.status === 'PENDING') await checkTransaction(deps, tx);
        else await recheck(deps, tx);
      }),
    );
  }
  return due.length;
};
