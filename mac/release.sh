#!/bin/sh
# Builds the app for Apple silicon and Intel, signs it with a Developer ID, has Apple notarize it, and packs it in
# a disk image to hand out: mac/build/DeepSpaceLive-<version>.dmg.
#
# The signing materials are read where they are kept, and go no further than this script:
#   SIGNING_DIR       a folder (default ~/.secrets) holding apple-developer-id/developer-id.p12, its password in
#                     developer-id.p12.password, and the certificate as developer-id.pem (its common name is the
#                     signing identity), with Apple's Developer ID intermediates (DeveloperID*CA.cer) beside it.
#   APPLE_API_KEY     an App Store Connect API key (.p8, Developer role or above) to notarize with; its key ID is
#                     taken from its name, AuthKey_<key id>*.p8. Default: the first AuthKey_*.p8 in SIGNING_DIR.
#   APPLE_API_ISSUER  that key's issuer ID, from the App Store Connect API page. Required.
# The certificate is put in a keychain of the script's own for the signing, and the keychain is deleted after.
set -eu
cd "$(dirname "$0")"

ids=${SIGNING_DIR:-$HOME/.secrets}
cert=$ids/apple-developer-id
p8=${APPLE_API_KEY:-$(find "$ids" -maxdepth 1 -name 'AuthKey_*.p8' | sort | head -1)}
issuer=${APPLE_API_ISSUER:?set APPLE_API_ISSUER to the App Store Connect API issuer ID}
[ -f "$cert/developer-id.p12" ] && [ -f "$cert/developer-id.pem" ] || { echo "no Developer ID certificate in $cert" >&2; exit 1; }
[ -n "$p8" ] && [ -f "$p8" ] || { echo "no App Store Connect API key (AuthKey_*.p8) in $ids" >&2; exit 1; }
key=$(basename "$p8" .p8 | cut -d_ -f2)
identity=$(openssl x509 -in "$cert/developer-id.pem" -noout -subject -nameopt multiline | sed -n 's/^ *commonName *= *//p')
version=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' Info.plist)

# A keychain of our own, unlocked, holding the certificate and its intermediates, and allowed to codesign.
work=$(mktemp -d)
keychain=$work/signing.keychain-db
password=$(uuidgen)
searched=$(security list-keychains -d user | tr -d '"')
cleanup() {
  # shellcheck disable=SC2086
  security list-keychains -d user -s $searched
  security delete-keychain "$keychain" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$cert/developer-id.p12" -k "$keychain" -f pkcs12 -P "$(cat "$cert/developer-id.p12.password")" -T /usr/bin/codesign >/dev/null
for ca in "$cert"/DeveloperID*CA.cer; do
  [ -f "$ca" ] && security import "$ca" -k "$keychain" >/dev/null 2>&1 || true
done
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
# shellcheck disable=SC2086
security list-keychains -d user -s "$keychain" $searched

sign() {
  codesign --force --timestamp --keychain "$keychain" --sign "$identity" "$@"
}

# Sends a file to Apple's notary service and waits for its verdict; prints Apple's log if it is refused.
notarize() {
  out=$(xcrun notarytool submit "$1" --key "$p8" --key-id "$key" --issuer "$issuer" --wait --output-format plist)
  status=$(printf '%s' "$out" | plutil -extract status raw -o - -)
  id=$(printf '%s' "$out" | plutil -extract id raw -o - -)
  echo "notarization of $(basename "$1"): $status ($id)"
  if [ "$status" != Accepted ]; then
    xcrun notarytool log "$id" --key "$p8" --key-id "$key" --issuer "$issuer" >&2
    exit 1
  fi
}

./build.sh universal
app=build/DeepSpaceLive.app
sign --options runtime "$app"
codesign --verify --strict --verbose=2 "$app"

# The app itself, with its ticket stapled to it, so that it opens at once even off line once copied out.
zip=build/DeepSpaceLive.zip
ditto -c -k --keepParent "$app" "$zip"
notarize "$zip"
xcrun stapler staple "$app"
rm "$zip"

# The disk image: the app, and a shortcut to Applications to drag it onto.
dmg=build/DeepSpaceLive-$version.dmg
stage=build/dmg
rm -rf "$stage" "$dmg"
mkdir -p "$stage"
cp -R "$app" "$stage/"
ln -s /Applications "$stage/Applications"
hdiutil create -quiet -volname DeepSpaceLive -srcfolder "$stage" -ov -format UDZO "$dmg"
rm -rf "$stage"
sign "$dmg"
notarize "$dmg"
xcrun stapler staple "$dmg"

# What Gatekeeper will say on another Mac.
spctl --assess --type execute --verbose=2 "$app"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
(cd build && shasum -a 256 "$(basename "$dmg")") | tee "$dmg.sha256"
echo "built $dmg"
