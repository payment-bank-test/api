#!/usr/bin/env sh
# El código del proyecto es TypeScript: falla si se versiona algún archivo JavaScript.
found="$(git ls-files -- '*.js' '*.jsx' '*.mjs' '*.cjs')" || exit 1
if [ -n "$found" ]; then
  echo "Archivos JavaScript no permitidos:"
  echo "$found"
  exit 1
fi
