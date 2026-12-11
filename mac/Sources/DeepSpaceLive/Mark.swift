import AppKit

/// The app icon's ringed planet (icon.svg), for the menu bar: one colour, which the system sets to suit the bar.
/// It is drawn rather than kept as a picture, so it is sharp at any scale. The ring is a little narrower and more
/// tipped than on the icon, to sit in the height of the menu bar without running long, and its strokes and gaps are
/// thicker, to hold at that size.
enum Mark {
  /// In units of the planet's radius.
  private static let ringWidth: CGFloat = 1.78, ringHeight: CGFloat = 0.44, tilt: CGFloat = 24 * .pi / 180
  private static let stroke: CGFloat = 0.22, gap: CGFloat = 0.16

  /// The mark `height` points tall, as wide as it needs to be.
  static func menuBarImage(height: CGFloat = 15) -> NSImage {
    // How far the tipped ring reaches from the middle, across and up.
    let c = cos(tilt), s = sin(tilt)
    let across = (ringWidth * ringWidth * c * c + ringHeight * ringHeight * s * s).squareRoot() + stroke / 2
    let up = max(1, (ringWidth * ringWidth * s * s + ringHeight * ringHeight * c * c).squareRoot() + stroke / 2)
    let scale = height / (2 * up)
    let size = NSSize(width: (2 * across * scale).rounded(.up), height: height)
    let image = NSImage(size: size, flipped: false) { rect in
      guard let g = NSGraphicsContext.current?.cgContext else { return false }
      g.translateBy(x: rect.midX, y: rect.midY)
      g.scaleBy(x: scale, y: scale)
      g.setStrokeColor(NSColor.black.cgColor)
      g.setFillColor(NSColor.black.cgColor)
      g.setLineCap(.round)
      let planet = CGRect(x: -1, y: -1, width: 2, height: 2)

      // The far half of the ring, stopped short of the planet.
      stroke(g, half: .far, width: stroke)
      g.setBlendMode(.clear)
      g.fillEllipse(in: planet.insetBy(dx: -gap, dy: -gap))
      g.setBlendMode(.normal)

      // The planet, with a gap cut where the near half of the ring crosses it, and the near half.
      g.fillEllipse(in: planet)
      g.saveGState()
      g.addEllipse(in: planet)
      g.clip()
      g.setBlendMode(.clear)
      stroke(g, half: .near, width: stroke + 2 * gap)
      g.restoreGState()
      stroke(g, half: .near, width: stroke)
      return true
    }
    image.isTemplate = true
    image.accessibilityDescription = "DeepSpaceLive"
    return image
  }

  private enum Half { case far, near }

  /// One half of the ring: the far one passes above the planet's middle, the near one below.
  private static func stroke(_ g: CGContext, half: Half, width: CGFloat) {
    let path = CGMutablePath()
    let shape = CGAffineTransform(rotationAngle: tilt).scaledBy(x: ringWidth, y: ringHeight)
    let (from, to): (CGFloat, CGFloat) = half == .far ? (0, .pi) : (.pi, 2 * .pi)
    path.addArc(center: .zero, radius: 1, startAngle: from, endAngle: to, clockwise: false, transform: shape)
    g.addPath(path)
    g.setLineWidth(width)
    g.strokePath()
  }
}
