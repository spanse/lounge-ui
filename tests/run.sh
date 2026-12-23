#!/bin/sh
# Runs the tests.
#   tests/run.sh unit         needs Docker or .NET 10, and Node 22. Takes a few seconds
#   tests/run.sh container    needs Docker, Node 22 and Python 3. Builds Lounge, starts a demo server, tests it and removes it
#   tests/run.sh              both
# DOCKER_ARGS passes extra options to docker run, for example a proxy. KEEP=1 leaves the demo server running.
set -e
cd "$(dirname "$0")/.."

unit() {
  node --test --test-reporter=spec "tests/**/unit/*.test.mjs"
  if command -v dotnet >/dev/null && dotnet --list-sdks | grep -q '^10\.'; then
    dotnet test tests/support --nologo
  else
    # shellcheck disable=SC2086
    docker run --rm -v "$PWD:/src:ro" -v lounge-nuget:/root/.nuget $DOCKER_ARGS mcr.microsoft.com/dotnet/sdk:10.0 sh -c '
      mkdir -p /work/tests && cp -r /src/plugin /src/skin /src/modules /work/ && cp -r /src/tests/core /src/tests/modules /src/tests/support /work/tests/ &&
      dotnet test /work/tests/support --nologo'
  fi
}

container() {
  scripts/build.sh
  npm --prefix tests ci --no-audit --no-fund
  [ -n "$CHROMIUM" ] || (cd tests && npx playwright install chromium)
  [ -n "$KEEP" ] || trap 'tests/support/demo.sh stop' EXIT
  tests/support/demo.sh start
  (cd tests && npx playwright test)
}

case "$1" in
  unit) unit ;;
  container) container ;;
  '') unit && container ;;
  *) echo "Use unit, container, or nothing for both." >&2 && exit 2 ;;
esac
