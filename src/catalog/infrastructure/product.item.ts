import type { Product } from '../domain/product';

/** Forma del ítem en la tabla: `snake_case`, igual que el contrato. */
export const toItem = (product: Product) => ({
  id: product.id,
  name: product.name,
  description: product.description,
  image_url: product.imageUrl,
  price_in_cents: product.priceInCents,
  available_units: product.availableUnits,
  reserved_units: product.reservedUnits,
});

/** Valida al leer: un ítem corrupto no debe llegar al cliente. */
export const fromItem = (item: Record<string, unknown>): Product => {
  const fail = () => new Error(`Producto inválido en la tabla: ${String(item.id)}`);
  const text = (value: unknown) => {
    if (typeof value !== 'string' || !value) throw fail();
    return value;
  };
  const count = (value: unknown) => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw fail();
    return value;
  };

  return {
    id: text(item.id),
    name: text(item.name),
    description: text(item.description),
    imageUrl: text(item.image_url),
    priceInCents: count(item.price_in_cents),
    availableUnits: count(item.available_units),
    reservedUnits: count(item.reserved_units),
  };
};
