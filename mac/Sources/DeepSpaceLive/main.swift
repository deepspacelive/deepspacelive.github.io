import AppKit

setvbuf(stdout, nil, _IOLBF, 0)

MainActor.assumeIsolated {
  let app = NSApplication.shared
  app.setActivationPolicy(.accessory)
  if CommandLine.arguments.contains("--snapshot") {
    let snapshot = Snapshot(arguments: CommandLine.arguments)
    snapshot.start()
    app.run()
  } else {
    // The application keeps only a weak hold on its delegate.
    let delegate = App()
    app.delegate = delegate
    app.run()
  }
}
