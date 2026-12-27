import { Controller, Get, Inject, Param } from '@nestjs/common';
import { envelope } from '../../shared/infrastructure/envelope';
import { Problem } from '../../shared/infrastructure/problem.filter';
import { getProduct } from '../application/get-product';
import { listProducts } from '../application/list-products';
import { ProductRepository } from '../application/product-repository';
import { quote, type Fees, type Product } from '../domain/product';

export const FEES = Symbol('FEES');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller()
export class CatalogController {
  constructor(
    @Inject(ProductRepository) private readonly products: ProductRepository,
    @Inject(FEES) private readonly fees: Fees,
  ) {}

  @Get('products')
  async list() {
    const products = await listProducts(this.products);
    return envelope(products.map((product) => this.present(product)));
  }

  @Get('products/:id')
  async one(@Param('id') id: string) {
    return envelope(this.present(await this.load(id)));
  }

  @Get('stock/:id')
  async stock(@Param('id') id: string) {
    const product = await this.load(id);
    return envelope({
      product_id: product.id,
      available_units: product.availableUnits,
      reserved_units: product.reservedUnits,
    });
  }

  private async load(id: string) {
    if (!UUID.test(id)) throw new Problem('INVALID_REQUEST');
    const found = await getProduct(this.products, id);
    if (!found.ok) throw new Problem(found.error.code);
    return found.value;
  }

  private present(product: Product) {
    const amounts = quote(product.priceInCents, this.fees);
    return {
      // Campo a campo: lo reservado es interno y no sale en el producto.
      id: product.id,
      name: product.name,
      description: product.description,
      image_url: product.imageUrl,
      price_in_cents: product.priceInCents,
      available_units: product.availableUnits,
      currency: 'COP',
      checkout: {
        product_in_cents: amounts.productInCents,
        base_fee_in_cents: amounts.baseFeeInCents,
        delivery_fee_in_cents: amounts.deliveryFeeInCents,
        total_in_cents: amounts.totalInCents,
      },
    };
  }
}
