import type { PaymentMethod } from '../domain/transaction';

/** Cómo se prepara el cobro con cada método (ADR-0008). Declarar un método sin estrategia no compila. */
export type PaymentMethodStrategy<M extends PaymentMethod = PaymentMethod> = {
  prepare: (method: M) => PaymentMethod;
};

export const strategies: { [T in PaymentMethod['type']]: PaymentMethodStrategy } = {
  // La tarjeta llega ya como token: solo se toman los campos que el cobro necesita.
  CARD: { prepare: ({ type, cardToken, installments }) => ({ type, cardToken, installments }) },
};
