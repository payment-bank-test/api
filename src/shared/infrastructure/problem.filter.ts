import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';

const PROBLEMS = {
  INVALID_REQUEST: { status: 400, title: 'Petición inválida', retryable: false },
  NOT_FOUND: { status: 404, title: 'No encontrado', retryable: false },
  PAYLOAD_TOO_LARGE: { status: 413, title: 'Cuerpo demasiado grande', retryable: false },
  INTERNAL_ERROR: { status: 500, title: 'Error inesperado', retryable: false },
} as const;

export type ProblemCode = keyof typeof PROBLEMS;

/** Error conocido que la capa HTTP traduce a `application/problem+json`. */
export class Problem extends Error {
  constructor(readonly code: ProblemCode) {
    super(code);
  }
}

const codeOf = (error: unknown): ProblemCode => {
  if (error instanceof Problem) return error.code;
  // Errores de Nest y del lector del cuerpo: solo interesa su estado.
  const status =
    error instanceof HttpException
      ? error.getStatus()
      : (error as { status?: number } | null)?.status;
  const known = Object.entries(PROBLEMS).find(([, problem]) => problem.status === status);
  return (known?.[0] as ProblemCode | undefined) ?? 'INTERNAL_ERROR';
};

/** Única salida de errores: nunca expone el mensaje interno. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const code = codeOf(error);
    const { status, title, retryable } = PROBLEMS[code];
    const requestId = `req_${randomUUID()}`;
    if (status === 500) {
      this.logger.error(`${requestId} ${error instanceof Error ? error.stack : String(error)}`);
    }
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .type('application/problem+json')
      .json({
        type: `urn:problem:${code.toLowerCase().replaceAll('_', '-')}`,
        title,
        status,
        code,
        retryable,
        request_id: requestId,
      });
  }
}
