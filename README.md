# api

API de la tienda: NestJS con arquitectura hexagonal. El contrato está en [`contracts`](https://github.com/payment-bank-test/contracts).

## Ejecutar

Requisitos: Node 24.9+ y pnpm 11.

```sh
pnpm install
pnpm build && pnpm start   # http://localhost:3000/v1/health
```

## Calidad

| Comando         | Qué hace                                                |
| --------------- | ------------------------------------------------------- |
| `pnpm test`     | Jest con cobertura; falla por debajo del 80 %           |
| `pnpm check`    | Formato, lint, tipos, pruebas y build (lo mismo que CI) |
| `pnpm security` | gitleaks, osv-scanner y semgrep (necesita Docker)       |

## Estructura

```text
src/
  <módulo>/domain          reglas puras, sin entrada ni salida
  <módulo>/application     casos de uso (Result) y puertos
  <módulo>/infrastructure  HTTP, base de datos, pasarela
  shared/                  Result y forma de las respuestas
```

ESLint impide que `domain` o `application` importen capas externas, y `scripts/check-layers.mjs` comprueba que esa regla sigue activa.
