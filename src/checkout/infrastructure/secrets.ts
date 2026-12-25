import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';

export type PaymentSecrets = {
  apiUrl: string;
  publicKey: string;
  privateKey: string;
  integritySecret: string;
  tokenSecret: string;
};

/** Nombre en SSM (bajo el prefijo) y variable de entorno para correr en local. */
const NAMES: Record<keyof PaymentSecrets, [string, string]> = {
  apiUrl: ['payment/api-url', 'PAYMENT_API_URL'],
  publicKey: ['payment/public-key', 'PAYMENT_PUBLIC_KEY'],
  privateKey: ['payment/private-key', 'PAYMENT_PRIVATE_KEY'],
  integritySecret: ['payment/integrity-secret', 'PAYMENT_INTEGRITY_SECRET'],
  tokenSecret: ['token-secret', 'TOKEN_SECRET'],
};

const CACHE_MS = 5 * 60_000;

/**
 * En AWS se leen cifrados de Parameter Store (nunca van en variables de la Lambda); en local,
 * del entorno. Se cargan al usarse y se guardan unos minutos en memoria.
 */
export const secretsLoader = (
  env: Record<string, string | undefined>,
  ssm: Pick<SSMClient, 'send'> = new SSMClient({}),
  now: () => number = Date.now,
) => {
  const prefix = env.SECRETS_PREFIX;
  let cached: { at: number; value: Promise<PaymentSecrets> } | undefined;

  const read = async () => {
    const found = new Map<string, string>();
    if (prefix) {
      const { Parameters = [] } = await ssm.send(
        new GetParametersCommand({
          Names: Object.values(NAMES).map(([name]) => `${prefix}/${name}`),
          WithDecryption: true,
        }),
      );
      for (const { Name, Value } of Parameters) if (Name && Value) found.set(Name, Value);
    }
    return Object.fromEntries(
      Object.entries(NAMES).map(([key, [name, variable]]) => {
        const value = (prefix ? found.get(`${prefix}/${name}`) : env[variable])?.trim();
        // Un salto de línea dentro de una llave acabaría en el mensaje de error de `fetch`.
        if (!value || /\s/.test(value)) {
          throw new Error(`Falta o está mal el secreto ${prefix ? name : variable}`);
        }
        return [key, value];
      }),
    ) as PaymentSecrets;
  };

  let last: PaymentSecrets | undefined;
  return () => {
    if (!cached || now() - cached.at >= CACHE_MS) {
      const value = read().then(
        (fresh) => (last = fresh),
        (error: unknown) => {
          // No se guarda el fallo; con una lectura anterior se sigue funcionando.
          cached = undefined;
          if (last) return last;
          throw error;
        },
      );
      cached = { at: now(), value };
    }
    return cached.value;
  };
};
