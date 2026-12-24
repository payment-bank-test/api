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

  return {
    productsTable: required('PRODUCTS_TABLE'),
    // Solo en local y en pruebas: apunta a DynamoDB Local.
    dynamoEndpoint: env.DYNAMODB_ENDPOINT || undefined,
    fees: {
      baseFeeInCents: cents('BASE_FEE_IN_CENTS'),
      deliveryFeeInCents: cents('DELIVERY_FEE_IN_CENTS'),
    },
  };
};

export type Config = ReturnType<typeof loadConfig>;
