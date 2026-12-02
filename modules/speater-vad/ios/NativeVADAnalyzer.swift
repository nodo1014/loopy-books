import AVFoundation
import Accelerate
import CoreMedia
import Foundation

public enum VADAnalyzerError: LocalizedError {
  case invalidURL(String)
  case fileNotFound(String)
  case assetNotReadable
  case noAudioTrack
  case readerInitFailed(String)
  case cancelled

  public var errorDescription: String? {
    switch self {
    case .invalidURL(let raw): return "Invalid audio URL: \(raw)"
    case .fileNotFound(let path): return "Audio file not found: \(path)"
    case .assetNotReadable: return "Asset is not readable or DRM protected"
    case .noAudioTrack: return "No audio track found in asset"
    case .readerInitFailed(let reason): return "AVAssetReader failed: \(reason)"
    case .cancelled: return "Analysis cancelled"
    }
  }
}

public final class NativeVADAnalyzer: @unchecked Sendable {
  public static let shared = NativeVADAnalyzer()

  public struct DecodedEnvelope: Sendable {
    public let rmsFrames: [Float]
    public let rmsDb: [Float]
    public let peakDb: [Float]
    public let framesPerSecond: Int
    public let globalPeakAmp: Float
    public let peakDbMax: Float
  }

  private init() {}

  public static func resolveLocalURL(_ raw: String) -> URL? {
    let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }
    if trimmed.hasPrefix("file://") {
      if let url = URL(string: trimmed) {
        return url
      }
      let stripped = String(trimmed.dropFirst("file://".count))
      return URL(fileURLWithPath: stripped.removingPercentEncoding ?? stripped)
    }
    if trimmed.hasPrefix("/") {
      if FileManager.default.fileExists(atPath: trimmed) {
        return URL(fileURLWithPath: trimmed)
      }
      if let decoded = trimmed.removingPercentEncoding,
         decoded != trimmed,
         FileManager.default.fileExists(atPath: decoded) {
        return URL(fileURLWithPath: decoded)
      }
      return URL(fileURLWithPath: trimmed)
    }
    return URL(string: trimmed)
  }

  public func analyze(
    localUri: String,
    mediaKey: String,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double,
    onPartial: (@Sendable ([SentenceSegment], Double) -> Void)? = nil,
    isCancelled: @Sendable () -> Bool = { false }
  ) async throws -> WaveformAnalysisResult {
    if isCancelled() { throw VADAnalyzerError.cancelled }

    guard let fileURL = Self.resolveLocalURL(localUri) else {
      throw VADAnalyzerError.invalidURL(localUri)
    }
    guard fileURL.isFileURL, FileManager.default.fileExists(atPath: fileURL.path) else {
      throw VADAnalyzerError.fileNotFound(fileURL.path)
    }

    if let cachedWaveform = WaveformCacheManager.shared.loadWaveform(for: mediaKey) {
      let segs = WaveformCacheManager.shared.loadSegments(
        for: mediaKey,
        sensitivity: sensitivity,
        targetDuration: targetDuration
      ) ?? segment(waveform: cachedWaveform, sensitivity: sensitivity, targetDuration: targetDuration)
      WaveformCacheManager.shared.saveSegments(
        segs,
        for: mediaKey,
        sensitivity: sensitivity,
        targetDuration: targetDuration
      )
      return WaveformAnalysisResult(waveform: cachedWaveform, segments: segs)
    }

    let asset = AVURLAsset(url: fileURL)
    let isReadable = try await asset.load(.isReadable)
    let hasProtected = try await asset.load(.hasProtectedContent)
    guard isReadable && !hasProtected else {
      throw VADAnalyzerError.assetNotReadable
    }

    let audioTracks = try await asset.loadTracks(withMediaType: .audio)
    guard let audioTrack = await findDecodableAudioTrack(in: audioTracks) else {
      throw VADAnalyzerError.noAudioTrack
    }

    let cmDuration = try await asset.load(.duration)
    let totalDuration = CMTimeGetSeconds(cmDuration)
    guard totalDuration.isFinite && totalDuration > 0.15 else {
      throw VADAnalyzerError.noAudioTrack
    }
    if isCancelled() { throw VADAnalyzerError.cancelled }

    let decoded = try decodeAudioFrames(
      asset: asset,
      track: audioTrack,
      totalDuration: totalDuration,
      onPartialEnvelope: { partialEnv, partialDur in
        guard let onPartial else { return }
        let partialSegs = self.buildSegments(
          decoded: partialEnv,
          totalDuration: partialDur,
          sensitivity: sensitivity,
          minSilenceDuration: 0.35,
          targetSegmentDuration: targetDuration
        )
        if !partialSegs.isEmpty {
          let progress = totalDuration > 0 ? min(0.95, partialDur / totalDuration) : 0.3
          onPartial(partialSegs, progress)
        }
      },
      isCancelled: isCancelled
    )

    let waveform = makeWaveformData(from: decoded, duration: totalDuration)
    WaveformCacheManager.shared.save(waveform: waveform, for: mediaKey)

    let segments = buildSegments(
      decoded: decoded,
      totalDuration: totalDuration,
      sensitivity: sensitivity,
      minSilenceDuration: 0.35,
      targetSegmentDuration: targetDuration
    )

    WaveformCacheManager.shared.saveSegments(
      segments,
      for: mediaKey,
      sensitivity: sensitivity,
      targetDuration: targetDuration
    )

    return WaveformAnalysisResult(waveform: waveform, segments: segments)
  }

  public func segment(
    waveform: WaveformData,
    sensitivity: SoundDetectionSensitivity,
    targetDuration: Double
  ) -> [SentenceSegment] {
    var globalPeakAmp: Float = 1.0e-4
    if !waveform.amplitudes.isEmpty {
      globalPeakAmp = waveform.amplitudes.max() ?? 1.0e-4
    }
    let env = DecodedEnvelope(
      rmsFrames: waveform.amplitudes,
      rmsDb: waveform.dbLevels,
      peakDb: waveform.peakDBLevels,
      framesPerSecond: waveform.samplesPerSecond,
      globalPeakAmp: max(globalPeakAmp, 1.0e-4),
      peakDbMax: waveform.peakDB
    )
    return buildSegments(
      decoded: env,
      totalDuration: waveform.duration,
      sensitivity: sensitivity,
      minSilenceDuration: 0.35,
      targetSegmentDuration: targetDuration
    )
  }

  // MARK: - Track Discovery & Streaming PCM Decode (xpeater_audio 1:1)

  private func findDecodableAudioTrack(in tracks: [AVAssetTrack]) async -> AVAssetTrack? {
    for track in tracks {
      guard track.mediaType == .audio else { continue }
      let isDecodable = (try? await track.load(.isDecodable)) ?? false
      guard isDecodable else { continue }
      let isPlayable = (try? await track.load(.isPlayable)) ?? true
      guard isPlayable else { continue }

      if let formatDescriptions = try? await track.load(.formatDescriptions), !formatDescriptions.isEmpty {
        var hasIncompatibleCodec = false
        for desc in formatDescriptions {
          let basic = CMAudioFormatDescriptionGetStreamBasicDescription(desc)
          if let formatID = basic?.pointee.mFormatID {
            if formatID == kAudioFormatAC3 || formatID == kAudioFormatEnhancedAC3 || formatID == 0x64747320 {
              hasIncompatibleCodec = true
              break
            }
          }
        }
        if hasIncompatibleCodec { continue }
      }
      return track
    }
    return nil
  }

  private func decodeAudioFrames(
    asset: AVURLAsset,
    track: AVAssetTrack,
    totalDuration: Double,
    onPartialEnvelope: ((DecodedEnvelope, Double) -> Void)?,
    isCancelled: @Sendable () -> Bool
  ) throws -> DecodedEnvelope {
    let framesPerSecond: Int
    let sampleRate: Double
    if totalDuration > 3600.0 {
      framesPerSecond = 20
      sampleRate = 8000.0
    } else if totalDuration > 600.0 {
      framesPerSecond = 25
      sampleRate = 8000.0
    } else {
      framesPerSecond = 40
      sampleRate = 12000.0
    }
    let safeSampleRate = max(8000.0, min(sampleRate, 48000.0))

    let reader: AVAssetReader
    do {
      reader = try AVAssetReader(asset: asset)
    } catch {
      throw VADAnalyzerError.readerInitFailed(error.localizedDescription)
    }

    let outputSettings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVSampleRateKey: safeSampleRate,
      AVNumberOfChannelsKey: 1,
      AVLinearPCMBitDepthKey: 32,
      AVLinearPCMIsFloatKey: true,
      AVLinearPCMIsBigEndianKey: false,
    ]
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: outputSettings)
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else {
      throw VADAnalyzerError.readerInitFailed("Cannot add audio track output")
    }
    reader.add(output)
    guard reader.startReading() else {
      throw VADAnalyzerError.readerInitFailed(reader.error?.localizedDescription ?? "startReading failed")
    }

    let samplesPerFrame = max(1, Int(safeSampleRate / Double(framesPerSecond)))
    let frameLen = vDSP_Length(samplesPerFrame)
    let eps: Float = 1.0e-5

    let estimatedFrames = max(1, Int(ceil(totalDuration * Double(framesPerSecond))))
    var rmsFrames: [Float] = []
    rmsFrames.reserveCapacity(estimatedFrames)
    var peakFrames: [Float] = []
    peakFrames.reserveCapacity(estimatedFrames)
    var remainder: [Float] = []
    remainder.reserveCapacity(samplesPerFrame * 2)

    let firstEmitThreshold = framesPerSecond * 35
    let secondEmitThreshold = framesPerSecond * 120
    var didEmitFirst = false
    var didEmitSecond = false

    while reader.status == .reading {
      if isCancelled() {
        reader.cancelReading()
        throw VADAnalyzerError.cancelled
      }
      guard let sampleBuffer = output.copyNextSampleBuffer() else { break }
      guard let blockBuffer = CMSampleBufferGetDataBuffer(sampleBuffer) else { continue }

      var totalBytes = 0
      var dataPtr: UnsafeMutablePointer<Int8>?
      let status = CMBlockBufferGetDataPointer(
        blockBuffer,
        atOffset: 0,
        lengthAtOffsetOut: nil,
        totalLengthOut: &totalBytes,
        dataPointerOut: &dataPtr
      )
      guard status == kCMBlockBufferNoErr, let dataPtr, totalBytes >= MemoryLayout<Float>.size else {
        continue
      }

      let floatCount = totalBytes / MemoryLayout<Float>.size
      let floatPtr = UnsafeRawPointer(dataPtr).bindMemory(to: Float.self, capacity: floatCount)
      var offset = 0

      if !remainder.isEmpty {
        let needed = samplesPerFrame - remainder.count
        if floatCount >= needed {
          remainder.append(contentsOf: UnsafeBufferPointer(start: floatPtr, count: needed))
          offset += needed
          let (rms, peak) = measureFrame(remainder, eps: eps)
          rmsFrames.append(rms)
          peakFrames.append(peak)
          remainder.removeAll(keepingCapacity: true)
        } else {
          remainder.append(contentsOf: UnsafeBufferPointer(start: floatPtr, count: floatCount))
          offset = floatCount
        }
      }

      while offset + samplesPerFrame <= floatCount {
        let ptr = floatPtr.advanced(by: offset)
        var rms: Float = 0
        var peak: Float = 0
        vDSP_rmsqv(ptr, 1, &rms, frameLen)
        vDSP_maxmgv(ptr, 1, &peak, frameLen)
        rmsFrames.append(max(rms, eps))
        peakFrames.append(max(peak, eps))
        offset += samplesPerFrame
      }

      if offset < floatCount {
        remainder.append(contentsOf: UnsafeBufferPointer(start: floatPtr.advanced(by: offset), count: floatCount - offset))
      }

      if !didEmitFirst, rmsFrames.count >= firstEmitThreshold {
        didEmitFirst = true
        if let onPartialEnvelope {
          let partialDur = Double(rmsFrames.count) / Double(framesPerSecond)
          let env = makeEnvelope(rmsFrames: rmsFrames, peakFrames: peakFrames, framesPerSecond: framesPerSecond, eps: eps)
          onPartialEnvelope(env, partialDur)
        }
      } else if !didEmitSecond, rmsFrames.count >= secondEmitThreshold {
        didEmitSecond = true
        if let onPartialEnvelope {
          let partialDur = Double(rmsFrames.count) / Double(framesPerSecond)
          let env = makeEnvelope(rmsFrames: rmsFrames, peakFrames: peakFrames, framesPerSecond: framesPerSecond, eps: eps)
          onPartialEnvelope(env, partialDur)
        }
      }
    }

    if !remainder.isEmpty {
      let (rms, peak) = measureFrame(remainder, eps: eps)
      rmsFrames.append(rms)
      peakFrames.append(peak)
    }

    guard reader.status != .failed, !rmsFrames.isEmpty else {
      throw VADAnalyzerError.readerInitFailed(reader.error?.localizedDescription ?? "No audio frames decoded")
    }
    return makeEnvelope(rmsFrames: rmsFrames, peakFrames: peakFrames, framesPerSecond: framesPerSecond, eps: eps)
  }

  private func makeEnvelope(
    rmsFrames: [Float],
    peakFrames: [Float],
    framesPerSecond: Int,
    eps: Float
  ) -> DecodedEnvelope {
    let rmsDb = convertToDecibels(rmsFrames)
    let peakDb = convertToDecibels(peakFrames)
    var globalPeakAmp: Float = eps
    vDSP_maxv(rmsFrames, 1, &globalPeakAmp, vDSP_Length(rmsFrames.count))
    var peakDbMax: Float = -100.0
    vDSP_maxv(peakDb, 1, &peakDbMax, vDSP_Length(peakDb.count))

    return DecodedEnvelope(
      rmsFrames: rmsFrames,
      rmsDb: rmsDb,
      peakDb: peakDb,
      framesPerSecond: framesPerSecond,
      globalPeakAmp: globalPeakAmp,
      peakDbMax: peakDbMax
    )
  }

  // Exact xpeater_audio Global-Peak Linear Scaling (Zero artificial compression/boost)
  private func makeWaveformData(from decoded: DecodedEnvelope, duration: Double) -> WaveformData {
    let totalCount = decoded.rmsFrames.count
    var noiseFloorDb: Float = -50.0
    if totalCount > 0 {
      let sorted = decoded.rmsDb.sorted()
      let bottom = max(1, totalCount / 5)
      noiseFloorDb = sorted.prefix(bottom).reduce(0, +) / Float(bottom)
    }
    let denom = max(decoded.globalPeakAmp, 1.0e-4)
    var amps = [Float](repeating: 0, count: totalCount)
    var scale = 1.0 / denom
    vDSP_vsmul(decoded.rmsFrames, 1, &scale, &amps, 1, vDSP_Length(totalCount))

    return WaveformData(
      amplitudes: amps,
      dbLevels: decoded.rmsDb,
      peakDBLevels: decoded.peakDb,
      duration: duration,
      samplesPerSecond: decoded.framesPerSecond,
      averageNoiseFloorDB: noiseFloorDb,
      peakDB: decoded.peakDbMax
    )
  }

  private func measureFrame(_ samples: [Float], eps: Float) -> (Float, Float) {
    var rms: Float = 0
    var peak: Float = 0
    samples.withUnsafeBufferPointer { buf in
      vDSP_rmsqv(buf.baseAddress!, 1, &rms, vDSP_Length(buf.count))
      vDSP_maxmgv(buf.baseAddress!, 1, &peak, vDSP_Length(buf.count))
    }
    return (max(rms, eps), max(peak, eps))
  }

  private func convertToDecibels(_ amplitudes: [Float]) -> [Float] {
    var db = [Float](repeating: -100.0, count: amplitudes.count)
    var ref: Float = 1.0
    var minDB: Float = -100.0
    var maxDB: Float = 0.0
    let count = vDSP_Length(amplitudes.count)
    amplitudes.withUnsafeBufferPointer { inBuf in
      db.withUnsafeMutableBufferPointer { outBuf in
        vDSP_vdbcon(inBuf.baseAddress!, 1, &ref, outBuf.baseAddress!, 1, count, 1)
        vDSP_vclip(outBuf.baseAddress!, 1, &minDB, &maxDB, outBuf.baseAddress!, 1, count)
      }
    }
    return db
  }

  // MARK: - VAD Segmentation & Valley Split (xpeater_audio 1:1)

  internal func buildSegments(
    decoded: DecodedEnvelope,
    totalDuration: Double,
    sensitivity: SoundDetectionSensitivity,
    minSilenceDuration: Double,
    targetSegmentDuration: Double
  ) -> [SentenceSegment] {
    let totalFrames = decoded.rmsDb.count
    guard totalFrames > 0, decoded.peakDbMax > -75.0 else { return [] }

    let silenceThresholdDb = sensitivity.thresholdDb
    let frameDur = totalDuration / Double(totalFrames)
    let sortedDb = decoded.rmsDb.sorted()
    let bottomCount = max(1, totalFrames / 5)
    let noiseFloorDb = sortedDb.prefix(bottomCount).reduce(0, +) / Float(bottomCount)
    let peakHeadroom = max(-6.0, min(0.0, decoded.peakDbMax + 12.0))
    let enterThreshold = max(noiseFloorDb + sensitivity.snrMarginDb, silenceThresholdDb + peakHeadroom)
    let exitThreshold = enterThreshold - sensitivity.exitHysteresisDb

    let backScanFrames = max(1, Int(sensitivity.backScanSeconds / frameDur))
    var runs: [(start: Int, end: Int)] = []
    var active = false
    var runStart = 0

    for idx in 0..<totalFrames {
      let entryDb = max(decoded.rmsDb[idx], decoded.peakDb[idx])
      if active {
        if decoded.rmsDb[idx] < exitThreshold {
          runs.append((runStart, max(runStart, idx - 1)))
          active = false
        }
      } else if entryDb >= enterThreshold {
        active = true
        var back = idx
        while back > 0,
              back > idx - backScanFrames,
              max(decoded.rmsDb[back - 1], decoded.peakDb[back - 1]) >= exitThreshold {
          back -= 1
        }
        runStart = back
      }
    }
    if active {
      runs.append((runStart, totalFrames - 1))
    }

    let minSilenceFrames = max(1, Int(max(0.12, minSilenceDuration) / frameDur))
    let minSpeechFrames = max(1, Int(0.20 / frameDur))
    var merged: [(start: Int, end: Int)] = []
    for run in runs {
      if let last = merged.last, run.start <= last.end + minSilenceFrames {
        merged[merged.count - 1].end = max(last.end, run.end)
      } else {
        merged.append(run)
      }
    }
    merged.removeAll { ($0.end - $0.start) < minSpeechFrames }

    if merged.isEmpty {
      merged = [(0, totalFrames - 1)]
    }

    let splitRanges: [(start: Int, end: Int)]
    if targetSegmentDuration > 0.5 {
      splitRanges = splitLongBlocksAtValleys(
        blocks: merged,
        rmsDb: decoded.rmsDb,
        frameDur: frameDur,
        targetDuration: max(2.0, targetSegmentDuration)
      )
    } else {
      splitRanges = merged
    }

    var segments: [SentenceSegment] = []
    segments.reserveCapacity(splitRanges.count)

    for (idx, range) in splitRanges.enumerated() {
      let rawStart = Double(range.start) * frameDur
      let rawEnd = min(totalDuration, Double(range.end + 1) * frameDur)

      let leadPad: Double = {
        if idx > 0 {
          let prevRawEnd = min(totalDuration, Double(splitRanges[idx - 1].end + 1) * frameDur)
          let gap = max(0.0, rawStart - prevRawEnd)
          return gap >= 0.10 ? min(0.03, gap * 0.18) : 0.0
        }
        return min(0.04, rawStart)
      }()

      let trailPad: Double = {
        if idx + 1 < splitRanges.count {
          let nextRawStart = Double(splitRanges[idx + 1].start) * frameDur
          let gap = max(0.0, nextRawStart - rawEnd)
          return gap >= 0.10 ? min(0.04, gap * 0.20) : 0.0
        }
        return min(0.05, max(0.0, totalDuration - rawEnd))
      }()

      let segStart = max(0.0, rawStart - leadPad)
      let segEnd = min(totalDuration, rawEnd + trailPad)
      guard segEnd - segStart >= 0.20 else { continue }

      segments.append(SentenceSegment(index: idx, start: segStart, end: segEnd))
    }
    return segments
  }

  private func splitLongBlocksAtValleys(
    blocks: [(start: Int, end: Int)],
    rmsDb: [Float],
    frameDur: Double,
    targetDuration: Double
  ) -> [(start: Int, end: Int)] {
    let totalFrames = rmsDb.count
    let maxFrames = max(6, Int((targetDuration * 1.35) / frameDur))
    let minWinFrames = max(3, Int((targetDuration * 0.70) / frameDur))
    let halfBreathGap = max(2, Int(0.11 / frameDur))
    var output: [(start: Int, end: Int)] = []

    for block in blocks {
      var cursor = block.start
      while (block.end - cursor) > maxFrames {
        let winStart = min(block.end, cursor + minWinFrames)
        let winEnd = min(block.end, cursor + maxFrames)
        var bestFrame = (winStart + winEnd) / 2
        var lowestDb: Float = 100.0
        if winStart <= winEnd {
          for f in winStart...winEnd {
            let prev = rmsDb[max(0, f - 1)]
            let cur = rmsDb[min(totalFrames - 1, f)]
            let next = rmsDb[min(totalFrames - 1, f + 1)]
            let smooth = (prev + cur + next) / 3.0
            if smooth < lowestDb {
              lowestDb = smooth
              bestFrame = f
            }
          }
        }
        var leftEnd = max(cursor + 1, bestFrame - halfBreathGap)
        while leftEnd > cursor + 2, rmsDb[leftEnd] <= lowestDb + 3.0 {
          leftEnd -= 1
        }
        var rightStart = min(block.end, bestFrame + halfBreathGap + 1)
        while rightStart < block.end - 2, rmsDb[rightStart] <= lowestDb + 3.0 {
          rightStart += 1
        }

        output.append((cursor, leftEnd))
        cursor = rightStart
      }
      if cursor <= block.end {
        output.append((cursor, block.end))
      }
    }
    return output
  }
}
