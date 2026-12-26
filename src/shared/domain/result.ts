/** Resultado de un caso de uso: el error viaja por el mismo camino que el éxito, sin excepciones (ROP). */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

type Step<T, E> = Result<T, E> | Promise<Result<T, E>>;

/**
 * Las dos vías del tren: `andThen` avanza solo por la del éxito y `orElse` solo por la del error.
 * No atrapa excepciones: un fallo inesperado sigue subiendo.
 */
export const chain = <T, E>(step: Step<T, E>) => ({
  andThen: <U, F>(next: (value: T) => Step<U, F>) =>
    chain<U, E | F>(
      Promise.resolve(step).then((result) => (result.ok ? next(result.value) : result)),
    ),
  orElse: <U, F>(recover: (error: E) => Step<U, F>) =>
    chain<T | U, F>(
      Promise.resolve(step).then((result) => (result.ok ? result : recover(result.error))),
    ),
  done: () => Promise.resolve(step),
});
