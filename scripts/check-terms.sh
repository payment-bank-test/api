#!/usr/bin/env sh
# Impide publicar términos vetados y firmas de coautoría. La lista NO está en el repo:
# variable FORBIDDEN_TERMS (CI) o ~/.config/store-checkout/forbidden-terms (local), como expresión regular.
# Sin lista: en CI falla; en local avisa (quien clona el repo no la tiene).
# Uso: check-terms.sh            revisa los archivos versionados, los mensajes y el historial
#      check-terms.sh <archivo>  revisa un mensaje de commit
set -u
TERMS="${FORBIDDEN_TERMS:-$(cat "$HOME/.config/store-checkout/forbidden-terms" 2>/dev/null || true)}"

if [ "$#" -ge 1 ] && grep -qiE '^co-authored-by:|generated with' "$1"; then
  echo "El mensaje no puede llevar firmas de coautoría."
  exit 1
fi
if [ -z "$TERMS" ]; then
  if [ -n "${CI:-}" ]; then
    echo "Falta FORBIDDEN_TERMS: la revisión de términos no puede omitirse en CI."
    exit 1
  fi
  echo "AVISO: sin lista de términos vetados; no se revisan."
  exit 0
fi

if [ "$#" -ge 1 ]; then
  grep -qiE "$TERMS" "$1"
else
  if git rev-parse --verify -q HEAD >/dev/null; then
    LOG="$(git log --format=%B HEAD)" || { echo "No se pudo leer el historial."; exit 1; }
    ADDED="$(git log -p --no-ext-diff --no-textconv --format= HEAD)" || { echo "No se pudo leer el historial."; exit 1; }
    if printf '%s\n' "$LOG" | grep -qiE '^co-authored-by:|generated with \[?claude'; then
      echo "Hay commits con firmas de coautoría."
      exit 1
    fi
    if { printf '%s\n' "$LOG"; printf '%s\n' "$ADDED" | grep '^+'; } | grep -qiE "$TERMS"; then
      echo "Hay un término vetado en el historial."
      exit 1
    fi
  fi
  git grep --cached -IilE "$TERMS"
fi
# 0 = hay coincidencia; 1 = limpio; cualquier otro código = la revisión no se hizo.
case $? in
  0) echo "Hay un término vetado."; exit 1 ;;
  1) exit 0 ;;
  *) echo "La revisión de términos falló."; exit 1 ;;
esac
