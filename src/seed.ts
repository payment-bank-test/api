// Siembra el catálogo. En local crea además la tabla. Uso: pnpm seed
import { ensureCheckoutTables } from './checkout/infrastructure/local-table';
import { ensureProductsTable } from './catalog/infrastructure/local-table';
import { seedProducts, SEED } from './catalog/infrastructure/seed-products';
import { loadConfig } from './shared/infrastructure/config';
import { createDocumentClient } from './shared/infrastructure/dynamo';

async function main() {
  const config = loadConfig(process.env);
  const db = createDocumentClient(config.dynamoEndpoint);
  if (config.dynamoEndpoint) {
    await ensureProductsTable(db, config.productsTable);
    await ensureCheckoutTables(db, config.checkoutTables);
  }
  await seedProducts(db, config.productsTable);
  console.log(`Catálogo listo (${SEED.length} productos).`);
}
void main();
