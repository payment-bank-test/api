import { notFound, type AppError } from '../../shared/domain/errors';
import { err, ok, type Result } from '../../shared/domain/result';
import type { Product } from '../domain/product';
import type { ProductRepository } from './product-repository';

export const getProduct = async (
  repository: ProductRepository,
  id: string,
): Promise<Result<Product, AppError>> => {
  const product = await repository.find(id);
  return product ? ok(product) : err(notFound);
};
