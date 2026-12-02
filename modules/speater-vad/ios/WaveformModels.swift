import Foundation

public struct SentenceSegment: Codable, Equatable, Sendable {
  public let id: String
  public let start: Double
  public let end: Double

  public init(id: String, start: Double, end: Double) {
    self.id = id
    self.start = start
    self.end = end
  }

  public init(index: Int, start: Double, end: Double) {
    self.id = "seg_\(index)_\(Int((start * 1000.0).rounded()))"
    self.start = start
    self.end = end
  }

  public var duration: Double {
    max(0.0, end - start)
  }

  public func toDictionary() -> [String: Any] {
    [
      "id": id,
      "start": start,
      "end": end,
    ]
  }
}

public struct WaveformData: Codable, Sendable {
  public let amplitudes: [Float]
  public let dbLevels: [Float]
  public let peakDBLevels: [Float]
  public let duration: Double
  public let samplesPerSecond: Int
  public let averageNoiseFloorDB: Float
  public let peakDB: Float

  public init(
    amplitudes: [Float],
    dbLevels: [Float],
    peakDBLevels: [Float],
    duration: Double,
    samplesPerSecond: Int,
    averageNoiseFloorDB: Float,
    peakDB: Float
  ) {
    self.amplitudes = amplitudes
    self.dbLevels = dbLevels
    self.peakDBLevels = peakDBLevels
    self.duration = duration
    self.samplesPerSecond = samplesPerSecond
    self.averageNoiseFloorDB = averageNoiseFloorDB
    self.peakDB = peakDB
  }
}

public enum SoundDetectionSensitivity: String, Codable, CaseIterable, Sendable {
  case noisy
  case normal
  case quiet

  public static func from(_ raw: String?) -> SoundDetectionSensitivity {
    switch raw {
    case "veryNoisy", "noisy":
      return .noisy
    case "quiet", "veryQuiet":
      return .quiet
    case "normal", nil:
      return .normal
    default:
      return .normal
    }
  }

  public static func from(thresholdDb: Float) -> SoundDetectionSensitivity {
    switch thresholdDb {
    case ..<(-41.0): return .quiet
    case -41.0 ..< -35.0: return .normal
    default: return .noisy
    }
  }

  public var thresholdDb: Float {
    switch self {
    case .noisy: return -32.0
    case .normal: return -38.0
    case .quiet: return -44.0
    }
  }

  public var snrMarginDb: Float {
    switch self {
    case .noisy: return 12.0
    case .normal: return 10.0
    case .quiet: return 8.0
    }
  }

  public var exitHysteresisDb: Float {
    switch self {
    case .noisy: return 3.8
    case .normal: return 4.5
    case .quiet: return 5.0
    }
  }

  public var backScanSeconds: Double {
    switch self {
    case .noisy: return 0.10
    case .normal: return 0.12
    case .quiet: return 0.16
    }
  }
}

public struct WaveformAnalysisResult: Sendable {
  public let waveform: WaveformData
  public let segments: [SentenceSegment]
}
