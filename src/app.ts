import { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ProblemFilter } from './shared/infrastructure/problem.filter';

/** Configuración común al servidor local, las pruebas y Lambda. */
export const configureApp = (app: INestApplication) => {
  app.use(helmet());
  app.use((_request: Request, response: Response, next: NextFunction) => {
    // Permite comprobar qué commit está desplegado. El empaquetado fija el valor.
    response.setHeader('X-App-Version', process.env.GIT_SHA ?? 'local');
    next();
  });
  app.setGlobalPrefix('v1');
  app.useGlobalFilters(new ProblemFilter());
};
