import { Module } from '@nestjs/common';
import { CatalogModule } from './catalog/infrastructure/catalog.module';
import { HealthController } from './health/infrastructure/health.controller';

@Module({ imports: [CatalogModule], controllers: [HealthController] })
export class AppModule {}
