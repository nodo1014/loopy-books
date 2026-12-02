import Foundation
@preconcurrency import Speech

// MARK: - Swift Concurrency Sendable 음성 인식 청크 실행 래퍼

final class RecognitionTaskBox: @unchecked Sendable {
    private let lock = NSLock()
    private let recognizer: SFSpeechRecognizer
    private let request: SFSpeechURLRecognitionRequest
    private let chunkDuration: Double
    private var task: SFSpeechRecognitionTask?
    private var continuation: CheckedContinuation<[RawSpeechSegment], any Error>?
    private var latestTokens: [RawSpeechSegment] = []
    private var didFinish = false
    private var isCancelled = false

    init?(chunkURL: URL, localeIdentifier: String, chunkDuration: Double, requiresOnDevice: Bool) {
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: localeIdentifier)), rec.isAvailable else {
            return nil
        }
        let req = SFSpeechURLRecognitionRequest(url: chunkURL)
        req.shouldReportPartialResults = true
        req.addsPunctuation = true
        if rec.supportsOnDeviceRecognition && requiresOnDevice {
            req.requiresOnDeviceRecognition = true
        }
        self.recognizer = rec
        self.request = req
        self.chunkDuration = max(0.1, chunkDuration)
    }

    func execute(
        onProgress: @escaping @Sendable (Double) -> Void,
        onPartialTokens: (@Sendable ([RawSpeechSegment]) -> Void)? = nil
    ) async throws -> [RawSpeechSegment] {
        let timeoutTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 30_000_000_000)
            if !Task.isCancelled {
                guard let self else { return }
                let tokens = self.lock.withLock { self.latestTokens }
                self.finish(with: .success(tokens))
            }
        }
        defer { timeoutTask.cancel() }

        return try await withCheckedThrowingContinuation { cont in
            let prepared: (SFSpeechRecognizer, SFSpeechURLRecognitionRequest, Double)? = lock.withLock {
                guard !isCancelled else {
                    didFinish = true
                    return nil
                }
                self.continuation = cont
                return (self.recognizer, self.request, self.chunkDuration)
            }
            guard let (rec, req, span) = prepared else {
                cont.resume(throwing: CancellationError())
                return
            }

            let startedTask = rec.recognitionTask(with: req) { [weak self] result, error in
                guard let self else { return }

                if let result {
                    if let last = result.bestTranscription.segments.last {
                        onProgress(min(1.0, max(0.0, (last.timestamp + last.duration) / span)))
                    }
                    let currentTokens = result.bestTranscription.segments.map { seg in
                        let s = max(0.0, seg.timestamp)
                        return RawSpeechSegment(
                            start: s,
                            end: min(span + 1.0, s + max(0.1, seg.duration)),
                            text: seg.substring
                        )
                    }
                    if !currentTokens.isEmpty {
                        self.lock.withLock {
                            self.latestTokens = currentTokens
                        }
                        onPartialTokens?(currentTokens)
                    }
                    if result.isFinal {
                        self.finish(with: .success(currentTokens))
                        return
                    }
                }

                if let error {
                    let tokens = self.lock.withLock { self.latestTokens }
                    if !tokens.isEmpty {
                        // 이미 일부 구간이 인식되었으면 에러로 날리지 않고 성공 반환
                        self.finish(with: .success(tokens))
                    } else if Self.isSilenceError(error) {
                        self.finish(with: .success([]))
                    } else {
                        self.finish(with: .failure(error))
                    }
                    return
                }
            }

            let cancelNow: Bool = lock.withLock {
                if didFinish { return true }
                self.task = startedTask
                return false
            }
            if cancelNow {
                startedTask.cancel()
            }
        }
    }

    func cancel() {
        let (activeTask, pending): (SFSpeechRecognitionTask?, CheckedContinuation<[RawSpeechSegment], any Error>?) = lock.withLock {
            isCancelled = true
            let t = task; task = nil
            let c = didFinish ? nil : continuation; continuation = nil
            didFinish = true
            return (t, c)
        }
        activeTask?.cancel()
        pending?.resume(throwing: CancellationError())
    }

    private func finish(with result: Result<[RawSpeechSegment], any Error>) {
        let (activeTask, pending): (SFSpeechRecognitionTask?, CheckedContinuation<[RawSpeechSegment], any Error>?) = lock.withLock {
            guard !didFinish else { return (nil, nil) }
            didFinish = true
            let t = task
            task = nil
            let c = continuation
            continuation = nil
            return (t, c)
        }
        activeTask?.cancel()
        pending?.resume(with: result)
    }

    private static func isSilenceError(_ error: any Error) -> Bool {
        let ns = error as NSError
        return (ns.domain == "kAFAssistantErrorDomain" && (ns.code == 1110 || ns.code == 203 || ns.code == 216 || ns.code == 209)) ||
            (ns.domain == "kLSRErrorDomain" && (ns.code == 201 || ns.code == 102 || ns.code == 301))
    }
}
