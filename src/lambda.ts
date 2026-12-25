import serverlessExpress from '@codegenie/serverless-express';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import { configureApp } from './app';
import { AppModule } from './app.module';
import { reconcilePending } from './checkout/application/check-transaction';
import { checkoutDeps } from './checkout/infrastructure/checkout-deps';

type Handler = (
  event: APIGatewayProxyEventV2,
  context: Context,
) => Promise<APIGatewayProxyStructuredResultV2>;

const createServer = async (): Promise<Handler> => {
  // El adaptador se pasa explícito: si Nest lo cargara por nombre, el empaquetado no lo incluiría.
  const app = await NestFactory.create(AppModule, new ExpressAdapter(), {
    logger: ['error', 'warn'],
  });
  configureApp(app);
  await app.init();
  return serverlessExpress({ app: app.getHttpAdapter().getInstance() }) as unknown as Handler;
};

let server: Promise<Handler> | undefined;

/** La aplicación se crea una vez por instancia de Lambda y se reutiliza en las siguientes invocaciones. */
export const handler: Handler = async (event, context) => {
  // La tarea de cada minuto (EventBridge) no es una petición HTTP.
  if ((event as { source?: string }).source === 'aws.events') {
    const checked = await reconcilePending(checkoutDeps(process.env));
    console.log(`RECONCILE ${checked}`);
    return { statusCode: 200 };
  }
  server ??= createServer();
  return (await server)(event, context);
};
