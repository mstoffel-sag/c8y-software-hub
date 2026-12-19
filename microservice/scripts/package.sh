#!/usr/bin/env bash
# Builds the linux/amd64 image and packs it with cumulocity.json into dist/software-hub.zip
set -euo pipefail
cd "$(dirname "$0")/.."

name=software-hub
version=$(node -p 'require("./cumulocity.json").version')
out=build
rm -rf "$out" && mkdir -p "$out"

docker build --platform linux/amd64 -t "$name:$version" .
docker save "$name:$version" -o "$out/image.tar"
cp cumulocity.json "$out/"
(cd "$out" && zip -q "$name.zip" image.tar cumulocity.json)
echo "Built $out/$name.zip"
