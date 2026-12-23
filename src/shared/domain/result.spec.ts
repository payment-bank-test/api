import { andThen, err, ok } from './result';

describe('Result', () => {
  it('ejecuta el siguiente paso cuando hay éxito', async () => {
    await expect(andThen(ok(2), (n) => ok(n * 10))).resolves.toEqual(ok(20));
  });

  it('salta los pasos siguientes cuando hay error', async () => {
    const next = jest.fn();
    await expect(andThen(Promise.resolve(err('SIN_STOCK')), next)).resolves.toEqual(
      err('SIN_STOCK'),
    );
    expect(next).not.toHaveBeenCalled();
  });
});
