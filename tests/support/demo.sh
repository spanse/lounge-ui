#!/bin/sh
# Makes the demo server for the container tests: a new Jellyfin with this build of Lounge, and removes it again.
#   demo.sh start    builds nothing, so run scripts/build.sh first
#   demo.sh stop
# JELLYFIN is the version, such as 12.0. PORT is where it listens, and CONTAINER its name, for two at the same time.
# WORKERS is how many to make, for as many tests at once. The others get the next ports, and a number after their name.
set -e
cd "$(dirname "$0")/../.."
name=${CONTAINER:-lounge-tests}
port=${PORT:-8199}
if [ "${WORKERS:-1}" -gt 1 ]; then
  n=0
  all=
  while [ "$n" -lt "$WORKERS" ]; do
    [ "$n" = 0 ] && one=$name || one=$name-$n
    WORKERS=1 CONTAINER=$one PORT=$((port + n)) tests/support/demo.sh "$1" &
    all="$all $!"
    n=$((n + 1))
  done
  for one in $all; do wait "$one"; done
  exit
fi
if [ "$1" = stop ]; then
  docker rm --force --volumes "$name" >/dev/null 2>&1 || true
  exit
fi
version=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' core/server/Jellyfin.Plugin.Lounge.csproj)
[ -d "dist/Lounge_$version" ] || { echo "Run scripts/build.sh first." >&2 && exit 1; }
docker rm --force --volumes "$name" >/dev/null 2>&1 || true
docker create --name "$name" --publish "127.0.0.1:$port:8096" "jellyfin/jellyfin:${JELLYFIN:-12.4}" >/dev/null
staging=$(mktemp -d)
trap 'rm -rf "$staging"' EXIT
mkdir "$staging/plugins"
cp -r "dist/Lounge_$version" "$staging/plugins/"
docker cp --quiet "$staging/plugins" "$name:/config/"
docker start "$name" >/dev/null
# A small library: plain colours, a few seconds each, and one that is long enough to stop halfway.
docker exec "$name" sh -c '
  film() {
    mkdir -p "$(dirname "$1")"
    /usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -f lavfi -i "color=$2:s=320x180:d=${3:-5}:r=${4:-25}" -c:v libvpx-vp9 -deadline realtime -pix_fmt yuv420p "$1"
  }
  film "/media/Films/Amber (2020)/Amber (2020).webm" orange
  film "/media/Films/Cobalt (2021)/Cobalt (2021).webm" blue
  film "/media/Films/Moss (2022)/Moss (2022).webm" green 400 5
  film "/media/Shows/Slate (2023)/Season 01/Slate S01E01.webm" gray
  film "/media/Shows/Slate (2023)/Season 01/Slate S01E02.webm" gray'
echo "The demo server is at http://localhost:$port"
