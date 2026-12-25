import { Module } from '@nestjs/common';
import { checkoutDeps } from './checkout-deps';
import { PurchaseDataController } from './purchase-data.controller';
import { CHECKOUT, TransactionsController } from './transactions.controller';

@Module({
  controllers: [TransactionsController, PurchaseDataController],
  providers: [{ provide: CHECKOUT, useFactory: () => checkoutDeps(process.env) }],
})
export class CheckoutModule {}
