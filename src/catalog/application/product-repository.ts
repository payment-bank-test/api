import type { Product } from '../domain/product';

/** Puerto: lo que la aplicación necesita del almacenamiento. */
export abstract class ProductRepository {
  abstract list(): Promise<Product[]>;
  abstract find(id: string): Promise<Product | null>;
}
