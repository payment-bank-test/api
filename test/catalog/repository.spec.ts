import { DynamoProductRepository } from '../../src/catalog/infrastructure/dynamo-product.repository';
import { seedProducts, SEED } from '../../src/catalog/infrastructure/seed-products';
import { freshTable, putRaw } from '../support/table';
import { ensureProductsTable } from '../../src/catalog/infrastructure/local-table';

const TABLE = 'test-repository';

describe('repositorio de productos en DynamoDB', () => {
  let repository: DynamoProductRepository;
  let db: Awaited<ReturnType<typeof freshTable>>;

  beforeEach(async () => {
    db = await freshTable(TABLE);
    repository = new DynamoProductRepository(db, TABLE);
  });

  it('devuelve una lista vacía si no hay catálogo', async () => {
    await expect(repository.list()).resolves.toEqual([]);
  });

  it('lee lo sembrado y devuelve null si no existe', async () => {
    await seedProducts(db, TABLE);

    await expect(repository.list()).resolves.toHaveLength(SEED.length);
    await expect(repository.find(SEED[0]!.id)).resolves.toEqual(SEED[0]);
    await expect(repository.find('00000000-0000-4000-8000-000000000000')).resolves.toBeNull();
  });

  it('volver a sembrar no repone el stock vendido', async () => {
    const [first] = SEED;
    await seedProducts(db, TABLE);
    await putRaw(TABLE, {
      id: first!.id,
      name: first!.name,
      description: first!.description,
      image_url: first!.imageUrl,
      price_in_cents: first!.priceInCents,
      available_units: 0,
      reserved_units: 1,
    });

    await seedProducts(db, TABLE);

    await expect(repository.find(first!.id)).resolves.toMatchObject({
      availableUnits: 0,
      reservedUnits: 1,
    });
  });

  it('recorre todas las páginas de la tabla', async () => {
    await seedProducts(db, TABLE);
    const paged = new DynamoProductRepository(db, TABLE, 1);

    await expect(paged.list()).resolves.toHaveLength(SEED.length);
  });

  it('preparar la tabla dos veces no falla', async () => {
    await expect(ensureProductsTable(db, TABLE)).resolves.toBeUndefined();
  });

  it('falla si un ítem está incompleto o tiene stock negativo', async () => {
    await putRaw(TABLE, { id: 'roto', name: 'sin precio' });
    await expect(repository.find('roto')).rejects.toThrow('roto');

    const [first] = SEED;
    await putRaw(TABLE, {
      id: 'negativo',
      name: first!.name,
      description: first!.description,
      image_url: first!.imageUrl,
      price_in_cents: 1,
      available_units: -1,
      reserved_units: 0,
    });
    await expect(repository.find('negativo')).rejects.toThrow('negativo');
  });
});
