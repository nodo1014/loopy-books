import Foundation
import Speech

/// 하드웨어 스펙 감지 및 온디바이스 STT 지원 로케일 판별 서비스
public enum DeviceCapabilityService {

    /// 2GB RAM 이하 기기(iPhone 8, 보급형 기기 등)인지 여부
    /// 3.0GB 미만 = 2GB 기기
    public static var isUltraLowMemoryDevice: Bool {
        ProcessInfo.processInfo.physicalMemory < 3_000_000_000
    }

    /// 4GB RAM 이하 기기(iPhone XS, XR, 11 등)인지 여부
    /// 5.5GB 미만 = 3~4GB 기기 (A12~A13)
    public static var isLowMemoryDevice: Bool {
        ProcessInfo.processInfo.physicalMemory < 5_500_000_000
    }

    /// 총 물리 메모리(GB)
    public static var physicalMemoryGB: Double {
        Double(ProcessInfo.processInfo.physicalMemory) / (1024.0 * 1024.0 * 1024.0)
    }

    /// 사용 가능한 Apple Speech 로케일 목록
    public static func getSupportedSpeechLocales() -> [[String: Any]] {
        let preferred = ["en-US", "ko-KR", "ja-JP", "en-GB", "zh-CN", "es-ES", "fr-FR", "de-DE"]
        let supportedSet = Set(SFSpeechRecognizer.supportedLocales().map(\.identifier))
        let displayLocale = Locale(identifier: "ko-KR")

        return preferred.compactMap { id in
            guard supportedSet.contains(id) || supportedSet.contains(id.replacingOccurrences(of: "-", with: "_")) else {
                return nil
            }
            let rec = SFSpeechRecognizer(locale: Locale(identifier: id))
            let name = displayLocale.localizedString(forIdentifier: id) ?? id
            return [
                "identifier": id,
                "displayName": name,
                "supportsOnDevice": rec?.supportsOnDeviceRecognition ?? false
            ]
        }
    }
}
