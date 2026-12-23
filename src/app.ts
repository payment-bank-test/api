import { INestApplication } from '@nestjs/common';

/** Configuración común al servidor local, las pruebas y Lambda. */
export const configureApp = (app: INestApplication) => app.setGlobalPrefix('v1');
