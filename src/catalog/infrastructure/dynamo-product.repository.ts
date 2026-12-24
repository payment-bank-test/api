import { DynamoDBDocumentClient, GetCommand, paginateScan } from '@aws-sdk/lib-dynamodb';
import { ProductRepository } from '../application/product-repository';
import { fromItem } from './product.item';

export class DynamoProductRepository extends ProductRepository {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly table: string,
    private readonly pageSize?: number,
  ) {
    super();
  }

  // ponytail: Scan de toda la tabla; vale para un catálogo de pocos productos. Con miles, índice y paginación.
  async list() {
    const items = [];
    const pages = paginateScan(
      { client: this.db, pageSize: this.pageSize },
      { TableName: this.table, ConsistentRead: true },
    );
    for await (const page of pages) items.push(...(page.Items ?? []));
    return items.map(fromItem);
  }

  async find(id: string) {
    const { Item } = await this.db.send(
      new GetCommand({ TableName: this.table, Key: { id }, ConsistentRead: true }),
    );
    return Item ? fromItem(Item) : null;
  }
}
