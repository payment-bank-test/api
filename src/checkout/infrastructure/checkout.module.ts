import { Module } from '@nestjs/common';
import { checkoutDeps } from './checkout-deps';
import { CHECKOUT, TransactionsController } from './transactions.controller';

@Module({
  controllers: [TransactionsController],
  providers: [{ provide: CHECKOUT, useFactory: () => checkoutDeps(process.env) }],
})
export class CheckoutModule {}
