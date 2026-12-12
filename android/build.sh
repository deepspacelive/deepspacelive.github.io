#!/bin/sh
# Builds the web page and the Android app, and puts them together as one APK, with no Gradle: the SDK's own tools,
# one after the other (aapt2 for the resources, javac and d8 for the code, apksigner to sign).
#   ./build.sh            build/DeepSpaceLive-debug.apk, signed with the debug key, to try on a phone or an emulator
#   ./build.sh release    build/DeepSpaceLive-<version>.apk, signed with the release key, for the release
#                         android-v<version>, which the page's download links to. DSL_KEYSTORE and DSL_KEY_ALIAS say
#                         where the key is; apksigner asks for its password.
set -eu
cd "$(dirname "$0")"
root=$(cd .. && pwd)
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}
platform=36
# The newest build tools that are all there (a half-installed version can be an empty folder).
tools=$(for d in "$sdk"/build-tools/*; do [ -x "$d/aapt2" ] && echo "$d"; done | sort -V | tail -1)
jar="$sdk/platforms/android-$platform/android.jar"
min=26

(cd "$root" && npm run build)

out=build
rm -rf "$out/obj"
mkdir -p "$out/obj/res" "$out/obj/gen" "$out/obj/classes" "$out/obj/dex" "$out/obj/assets/web"

# The page and what it loads, served to the web view from inside the app.
cp "$root/dist/index.html" "$out/obj/assets/web/"

"$tools/aapt2" compile --dir res -o "$out/obj/res/res.zip"
# A debug build is marked debuggable, so that its page can be looked into from chrome://inspect.
debug=--debug-mode
[ "${1:-}" = release ] && debug=
# shellcheck disable=SC2086
"$tools/aapt2" link -o "$out/obj/base.apk" -I "$jar" --manifest AndroidManifest.xml $debug \
  --min-sdk-version "$min" --target-sdk-version "$platform" \
  -A "$out/obj/assets" --java "$out/obj/gen" "$out/obj/res/res.zip"

javac -nowarn -Xlint:-options --release 17 -classpath "$jar" -d "$out/obj/classes" \
  $(find src "$out/obj/gen" -name '*.java') 2>&1 | grep -v '^Note:' || true
[ -n "$(find "$out/obj/classes" -name '*.class' | head -1)" ] || { echo "javac failed" >&2; exit 1; }
"$tools/d8" --release --min-api "$min" --lib "$jar" --output "$out/obj/dex" $(find "$out/obj/classes" -name '*.class')

cp "$out/obj/base.apk" "$out/obj/unsigned.apk"
(cd "$out/obj/dex" && zip -q -j ../unsigned.apk classes.dex)
"$tools/zipalign" -f -p 4 "$out/obj/unsigned.apk" "$out/obj/aligned.apk"

version=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml)
if [ "${1:-}" = release ]; then
  apk="$out/DeepSpaceLive-$version.apk"
  "$tools/apksigner" sign --ks "$DSL_KEYSTORE" --ks-key-alias "$DSL_KEY_ALIAS" --out "$apk" "$out/obj/aligned.apk"
else
  apk="$out/DeepSpaceLive-debug.apk"
  "$tools/apksigner" sign --ks "$HOME/.android/debug.keystore" --ks-key-alias androiddebugkey \
    --ks-pass pass:android --key-pass pass:android --out "$apk" "$out/obj/aligned.apk"
fi
"$tools/apksigner" verify "$apk"
echo "built $apk ($(du -h "$apk" | cut -f1))"
