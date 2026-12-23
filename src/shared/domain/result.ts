/** Resultado de un caso de uso: el error viaja por el mismo camino que el éxito, sin excepciones (ROP). */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** Encadena el siguiente paso solo si el anterior salió bien; si no, el error pasa sin tocarse. */
export const andThen = async <T, U, E, F>(
  result: Result<T, E> | Promise<Result<T, E>>,
  next: (value: T) => Result<U, F> | Promise<Result<U, F>>,
): Promise<Result<U, E | F>> => {
  const current = await result;
  return current.ok ? next(current.value) : current;
};
