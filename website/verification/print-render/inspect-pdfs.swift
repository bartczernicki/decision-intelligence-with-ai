// Offline PDF QA only: PDFKit reads the original PDFs; renders are new PNGs.
import Foundation
import PDFKit
import AppKit
import CryptoKit

let root = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : FileManager.default.currentDirectoryPath)
let verification = root.appendingPathComponent("website/verification")
let output = verification.appendingPathComponent("print-render")
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
var results: [[String: Any]] = []
for state in ["folded", "expanded"] {
    let filename = "print-\(state)-1b.pdf"
    let file = verification.appendingPathComponent(filename)
    guard let document = PDFDocument(url: file) else { fatalError("Cannot read \(file.path)") }
    var pages: [[String: Any]] = []
    var allText: [String] = []
    for index in 0..<document.pageCount {
        guard let page = document.page(at: index) else { fatalError("Missing PDF page") }
        let text = page.string ?? ""
        let bounds = page.bounds(for: .mediaBox)
        allText.append(text)
        let image = page.thumbnail(of: NSSize(width: bounds.width * 100 / 72, height: bounds.height * 100 / 72), for: .mediaBox)
        guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff), let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("Cannot render PDF page") }
        let pngName = "\(state)-\(String(format: "%02d", index + 1)).png"
        try png.write(to: output.appendingPathComponent(pngName))
        pages.append(["page": index + 1, "mediaBoxPoints": [bounds.width, bounds.height], "textLength": text.count,
                      "render": "print-render/\(pngName)", "pixelWidth": bitmap.pixelsWide, "pixelHeight": bitmap.pixelsHigh,
                      "text": text])
    }
    let text = allText.joined(separator: "\n\n")
    try text.write(to: output.appendingPathComponent("\(state)-text.txt"), atomically: true, encoding: .utf8)
    let normalized = text.unicodeScalars.filter { !CharacterSet.whitespacesAndNewlines.contains($0) }.map(String.init).joined()
    let hash = SHA256.hash(data: Data(normalized.utf8)).map { String(format: "%02x", $0) }.joined()
    results.append(["file": filename, "pageCount": document.pageCount, "textLength": text.count,
                    "normalizedTextSha256": hash, "pages": pages])
}
let json = try JSONSerialization.data(withJSONObject: ["engine": "macOS PDFKit/CoreGraphics, offline", "renderDpi": 100, "documents": results], options: [.prettyPrinted, .sortedKeys])
try json.write(to: output.appendingPathComponent("extraction.json"))
for document in results { print("\(document["file"]!): \(document["pageCount"]!) pages, \(document["textLength"]!) characters, SHA256 \(document["normalizedTextSha256"]!)") }
