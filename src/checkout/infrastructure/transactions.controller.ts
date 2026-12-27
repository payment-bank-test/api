import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import type { z } from 'zod';
import { envelope } from '../../shared/infrastructure/envelope';
import { Problem } from '../../shared/infrastructure/problem.filter';
import type { AppError } from '../../shared/domain/errors';
import type { Result } from '../../shared/domain/result';
import { createTransaction } from '../application/create-transaction';
import type { CheckoutDeps } from '../application/dependencies';
import { payTransaction } from '../application/pay-transaction';
import { getTransaction } from '../application/queries';
import { matchesToken } from '../domain/access-token';
import type { Transaction } from '../domain/transaction';
import { IDEMPOTENCY_KEY, paymentInput, transactionInput } from './schemas';

export const CHECKOUT = Symbol('CHECKOUT');

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const present = (tx: Transaction) => ({
  id: tx.id,
  number: tx.number,
  status: tx.status,
  status_message: tx.statusMessage ?? null,
  product_id: tx.productId,
  customer_id: tx.customerId,
  delivery_id: tx.deliveryId,
  amounts: {
    product_in_cents: tx.amounts.productInCents,
    base_fee_in_cents: tx.amounts.baseFeeInCents,
    delivery_fee_in_cents: tx.amounts.deliveryFeeInCents,
    total_in_cents: tx.amounts.totalInCents,
  },
  currency: 'COP',
  payment_submitted: Boolean(tx.paymentStartedAt),
  created_at: tx.createdAt,
  updated_at: tx.updatedAt,
});

const parse = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  throw new Problem(
    'VALIDATION_FAILED',
    parsed.error.issues.slice(0, 20).map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    })),
  );
};

const key = (value: string | undefined) => {
  if (!value || !IDEMPOTENCY_KEY.test(value)) throw new Problem('INVALID_REQUEST');
  return value.toLowerCase();
};

/** Forma de la petición: id válido y alguna clave. De quién es se decide en la aplicación. */
export const presented = (id: string, token: string | undefined) => {
  if (!UUID.test(id)) throw new Problem('INVALID_REQUEST');
  if (!token) throw new Problem('UNAUTHORIZED');
  return token;
};

export const unwrap = <T>(result: Result<T, AppError>) => {
  if (!result.ok) throw new Problem(result.error.code);
  return result.value;
};

@Controller('transactions')
export class TransactionsController {
  constructor(@Inject(CHECKOUT) private readonly deps: CheckoutDeps) {}

  @Post()
  async create(@Headers('idempotency-key') header: string | undefined, @Body() body: unknown) {
    const idempotencyKey = key(header);
    const input = parse(transactionInput, body);
    const created = unwrap(
      await createTransaction(this.deps, idempotencyKey, {
        productId: input.product_id,
        customer: {
          fullName: input.customer.full_name,
          email: input.customer.email,
          phone: input.customer.phone,
        },
        delivery: {
          addressLine: input.delivery.address_line,
          city: input.delivery.city,
          region: input.delivery.region,
          notes: input.delivery.notes,
        },
      }),
    );
    return envelope({
      transaction: present(created.transaction),
      access_token: created.accessToken,
    });
  }

  @Post(':id/payment')
  @HttpCode(202)
  async pay(
    @Param('id') id: string,
    @Headers('x-transaction-token') token: string | undefined,
    @Headers('idempotency-key') header: string | undefined,
    @Body() body: unknown,
  ) {
    await this.authorize(id, token);
    const idempotencyKey = key(header);
    const input = parse(paymentInput, body);
    const { type, card_token, installments } = input.payment_method;
    return envelope(
      present(
        unwrap(
          await payTransaction(this.deps, id, idempotencyKey, {
            method: { type, cardToken: card_token, installments },
            acceptanceToken: input.acceptance_token,
            personalDataToken: input.personal_data_token,
          }),
        ),
      ),
    );
  }

  @Get(':id')
  async one(@Param('id') id: string, @Headers('x-transaction-token') token: string | undefined) {
    const credential = presented(id, token);
    return envelope(present(unwrap(await getTransaction(this.deps, id, credential))));
  }

  /** La clave se comprueba antes de leer nada; con una ajena, la compra «no existe». */
  private async authorize(id: string, token: string | undefined) {
    const credential = presented(id, token);
    if (!matchesToken(await this.deps.tokenSecret(), id, credential)) {
      throw new Problem('NOT_FOUND');
    }
  }
}
