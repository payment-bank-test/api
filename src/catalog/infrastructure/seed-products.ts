import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { Product } from '../domain/product';
import { toItem } from './product.item';

export const SEED: Product[] = [
  {
    id: '6f1c2a4e-3b7d-4c1a-9e52-0a8d5b2f7c11',
    name: 'Café de Nariño 340 g',
    description: 'Tueste medio, notas de panela y cítricos.',
    imageUrl: '/images/narino.avif',
    priceInCents: 3_800_000,
    availableUnits: 12,
    reservedUnits: 0,
  },
  {
    id: '2b9e7d10-5a44-4f8b-bc63-91d4e6a03f22',
    name: 'Café del Huila 340 g',
    description: 'Tueste medio, notas de caramelo y frutos rojos.',
    imageUrl: '/images/huila.avif',
    priceInCents: 4_200_000,
    availableUnits: 8,
    reservedUnits: 0,
  },
  {
    id: 'd4a8f3b2-7e19-4d6c-8a05-3c2e1f9b6d33',
    name: 'Café de la Sierra Nevada 340 g',
    description: 'Tueste medio oscuro, notas de cacao y nuez.',
    imageUrl: '/images/sierra-nevada.avif',
    priceInCents: 4_500_000,
    availableUnits: 2,
    reservedUnits: 0,
  },
  {
    id: 'a7c3e915-4f62-4a8b-b1d9-7e5c2a0f8b44',
    name: 'Café del Cauca 340 g',
    description: 'Tueste medio claro, notas de miel y flor de azahar.',
    imageUrl: '/images/cauca.avif',
    priceInCents: 4_000_000,
    availableUnits: 10,
    reservedUnits: 0,
  },
  {
    id: '58b0d2f6-9c14-4e73-a2f8-1b6d4c9e0a55',
    name: 'Café del Tolima 340 g',
    description: 'Tueste medio, notas de chocolate y ciruela.',
    imageUrl: '/images/tolima.avif',
    priceInCents: 3_900_000,
    availableUnits: 6,
    reservedUnits: 0,
  },
];

/** Crea los que falten. Nunca sobrescribe: el stock vendido no se repone al repetir la siembra. */
export const seedProducts = async (db: DynamoDBDocumentClient, table: string) => {
  for (const product of SEED) {
    try {
      await db.send(
        new PutCommand({
          TableName: table,
          Item: toItem(product),
          ConditionExpression: 'attribute_not_exists(id)',
        }),
      );
    } catch (error) {
      if ((error as Error).name !== 'ConditionalCheckFailedException') throw error;
    }
  }
};
