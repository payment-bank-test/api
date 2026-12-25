import type { Context } from 'aws-lambda';
import { handler } from '../src/lambda';
import { world } from './support/checkout';
import { healthEvent } from './support/health-event';

describe('handler de Lambda', () => {
  const call = () => handler(healthEvent, {} as Context);

  it('responde la sonda con cabeceras de seguridad y la versión', async () => {
    const response = await call();

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body ?? '')).toMatchObject({ data: { status: 'ok' } });
    expect(response.headers).toMatchObject({
      'x-app-version': 'local',
      'x-content-type-options': 'nosniff',
      'strict-transport-security': expect.stringContaining('max-age='),
    });
    expect(response.headers).not.toHaveProperty('x-powered-by');
  });

  it('reutiliza la aplicación en la segunda invocación', async () => {
    await expect(call()).resolves.toMatchObject({ statusCode: 200 });
  });
});

describe('tarea de cada minuto', () => {
  it('concilia en lugar de tratar el evento como una petición', async () => {
    const w = await world('lambda-schedule');
    process.env.TRANSACTIONS_TABLE = w.tables.transactions;
    process.env.SECRETS_PREFIX = '';
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    await expect(handler({ source: 'aws.events' } as never, {} as Context)).resolves.toMatchObject({
      statusCode: 200,
    });
    expect(log).toHaveBeenCalledWith('RECONCILE 0');
    log.mockRestore();
  });
});
