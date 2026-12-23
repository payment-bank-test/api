#!/usr/bin/env sh
# Escaneos de seguridad. Es el MISMO script que ejecuta el CI: si pasa aquí, pasa allí.
# Ejecútalo antes del primer push y cada vez que cambien las dependencias.
# Las imágenes van fijadas por digest y leen el repo en solo lectura. Dependabot no actualiza estos
# digests: se renuevan a mano.
# Requisitos: Docker. Semgrep solo mira archivos versionados: haz `git add -A` antes.
set -u
export MSYS_NO_PATHCONV=1 # Git Bash en Windows reescribe rutas de volúmenes si no se desactiva
SRC="$(pwd)"
FAILED=""

run() { # run <nombre> <comando...>
  NAME="$1"; shift
  echo "=== $NAME"
  START=$(date +%s)
  if "$@"; then RESULT="OK"; else RESULT="FALLÓ"; FAILED="$FAILED $NAME"; fi
  echo "--- $NAME: $RESULT ($(( $(date +%s) - START )) s)"
}

# Secretos en el árbol de trabajo (sirve antes del primer commit)...
run "gitleaks (archivos)" docker run --rm --network none -v "$SRC:/repo:ro" zricethezav/gitleaks@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f dir /repo --config /repo/.gitleaks.dir.toml --redact --no-banner
# ...y en el historial completo cuando ya existe.
if git rev-parse --verify HEAD >/dev/null 2>&1; then
  run "gitleaks (historial)" docker run --rm --network none -v "$SRC:/repo:ro" zricethezav/gitleaks@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f git /repo --redact --no-banner
fi
# Vulnerabilidades conocidas en dependencias (excepciones documentadas en osv-scanner.toml).
run "osv-scanner" docker run --rm -v "$SRC:/src:ro" ghcr.io/google/osv-scanner@sha256:d643fe87a1690564aad3675d994a2b602b03ac8284f54ee832b2222d0c0c2612 scan source -r /src
# Análisis estático de seguridad y de configuración de CI/Dependabot.
# Se le entrega una copia de los archivos versionados (como en CI): recorrer node_modules tarda más de 10 minutos.
STAGE="$(mktemp -d)" || { echo "SEGURIDAD: no se pudo crear la copia para semgrep."; exit 1; }
trap 'rm -rf "$STAGE"' EXIT
command -v cygpath >/dev/null && STAGE="$(cygpath -m "$STAGE")"
git checkout-index -a --prefix="$STAGE/" && [ -n "$(ls -A "$STAGE")" ] ||
  { echo "SEGURIDAD: la copia para semgrep falló o está vacía."; exit 1; }
run "semgrep" docker run --rm -v "$STAGE:/src:ro" semgrep/semgrep@sha256:2408c330d17e5454690bb878ecbe48161ca20dca131c763128f0dc4b01e27d40 semgrep scan --config auto --error --quiet /src
# Configuración de contenedores e infraestructura: solo aporta algo si hay Dockerfile o Terraform
# (las dependencias ya las cubre osv-scanner). Su base de datos pesa ~130 MB: en conexiones lentas,
# SKIP_TRIVY=1 lo omite en local; el CI lo ejecuta siempre que haya archivos que revisar.
IAC_FILES="$(find . -path ./node_modules -prune -o -path ./.git -prune -o \( -name 'Dockerfile*' -o -name '*.tf' -o -name 'docker-compose*.yml' \) -print -quit)"
if [ -z "$IAC_FILES" ]; then
  echo "=== trivy: omitido (no hay Dockerfile, Terraform ni docker-compose)"
elif [ "${SKIP_TRIVY:-0}" = "1" ]; then
  echo "=== trivy: omitido por SKIP_TRIVY=1"
else
  run "trivy" docker run --rm -v "$SRC:/src:ro" -v trivy-cache:/root/.cache aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 fs --quiet --timeout 15m --scanners vuln,secret,misconfig \
    --skip-dirs /src/node_modules,/src/dist --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed /src
fi

if [ -n "$FAILED" ]; then echo "SEGURIDAD: fallaron:$FAILED"; exit 1; fi
echo "SEGURIDAD: todo en verde."
