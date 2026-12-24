// Configuración de las pruebas: DynamoDB Local y tarifas de ejemplo.
process.env.DYNAMODB_ENDPOINT ??= 'http://127.0.0.1:8000';
process.env.PRODUCTS_TABLE = 'test-products';
process.env.BASE_FEE_IN_CENTS = '300000';
process.env.DELIVERY_FEE_IN_CENTS = '800000';
process.env.ALLOWED_ORIGINS = 'https://web.example.test,https://docs.example.test';
