import { randomUUID } from 'node:crypto';

/** Forma de toda respuesta correcta, según el contrato. */
export const envelope = <T>(data: T, requestId = `req_${randomUUID()}`) => ({
  data,
  meta: { request_id: requestId },
});
