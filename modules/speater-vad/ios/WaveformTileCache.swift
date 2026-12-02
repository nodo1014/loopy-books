import CoreGraphics
import Foundation
import SwiftUI

public enum SpeaterThemeTokens {
  public static let lightTrackBg = Color(red: 0.94, green: 0.94, blue: 0.96)
  public static let darkTrackBg = Color(red: 16 / 255.0, green: 16 / 255.0, blue: 18 / 255.0)
  public static let lightAccent = Color(red: 0.08, green: 0.45, blue: 0.95)
  public static let darkAccent = Color(red: 56 / 255.0, green: 189 / 255.0, blue: 248 / 255.0)
  public static let textPrimary = Color(red: 0.09, green: 0.10, blue: 0.12)
  public static let textSecondary = Color(red: 0.42, green: 0.45, blue: 0.50)
  public static let separator = Color.black.opacity(0.18)
  public static let playerCard = Color(red: 0x2C / 255.0, green: 0x2C / 255.0, blue: 0x2E / 255.0)
  public static let playerCardElevated = Color(red: 0x3A / 255.0, green: 0x3A / 255.0, blue: 0x3C / 255.0)
  public static let playerHairline = Color.white.opacity(0.12)
  public static let playerText = Color.white
  public static let playerTextSecondary = Color.white.opacity(0.65)
}

@MainActor
public final class WaveformTileCache {
  public static let shared = WaveformTileCache()
  public nonisolated static let tileDuration: Double = 10.0

  public enum TileType: Int, Hashable, Sendable {
    case `default`
    case activePlayed
    case activeUnplayed
  }

  private struct CacheKey: Hashable, Sendable {
    let mediaHash: Int
    let tileIndex: Int
    let ppsInt: Int
    let heightInt: Int
    let scaleBucket: Int
    let tileType: TileType
    let isLightMode: Bool
  }

  private var cache: [CacheKey: CGImage] = [:]
  private var accessOrder: [CacheKey] = []
  private let maxTileCount = 90

  private init() {}

  public func clear() {
    cache.removeAll(keepingCapacity: true)
    accessOrder.removeAll(keepingCapacity: true)
  }

  public func tileImage(
    mediaKey: String,
    waveform: WaveformData,
    tileIndex: Int,
    pointsPerSecond: CGFloat,
    waveformAreaH: CGFloat,
    tileType: TileType = .default,
    scale: CGFloat = 2.0,
    isLightMode: Bool = false
  ) -> CGImage? {
    guard !waveform.amplitudes.isEmpty, waveform.duration > 0 else { return nil }

    let ppsInt = Int(round(pointsPerSecond * 10.0))
    let heightInt = Int(round(waveformAreaH * 10.0))
    var hasher = Hasher()
    hasher.combine(mediaKey)
    hasher.combine(waveform.amplitudes.count)
    hasher.combine(waveform.duration)
    let mediaHash = hasher.finalize()

    let key = CacheKey(
      mediaHash: mediaHash,
      tileIndex: tileIndex,
      ppsInt: ppsInt,
      heightInt: heightInt,
      scaleBucket: Int(round(scale * 10.0)),
      tileType: tileType,
      isLightMode: isLightMode
    )

    if let existing = cache[key] {
      return existing
    }

    let image = Self.renderTile(
      waveform: waveform,
      tileIndex: tileIndex,
      pointsPerSecond: pointsPerSecond,
      waveformAreaH: waveformAreaH,
      tileType: tileType,
      scale: scale,
      isLightMode: isLightMode
    )

    if let img = image {
      if cache.count >= maxTileCount, !accessOrder.isEmpty {
        let oldest = accessOrder.removeFirst()
        cache.removeValue(forKey: oldest)
      }
      cache[key] = img
      accessOrder.append(key)
    }

    return image
  }

  private static func renderTile(
    waveform: WaveformData,
    tileIndex: Int,
    pointsPerSecond: CGFloat,
    waveformAreaH: CGFloat,
    tileType: TileType,
    scale: CGFloat,
    isLightMode: Bool
  ) -> CGImage? {
    let tileDuration = Self.tileDuration
    let tileStartTime = Double(tileIndex) * tileDuration
    let tileEndTime = min(waveform.duration, tileStartTime + tileDuration)
    guard tileStartTime < waveform.duration else { return nil }

    let colWidth: CGFloat = 1.0
    let colSpacing: CGFloat = 0.5
    let colStep = colWidth + colSpacing
    let maxH = max(4.0, waveformAreaH - 1.0)

    let tileWidth = CGFloat(tileDuration) * pointsPerSecond
    let widthPx = max(1, Int(ceil(tileWidth * scale)))
    let heightPx = max(1, Int(ceil(waveformAreaH * scale)))

    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
      data: nil,
      width: widthPx,
      height: heightPx,
      bitsPerComponent: 8,
      bytesPerRow: widthPx * 4,
      space: colorSpace,
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return nil }

    let totalBars = waveform.amplitudes.count
    let samplesPerSec = Double(totalBars) / waveform.duration
    let timePerBar = Double(colStep / pointsPerSecond)
    guard timePerBar > 0 else { return nil }
    let effectivePeak = max(0.04, CGFloat(waveform.amplitudes.max() ?? 1.0))

    let inactiveBarsColor = isLightMode
      ? CGColor(gray: 0.0, alpha: 0.38)
      : CGColor(gray: 1.0, alpha: 0.52)
    let activePlayedColor = isLightMode
      ? CGColor(red: 0.08, green: 0.45, blue: 0.95, alpha: 1.0)
      : CGColor(red: 56 / 255, green: 189 / 255, blue: 248 / 255, alpha: 1.0)
    let activeUnplayedColor = isLightMode
      ? CGColor(gray: 0.0, alpha: 0.75)
      : CGColor(gray: 1.0, alpha: 0.35)

    var rects: [CGRect] = []
    var t = tileStartTime
    while t <= tileEndTime + (timePerBar * 0.5) {
      let relativeT = t - tileStartTime
      let barX = CGFloat(relativeT) * pointsPerSecond

      let startSample = max(0, min(totalBars - 1, Int(t * samplesPerSec)))
      let endSample = max(0, min(totalBars - 1, Int((t + timePerBar) * samplesPerSec)))

      var peakAmp: Float = 0.0
      if startSample <= endSample {
        for s in startSample...endSample {
          let amp = waveform.amplitudes[s]
          if amp > peakAmp { peakAmp = amp }
        }
      } else {
        peakAmp = waveform.amplitudes[startSample]
      }

      let rawAmp = CGFloat(max(0.0, min(1.0, peakAmp)))
      let normalizedAmp = min(1.0, rawAmp / effectivePeak)
      if normalizedAmp > 0.015 {
        let displayAmp = pow(normalizedAmp, 0.82)
        let barH = max(1.5, maxH * displayAmp)

        let rectPx = CGRect(
          x: (barX - (colWidth / 2.0)) * scale,
          y: 0,
          width: colWidth * scale,
          height: barH * scale
        )
        rects.append(rectPx)
      }
      t += timePerBar
    }

    if !rects.isEmpty {
      switch tileType {
      case .default:
        ctx.setFillColor(inactiveBarsColor)
      case .activePlayed:
        ctx.setFillColor(activePlayedColor)
      case .activeUnplayed:
        ctx.setFillColor(activeUnplayedColor)
      }
      ctx.fill(rects)
    }

    return ctx.makeImage()
  }
}
