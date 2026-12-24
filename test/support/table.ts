import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { createDocumentClient } from '../../src/shared/infrastructure/dynamo';
import { ensureProductsTable } from '../../src/catalog/infrastructure/local-table';

export const client = () => createDocumentClient(process.env.DYNAMODB_ENDPOINT);

/** Cada archivo de prueba usa su propia tabla: Jest los ejecuta en paralelo. */
export const freshTable = async (name: string) => {
  const db = client();
  await db.send(new DeleteTableCommand({ TableName: name })).catch((error: Error) => {
    if (error.name !== 'ResourceNotFoundException') throw error;
  });
  await ensureProductsTable(db, name);
  return db;
};

export const putRaw = (name: string, item: Record<string, unknown>) =>
  client().send(new PutCommand({ TableName: name, Item: item }));
