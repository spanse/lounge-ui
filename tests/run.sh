#!/bin/sh
# Runs the tests.
#   tests/run.sh unit         needs Docker or .NET 10, and Node 22. Takes a few seconds
#   tests/run.sh container    needs Docker, Node 22 and Python 3. Builds Lounge, starts a demo server, tests it and removes it
#   tests/run.sh heavy        only the container tests that need much of the processor. light has the others
#   tests/run.sh speed        needs the same. Measures how much work Lounge is for a browser
#   tests/run.sh lint         needs Node 22. Finds mistakes in the JavaScript without running it
#   tests/run.sh              unit and container
# DOCKER_ARGS passes extra options to docker run, for example a proxy. KEEP=1 leaves the demo servers running.
# WORKERS is how many tests run at once, each with a demo server of its own. Without it, that depends on the processor.
# SHARD=2/8 runs only the second of eight parts, and BUILT=1 uses the build that is already in dist. GitHub needs both.
# KEPT=1 starts from the accounts and library that the last run prepared, if they are there.
set -e
cd "$(dirname "$0")/.."

# Every one needs about a core.
workers() {
  cores=$(getconf _NPROCESSORS_ONLN)
  most=4
  case "$1" in heavy | speed) most=2 ;; esac
  [ "$cores" -gt "$most" ] && cores=$most
  echo "$cores"
}

unit() {
  node --test --test-reporter=spec "tests/**/unit/*.test.mjs"
  if command -v dotnet >/dev/null && dotnet --list-sdks | grep -q '^10\.'; then
    dotnet test tests/support --nologo
  else
    # shellcheck disable=SC2086
    docker run --rm -v "$PWD:/src:ro" -v lounge-nuget:/root/.nuget $DOCKER_ARGS mcr.microsoft.com/dotnet/sdk:10.0 sh -c '
      mkdir -p /work/tests && cp -r /src/core /src/modules /work/ && cp -r /src/tests/core /src/tests/modules /src/tests/support /work/tests/ &&
      dotnet test /work/tests/support --nologo'
  fi
}

# The tests that need a server. The arguments are which of them, as named in playwright.config.js.
server() {
  [ -n "$BUILT" ] || scripts/build.sh
  export WORKERS="${WORKERS:-$(workers "$1")}"
  [ -n "$KEEP" ] || trap 'tests/support/demo.sh stop' EXIT
  # The server is made while the rest is fetched.
  tests/support/demo.sh start &
  npm --prefix tests ci --no-audit --no-fund
  [ -n "$CHROMIUM" ] || (cd tests && npx playwright install --only-shell chromium)
  wait $!
  (cd tests && npx playwright test $(printf -- "--project=%s " "$@") ${SHARD:+--shard="$SHARD"})
}

lint() {
  npm --prefix tests ci --no-audit --no-fund
  npm --prefix tests run lint
}

case "$1" in
  unit) unit ;;
  container) server light heavy ;;
  light | heavy | speed) server "$1" ;;
  lint) lint ;;
  '') unit && server light heavy ;;
  *) echo "Use unit, container, light, heavy, speed or lint, or nothing for unit and container." >&2 && exit 2 ;;
esac
