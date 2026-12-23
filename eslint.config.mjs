import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// Límites de la arquitectura hexagonal: el dominio no conoce nada de fuera; la aplicación solo dominio y puertos.
const libraries = ['@nestjs/*', '@aws-sdk/*', 'express'];
const restrict = (patterns, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ group: patterns, message }] }],
});

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    files: ['**/*.{cjs,mjs}'],
    languageOptions: {
      globals: {
        module: 'writable',
        require: 'readonly',
        process: 'readonly',
        console: 'readonly',
      },
    },
  },
  {
    files: ['src/*/domain/**/*.ts'],
    rules: restrict(
      [...libraries, '**/application/**', '**/infrastructure/**'],
      'domain es puro: no importa librerías de entrada/salida ni capas externas.',
    ),
  },
  {
    files: ['src/*/application/**/*.ts'],
    rules: restrict(
      [...libraries, '**/infrastructure/**'],
      'application define puertos: no importa adaptadores.',
    ),
  },
);
