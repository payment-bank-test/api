import { randomUUID } from 'node:crypto';
import {
  checkTransaction,
  reconcilePending,
} from '../../src/checkout/application/check-transaction';
import { createTransaction } from '../../src/checkout/application/create-transaction';
import { payTransaction } from '../../src/checkout/application/pay-transaction';
import { card, purchaseInput, world } from '../support/checkout';

type World = Awaited<ReturnType<typeof world>>;
let w: World;
beforeAll(async () => {
  w = await world('payment');
});
beforeEach(async () => {
  w.gateway.sent = [];
  w.gateway.searches = 0;
  w.gateway.answer = 'APPROVED';
  w.gateway.found = [];
  w.alerts.length = 0;
  // Cada caso empieza sin nada pendiente de los anteriores.
  w.forward(48 * 3600_000);
  w.gateway.found = [];
  await reconcilePending(w.deps);
  w.gateway.searches = 0;
  w.alerts.length = 0;
});

const create = async (units = 1) => {
  const productId = await w.product(units);
  const result = await createTransaction(w.deps, randomUUID(), purchaseInput(productId));
  if (!result.ok) throw new Error(result.error.code);
  return { productId, tx: result.value.transaction };
};
const pay = (id: string, key = randomUUID()) => payTransaction(w.deps, id, key, card);
const current = async (id: string) => (await w.deps.transactions.find(id))!;

describe('crear', () => {
  it('guarda compra, cliente, entrega y clave sin apartar stock', async () => {
    const { productId, tx } = await create(2);

    expect(tx.status).toBe('PENDING');
    expect(tx.amounts.totalInCents).toBe(5_300_000);
    expect(await w.stock(productId)).toEqual([2, 0, 0]);
    expect(await w.item('customers', { id: tx.customerId })).toMatchObject({
      full_name: 'Ana Rojas',
    });
    expect(await w.item('deliveries', { id: tx.deliveryId })).toMatchObject({
      status: 'AWAITING_PAYMENT',
      transaction_id: tx.id,
    });
  });

  it('repetir la clave devuelve la misma compra, también a la vez', async () => {
    const productId = await w.product(3);
    const key = randomUUID();
    const both = await Promise.all(
      [1, 2, 3].map(() => createTransaction(w.deps, key, purchaseInput(productId))),
    );
    const again = await createTransaction(w.deps, key, purchaseInput(productId));

    const ids = [...both, again].flatMap((r) => (r.ok ? [r.value.transaction.id] : []));
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(1);
    expect(again.ok).toBe(true);
  });

  it('la misma clave con otro cuerpo se rechaza, y caducada se puede reutilizar', async () => {
    const [first, second] = [await w.product(1), await w.product(1)];
    const key = randomUUID();
    await createTransaction(w.deps, key, purchaseInput(first));

    expect(await createTransaction(w.deps, key, purchaseInput(second))).toMatchObject({
      error: { code: 'IDEMPOTENCY_KEY_REUSED' },
    });
    w.forward(25 * 3600_000);
    expect((await createTransaction(w.deps, key, purchaseInput(second))).ok).toBe(true);
  });

  it('sin producto o sin unidades no crea nada', async () => {
    expect(
      await createTransaction(w.deps, randomUUID(), purchaseInput(randomUUID())),
    ).toMatchObject({ error: { code: 'NOT_FOUND' } });
    const empty = await w.product(0);
    expect(await createTransaction(w.deps, randomUUID(), purchaseInput(empty))).toMatchObject({
      error: { code: 'OUT_OF_STOCK' },
    });
  });
});

describe('pagar', () => {
  it('aprobado: consume la unidad y asigna la entrega', async () => {
    const { productId, tx } = await create(2);

    expect(await pay(tx.id)).toMatchObject({ value: { status: 'APPROVED' } });
    expect(await w.stock(productId)).toEqual([1, 0, 1]);
    expect(await w.item('deliveries', { id: tx.deliveryId })).toMatchObject({
      status: 'ASSIGNED',
      product_id: productId,
    });
  });

  it('rechazado: libera la unidad y cancela la entrega', async () => {
    const { productId, tx } = await create();
    w.gateway.answer = 'DECLINED';

    expect(await pay(tx.id)).toMatchObject({ value: { status: 'DECLINED' } });
    expect(await w.stock(productId)).toEqual([1, 0, 0]);
    expect(await w.item('deliveries', { id: tx.deliveryId })).toMatchObject({
      status: 'CANCELLED',
    });
  });

  it('diez pagos a la vez de una compra llaman una sola vez a la pasarela', async () => {
    const { productId, tx } = await create(5);
    const key = randomUUID();
    await Promise.all(Array.from({ length: 10 }, (_, i) => pay(tx.id, i % 2 ? key : randomUUID())));

    expect(w.gateway.sent).toHaveLength(1);
    expect(await w.stock(productId)).toEqual([4, 0, 1]);
  });

  it('diez compradores de la última unidad: una sola venta', async () => {
    const productId = await w.product(1);
    const buyers = [];
    for (let i = 0; i < 10; i++) {
      const created = await createTransaction(w.deps, randomUUID(), purchaseInput(productId));
      if (created.ok) buyers.push(created.value.transaction.id);
    }
    const results = await Promise.all(buyers.map((id) => pay(id)));

    expect(w.gateway.sent).toHaveLength(1);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await w.stock(productId)).toEqual([0, 0, 1]);
  });

  it('repetir con la misma clave devuelve el estado; con otra, no cobra', async () => {
    const { tx } = await create();
    const key = randomUUID();
    await pay(tx.id, key);

    expect(await pay(tx.id, key)).toMatchObject({ value: { status: 'APPROVED' } });
    expect(await pay(tx.id)).toMatchObject({ error: { code: 'PAYMENT_ALREADY_STARTED' } });
    expect(w.gateway.sent).toHaveLength(1);
  });

  it('cerrar dos veces no mueve el stock', async () => {
    const { productId, tx } = await create(2);
    await pay(tx.id);
    const paid = await current(tx.id);

    await expect(
      w.deps.transactions.settle(paid, { status: 'DECLINED' }, w.clock.now),
    ).resolves.toBe('already-final');
    expect(await w.stock(productId)).toEqual([1, 0, 1]);
  });

  it('si no se pueden cargar las llaves, no aparta nada', async () => {
    const { productId, tx } = await create();
    const spy = jest.spyOn(w.gateway, 'ready').mockRejectedValueOnce(new Error('SSM'));

    await expect(pay(tx.id)).rejects.toThrow('SSM');
    expect(await w.stock(productId)).toEqual([1, 0, 0]);
    spy.mockRestore();
  });

  it('una compra que no existe no cobra', async () => {
    expect(await pay(randomUUID())).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});

describe('cuando no se sabe qué pasó', () => {
  it('queda pendiente, reservada, y la conciliación la cierra sin reenviar', async () => {
    const { productId, tx } = await create();
    w.gateway.answer = 'unknown';
    expect(await pay(tx.id)).toMatchObject({ value: { status: 'PENDING' } });
    expect(await w.stock(productId)).toEqual([0, 1, 0]);

    w.gateway.found = [w.gateway.charged(w.gateway.sent[0]!, 'APPROVED')];
    w.forward(60_000);
    await reconcilePending(w.deps);

    expect((await current(tx.id)).status).toBe('APPROVED');
    expect(await w.stock(productId)).toEqual([0, 0, 1]);
    expect(w.gateway.sent).toHaveLength(1);
  });

  it('no pregunta a la pasarela más de una vez cada 3 segundos', async () => {
    const { tx } = await create();
    w.gateway.answer = 'PENDING';
    await pay(tx.id);

    await checkTransaction(w.deps, await current(tx.id));
    await checkTransaction(w.deps, await current(tx.id));
    expect(w.gateway.searches).toBe(1);
    w.forward(3_000);
    await checkTransaction(w.deps, await current(tx.id));
    expect(w.gateway.searches).toBe(2);
  });

  it('sin rastro libera a los 15 minutos y vuelve a mirar a las 24 h', async () => {
    const { productId, tx } = await create();
    w.gateway.answer = 'unknown';
    await pay(tx.id);

    w.forward(16 * 60_000);
    await reconcilePending(w.deps);
    expect((await current(tx.id)).status).toBe('ERROR');
    expect(await w.stock(productId)).toEqual([1, 0, 0]);

    w.gateway.found = [w.gateway.charged(w.gateway.sent[0]!, 'APPROVED')];
    w.forward(24 * 3600_000);
    await reconcilePending(w.deps);
    expect(w.alerts).toContain('LATE_CHARGE');
    await expect(reconcilePending(w.deps)).resolves.toBe(0);
  });

  it('un envío rechazado libera la unidad en la misma petición', async () => {
    const { productId, tx } = await create();
    w.gateway.answer = 'rejected';
    const { ok, ...result } = await pay(tx.id);

    expect(ok).toBe(true);
    expect((result as { value: unknown }).value).toMatchObject({
      status: 'ERROR',
      statusMessage: 'Token inválido',
    });
    expect(await w.stock(productId)).toEqual([1, 0, 0]);
    w.forward(25 * 3600_000);
    await expect(reconcilePending(w.deps)).resolves.toBe(0);
  });

  it('un cobro aún sin resolver a las 24 h avisa y se sigue mirando', async () => {
    const { tx } = await create();
    w.gateway.answer = 'unknown';
    await pay(tx.id);
    w.forward(16 * 60_000);
    await reconcilePending(w.deps);

    w.gateway.found = [w.gateway.charged(w.gateway.sent[0]!, 'PENDING')];
    w.forward(24 * 3600_000);
    await reconcilePending(w.deps);
    expect(w.alerts).toContain('LATE_CHARGE');
    w.forward(3600_000);
    await expect(reconcilePending(w.deps)).resolves.toBe(1);
  });

  it('una compra estropeada no detiene la conciliación de las demás', async () => {
    const [broken, healthy] = [await create(), await create()];
    w.gateway.answer = 'unknown';
    await pay(broken.tx.id);
    await pay(healthy.tx.id);
    const find = w.deps.transactions.find.bind(w.deps.transactions);
    const spy = jest.spyOn(w.deps.transactions, 'find').mockImplementation((id) => {
      return id === broken.tx.id ? Promise.reject(new Error('rota')) : find(id);
    });

    w.forward(16 * 60_000);
    await reconcilePending(w.deps);

    expect((await find(healthy.tx.id))?.status).toBe('ERROR');
    expect(w.alerts).toContain('CHECK_FAILED');
    spy.mockRestore();
  });

  it('con la búsqueda caída no libera, y pasada una hora avisa', async () => {
    const { productId, tx } = await create();
    w.gateway.answer = 'unknown';
    await pay(tx.id);
    w.gateway.found = new Error('401');

    w.forward(61 * 60_000);
    await reconcilePending(w.deps);

    expect((await current(tx.id)).status).toBe('PENDING');
    expect(await w.stock(productId)).toEqual([0, 1, 0]);
    expect(w.alerts).toEqual(expect.arrayContaining(['CHECK_FAILED', 'STUCK_TRANSACTION']));
  });

  it('un importe distinto no se aplica', async () => {
    const { tx } = await create();
    w.gateway.answer = 'unknown';
    await pay(tx.id);
    w.gateway.found = [{ ...w.gateway.charged(w.gateway.sent[0]!, 'APPROVED'), amountInCents: 1 }];

    await checkTransaction(w.deps, await current(tx.id));
    expect((await current(tx.id)).status).toBe('PENDING');
    expect(w.alerts).toContain('AMOUNT_MISMATCH');
  });
});

describe('respuestas que no deben cambiar', () => {
  it.each([
    ['la misma clave', true, { ok: true, value: { status: 'APPROVED' } }],
    ['otra clave', false, { ok: false, error: { code: 'PAYMENT_ALREADY_STARTED' } }],
  ])('quien pierde la carrera con %s no cobra', async (_, same, expected) => {
    const { tx } = await create();
    const key = randomUUID();
    await pay(tx.id, key);
    // Lectura vieja: la compra aún parecía sin enviar.
    const spy = jest.spyOn(w.deps.transactions, 'find').mockResolvedValueOnce(tx);

    await expect(pay(tx.id, same ? key : randomUUID())).resolves.toMatchObject(expected);
    expect(w.gateway.sent).toHaveLength(1);
    spy.mockRestore();
  });

  it('si la reserva choca con otra escritura, pide reintentar y no cobra', async () => {
    const { tx } = await create();
    const spy = jest.spyOn(w.deps.transactions, 'startPayment').mockResolvedValueOnce('busy');

    await expect(pay(tx.id)).resolves.toMatchObject({
      error: { code: 'IDEMPOTENCY_IN_PROGRESS' },
    });
    expect(w.gateway.sent).toHaveLength(0);
    spy.mockRestore();
  });

  it('repetir un pago con las llaves caídas devuelve el estado', async () => {
    const { tx } = await create();
    const key = randomUUID();
    await pay(tx.id, key);
    const spy = jest.spyOn(w.gateway, 'ready').mockRejectedValue(new Error('SSM'));

    await expect(pay(tx.id, key)).resolves.toMatchObject({ value: { status: 'APPROVED' } });
    spy.mockRestore();
  });

  it('si otra petición guardó la clave sin dejarse leer, pide reintentar', async () => {
    const productId = await w.product(1);
    const spy = jest.spyOn(w.deps.transactions, 'create').mockResolvedValueOnce('key-taken');

    await expect(
      createTransaction(w.deps, randomUUID(), purchaseInput(productId)),
    ).resolves.toMatchObject({ error: { code: 'IDEMPOTENCY_IN_PROGRESS' } });
    spy.mockRestore();
  });
});
