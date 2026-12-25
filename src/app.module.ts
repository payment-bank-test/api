import { Module } from '@nestjs/common';
import { CatalogModule } from './catalog/infrastructure/catalog.module';
import { CheckoutModule } from './checkout/infrastructure/checkout.module';
import { HealthController } from './health/infrastructure/health.controller';

@Module({ imports: [CatalogModule, CheckoutModule], controllers: [HealthController] })
export class AppModule {}
