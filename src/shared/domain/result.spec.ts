import { chain, err, ok } from './result';

describe('chain', () => {
  it('pasa el valor de un paso al siguiente', async () => {
    const result = chain(ok(2))
      .andThen((n) => Promise.resolve(ok(n * 10)))
      .andThen((n) => ok(n + 1))
      .done();

    await expect(result).resolves.toEqual(ok(21));
  });

  it('salta los pasos siguientes cuando hay error', async () => {
    const next = jest.fn();

    await expect(chain(err('SIN_STOCK')).andThen(next).done()).resolves.toEqual(err('SIN_STOCK'));
    expect(next).not.toHaveBeenCalled();
  });

  it('orElse solo actúa sobre el error', async () => {
    const recover = jest.fn(() => ok('recuperado'));

    await expect(chain(err('FALLO')).orElse(recover).done()).resolves.toEqual(ok('recuperado'));
    await expect(chain(ok('bien')).orElse(recover).done()).resolves.toEqual(ok('bien'));
    expect(recover).toHaveBeenCalledTimes(1);
  });

  it('no atrapa excepciones', async () => {
    const result = chain(ok(1))
      .andThen(() => Promise.reject(new Error('SSM')))
      .done();

    await expect(result).rejects.toThrow('SSM');
  });
});
