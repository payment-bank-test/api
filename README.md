# api

API de la tienda: NestJS con arquitectura hexagonal. El contrato está en [`contracts`](https://github.com/payment-bank-test/contracts).

## Desplegado

| Qué                     | Dirección                                           |
| ----------------------- | --------------------------------------------------- |
| Tienda                  | <https://d1cgnn4sv3ibz2.cloudfront.net>             |
| API                     | <https://d1yuvdrewdegqi.cloudfront.net/v1/products> |
| Documentación de la API | <https://d39bz24p8ynysa.cloudfront.net>             |

## Ejecutar

Requisitos: Node 24.9+, pnpm 11 y Docker.

```sh
pnpm install
cp .env.example .env
docker compose up -d        # DynamoDB Local
pnpm seed                   # crea las tablas y los cinco cafés
pnpm start                  # http://localhost:3000/v1/products
```

Las pruebas usan el mismo DynamoDB Local. Las respuestas se validan contra `test/contract/openapi.json`, copia del
contrato publicado en `contracts`: al cambiarlo, `pnpm bundle` allí y copiar `dist/openapi.json`.

## Docker

| Comando                                | Qué construye                            |
| -------------------------------------- | ---------------------------------------- |
| `docker build -t api .`                | La imagen de Lambda, la que se despliega |
| `docker build --target local -t api .` | Un servidor HTTP en el puerto 3000       |

Para levantar la base, el catálogo y la API juntos, `docker compose up` en
[`store-platform`](https://github.com/payment-bank-test/store-platform).

## Comprar

El catálogo funciona sin más. Para comprar, completa en `.env` las llaves de prueba de la pasarela y un
`TOKEN_SECRET` propio; en AWS se leen cifradas de Parameter Store.

| Ruta                                 | Qué hace                                                        |
| ------------------------------------ | --------------------------------------------------------------- |
| `POST /v1/transactions`              | Crea la compra en `PENDING` y entrega su clave (`access_token`) |
| `POST /v1/transactions/{id}/payment` | Aparta una unidad y envía el cobro una sola vez                 |
| `GET /v1/transactions/{id}`          | Estado; si está pendiente, lo concilia con la pasarela          |
| `GET /v1/customers/{id}`             | Cliente con correo y teléfono enmascarados (con la clave)       |
| `GET /v1/deliveries/{id}`            | Estado del envío y producto asignado (con la clave)             |

En AWS, además, una tarea concilia cada minuto lo que quede sin respuesta. Las decisiones están en los ADR de
[`store-platform`](https://github.com/payment-bank-test/store-platform/tree/main/docs/adr).

## Calidad

| Comando         | Qué hace                                                |
| --------------- | ------------------------------------------------------- |
| `pnpm test`     | Jest con cobertura; falla por debajo del 80 %           |
| `pnpm check`    | Formato, lint, tipos, pruebas y build (lo mismo que CI) |
| `pnpm security` | gitleaks, osv-scanner y semgrep (necesita Docker)       |

Cobertura el 27/12/2026 (112 pruebas): sentencias 97.26 %, ramas 88.64 %, funciones 98.05 %, líneas 98.45 %.
El modelo de datos está en [`store-platform`](https://github.com/payment-bank-test/store-platform#modelo-de-datos).

## Estructura

```text
src/
  <módulo>/domain          reglas puras, sin entrada ni salida
  <módulo>/application     casos de uso (Result) y puertos
  <módulo>/infrastructure  HTTP, base de datos, pasarela
  shared/                  Result y forma de las respuestas
```

ESLint impide que `domain` o `application` importen capas externas, y `scripts/check-layers.mts` comprueba que esa regla sigue activa.
