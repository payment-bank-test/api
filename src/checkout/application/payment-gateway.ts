import type { GatewayCharge, PaymentMethod } from '../domain/transaction';

export type ChargeRequest = {
  reference: string;
  amountInCents: number;
  customerEmail: string;
  method: PaymentMethod;
  acceptanceToken: string;
  personalDataToken: string;
};

export type ChargeOutcome =
  | { kind: 'created'; charge: GatewayCharge }
  /** La pasarela lo rechazó de forma definitiva. */
  | { kind: 'rejected'; reason: string }
  /** No se sabe si cobró: se concilia, nunca se reenvía. */
  | { kind: 'unknown' };

export abstract class PaymentGateway {
  /** Carga las llaves. Se llama antes de apartar nada. */
  abstract ready(): Promise<void>;
  abstract charge(request: ChargeRequest): Promise<ChargeOutcome>;
  /** Lanza si la búsqueda falla: «no hay» y «no sé» no son lo mismo. */
  abstract findByReference(reference: string): Promise<GatewayCharge[]>;
}
