import CryptoKit
import Foundation

private final class WaveformCacheBox: NSObject {
  let waveform: WaveformData

  init(_ waveform: WaveformData) {
    self.waveform = waveform
  }
}

public final class WaveformCacheManager: @unchecked Sendable {
  public static let shared = WaveformCacheManager()

  private let lock = NSLock()
  private let memoryCache: NSCache<NSString, WaveformCacheBox> = {
    let cache = NSCache<NSString, WaveformCacheBox>()
    cache.countLimit = 8
    return cache
  }()
  private var segmentCache: [String: [SentenceSegment]] = [:]
  private let diskDirectory: URL

  private init() {
    let baseCaches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
      ?? URL(fileURLWithPath: NSTemporaryDirectory())
    let dir = baseCaches.appendingPathComponent("VoiceCast/WaveformCache_v4", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    self.diskDirectory = dir
  }

  public func sha256Hex(_ key: String) -> String {
    let digest = SHA256.hash(data: Data(key.utf8))
    return digest.map { String(format: "%02x", $0) }.joined()
  }

  private func waveformURL(for mediaKey: String) -> URL {
    diskDirectory.appendingPathComponent("\(sha256Hex(mediaKey)).wave")
  }

  private func segmentsURL(for mediaKey: String, configKey: String) -> URL {
    diskDirectory.appendingPathComponent("\(sha256Hex(mediaKey))_\(sha256Hex(configKey)).segs")
  }

  public func hasWaveform(for mediaKey: String) -> Bool {
    guard !mediaKey.isEmpty else { return false }
    if memoryCache.object(forKey: mediaKey as NSString) != nil {
      return true
    }
    return FileManager.default.fileExists(atPath: waveformURL(for: mediaKey).path)
  }

  public func save(waveform: WaveformData, for mediaKey: String) {
    guard !mediaKey.isEmpty else { return }
    memoryCache.setObject(WaveformCacheBox(waveform), forKey: mediaKey as NSString)
    let fileURL = waveformURL(for: mediaKey)
    DispatchQueue.global(qos: .utility).async {
      if let data = try? JSONEncoder().encode(waveform) {
        try? data.write(to: fileURL, options: .atomic)
      }
    }
  }

  public func loadWaveform(for mediaKey: String) -> WaveformData? {
    guard !mediaKey.isEmpty else { return nil }
    if let box = memoryCache.object(forKey: mediaKey as NSString) {
      return box.waveform
    }
    let fileURL = waveformURL(for: mediaKey)
    guard let data = try? Data(contentsOf: fileURL),
          let decoded = try? JSONDecoder().decode(WaveformData.self, from: data) else {
      return nil
    }
    memoryCache.setObject(WaveformCacheBox(decoded), forKey: mediaKey as NSString)
    return decoded
  }

  public func saveSegments(
    _ segments: [SentenceSegment],
    for mediaKey: String,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double
  ) {
    guard !mediaKey.isEmpty else { return }
    let configKey = "\(sensitivity.rawValue)_\(Int((targetDuration * 10.0).rounded()))"
    lock.lock()
    segmentCache[mediaKey] = segments
    if segmentCache.count > 12, let firstKey = segmentCache.keys.first, firstKey != mediaKey {
      segmentCache.removeValue(forKey: firstKey)
    }
    lock.unlock()

    let fileURL = segmentsURL(for: mediaKey, configKey: configKey)
    DispatchQueue.global(qos: .utility).async {
      if let data = try? JSONEncoder().encode(segments) {
        try? data.write(to: fileURL, options: .atomic)
      }
    }
  }

  public func loadLatestMemorySegments(for mediaKey: String) -> [SentenceSegment]? {
    lock.lock()
    defer { lock.unlock() }
    return segmentCache[mediaKey]
  }

  public func loadSegments(
    for mediaKey: String,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double
  ) -> [SentenceSegment]? {
    guard !mediaKey.isEmpty else { return nil }
    let configKey = "\(sensitivity.rawValue)_\(Int((targetDuration * 10.0).rounded()))"
    let fileURL = segmentsURL(for: mediaKey, configKey: configKey)
    guard let data = try? Data(contentsOf: fileURL),
          let decoded = try? JSONDecoder().decode([SentenceSegment].self, from: data) else {
      return nil
    }
    lock.lock()
    segmentCache[mediaKey] = decoded
    lock.unlock()
    return decoded
  }

  public func clearAll() {
    memoryCache.removeAllObjects()
    lock.lock()
    segmentCache.removeAll()
    lock.unlock()
    if let files = try? FileManager.default.contentsOfDirectory(at: diskDirectory, includingPropertiesForKeys: nil) {
      for url in files {
        try? FileManager.default.removeItem(at: url)
      }
    }
  }
}
