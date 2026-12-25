import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import openapi from '../contract/openapi.json';

// ponytail: copia del contrato publicado; al cambiar `contracts` se vuelve a copiar (ver README).
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(openapi, 'contract');

const escape = (part: string) => part.replaceAll('~', '~0').replaceAll('/', '~1');

/** Errores de `body` frente a la respuesta que el contrato define para esa ruta y código. */
export const contractErrors = (
  path: string,
  status: number,
  body: unknown,
  method: 'get' | 'post' = 'get',
) => {
  const type = status < 400 ? 'application/json' : 'application/problem+json';
  const operation = (openapi.paths as Record<string, Record<string, { responses: object }>>)[
    path
  ]?.[method];
  const response = (operation?.responses as Record<string, { $ref?: string }> | undefined)?.[
    status
  ];
  if (!response) return [`el contrato no define ${status} en ${method} ${path}`];
  const base = response.$ref ?? `#/paths/${escape(path)}/${method}/responses/${status}`;
  const validate = ajv.compile({ $ref: `contract${base}/content/${escape(type)}/schema` });
  return validate(body) ? [] : validate.errors;
};
