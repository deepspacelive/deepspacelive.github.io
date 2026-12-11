#!/bin/sh
# Builds the web page and the desktop app, and puts them together as build/DeepSpaceLive.app.
#   ./build.sh            build for this Mac's processor
#   ./build.sh universal  build for Apple silicon and Intel both
set -eu
cd "$(dirname "$0")"
root=$(cd .. && pwd)

(cd "$root" && npm run build)

if [ "${1:-}" = universal ]; then
  arch="--arch arm64 --arch x86_64"
else
  arch=""
fi
# shellcheck disable=SC2086
swift build -c release $arch
# shellcheck disable=SC2086
bin=$(swift build -c release $arch --show-bin-path)/DeepSpaceLive

app=build/DeepSpaceLive.app
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/web"
cp "$bin" "$app/Contents/MacOS/DeepSpaceLive"
cp Info.plist "$app/Contents/Info.plist"
cp -R "$root/dist/." "$app/Contents/Resources/web/"

# The icon: AppIcon.png, drawn from icon.svg (a ringed planet on the macOS icon grid; Mark.swift draws the same
# planet for the menu bar).
icons=build/AppIcon.iconset
rm -rf "$icons"
mkdir -p "$icons"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" AppIcon.png --out "$icons/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" AppIcon.png --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$app/Contents/Resources/AppIcon.icns"
rm -rf "$icons"

# Signed for this Mac only: enough to run it here. release.sh signs it with a Developer ID and has it notarized,
# to hand it to others. The hardened runtime is on in both, so what runs here is what they get.
codesign --force --options runtime --sign - "$app"
echo "built $app"
