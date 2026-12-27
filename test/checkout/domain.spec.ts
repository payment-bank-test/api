import { accessToken, matchesToken } from '../../src/checkout/domain/access-token';
import {
  decide,
  type GatewayCharge,
  isSameAttempt,
  isSent,
  markSent,
  newNumber,
  settlementEffects,
} from '../../src/checkout/domain/transaction';
import { aTransaction } from '../support/checkout';

const tx = aTransaction({ paymentStartedAt: '2026-12-25T10:00:00.000Z' });
const at = (minutes: number) => new Date(Date.parse(tx.paymentStartedAt!) + minutes * 60_000);
const charge = (change: Partial<GatewayCharge> = {}): GatewayCharge => ({
  id: 'g1',
  status: 'APPROVED',
  reference: tx.id,
  amountInCents: tx.amounts.totalInCents,
  currency: 'COP',
  ...change,
});

describe('decide qué hacer con lo que dice la pasarela', () => {
  it.each(['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'] as const)('cierra con %s', (status) => {
    expect(decide(tx, [charge({ status })], at(1))).toMatchObject({ type: 'settle', status });
  });

  it.each(['PENDING', 'UNKNOWN'] as const)('espera ante %s, aunque pase el tiempo', (status) => {
    expect(decide(tx, [charge({ status })], at(90))).toEqual({ type: 'wait' });
  });

  it('si hubiera varios cobros, manda el aprobado', () => {
    const charges = [charge({ status: 'DECLINED' }), charge({ id: 'g2' })];
    expect(decide(tx, charges, at(1))).toMatchObject({ status: 'APPROVED' });
  });

  it.each([{ amountInCents: 1 }, { currency: 'USD' }, { reference: 'otra' }])(
    'no aplica un cobro que no coincide (%o)',
    (change) => {
      expect(decide(tx, [charge(change)], at(1))).toEqual({ type: 'mismatch' });
    },
  );

  it('sin rastro en la pasarela espera 15 minutos antes de dar error', () => {
    expect(decide(tx, [], at(14))).toEqual({ type: 'wait' });
    expect(decide(tx, [], at(15))).toMatchObject({ status: 'ERROR', notFound: true });
  });

  it('un rechazo definitivo sin rastro no espera', () => {
    const rejected = { ...tx, rejectedReason: 'Token inválido' };
    expect(decide(rejected, [], at(0))).toMatchObject({
      status: 'ERROR',
      message: 'Token inválido',
      // Es definitivo: no vuelve a la cola a las 24 h.
      notFound: false,
    });
  });
});

describe('clave de compra y número', () => {
  it('solo vale para su compra y su secreto', () => {
    const token = accessToken('secreto', tx.id);
    expect(matchesToken('secreto', tx.id, token)).toBe(true);
    expect(matchesToken('secreto', 'otra', token)).toBe(false);
    expect(matchesToken('otro', tx.id, token)).toBe(false);
    expect(matchesToken('secreto', tx.id, 'corto')).toBe(false);
  });

  it('el número es legible y distinto cada vez', () => {
    expect(newNumber()).toMatch(/^TX-[0-9A-Z]{8}$/);
    expect(newNumber()).not.toBe(newNumber());
  });
});

describe('reglas del cobro', () => {
  const unsent = aTransaction();

  it('una compra enviada o cerrada ya no se cobra', () => {
    expect(isSent(unsent)).toBe(false);
    expect(isSent(markSent(unsent, 'h', new Date()))).toBe(true);
    expect(isSent({ ...unsent, status: 'ERROR' })).toBe(true);
  });

  it('reconoce el mismo intento por su clave', () => {
    const sent = markSent(unsent, 'h', new Date('2026-12-25T10:00:00.000Z'));
    expect(sent.paymentStartedAt).toBe('2026-12-25T10:00:00.000Z');
    expect(isSameAttempt(sent, 'h')).toBe(true);
    expect(isSameAttempt(sent, 'otra')).toBe(false);
  });

  it('solo lo aprobado vende la unidad y asigna la entrega', () => {
    expect(settlementEffects('APPROVED')).toEqual({ unit: 'sold', delivery: 'ASSIGNED' });
    for (const status of ['DECLINED', 'ERROR', 'VOIDED'] as const) {
      expect(settlementEffects(status)).toEqual({ unit: 'released', delivery: 'CANCELLED' });
    }
  });
});
