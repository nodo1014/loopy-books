import Foundation

/// 음성 인식 단어/문장 세그먼트 모델
public struct RawSpeechSegment: Sendable, Equatable {
    public let start: Double
    public let end: Double
    public let text: String

    public init(start: Double, end: Double, text: String) {
        self.start = start
        self.end = end
        self.text = text
    }

    public func toDictionary() -> [String: Any] {
        [
            "start": start,
            "end": end,
            "text": text
        ]
    }
}

/// 온디바이스 받아쓰기(STT) 지원 로케일 항목
public struct STTLocaleOption: Identifiable, Sendable, Hashable {
    public var id: String { identifier }
    public let identifier: String
    public let displayName: String
    public let supportsOnDevice: Bool

    public init(identifier: String, displayName: String, supportsOnDevice: Bool) {
        self.identifier = identifier
        self.displayName = displayName
        self.supportsOnDevice = supportsOnDevice
    }

    public func toDictionary() -> [String: Any] {
        [
            "identifier": identifier,
            "displayName": displayName,
            "supportsOnDevice": supportsOnDevice
        ]
    }
}

/// 온디바이스 받아쓰기 에러
public enum SpeechTranscriptionError: LocalizedError, Sendable, Equatable {
    case simulatorNotSupported
    case permissionDenied
    case recognizerUnavailable(String)
    case invalidMediaFile
    case noSpeechDetected
    case failed(String)

    public var errorDescription: String? {
        switch self {
        case .simulatorNotSupported:
            return "iOS 시뮬레이터에서는 음성 인식이 지원되지 않습니다. 실제 기기를 사용해 주세요."
        case .permissionDenied:
            return "음성 인식 권한이 거부되었습니다. 설정에서 권한을 허용해 주세요."
        case .recognizerUnavailable(let localeID):
            return "'\(localeID)' 음성 인식 엔진을 사용할 수 없습니다. 키보드 받아쓰기 설정을 확인해 주세요."
        case .invalidMediaFile:
            return "오디오 트랙을 읽을 수 없거나 유효하지 않은 미디어 파일입니다."
        case .noSpeechDetected:
            return "음성을 인식하지 못했습니다. 오디오 파일과 언어 설정을 확인해 주세요."
        case .failed(let message):
            return "음성 인식 실패: \(message)"
        }
    }
}
