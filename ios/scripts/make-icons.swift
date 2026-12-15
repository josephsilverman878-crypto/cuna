// Draws the app icon and the launch-screen wordmark from Cuna's brand mark,
// the word "cuna". Same look as the web app's icons (scripts/pwa-assets.mjs):
// the app icon is sand (#F5F0E8) on terracotta (#C4714A); the launch
// wordmark is terracotta and sits on the sand launch screen.
// Needs only a Mac (no Xcode, no other tools). From the repo root:
//
//   swift ios/scripts/make-icons.swift
//   swift ios/scripts/make-icons.swift /path/to/CormorantGaramond-SemiBold.ttf
//
// Without a font file it uses Cormorant Garamond if the Mac has it installed,
// and Georgia (which every Mac has, and which the web icons fall back to) if
// not. The script prints which one it used. It overwrites:
//
//   ios/Cuna/Assets.xcassets/AppIcon.appiconset/icon-1024.png   1024 x 1024, no transparency
//   ios/Cuna/Assets.xcassets/LaunchLogo.imageset/launch-logo{,@2x,@3x}.png
import AppKit
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

let terracotta = CGColor(srgbRed: 0xC4 / 255.0, green: 0x71 / 255.0, blue: 0x4A / 255.0, alpha: 1)
let sand = CGColor(srgbRed: 0xF5 / 255.0, green: 0xF0 / 255.0, blue: 0xE8 / 255.0, alpha: 1)
let word = "cuna"

let scriptURL = URL(fileURLWithPath: CommandLine.arguments[0]).standardizedFileURL
let assets = scriptURL.deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("Cuna/Assets.xcassets")

func pickFont() -> (CTFont, String) {
    if CommandLine.arguments.count > 1 {
        let url = URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL
        if let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url) as? [CTFontDescriptor],
           let first = descriptors.first {
            let font = CTFontCreateWithFontDescriptor(first, 100, nil)
            return (font, CTFontCopyPostScriptName(font) as String)
        }
        FileHandle.standardError.write("Could not read that font file. Using an installed font.\n".data(using: .utf8)!)
    }
    for name in ["CormorantGaramond-SemiBold", "Georgia"] {
        let font = CTFontCreateWithName(name as CFString, 100, nil)
        if (CTFontCopyPostScriptName(font) as String) == name { return (font, name) }
    }
    return (CTFontCreateWithName("Times New Roman" as CFString, 100, nil), "Times New Roman")
}

let (baseFont, fontName) = pickFont()

/// Draws the word centred in the canvas, as wide as `widthShare` of it.
func render(width: Int, height: Int, background: CGColor?, ink inkColor: CGColor, widthShare: CGFloat) -> CGImage {
    let opaque = background != nil
    let info = opaque ? CGImageAlphaInfo.noneSkipLast.rawValue : CGImageAlphaInfo.premultipliedLast.rawValue
    let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: info)!
    if let background {
        context.setFillColor(background)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    }

    func line(size: CGFloat) -> CTLine {
        let font = CTFontCreateCopyWithAttributes(baseFont, size, nil, nil)
        let text = NSAttributedString(string: word, attributes: [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTForegroundColorAttributeName as String): inkColor,
        ])
        return CTLineCreateWithAttributedString(text)
    }

    // Measure the ink at size 100, then scale to the width we want.
    let probe = CTLineGetBoundsWithOptions(line(size: 100), .useGlyphPathBounds)
    let size = 100 * (CGFloat(width) * widthShare) / probe.width
    let final = line(size: size)
    let ink = CTLineGetBoundsWithOptions(final, .useGlyphPathBounds)
    context.textPosition = CGPoint(x: (CGFloat(width) - ink.width) / 2 - ink.minX,
                                   y: (CGFloat(height) - ink.height) / 2 - ink.minY)
    CTLineDraw(final, context)
    return context.makeImage()!
}

func write(_ image: CGImage, to url: URL) {
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { fatalError("Could not write \(url.path)") }
    print("wrote \(url.path) (\(image.width) x \(image.height))")
}

print("font: \(fontName)")

// App icon: square, no rounded corners (iOS rounds them), no transparency.
write(render(width: 1024, height: 1024, background: terracotta, ink: sand, widthShare: 0.64),
      to: assets.appendingPathComponent("AppIcon.appiconset/icon-1024.png"))

// Launch wordmark: 180 x 80 points, clear background (the launch screen
// supplies the sand colour).
for (scale, suffix) in [(1, ""), (2, "@2x"), (3, "@3x")] {
    write(render(width: 180 * scale, height: 80 * scale, background: nil, ink: terracotta, widthShare: 0.86),
          to: assets.appendingPathComponent("LaunchLogo.imageset/launch-logo\(suffix).png"))
}
