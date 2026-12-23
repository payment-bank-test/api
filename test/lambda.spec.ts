import type { Context } from 'aws-lambda';
import { handler } from '../src/lambda';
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
