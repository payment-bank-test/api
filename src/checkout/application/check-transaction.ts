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
    deps.alert('CHECK_FAILED', tx.id, (error as Error).name);
  }
  if (now.getTime() - Date.parse(tx.paymentStartedAt) >= STUCK_AFTER_MS) {
    deps.alert('STUCK_TRANSACTION', tx.id);
  }
  return tx;
};

const HOUR_MS = 3600_000;
const later = (now: Date, ms: number) => new Date(now.getTime() + ms);

/**
 * Revisión de las 24 h: un cobro que apareció después de dar la compra por perdida. Solo se deja de
 * mirar cuando no hay cobro o todos son finales.
 */
const recheck = async (deps: CheckoutDeps, tx: Transaction) => {
  const charges = await deps.gateway.findByReference(tx.id);
  const open = charges.some(({ status }) => status === 'PENDING' || status === 'UNKNOWN');
  if (open || charges.some(({ status }) => status === 'APPROVED')) {
    deps.alert('LATE_CHARGE', tx.id);
  }
  if (open) await deps.transactions.postpone(tx.id, later(deps.now(), HOUR_MS));
  else await deps.transactions.closeRecheck(tx.id);
};

const BATCH = 10;
const PARALLEL = 5;
const RETRY_MS = 60_000;

/** Lo que hace la tarea de cada minuto. El fallo de una compra no detiene las demás. */
export const reconcilePending = async (deps: CheckoutDeps) => {
  const due = await deps.transactions.dueChecks(deps.now(), BATCH);
  const one = async (id: string) => {
    try {
      // Primero se pasa al final de la cola: una que falle siempre no puede tapar a las otras.
      await deps.transactions.postpone(id, later(deps.now(), RETRY_MS));
      // El índice puede ir atrasado: se relee antes de actuar.
      const tx = await deps.transactions.find(id);
      if (!tx) return;
      if (tx.status === 'PENDING') await checkTransaction(deps, tx);
      else await recheck(deps, tx);
    } catch (error) {
      deps.alert('CHECK_FAILED', id, (error as Error).name);
    }
  };
  for (let start = 0; start < due.length; start += PARALLEL) {
    await Promise.all(due.slice(start, start + PARALLEL).map(one));
  }
  return due.length;
};
