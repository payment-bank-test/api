import { CreateTableCommand, type DynamoDBClient } from '@aws-sdk/client-dynamodb';

/** Crea la tabla en DynamoDB Local. En AWS la crea Terraform (repo `infra`). */
export const ensureProductsTable = async (db: Pick<DynamoDBClient, 'send'>, table: string) => {
  try {
    await db.send(
      new CreateTableCommand({
        TableName: table,
        AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
        KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
        BillingMode: 'PAY_PER_REQUEST',
      }),
    );
  } catch (error) {
    if ((error as Error).name !== 'ResourceInUseException') throw error;
  }
};
