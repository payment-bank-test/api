// Empaqueta la API en un solo archivo. Lambda desactiva require(esm) en Node 24 y Nest 12 es ESM: todo va dentro.
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const sha = process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD').toString().trim();

await build({
  entryPoints: ['dist/lambda.js'],
  outfile: 'dist-lambda/index.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  keepNames: true,
  define: { 'process.env.GIT_SHA': JSON.stringify(sha) },
  // Dependencias opcionales de Nest que este proyecto no usa.
  external: ['@nestjs/microservices', '@nestjs/websockets', 'class-transformer', 'class-validator'],
  logLevel: 'warning',
});
