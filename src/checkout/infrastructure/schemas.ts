import { z } from 'zod';

z.config(z.locales.es());

const text = (min: number, max: number) => z.string().min(min).max(max);

/** Las mismas reglas que el contrato; la prueba de contrato comprueba las respuestas. */
export const transactionInput = z.strictObject({
  product_id: z.guid(),
  customer: z.strictObject({
    full_name: text(3, 80),
    email: z.email().max(120),
    phone: z.string().regex(/^3[0-9]{9}$/, 'Debe ser un celular de 10 dígitos'),
  }),
  delivery: z.strictObject({
    address_line: text(5, 120),
    city: text(2, 60),
    region: text(2, 60),
    notes: z.string().max(200).optional(),
  }),
});

export const paymentInput = z.strictObject({
  payment_method: z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('CARD'),
      card_token: text(10, 200),
      installments: z.int().min(1).max(36),
    }),
  ]),
  acceptance_token: text(1, 2000),
  personal_data_token: text(1, 2000),
});

export const IDEMPOTENCY_KEY =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
