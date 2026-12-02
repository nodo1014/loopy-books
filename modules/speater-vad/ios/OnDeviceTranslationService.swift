import Foundation
import NaturalLanguage
import SwiftUI
import Translation
import UIKit

enum OnDeviceTranslationError: LocalizedError, Equatable {
    case unsupported
    case notInstalled
    case noHostViewController
    case timeout
    case failed(String)

    var errorDescription: String? {
        switch self {
        case .unsupported:
            return "해당 언어 조합은 온디바이스 번역을 지원하지 않습니다."
        case .notInstalled:
            return "온디바이스 번역 언어 팩이 설치되어 있지 않습니다."
        case .noHostViewController:
            return "번역 세션을 실행할 화면을 찾을 수 없습니다."
        case .timeout:
            return "온디바이스 번역 응답 시간이 초과되었습니다."
        case .failed(let message):
            return message
        }
    }
}

private actor TranslationSerialGate {
    private var isBusy = false
    private var waiters: [CheckedContinuation<Void, Never>] = []

    func acquire() async {
        if !isBusy {
            isBusy = true
            return
        }
        await withCheckedContinuation { cont in
            waiters.append(cont)
        }
    }

    func release() {
        if let next = waiters.first {
            waiters.removeFirst()
            next.resume()
        } else {
            isBusy = false
        }
    }
}

@MainActor
private final class TranslationRequestRunner: ObservableObject {
    @Published var configuration: TranslationSession.Configuration?

    private let requests: [TranslationSession.Request]
    private let allowDownloadPrompt: Bool
    private let prepareOnly: Bool
    private var continuation: CheckedContinuation<[String], any Error>?
    private var hostController: UIHostingController<TranslationRunnerHostView>?
    private var didFinish = false
    private var didStartExecution = false

    init(
        requests: [TranslationSession.Request],
        allowDownloadPrompt: Bool,
        prepareOnly: Bool = false,
        continuation: CheckedContinuation<[String], any Error>
    ) {
        self.requests = requests
        self.allowDownloadPrompt = allowDownloadPrompt
        self.prepareOnly = prepareOnly
        self.continuation = continuation
    }

    func start(sourceLanguage: Locale.Language?, targetLanguage: Locale.Language) {
        guard let topVC = Self.topMostViewController() else {
            finish(with: .failure(OnDeviceTranslationError.noHostViewController))
            return
        }

        let hostVC = UIHostingController(rootView: TranslationRunnerHostView(runner: self))
        hostVC.view.backgroundColor = .clear
        hostVC.view.isUserInteractionEnabled = false
        hostVC.view.alpha = 1.0
        hostVC.view.frame = CGRect(x: 0, y: 0, width: 1, height: 1)

        topVC.addChild(hostVC)
        topVC.view.addSubview(hostVC.view)
        hostVC.didMove(toParent: topVC)
        self.hostController = hostVC

        DispatchQueue.main.async { [weak self] in
            guard let self, !self.didFinish else { return }
            self.configuration = TranslationSession.Configuration(
                source: sourceLanguage,
                target: targetLanguage
            )
        }
    }

    func execute(using session: TranslationSession) async {
        guard !didFinish, !didStartExecution else { return }
        didStartExecution = true

        do {
            if allowDownloadPrompt || prepareOnly {
                try await session.prepareTranslation()
            }
            if prepareOnly {
                finish(with: .success([]))
                return
            }
            let responses = try await session.translations(from: requests)
            var byId: [String: String] = [:]
            byId.reserveCapacity(responses.count)
            for response in responses {
                if let cid = response.clientIdentifier {
                    byId[cid] = response.targetText
                }
            }
            let ordered = requests.enumerated().map { idx, req in
                byId[req.clientIdentifier ?? "\(idx)"]
                    ?? (idx < responses.count ? responses[idx].targetText : req.sourceText)
            }
            finish(with: .success(ordered))
        } catch {
            finish(with: .failure(error))
        }
    }

    func failTimeout() {
        guard !didFinish else { return }
        finish(with: .failure(OnDeviceTranslationError.timeout))
    }

    private func finish(with result: Result<[String], any Error>) {
        guard !didFinish else { return }
        didFinish = true
        configuration = nil

        if let hostVC = hostController {
            hostVC.willMove(toParent: nil)
            hostVC.view.removeFromSuperview()
            hostVC.removeFromParent()
            hostController = nil
        }

        let cont = continuation
        continuation = nil
        cont?.resume(with: result)
    }

    private static func topMostViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
        let keyWindow = scenes
            .flatMap { $0.windows }
            .first(where: { $0.isKeyWindow })
            ?? scenes.flatMap { $0.windows }.first
        var top = keyWindow?.rootViewController
        while let presented = top?.presentedViewController, !presented.isBeingDismissed {
            top = presented
        }
        return top
    }
}

private struct TranslationRunnerHostView: View {
    @ObservedObject var runner: TranslationRequestRunner

    var body: some View {
        Color.clear
            .frame(width: 1, height: 1)
            .translationTask(runner.configuration) { session in
                await runner.execute(using: session)
            }
    }
}

public final class OnDeviceTranslationService: @unchecked Sendable {
    public static let shared = OnDeviceTranslationService()
    private let gate = TranslationSerialGate()

    private init() {}

    private static func normalizeLanguageIdentifier(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        switch trimmed.lowercased() {
        case "zh", "zh-cn":
            return "zh-Hans"
        case "zh-tw", "zh-hk":
            return "zh-Hant"
        default:
            return trimmed
        }
    }

    public func getStatus(
        sourceLang: String?,
        targetLang: String,
        sampleText: String? = nil
    ) async -> String {
        let targetId = Self.normalizeLanguageIdentifier(targetLang)
        guard !targetId.isEmpty else { return "unsupported" }
        let target = Locale.Language(identifier: targetId)
        let availability = LanguageAvailability()

        let srcRaw = sourceLang?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if srcRaw.isEmpty || srcRaw.lowercased() == "auto" {
            if let sample = sampleText?.trimmingCharacters(in: .whitespacesAndNewlines),
               !sample.isEmpty {
                let recognizer = NLLanguageRecognizer()
                recognizer.processString(sample)
                if let dominant = recognizer.dominantLanguage, dominant != .undetermined {
                    let detectedSource = Locale.Language(identifier: dominant.rawValue)
                    if detectedSource.languageCode?.identifier == target.languageCode?.identifier {
                        return "unsupported"
                    }
                    let status = await availability.status(from: detectedSource, to: target)
                    return Self.mapStatus(status)
                }
                do {
                    let status = try await availability.status(for: sample, to: target)
                    return Self.mapStatus(status)
                } catch {
                    return "supported"
                }
            }
            return "supported"
        }

        let source = Locale.Language(identifier: Self.normalizeLanguageIdentifier(srcRaw))
        if source.languageCode?.identifier == target.languageCode?.identifier {
            return "unsupported"
        }
        let status = await availability.status(from: source, to: target)
        return Self.mapStatus(status)
    }

    public func prepareLanguagePack(
        sourceLang: String,
        targetLang: String
    ) async throws -> String {
        let initialStatus = await getStatus(sourceLang: sourceLang, targetLang: targetLang)
        if initialStatus == "installed" {
            return "installed"
        }
        if initialStatus == "unsupported" {
            throw OnDeviceTranslationError.unsupported
        }

        let sourceLanguage = Locale.Language(
            identifier: Self.normalizeLanguageIdentifier(sourceLang)
        )
        let targetLanguage = Locale.Language(
            identifier: Self.normalizeLanguageIdentifier(targetLang)
        )

        await gate.acquire()
        do {
            let _: [String] = try await withCheckedThrowingContinuation { continuation in
                Task { @MainActor in
                    let runner = TranslationRequestRunner(
                        requests: [],
                        allowDownloadPrompt: true,
                        prepareOnly: true,
                        continuation: continuation
                    )
                    runner.start(sourceLanguage: sourceLanguage, targetLanguage: targetLanguage)

                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 120_000_000_000)
                        runner.failTimeout()
                    }
                }
            }
            await gate.release()
        } catch is CancellationError {
            await gate.release()
        } catch {
            await gate.release()
            let updated = await getStatus(sourceLang: sourceLang, targetLang: targetLang)
            if updated == "installed" {
                return "installed"
            }
            throw error
        }

        return await getStatus(sourceLang: sourceLang, targetLang: targetLang)
    }

    private static func mapStatus(_ status: LanguageAvailability.Status) -> String {
        switch status {
        case .installed:
            return "installed"
        case .supported:
            return "supported"
        case .unsupported:
            return "unsupported"
        @unknown default:
            return "unsupported"
        }
    }

    public func translateBatch(
        texts: [String],
        sourceLang: String?,
        targetLang: String,
        allowDownloadPrompt: Bool
    ) async throws -> [String] {
        guard !texts.isEmpty else { return [] }
        let targetId = Self.normalizeLanguageIdentifier(targetLang)
        guard !targetId.isEmpty else {
            throw OnDeviceTranslationError.unsupported
        }
        let targetLanguage = Locale.Language(identifier: targetId)

        let srcRaw = sourceLang?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let sample = texts.first { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        var sourceLanguage: Locale.Language? =
            (!srcRaw.isEmpty && srcRaw.lowercased() != "auto")
            ? Locale.Language(identifier: Self.normalizeLanguageIdentifier(srcRaw))
            : nil

        if sourceLanguage == nil, let sample {
            let recognizer = NLLanguageRecognizer()
            recognizer.processString(sample)
            if let dominant = recognizer.dominantLanguage, dominant != .undetermined {
                sourceLanguage = Locale.Language(identifier: dominant.rawValue)
            }
        }

        if let src = sourceLanguage,
           src.languageCode?.identifier == targetLanguage.languageCode?.identifier {
            return texts
        }

        let resolvedSourceId = sourceLanguage?.minimalIdentifier ?? sourceLang
        let status = await getStatus(
            sourceLang: resolvedSourceId,
            targetLang: targetLang,
            sampleText: sample
        )

        if status == "unsupported" {
            throw OnDeviceTranslationError.unsupported
        }
        if status != "installed" && !allowDownloadPrompt {
            throw OnDeviceTranslationError.notInstalled
        }

        await gate.acquire()

        let requests = texts.enumerated().map { idx, text in
            TranslationSession.Request(
                sourceText: text,
                clientIdentifier: "\(idx)"
            )
        }

        do {
            let translated: [String] = try await withCheckedThrowingContinuation { continuation in
                Task { @MainActor in
                    let runner = TranslationRequestRunner(
                        requests: requests,
                        allowDownloadPrompt: allowDownloadPrompt,
                        continuation: continuation
                    )
                    runner.start(sourceLanguage: sourceLanguage, targetLanguage: targetLanguage)

                    let timeoutNs: UInt64 = allowDownloadPrompt ? 120_000_000_000 : 25_000_000_000
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: timeoutNs)
                        runner.failTimeout()
                    }
                }
            }
            await gate.release()
            return translated
        } catch {
            await gate.release()
            throw error
        }
    }
}
