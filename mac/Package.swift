// swift-tools-version:5.9
import PackageDescription

// The desktop app: the web build drawn behind the desktop icons, with a menu bar item to pick what is shown.
// `./build.sh` builds the web page and this, and puts them together as build/DeepSpaceLive.app.
let package = Package(
  name: "DeepSpaceLive",
  platforms: [.macOS(.v13)],
  targets: [
    .executableTarget(name: "DeepSpaceLive", path: "Sources/DeepSpaceLive"),
  ]
)
