import { createHash } from 'node:crypto';
import {
  PaymentGateway,
  type ChargeOutcome,
  type ChargeRequest,
} from '../application/payment-gateway';
import type { GatewayCharge, PaymentMethod, TransactionStatus } from '../domain/transaction';
import type { PaymentSecrets } from './secrets';

const STATUSES = new Set(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED']);
export const CHARGE_TIMEOUT_MS = 8_000;
export const SEARCH_TIMEOUT_MS = 3_000;

/** Traducción de cada método al formato del proveedor. */
const wireMethod = (
  method: PaymentMethod,
): { type: string; token: string; installments: number } => {
  switch (method.type) {
    case 'CARD':
      return { type: 'CARD', token: method.cardToken, installments: method.installments };
  }
};

const toCharge = (data: Record<string, unknown>): GatewayCharge => ({
  id: String(data.id),
  status: STATUSES.has(String(data.status)) ? (data.status as TransactionStatus) : 'UNKNOWN',
  reference: String(data.reference),
  amountInCents: Number(data.amount_in_cents),
  currency: String(data.currency),
  statusMessage: typeof data.status_message === 'string' ? data.status_message : undefined,
});

export class HttpPaymentGateway extends PaymentGateway {
  constructor(
    private readonly secrets: () => Promise<PaymentSecrets>,
    private readonly http: typeof fetch = fetch,
  ) {
    super();
  }

  async ready() {
    await this.secrets();
  }

  /** Un solo envío, sin reintentos: la pasarela no evita cobros repetidos (ADR-0003). */
  async charge(request: ChargeRequest): Promise<ChargeOutcome> {
    const { apiUrl, publicKey, integritySecret } = await this.secrets();
    const { reference, amountInCents } = request;
    try {
      const response = await this.http(`${apiUrl}/transactions`, {
        method: 'POST',
        // Un 307 reenviaría el cobro.
        redirect: 'error',
        headers: { authorization: `Bearer ${publicKey}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(CHARGE_TIMEOUT_MS),
        body: JSON.stringify({
          amount_in_cents: amountInCents,
          currency: 'COP',
          customer_email: request.customerEmail,
          reference,
          signature: createHash('sha256')
            .update(`${reference}${amountInCents}COP${integritySecret}`)
            .digest('hex'),
          acceptance_token: request.acceptanceToken,
          accept_personal_auth: request.personalDataToken,
          payment_method: wireMethod(request.method),
        }),
      });
      const body = (await response.json()) as {
        data?: Record<string, unknown>;
        error?: { type?: string };
      };
      if (response.ok && body.data) return { kind: 'created', charge: toCharge(body.data) };
      const definitive =
        response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status);
      // Solo el tipo de error: el detalle puede repetir datos del comprador.
      return definitive
        ? {
            kind: 'rejected',
            reason: `La pasarela rechazó el cobro (${body.error?.type ?? response.status})`,
          }
        : { kind: 'unknown' };
    } catch {
      return { kind: 'unknown' };
    }
  }

  async findByReference(reference: string) {
    const { apiUrl, privateKey } = await this.secrets();
    const response = await this.http(
      `${apiUrl}/transactions?reference=${encodeURIComponent(reference)}`,
      {
        headers: { authorization: `Bearer ${privateKey}` },
        redirect: 'error',
        signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
      },
    );
    const body = (await response.json()) as { data?: unknown };
    if (!response.ok || !Array.isArray(body.data)) {
      throw new Error(`Búsqueda por referencia: ${response.status}`);
    }
    return (body.data as Record<string, unknown>[]).map(toCharge);
  }
}
