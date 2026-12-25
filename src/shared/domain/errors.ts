/** Fallos esperados de un caso de uso. Los códigos son los del catálogo del contrato. */
export type AppError = {
  code:
    | 'NOT_FOUND'
    | 'OUT_OF_STOCK'
    | 'PAYMENT_ALREADY_STARTED'
    | 'IDEMPOTENCY_KEY_REUSED'
    | 'IDEMPOTENCY_IN_PROGRESS';
};

export const fail = (code: AppError['code']): AppError => ({ code });
export const notFound = fail('NOT_FOUND');
