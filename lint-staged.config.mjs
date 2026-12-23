export default {
  '*.{ts,tsx,mjs,cjs,js}': ['eslint --max-warnings=0', 'prettier --write'],
  '*.{json,yml,yaml,md,css,html}': ['prettier --write'],
};
