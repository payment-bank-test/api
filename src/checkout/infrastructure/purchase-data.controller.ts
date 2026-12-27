import { Controller, Get, Headers, Inject, Param } from '@nestjs/common';
import { envelope } from '../../shared/infrastructure/envelope';
import type { CheckoutDeps } from '../application/dependencies';
import { getCustomer, getDelivery } from '../application/queries';
import { maskEmail, maskPhone } from '../domain/mask';
import { CHECKOUT, presented, unwrap } from './transactions.controller';

/** Cliente y entrega de una compra: solo con la clave de esa compra. */
@Controller()
export class PurchaseDataController {
  constructor(@Inject(CHECKOUT) private readonly deps: CheckoutDeps) {}

  @Get('customers/:id')
  async customer(@Param('id') id: string, @Headers('x-transaction-token') token?: string) {
    const customer = unwrap(await getCustomer(this.deps, id, presented(id, token)));
    return envelope({
      id: customer.id,
      full_name: customer.fullName,
      email_masked: maskEmail(customer.email),
      phone_masked: maskPhone(customer.phone),
    });
  }

  @Get('deliveries/:id')
  async delivery(@Param('id') id: string, @Headers('x-transaction-token') token?: string) {
    const delivery = unwrap(await getDelivery(this.deps, id, presented(id, token)));
    return envelope({
      id: delivery.id,
      transaction_id: delivery.transactionId,
      ...(delivery.productId ? { product_id: delivery.productId } : {}),
      status: delivery.status,
      city: delivery.city,
      region: delivery.region,
    });
  }
}
