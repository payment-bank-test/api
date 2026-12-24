import { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { loadConfig } from './shared/infrastructure/config';
import { ProblemFilter } from './shared/infrastructure/problem.filter';

/** Configuración común al servidor local, las pruebas y Lambda. */
export const configureApp = (app: INestApplication) => {
  // La API solo devuelve JSON: no necesita cargar nada.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
    }),
  );
  // Qué páginas pueden leer las respuestas desde un navegador. No es un control de acceso.
  app.enableCors({
    origin: loadConfig(process.env).allowedOrigins,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-Transaction-Token'],
    exposedHeaders: ['X-App-Version'],
    maxAge: 600,
  });
  app.use((_request: Request, response: Response, next: NextFunction) => {
    // Permite comprobar qué commit está desplegado. El empaquetado fija el valor.
    response.setHeader('X-App-Version', process.env.GIT_SHA ?? 'local');
    next();
  });
  app.setGlobalPrefix('v1');
  app.useGlobalFilters(new ProblemFilter());
};
