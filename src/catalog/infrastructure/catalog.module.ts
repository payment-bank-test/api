import { Module } from '@nestjs/common';
import { loadConfig } from '../../shared/infrastructure/config';
import { createDocumentClient } from '../../shared/infrastructure/dynamo';
import { ProductRepository } from '../application/product-repository';
import { CatalogController, FEES } from './catalog.controller';
import { DynamoProductRepository } from './dynamo-product.repository';

@Module({
  controllers: [CatalogController],
  providers: [
    {
      provide: ProductRepository,
      useFactory: () => {
        const config = loadConfig(process.env);
        return new DynamoProductRepository(
          createDocumentClient(config.dynamoEndpoint),
          config.productsTable,
        );
      },
    },
    { provide: FEES, useFactory: () => loadConfig(process.env).fees },
  ],
})
export class CatalogModule {}
