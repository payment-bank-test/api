import type { Configuration } from 'lint-staged';

const config: Configuration = {
  '*.{ts,tsx}': ['eslint --max-warnings=0', 'prettier --write'],
  '*.{json,yml,yaml,md,css,html}': ['prettier --write'],
};

export default config;
