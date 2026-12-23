#!/bin/sh
# Builds the plugin with Docker into dist/Lounge_<version>, ready to copy into Jellyfin's plugins folder.
# DOCKER_ARGS passes extra options to docker run, for example a proxy.
set -e
cd "$(dirname "$0")/.."
version=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' plugin/Jellyfin.Plugin.Lounge.csproj)
out="dist/Lounge_$version"
mkdir -p "$out"
# shellcheck disable=SC2086
docker run --rm -v "$PWD:/src:ro" -v "$PWD/$out:/out" -v lounge-nuget:/root/.nuget $DOCKER_ARGS mcr.microsoft.com/dotnet/sdk:10.0 sh -c '
  mkdir /work && cp -r /src/plugin /src/skin /src/modules /work/ &&
  dotnet build /work/plugin/Jellyfin.Plugin.Lounge.csproj -c Release --nologo -v quiet &&
  cp /work/plugin/bin/Release/net10.0/Jellyfin.Plugin.Lounge.dll /work/plugin/meta.json /out/'
cp LICENSE "$out/"
rm -rf "$out/themes"
mkdir "$out/themes"
cp -r modules/themes/official modules/themes/examples/starter "$out/themes/"
echo "Built $out"
