import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/app';
import { AppModule } from '../src/app.module';

const WEB = 'https://web.example.test';

describe('CORS', () => {
  let app: INestApplication;
  const server = () => request(app.getHttpServer());

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(() => app.close());

  it('da permiso a un origen de la lista y expone la versión', async () => {
    const response = await server().get('/v1/health').set('Origin', WEB).expect(200);

    expect(response.headers['access-control-allow-origin']).toBe(WEB);
    expect(response.headers['access-control-expose-headers']).toBe('X-App-Version');
    expect(response.headers).not.toHaveProperty('access-control-allow-credentials');
  });

  it('responde el preflight del pago con los métodos y cabeceras permitidos', async () => {
    const response = await server()
      .options('/v1/transactions/x/payment')
      .set('Origin', WEB)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);

    expect(response.headers['access-control-allow-methods']).toBe('GET,POST');
    expect(response.headers['access-control-allow-headers']).toBe(
      'Content-Type,Idempotency-Key,X-Transaction-Token',
    );
  });

  it.each(['https://atacante.example', 'null', `${WEB}.atacante.example`])(
    'no da permiso a %s',
    async (origin) => {
      const response = await server().get('/v1/health').set('Origin', origin).expect(200);

      expect(response.headers).not.toHaveProperty('access-control-allow-origin');
    },
  );

  it('funciona sin Origin', async () => {
    await server().get('/v1/health').expect(200);
  });

  it('también da permiso en las respuestas de error, para que la web lea el code', async () => {
    const response = await server().get('/v1/nada').set('Origin', WEB).expect(404);

    expect(response.headers['access-control-allow-origin']).toBe(WEB);
  });
});
