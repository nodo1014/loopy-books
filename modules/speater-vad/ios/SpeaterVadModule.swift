import ExpoModulesCore
import Foundation

private final class AnalysisCancellationState: @unchecked Sendable {
  private let lock = NSLock()
  private var activeGeneration: Int = 0
  private var cancelledKeys: Set<String> = []
  private var sttGeneration: UInt64 = 0
  private var activeSttTask: Task<Void, Never>?

  func beginNewAnalysis(for mediaKey: String) -> Int {
    lock.lock()
    defer { lock.unlock() }
    activeGeneration += 1
    cancelledKeys.remove(mediaKey)
    return activeGeneration
  }

  func cancel(mediaKey: String?) {
    lock.lock()
    defer { lock.unlock() }
    if let mediaKey, !mediaKey.isEmpty {
      cancelledKeys.insert(mediaKey)
    } else {
      activeGeneration += 1
    }
  }

  func isCancelled(generation: Int, mediaKey: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return generation != activeGeneration || cancelledKeys.contains(mediaKey)
  }

  func beginNewSTT(task: Task<Void, Never>? = nil) -> UInt64 {
    let previousTask: Task<Void, Never>? = lock.withLock {
      sttGeneration &+= 1
      let prev = activeSttTask
      activeSttTask = task
      return prev
    }
    previousTask?.cancel()
    return lock.withLock { sttGeneration }
  }

  func setSTTTask(_ task: Task<Void, Never>, for generation: UInt64) {
    let shouldCancel = lock.withLock { () -> Bool in
      if sttGeneration != generation {
        return true
      }
      activeSttTask = task
      return false
    }
    if shouldCancel {
      task.cancel()
    }
  }

  func clearSTTTask(for generation: UInt64) {
    lock.withLock {
      if sttGeneration == generation {
        activeSttTask = nil
      }
    }
  }

  func cancelSTT() {
    let previousTask: Task<Void, Never>? = lock.withLock {
      sttGeneration &+= 1
      let prev = activeSttTask
      activeSttTask = nil
      return prev
    }
    previousTask?.cancel()
  }

  func isSTTActive(generation: UInt64) -> Bool {
    lock.withLock { sttGeneration == generation }
  }
}

public final class SpeaterVadModule: Module {
  private let cancellation = AnalysisCancellationState()

  public func definition() -> ModuleDefinition {
    Name("SpeaterVad")

    Events(
      "onPartialSegments",
      "onAnalysisProgress",
      "onTranscriptionProgress",
      "onTranscriptionPartial",
      "onHardwareKeyDown"
    )

    OnStartObserving("onHardwareKeyDown") {
      DispatchQueue.main.async { [weak self] in
        HardwareKeyListener.shared.start { key, isRepeat in
          self?.sendEvent("onHardwareKeyDown", [
            "key": key,
            "repeat": isRepeat,
          ])
        }
      }
    }

    OnStopObserving("onHardwareKeyDown") {
      DispatchQueue.main.async {
        HardwareKeyListener.shared.stop()
      }
    }

    OnDestroy {
      DispatchQueue.main.async {
        HardwareKeyListener.shared.stop()
      }
    }

    AsyncFunction("getDeviceCapabilityAsync") { () -> [String: Any] in
      [
        "isUltraLowMemoryDevice": DeviceCapabilityService.isUltraLowMemoryDevice,
        "isLowMemoryDevice": DeviceCapabilityService.isLowMemoryDevice,
        "physicalMemoryGB": DeviceCapabilityService.physicalMemoryGB,
        "supportedLocales": DeviceCapabilityService.getSupportedSpeechLocales(),
      ]
    }

    AsyncFunction("transcribeAudioAsync") { (
      localUri: String,
      localeIdentifier: String,
      promise: Promise
    ) in
      guard let fileURL = NativeVADAnalyzer.resolveLocalURL(localUri) else {
        promise.reject("E_STT_FAILED", SpeechTranscriptionError.invalidMediaFile.localizedDescription)
        return
      }
      let sttGeneration = self.cancellation.beginNewSTT()
      SpeechTranscriptionEngine.shared.cancel()

      let task = Task.detached(priority: .userInitiated) { [weak self] in
        defer {
          self?.cancellation.clearSTTTask(for: sttGeneration)
        }
        do {
          let result = try await SpeechTranscriptionEngine.shared.transcribe(
            mediaURL: fileURL,
            localeIdentifier: localeIdentifier,
            progressHandler: { [weak self] progress, statusText in
              guard let self, self.cancellation.isSTTActive(generation: sttGeneration) else { return }
              self.sendEvent("onTranscriptionProgress", [
                "progress": progress,
                "statusText": statusText,
              ])
            },
            partialHandler: { [weak self] partialSentences in
              guard let self, self.cancellation.isSTTActive(generation: sttGeneration) else { return }
              self.sendEvent("onTranscriptionPartial", [
                "sentences": partialSentences.map { $0.toDictionary() },
              ])
            }
          )

          promise.resolve([
            "vttText": result.vttText,
            "srtText": result.srtText,
            "sentences": result.sentences.map { $0.toDictionary() },
            "audioDuration": result.audioDuration,
          ])
        } catch is CancellationError {
          promise.reject("E_STT_CANCELLED", "Transcription cancelled")
        } catch {
          promise.reject("E_STT_FAILED", error.localizedDescription)
        }
      }
      self.cancellation.setSTTTask(task, for: sttGeneration)
    }

    Function("cancelTranscription") {
      self.cancellation.cancelSTT()
      SpeechTranscriptionEngine.shared.cancel()
    }

    AsyncFunction("prepareTranscriptionChunksAsync") { (localUri: String, promise: Promise) in
      guard let fileURL = NativeVADAnalyzer.resolveLocalURL(localUri) else {
        promise.reject("E_VAD_CHUNKS", SpeechTranscriptionError.invalidMediaFile.localizedDescription)
        return
      }
      Task.detached(priority: .userInitiated) {
        do {
          let result = try await SpeechTranscriptionEngine.shared.prepareVadSpeechChunks(mediaURL: fileURL)
          promise.resolve([
            "chunks": result.chunks.map { ["start": $0.start, "end": $0.end] },
            "audioDuration": result.audioDuration,
          ])
        } catch {
          promise.reject("E_VAD_CHUNKS", error.localizedDescription)
        }
      }
    }

    AsyncFunction("exportChunkToWavAsync") { (
      localUri: String,
      startSec: Double,
      endSec: Double,
      promise: Promise
    ) in
      guard let fileURL = NativeVADAnalyzer.resolveLocalURL(localUri) else {
        promise.reject("E_WAV_EXPORT", SpeechTranscriptionError.invalidMediaFile.localizedDescription)
        return
      }
      Task.detached(priority: .userInitiated) {
        do {
          let wavURL = try await SpeechTranscriptionEngine.shared.exportAudioSliceWav16k(
            mediaURL: fileURL,
            startTime: startSec,
            endTime: endSec
          )
          promise.resolve(wavURL.path)
        } catch {
          promise.reject("E_WAV_EXPORT", error.localizedDescription)
        }
      }
    }

    AsyncFunction("getTranslationStatusAsync") { (
      sourceLang: String?,
      targetLang: String,
      sampleText: String?,
      promise: Promise
    ) in
      Task {
        let status = await OnDeviceTranslationService.shared.getStatus(
          sourceLang: sourceLang,
          targetLang: targetLang,
          sampleText: sampleText
        )
        promise.resolve(status)
      }
    }

    AsyncFunction("prepareTranslationPackAsync") { (
      sourceLang: String,
      targetLang: String,
      promise: Promise
    ) in
      Task {
        do {
          let status = try await OnDeviceTranslationService.shared.prepareLanguagePack(
            sourceLang: sourceLang,
            targetLang: targetLang
          )
          promise.resolve(status)
        } catch let err as OnDeviceTranslationError {
          switch err {
          case .unsupported:
            promise.reject("E_TRANSLATE_UNSUPPORTED", err.localizedDescription)
          default:
            promise.reject("E_TRANSLATE_FAILED", err.localizedDescription)
          }
        } catch {
          promise.reject("E_TRANSLATE_FAILED", error.localizedDescription)
        }
      }
    }

    AsyncFunction("translateOnDeviceAsync") { (
      texts: [String],
      sourceLang: String?,
      targetLang: String,
      allowDownloadPrompt: Bool,
      promise: Promise
    ) in
      Task {
        do {
          let translated = try await OnDeviceTranslationService.shared.translateBatch(
            texts: texts,
            sourceLang: sourceLang,
            targetLang: targetLang,
            allowDownloadPrompt: allowDownloadPrompt
          )
          promise.resolve(translated)
        } catch let err as OnDeviceTranslationError {
          switch err {
          case .notInstalled:
            promise.reject("E_TRANSLATE_NOT_INSTALLED", err.localizedDescription)
          case .unsupported:
            promise.reject("E_TRANSLATE_UNSUPPORTED", err.localizedDescription)
          default:
            promise.reject("E_TRANSLATE_FAILED", err.localizedDescription)
          }
        } catch {
          promise.reject("E_TRANSLATE_FAILED", error.localizedDescription)
        }
      }
    }

    AsyncFunction("analyzeAudioAsync") { (
      localUri: String,
      mediaKey: String,
      sensitivityRaw: String,
      targetDuration: Double,
      promise: Promise
    ) in
      let sensitivity = SoundDetectionSensitivity.from(sensitivityRaw)
      let generation = self.cancellation.beginNewAnalysis(for: mediaKey)

      Task.detached(priority: .userInitiated) { [weak self] in
        do {
          let result = try await NativeVADAnalyzer.shared.analyze(
            localUri: localUri,
            mediaKey: mediaKey,
            sensitivity: sensitivity,
            targetDuration: targetDuration,
            onPartial: { [weak self] partialSegments, progress in
              guard let self else { return }
              guard !self.cancellation.isCancelled(generation: generation, mediaKey: mediaKey) else { return }
              self.sendEvent("onPartialSegments", [
                "mediaKey": mediaKey,
                "progress": progress,
                "segments": partialSegments.map { $0.toDictionary() },
              ])
            },
            isCancelled: { [weak self] in
              guard let self else { return true }
              return self.cancellation.isCancelled(generation: generation, mediaKey: mediaKey)
            }
          )

          promise.resolve([
            "mediaKey": mediaKey,
            "duration": result.waveform.duration,
            "sampleRate": Double(result.waveform.samplesPerSecond),
            "noiseFloorDb": result.waveform.averageNoiseFloorDB,
            "segments": result.segments.map { $0.toDictionary() },
          ])
        } catch VADAnalyzerError.cancelled {
          promise.reject("E_VAD_CANCELLED", "Analysis cancelled")
        } catch {
          promise.reject("E_VAD_FAILED", error.localizedDescription)
        }
      }
    }

    AsyncFunction("resegmentAsync") { (
      mediaKey: String,
      sensitivityRaw: String,
      targetDuration: Double
    ) -> [[String: Any]] in
      guard let waveform = WaveformCacheManager.shared.loadWaveform(for: mediaKey) else {
        return []
      }
      let sensitivity = SoundDetectionSensitivity.from(sensitivityRaw)
      let segments = NativeVADAnalyzer.shared.segment(
        waveform: waveform,
        sensitivity: sensitivity,
        targetDuration: targetDuration
      )
      WaveformCacheManager.shared.saveSegments(
        segments,
        for: mediaKey,
        sensitivity: sensitivity,
        targetDuration: targetDuration
      )
      return segments.map { $0.toDictionary() }
    }

    AsyncFunction("getCachedSegmentsAsync") { (
      mediaKey: String,
      sensitivityRaw: String,
      targetDuration: Double
    ) -> [[String: Any]]? in
      let sensitivity = SoundDetectionSensitivity.from(sensitivityRaw)
      if let cached = WaveformCacheManager.shared.loadSegments(
        for: mediaKey,
        sensitivity: sensitivity,
        targetDuration: targetDuration
      ) {
        return cached.map { $0.toDictionary() }
      }
      if let waveform = WaveformCacheManager.shared.loadWaveform(for: mediaKey) {
        let computed = NativeVADAnalyzer.shared.segment(
          waveform: waveform,
          sensitivity: sensitivity,
          targetDuration: targetDuration
        )
        WaveformCacheManager.shared.saveSegments(
          computed,
          for: mediaKey,
          sensitivity: sensitivity,
          targetDuration: targetDuration
        )
        return computed.map { $0.toDictionary() }
      }
      return nil
    }

    Function("setTimelineSegments") { (version: Int, rawSegments: [[String: Any]]) in
      let parsed: [SentenceSegment] = rawSegments.enumerated().compactMap { idx, dict in
        guard let start = (dict["start"] as? NSNumber)?.doubleValue,
              let end = (dict["end"] as? NSNumber)?.doubleValue else {
          return nil
        }
        let id = (dict["id"] as? String) ?? "seg_\(idx)"
        return SentenceSegment(id: id, start: start, end: end)
      }
      SpeaterTimelineSegmentStore.shared.set(version: version, segments: parsed)
    }

    Function("hasCachedWaveform") { (mediaKey: String) -> Bool in
      WaveformCacheManager.shared.hasWaveform(for: mediaKey)
    }

    Function("cancelAnalysis") { (mediaKey: String?) in
      self.cancellation.cancel(mediaKey: mediaKey)
    }

    AsyncFunction("clearCacheAsync") {
      WaveformCacheManager.shared.clearAll()
      await MainActor.run {
        WaveformTileCache.shared.clear()
      }
    }

    View(SpeaterTimelineExpoView.self) {
      ViewName("SpeaterTimelineView")

      Events("onSelectTime", "onScrubTime", "onLongPressWaveform")

      Prop("mediaKey") { (view: SpeaterTimelineExpoView, mediaKey: String) in
        if view.model.mediaKey != mediaKey {
          view.model.mediaKey = mediaKey
        }
      }

      Prop("segments") { (view: SpeaterTimelineExpoView, rawSegments: [[String: Any]]) in
        let parsed: [SentenceSegment] = rawSegments.enumerated().compactMap { idx, dict in
          guard let start = (dict["start"] as? NSNumber)?.doubleValue,
                let end = (dict["end"] as? NSNumber)?.doubleValue else {
            return nil
          }
          let id = (dict["id"] as? String) ?? "seg_\(idx)"
          return SentenceSegment(id: id, start: start, end: end)
        }
        if view.model.segments != parsed {
          view.model.segments = parsed
          view.model.invalidateWaveformCache()
        }
      }

      // iOS 고속 경로: segments는 setTimelineSegments로 1회 전달, prop에는 버전만 싣는다
      Prop("segmentsVersion") { (view: SpeaterTimelineExpoView, version: Int) in
        guard version >= 0 else { return }
        view.model.applySegmentsVersion(version)
      }

      Prop("currentTime") { (view: SpeaterTimelineExpoView, value: Double) in
        view.model.syncEngineTime(value)
      }

      Prop("isPlaying") { (view: SpeaterTimelineExpoView, playing: Bool) in
        view.model.updatePlaying(playing)
      }

      Prop("playbackRate") { (view: SpeaterTimelineExpoView, rate: Double) in
        view.model.updatePlaybackRate(rate)
      }

      Prop("duration") { (view: SpeaterTimelineExpoView, duration: Double) in
        if view.model.duration != duration {
          view.model.duration = duration
        }
      }

      Prop("isLight") { (view: SpeaterTimelineExpoView, isLight: Bool) in
        if view.model.isLight != isLight {
          view.model.isLight = isLight
        }
      }

      Prop("segmentRepeatEnabled") { (view: SpeaterTimelineExpoView, enabled: Bool) in
        if view.model.segmentRepeatEnabled != enabled {
          view.model.segmentRepeatEnabled = enabled
        }
      }

      Prop("abLoopStart") { (view: SpeaterTimelineExpoView, value: Double) in
        if view.model.abLoopStart != value {
          view.model.abLoopStart = value
        }
      }

      Prop("abLoopEnd") { (view: SpeaterTimelineExpoView, value: Double) in
        if view.model.abLoopEnd != value {
          view.model.abLoopEnd = value
        }
      }

      Prop("bookmarks") { (view: SpeaterTimelineExpoView, values: [Double]) in
        if view.model.bookmarks != values {
          view.model.bookmarks = values
        }
      }

      Prop("visibleDuration") { (view: SpeaterTimelineExpoView, duration: Double) in
        let safeDuration = max(2.0, duration)
        if view.model.visibleDuration != safeDuration {
          view.model.visibleDuration = safeDuration
        }
      }

      Prop("seekSnap") { (view: SpeaterTimelineExpoView, value: [String: Any]?) in
        guard let value,
              let time = (value["time"] as? NSNumber)?.doubleValue,
              let seq = (value["seq"] as? NSNumber)?.intValue else {
          return
        }
        view.model.applySeekSnap(time: time, seq: seq)
      }
    }
  }
}
