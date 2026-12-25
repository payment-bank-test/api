import { Controller, Get, Headers, Inject, Param } from '@nestjs/common';
import { envelope } from '../../shared/infrastructure/envelope';
import { Problem } from '../../shared/infrastructure/problem.filter';
import type { CheckoutDeps } from '../application/dependencies';
import { matchesToken } from '../domain/access-token';
import { maskEmail, maskPhone } from '../domain/mask';
import { CHECKOUT, UUID } from './transactions.controller';

/** Cliente y entrega de una compra: solo con la clave de esa compra. */
@Controller()
export class PurchaseDataController {
  constructor(@Inject(CHECKOUT) private readonly deps: CheckoutDeps) {}

  @Get('customers/:id')
  async customer(@Param('id') id: string, @Headers('x-transaction-token') token?: string) {
    const customer = await this.owned(id, token, () => this.deps.transactions.findCustomer(id));
    return envelope({
      id: customer.id,
      full_name: customer.fullName,
      email_masked: maskEmail(customer.email),
      phone_masked: maskPhone(customer.phone),
    });
  }

  @Get('deliveries/:id')
  async delivery(@Param('id') id: string, @Headers('x-transaction-token') token?: string) {
    const delivery = await this.owned(id, token, () => this.deps.transactions.findDelivery(id));
    return envelope({
      id: delivery.id,
      transaction_id: delivery.transactionId,
      ...(delivery.productId ? { product_id: delivery.productId } : {}),
      status: delivery.status,
      city: delivery.city,
      region: delivery.region,
    });
  }

  /** Sin cabecera no se lee nada; inexistente y ajeno responden igual. */
  private async owned<T extends { transactionId: string }>(
    id: string,
    token: string | undefined,
    load: () => Promise<T | null>,
  ) {
    if (!UUID.test(id)) throw new Problem('INVALID_REQUEST');
    if (!token) throw new Problem('UNAUTHORIZED');
    const [found, secret] = await Promise.all([load(), this.deps.tokenSecret()]);
    if (!found || !matchesToken(secret, found.transactionId, token)) throw new Problem('NOT_FOUND');
    return found;
  }
}
