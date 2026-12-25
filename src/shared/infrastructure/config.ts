/** Configuración leída del entorno. Si falta algo, la aplicación no arranca. */
export const loadConfig = (env: Record<string, string | undefined>) => {
  const required = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`Falta la variable de entorno ${name}`);
    return value;
  };
  const cents = (name: string) => {
    const value = Number(required(name));
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${name} debe ser un entero de centavos, mayor o igual que cero`);
    }
    return value;
  };

  // Solo orígenes exactos: https, o localhost para desarrollar. Nunca comodines ni rutas.
  const origins = (name: string) =>
    required(name)
      .split(',')
      .map((raw) => {
        const origin = raw.trim();
        if (!/^(https:\/\/[a-z0-9.-]+|http:\/\/localhost)(:\d+)?$/i.test(origin)) {
          throw new Error(`${name} debe ser una lista de orígenes https separados por comas`);
        }
        return origin;
      });

  return {
    productsTable: required('PRODUCTS_TABLE'),
    checkoutTables: {
      transactions: required('TRANSACTIONS_TABLE'),
      customers: required('CUSTOMERS_TABLE'),
      deliveries: required('DELIVERIES_TABLE'),
      idempotency: required('IDEMPOTENCY_TABLE'),
    },
    // Solo en local y en pruebas: apunta a DynamoDB Local.
    dynamoEndpoint: env.DYNAMODB_ENDPOINT || undefined,
    fees: {
      baseFeeInCents: cents('BASE_FEE_IN_CENTS'),
      deliveryFeeInCents: cents('DELIVERY_FEE_IN_CENTS'),
    },
    allowedOrigins: origins('ALLOWED_ORIGINS'),
  };
};

export type Config = ReturnType<typeof loadConfig>;
