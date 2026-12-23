// Comprueba que la regla de capas sigue viva: un import prohibido debe fallar. Sin esto, una errata en la
// configuración dejaría la arquitectura sin vigilancia y nadie lo notaría.
import { ESLint } from 'eslint';

const cases: [filePath: string, code: string][] = [
  [
    'src/x/domain/a.ts',
    "import { Injectable } from '@nestjs/common';\nexport const a = Injectable;\n",
  ],
  ['src/x/domain/a.ts', "import { b } from '../application/b';\nexport const a = b;\n"],
  ['src/x/application/a.ts', "import { b } from '../infrastructure/b';\nexport const a = b;\n"],
];
const eslint = new ESLint();
for (const [filePath, code] of cases) {
  const [result] = await eslint.lintText(code, { filePath });
  if (!result?.messages.some((m) => m.ruleId === 'no-restricted-imports')) {
    console.error(`La regla de capas NO detectó el import prohibido en ${filePath}`);
    process.exit(1);
  }
}
console.log(`Límites de capas vigentes (${cases.length} casos).`);
