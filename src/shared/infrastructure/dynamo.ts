import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export const createDocumentClient = (endpoint?: string) =>
  DynamoDBDocumentClient.from(
    new DynamoDBClient(
      // DynamoDB Local exige credenciales, pero no las comprueba.
      endpoint
        ? { endpoint, region: 'local', credentials: { accessKeyId: 'x', secretAccessKey: 'x' } }
        : {},
    ),
  );
