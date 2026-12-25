import {
  CreateTableCommand,
  type CreateTableCommandInput,
  type DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import { PENDING_INDEX, type CheckoutTables } from './dynamo-transaction.repository';

const simple = (name: string, key: string): CreateTableCommandInput => ({
  TableName: name,
  AttributeDefinitions: [{ AttributeName: key, AttributeType: 'S' }],
  KeySchema: [{ AttributeName: key, KeyType: 'HASH' }],
  BillingMode: 'PAY_PER_REQUEST',
});

/** Las tablas de la compra en DynamoDB Local. En AWS las crea Terraform (repo `infra`). */
export const ensureCheckoutTables = async (
  db: Pick<DynamoDBClient, 'send'>,
  tables: Omit<CheckoutTables, 'products'>,
) => {
  const transactions: CreateTableCommandInput = {
    ...simple(tables.transactions, 'id'),
    AttributeDefinitions: ['id', 'pending', 'next_check_at'].map((name) => ({
      AttributeName: name,
      AttributeType: 'S' as const,
    })),
    // Índice disperso: solo contiene lo que tiene `pending`.
    GlobalSecondaryIndexes: [
      {
        IndexName: PENDING_INDEX,
        KeySchema: [
          { AttributeName: 'pending', KeyType: 'HASH' },
          { AttributeName: 'next_check_at', KeyType: 'RANGE' },
        ],
        Projection: { ProjectionType: 'ALL' },
      },
    ],
  };
  for (const input of [
    transactions,
    simple(tables.customers, 'id'),
    simple(tables.deliveries, 'id'),
    simple(tables.idempotency, 'key_hash'),
  ]) {
    try {
      await db.send(new CreateTableCommand(input));
    } catch (error) {
      if ((error as Error).name !== 'ResourceInUseException') throw error;
    }
  }
};
