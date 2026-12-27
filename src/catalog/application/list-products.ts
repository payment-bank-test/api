import type { Product } from '../domain/product';
import type { ProductRepository } from './product-repository';

export const listProducts = (repository: ProductRepository): Promise<Product[]> =>
  repository.list();
