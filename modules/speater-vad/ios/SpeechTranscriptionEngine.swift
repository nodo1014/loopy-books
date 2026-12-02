import Foundation
@preconcurrency import Speech
@preconcurrency import AVFoundation
import CoreMedia

private final class ActiveTaskStore: @unchecked Sendable {
    private let lock = NSLock()
    private var tasks: [UUID: RecognitionTaskBox] = [:]
    private var currentGeneration: UInt64 = 0

    func beginJob() -> UInt64 {
        let existing: [RecognitionTaskBox] = lock.withLock {
            currentGeneration &+= 1
            let copy = Array(tasks.values)
            tasks.removeAll()
            return copy
        }
        existing.forEach { $0.cancel() }
        return lock.withLock { currentGeneration }
    }

    func isCancelled(generation: UInt64) -> Bool {
        lock.withLock { currentGeneration != generation }
    }

    func register(_ box: RecognitionTaskBox) -> UUID {
        let id = UUID()
        lock.withLock { tasks[id] = box }
        return id
    }

    func unregister(_ id: UUID) {
        lock.withLock { _ = tasks.removeValue(forKey: id) }
    }

    func cancelAll() {
        let all = lock.withLock {
            currentGeneration &+= 1
            let copy = Array(tasks.values)
            tasks.removeAll()
            return copy
        }
        all.forEach { $0.cancel() }
    }
}

private final class ExportSessionBox: @unchecked Sendable {
    let session: AVAssetExportSession
    init(_ session: AVAssetExportSession) {
        self.session = session
    }
}

public final class SpeechTranscriptionEngine: Sendable {
    public static let shared = SpeechTranscriptionEngine()

    private let activeStore = ActiveTaskStore()

    public init() {}

    public func requestPermission() async -> Bool {
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized:
            return true
        case .denied, .restricted:
            return false
        case .notDetermined:
            return await withCheckedContinuation { continuation in
                SFSpeechRecognizer.requestAuthorization { status in
                    continuation.resume(returning: status == .authorized)
                }
            }
        @unknown default:
            return false
        }
    }

    public func cancel() {
        activeStore.cancelAll()
    }

    private func resolveMediaURLWithValidExtension(_ sourceURL: URL) -> URL {
        guard sourceURL.isFileURL else { return sourceURL }
        let path = sourceURL.path
        guard FileManager.default.fileExists(atPath: path),
              let handle = try? FileHandle(forReadingFrom: sourceURL) else {
            return sourceURL
        }
        defer { try? handle.close() }
        let headerData = (try? handle.read(upToCount: 32)) ?? Data()
        guard headerData.count >= 4 else { return sourceURL }

        let ext = sourceURL.pathExtension.lowercased()

        // 파일 헤더의 Magic byte를 검사하여 실제 포맷 식별
        let isMp3 = (headerData.count >= 3 && headerData[0] == 0x49 && headerData[1] == 0x44 && headerData[2] == 0x33) // "ID3"
            || (headerData[0] == 0xFF && (headerData[1] & 0xE0) == 0xE0) // MPEG frame sync
        let isM4a = headerData.count >= 8 && headerData[4] == 0x66 && headerData[5] == 0x74 && headerData[6] == 0x79 && headerData[7] == 0x70 // "ftyp"
        let isWav = headerData.count >= 4 && headerData[0] == 0x52 && headerData[1] == 0x49 && headerData[2] == 0x46 && headerData[3] == 0x46 // "RIFF"

        var correctExt: String? = nil
        if isMp3 && ext != "mp3" {
            correctExt = "mp3"
        } else if isM4a && ext != "m4a" && ext != "mp4" {
            correctExt = "m4a"
        } else if isWav && ext != "wav" {
            correctExt = "wav"
        }

        guard let targetExt = correctExt else { return sourceURL }

        // 확장자 불일치로 인한 AVURLAsset 로드 실패 방지용 임시 심볼릭 링크 생성
        let tempLinkURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("speater_fixed_\(UUID().uuidString).\(targetExt)")
        try? FileManager.default.createSymbolicLink(at: tempLinkURL, withDestinationURL: sourceURL)
        if FileManager.default.fileExists(atPath: tempLinkURL.path) {
            return tempLinkURL
        }
        return sourceURL
    }

    /// 오디오 파일에서 음성을 인식하여 문장 세그먼트, WebVTT, SRT 텍스트, 실제 오디오 길이를 반환합니다.
    public func transcribe(
        mediaURL: URL,
        localeIdentifier: String = "en-US",
        progressHandler: (@Sendable (Double, String) -> Void)? = nil,
        partialHandler: (@Sendable ([RawSpeechSegment]) -> Void)? = nil
    ) async throws -> (sentences: [RawSpeechSegment], vttText: String, srtText: String, audioDuration: Double) {
        #if targetEnvironment(simulator)
        throw SpeechTranscriptionError.simulatorNotSupported
        #endif

        let store = activeStore
        let jobGeneration = store.beginJob()
        func checkCancelled() throws {
            try Task.checkCancellation()
            if store.isCancelled(generation: jobGeneration) {
                throw CancellationError()
            }
        }

        try checkCancelled()
        progressHandler?(0.01, "음성 인식 권한 확인 중...")
        guard await requestPermission() else {
            throw SpeechTranscriptionError.permissionDenied
        }

        try checkCancelled()
        if mediaURL.isFileURL {
            guard FileManager.default.fileExists(atPath: mediaURL.path) else {
                throw SpeechTranscriptionError.invalidMediaFile
            }
        }

        let effectiveURL = resolveMediaURLWithValidExtension(mediaURL)
        let isSymlinkCreated = effectiveURL != mediaURL
        defer {
            if isSymlinkCreated {
                try? FileManager.default.removeItem(at: effectiveURL)
            }
        }

        let recognizer = SFSpeechRecognizer(locale: Locale(identifier: localeIdentifier))
        guard let recognizer, recognizer.isAvailable else {
            throw SpeechTranscriptionError.recognizerUnavailable(localeIdentifier)
        }

        let asset = AVURLAsset(url: effectiveURL)
        let isReadable = (try? await asset.load(.isReadable)) ?? false
        guard isReadable else {
            throw SpeechTranscriptionError.invalidMediaFile
        }

        let totalDuration = CMTimeGetSeconds(try await asset.load(.duration))
        guard totalDuration.isFinite && totalDuration > 0.1 else {
            throw SpeechTranscriptionError.invalidMediaFile
        }

        progressHandler?(0.02, "음성 구간(VAD) 분석 중...")
        let chunks = try await buildTranscriptionChunks(
            sourceURL: mediaURL,
            effectiveURL: effectiveURL,
            totalDuration: totalDuration,
            isCancelled: { store.isCancelled(generation: jobGeneration) }
        )
        let chunkCount = chunks.count
        let directAudioExts: Set<String> = ["m4a", "mp3", "wav", "aac", "caf"]
        let isDirectAudio = directAudioExts.contains(effectiveURL.pathExtension.lowercased()) && effectiveURL.isFileURL

        var rawTokens: [RawSpeechSegment] = []
        var useOnDevice = recognizer.supportsOnDeviceRecognition
        var hasOnDeviceSuccess = false
        let tempDir = FileManager.default.temporaryDirectory

        for (index, chunk) in chunks.enumerated() {
            try checkCancelled()
            let segStart = chunk.start
            let segEnd = chunk.end
            let overallProgress = Double(index) / Double(chunkCount)
            progressHandler?(
                min(0.95, overallProgress),
                "음성 인식 중 (\(index + 1)/\(chunkCount) 구간)"
            )

            let chunkURL: URL
            let shouldCleanup: Bool
            if chunkCount == 1 && isDirectAudio && segStart <= 0.05 && segEnd >= totalDuration - 0.1 {
                chunkURL = effectiveURL
                shouldCleanup = false
            } else {
                let sliceURL = tempDir.appendingPathComponent("speater_stt_\(UUID().uuidString).m4a")
                try await exportAudioSliceM4A(
                    from: effectiveURL,
                    startTime: segStart,
                    endTime: segEnd,
                    destinationURL: sliceURL
                )
                chunkURL = sliceURL
                shouldCleanup = true
            }
            defer {
                if shouldCleanup {
                    try? FileManager.default.removeItem(at: chunkURL)
                }
            }

            try checkCancelled()
            let baseTokens = rawTokens
            do {
                let chunkTokens = try await recognizeChunkWithFallback(
                    chunkURL: chunkURL,
                    localeIdentifier: localeIdentifier,
                    chunkDuration: max(0.1, segEnd - segStart),
                    useOnDevice: &useOnDevice,
                    hasOnDeviceSuccess: &hasOnDeviceSuccess,
                    onProgress: { innerFraction in
                        guard !store.isCancelled(generation: jobGeneration) else { return }
                        let overall = min(0.97, (Double(index) + innerFraction) / Double(chunkCount))
                        progressHandler?(overall, "음성 인식 중 \(Int((overall * 100.0).rounded()))%")
                    },
                    onPartialTokens: { partial in
                        guard !store.isCancelled(generation: jobGeneration) else { return }
                        let chunkWithOffset = partial.map {
                            RawSpeechSegment(start: $0.start + segStart, end: $0.end + segStart, text: $0.text)
                        }
                        let liveAll = baseTokens + chunkWithOffset
                        let liveSentences = SpeechTranscriptionFormatting.mergeIntoSentences(liveAll)
                        partialHandler?(liveSentences)
                    }
                )

                try checkCancelled()
                for token in chunkTokens {
                    guard let cleanText = SpeechTranscriptionFormatting.sanitizedRecognizedText(token.text) else { continue }
                    rawTokens.append(RawSpeechSegment(start: token.start + segStart, end: token.end + segStart, text: cleanText))
                }

                let liveSentences = SpeechTranscriptionFormatting.mergeIntoSentences(rawTokens)
                partialHandler?(liveSentences)
            } catch is CancellationError {
                throw CancellationError()
            } catch {
                NSLog("[SpeechTranscriptionEngine] 구간 (%d/%d) 인식 건너뜀 (사유: %@)", index + 1, chunkCount, error.localizedDescription)
            }

            // Apple 음성인식 데몬이 청크 전환 시 안정적으로 재할당되도록 50ms 대기
            try await Task.sleep(nanoseconds: 50_000_000)
        }

        try checkCancelled()
        let mergedSentences = SpeechTranscriptionFormatting.mergeIntoSentences(rawTokens)
        guard !mergedSentences.isEmpty else {
            throw SpeechTranscriptionError.noSpeechDetected
        }

        progressHandler?(0.98, "자막 생성 중...")
        let wordVTT = SpeechTranscriptionFormatting.buildWordLevelVTT(from: rawTokens)
        let srt = SpeechTranscriptionFormatting.buildSRT(from: mergedSentences)
        progressHandler?(1.0, "완료")

        return (sentences: mergedSentences, vttText: wordVTT, srtText: srt, audioDuration: totalDuration)
    }

    /// VAD 무음 경계를 기준으로 18~24초 단위의 음성 청크를 구성하며, 분석 실패 시 25초 고정 분할로 폴백합니다.
    private func buildTranscriptionChunks(
        sourceURL: URL,
        effectiveURL: URL,
        totalDuration: Double,
        isCancelled: @escaping @Sendable () -> Bool
    ) async throws -> [(start: Double, end: Double)] {
        let vadKey = "stt_vad_\(sourceURL.lastPathComponent)_\(Int((totalDuration * 10.0).rounded()))"
        do {
            let analysis = try await NativeVADAnalyzer.shared.analyze(
                localUri: effectiveURL.path,
                mediaKey: vadKey,
                sensitivity: .normal,
                targetDuration: 18.0,
                isCancelled: isCancelled
            )
            let packed = packVadSegmentsForStt(analysis.segments, totalDuration: totalDuration)
            if !packed.isEmpty {
                NSLog("[SpeechTranscriptionEngine] VAD 기반 청크 %d개 생성 (총 %.1f초)", packed.count, totalDuration)
                return packed
            }
        } catch let error as VADAnalyzerError {
            if case .cancelled = error {
                throw CancellationError()
            }
            NSLog("[SpeechTranscriptionEngine] VAD 분석 실패로 25초 고정 분할 폴백: %@", error.localizedDescription)
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            NSLog("[SpeechTranscriptionEngine] VAD 분석 실패로 25초 고정 분할 폴백: %@", error.localizedDescription)
        }

        let fixedDuration: Double = 25.0
        let count = max(1, Int(ceil(totalDuration / fixedDuration)))
        return (0..<count).map { index in
            let start = Double(index) * fixedDuration
            let end = min(start + fixedDuration, totalDuration)
            return (start: start, end: end)
        }
    }

    private func packVadSegmentsForStt(
        _ segments: [SentenceSegment],
        totalDuration: Double
    ) -> [(start: Double, end: Double)] {
        guard !segments.isEmpty else { return [] }

        let maxChunkDuration: Double = 22.0
        let maxPauseToMerge: Double = 2.0
        let chunkPad: Double = 0.12

        var grouped: [(start: Double, end: Double)] = []
        var curStart = segments[0].start
        var curEnd = segments[0].end

        for seg in segments.dropFirst() {
            let gap = seg.start - curEnd
            let combinedDuration = seg.end - curStart
            if combinedDuration <= maxChunkDuration && gap <= maxPauseToMerge {
                curEnd = max(curEnd, seg.end)
            } else {
                grouped.append((curStart, curEnd))
                curStart = seg.start
                curEnd = seg.end
            }
        }
        grouped.append((curStart, curEnd))

        var padded: [(start: Double, end: Double)] = []
        padded.reserveCapacity(grouped.count)
        for (idx, item) in grouped.enumerated() {
            let prevEnd = idx > 0 ? grouped[idx - 1].end : 0.0
            let nextStart = idx + 1 < grouped.count ? grouped[idx + 1].start : totalDuration
            let start = idx == 0
                ? max(0.0, item.start - chunkPad)
                : max((prevEnd + item.start) / 2.0, item.start - chunkPad)
            let end = idx + 1 == grouped.count
                ? min(totalDuration, item.end + chunkPad)
                : min((item.end + nextStart) / 2.0, item.end + chunkPad)
            if end - start >= 0.25 {
                padded.append((start: start, end: end))
            }
        }
        return padded
    }

    /// JS Whisper 엔진용: VAD 무음 경계 기반 청크 목록과 전체 오디오 길이를 반환합니다.
    public func prepareVadSpeechChunks(
        mediaURL: URL,
        isCancelled: @escaping @Sendable () -> Bool = { false }
    ) async throws -> (chunks: [(start: Double, end: Double)], audioDuration: Double) {
        #if targetEnvironment(simulator)
        let _ = isCancelled
        #endif
        if mediaURL.isFileURL {
            guard FileManager.default.fileExists(atPath: mediaURL.path) else {
                throw SpeechTranscriptionError.invalidMediaFile
            }
        }
        let effectiveURL = resolveMediaURLWithValidExtension(mediaURL)
        let isSymlinkCreated = effectiveURL != mediaURL
        defer {
            if isSymlinkCreated {
                try? FileManager.default.removeItem(at: effectiveURL)
            }
        }
        let asset = AVURLAsset(url: effectiveURL)
        let isReadable = (try? await asset.load(.isReadable)) ?? false
        guard isReadable else {
            throw SpeechTranscriptionError.invalidMediaFile
        }
        let totalDuration = CMTimeGetSeconds(try await asset.load(.duration))
        guard totalDuration.isFinite && totalDuration > 0.1 else {
            throw SpeechTranscriptionError.invalidMediaFile
        }
        let chunks = try await buildTranscriptionChunks(
            sourceURL: mediaURL,
            effectiveURL: effectiveURL,
            totalDuration: totalDuration,
            isCancelled: isCancelled
        )
        return (chunks: chunks, audioDuration: totalDuration)
    }

    /// JS Whisper 엔진용: 지정 구간을 16kHz Mono 16-bit PCM WAV 임시 파일로 디코딩하여 경로를 반환합니다.
    public func exportAudioSliceWav16k(
        mediaURL: URL,
        startTime: Double,
        endTime: Double
    ) async throws -> URL {
        try Task.checkCancellation()
        let effectiveURL = resolveMediaURLWithValidExtension(mediaURL)
        let isSymlinkCreated = effectiveURL != mediaURL
        defer {
            if isSymlinkCreated {
                try? FileManager.default.removeItem(at: effectiveURL)
            }
        }

        let asset = AVURLAsset(url: effectiveURL)
        let tracks = try await asset.loadTracks(withMediaType: .audio)
        guard let audioTrack = tracks.first else {
            throw SpeechTranscriptionError.invalidMediaFile
        }

        let reader = try AVAssetReader(asset: asset)
        let startCM = CMTime(seconds: max(0.0, startTime), preferredTimescale: 600)
        let durationCM = CMTime(seconds: max(0.1, endTime - startTime), preferredTimescale: 600)
        reader.timeRange = CMTimeRange(start: startCM, duration: durationCM)

        let outputSettings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: 16000.0,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ]
        let output = AVAssetReaderTrackOutput(track: audioTrack, outputSettings: outputSettings)
        output.alwaysCopiesSampleData = false
        guard reader.canAdd(output) else {
            throw SpeechTranscriptionError.failed("WAV 출력 설정 추가 실패")
        }
        reader.add(output)
        guard reader.startReading() else {
            throw SpeechTranscriptionError.failed(reader.error?.localizedDescription ?? "AVAssetReader 시작 실패")
        }

        var pcmData = Data()
        while reader.status == .reading {
            try Task.checkCancellation()
            guard let sampleBuffer = output.copyNextSampleBuffer() else { break }
            if let blockBuffer = CMSampleBufferGetDataBuffer(sampleBuffer) {
                let len = CMBlockBufferGetDataLength(blockBuffer)
                if len > 0 {
                    var chunkBytes = Data(count: len)
                    let status = chunkBytes.withUnsafeMutableBytes { ptr -> OSStatus in
                        guard let base = ptr.baseAddress else { return -1 }
                        return CMBlockBufferCopyDataBytes(blockBuffer, atOffset: 0, dataLength: len, destination: base)
                    }
                    if status == kCMBlockBufferNoErr {
                        pcmData.append(chunkBytes)
                    }
                }
            }
            CMSampleBufferInvalidate(sampleBuffer)
        }

        if reader.status == .failed {
            throw SpeechTranscriptionError.failed(reader.error?.localizedDescription ?? "WAV 디코딩 실패")
        }

        let wavURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("whisper_chunk_\(UUID().uuidString).wav")
        var wavData = makeWavHeader16kMono(pcmByteCount: UInt32(min(Int(UInt32.max - 44), pcmData.count)))
        wavData.append(pcmData)
        try wavData.write(to: wavURL, options: .atomic)
        return wavURL
    }

    private func makeWavHeader16kMono(pcmByteCount: UInt32) -> Data {
        var data = Data(capacity: 44)
        func appendLE<T: FixedWidthInteger>(_ value: T) {
            var le = value.littleEndian
            withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
        }
        data.append(contentsOf: "RIFF".utf8)
        appendLE(UInt32(36) &+ pcmByteCount)
        data.append(contentsOf: "WAVEfmt ".utf8)
        appendLE(UInt32(16))      // PCM chunk size
        appendLE(UInt16(1))       // PCM format
        appendLE(UInt16(1))       // Mono
        appendLE(UInt32(16000))   // Sample rate
        appendLE(UInt32(32000))   // Byte rate (16000 * 1 * 2)
        appendLE(UInt16(2))       // Block align
        appendLE(UInt16(16))      // Bits per sample
        data.append(contentsOf: "data".utf8)
        appendLE(pcmByteCount)
        return data
    }

    private func recognizeChunkWithFallback(
        chunkURL: URL,
        localeIdentifier: String,
        chunkDuration: Double,
        useOnDevice: inout Bool,
        hasOnDeviceSuccess: inout Bool,
        onProgress: @escaping @Sendable (Double) -> Void,
        onPartialTokens: (@Sendable ([RawSpeechSegment]) -> Void)? = nil
    ) async throws -> [RawSpeechSegment] {
        if useOnDevice {
            if let box = RecognitionTaskBox(
                chunkURL: chunkURL,
                localeIdentifier: localeIdentifier,
                chunkDuration: chunkDuration,
                requiresOnDevice: true
            ) {
                let id = activeStore.register(box)
                defer { activeStore.unregister(id) }
                do {
                    let result = try await box.execute(onProgress: onProgress, onPartialTokens: onPartialTokens)
                    hasOnDeviceSuccess = true
                    return result
                } catch is CancellationError {
                    throw CancellationError()
                } catch {
                    // 이미 온디바이스 인식이 성공한 이력이 있으면 일시적 청크 오류만으로
                    // 남은 전체 에피소드를 Apple 서버 인식으로 영구 전환하지 않는다.
                    if !hasOnDeviceSuccess {
                        useOnDevice = false
                    }
                }
            }
        }

        guard let fallbackBox = RecognitionTaskBox(
            chunkURL: chunkURL,
            localeIdentifier: localeIdentifier,
            chunkDuration: chunkDuration,
            requiresOnDevice: false
        ) else {
            throw SpeechTranscriptionError.recognizerUnavailable(localeIdentifier)
        }
        let id = activeStore.register(fallbackBox)
        defer { activeStore.unregister(id) }
        return try await fallbackBox.execute(onProgress: onProgress, onPartialTokens: onPartialTokens)
    }

    private func exportAudioSliceM4A(
        from sourceURL: URL,
        startTime: Double,
        endTime: Double,
        destinationURL: URL
    ) async throws {
        try Task.checkCancellation()
        let asset = AVURLAsset(url: sourceURL)
        let startCM = CMTime(seconds: max(0.0, startTime), preferredTimescale: 600)
        let durationCM = CMTime(seconds: max(0.1, endTime - startTime), preferredTimescale: 600)
        let range = CMTimeRange(start: startCM, duration: durationCM)

        guard let exportSession = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else {
            throw SpeechTranscriptionError.failed("AVAssetExportSession 생성 실패")
        }

        exportSession.outputURL = destinationURL
        exportSession.outputFileType = .m4a
        exportSession.timeRange = range

        let exportBox = ExportSessionBox(exportSession)
        await withTaskCancellationHandler {
            await exportBox.session.export()
        } onCancel: {
            exportBox.session.cancelExport()
        }

        try Task.checkCancellation()
        if exportSession.status == .cancelled {
            throw CancellationError()
        }
        if let error = exportSession.error {
            throw SpeechTranscriptionError.failed(error.localizedDescription)
        }
        if exportSession.status != .completed {
            throw SpeechTranscriptionError.failed("구간 추출 미완료 (status: \(exportSession.status.rawValue))")
        }
    }
}
