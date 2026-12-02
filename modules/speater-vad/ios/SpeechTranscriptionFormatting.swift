import Foundation
import NaturalLanguage

public enum SpeechTranscriptionFormatting {

    // MARK: - 전사 결과 무음/비발화 정제 (Sanitization)

    /// 비발화 태그(`[BLANK_AUDIO]`, `(inaudible)` 등)와
    /// 구두점/점(`..`)만 남은 무의미한 결과를 제거합니다.
    public static func sanitizedRecognizedText(_ raw: String) -> String? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }

        // 1. 전체가 대괄호/소괄호/별표/음표로 감싸진 비발화 주석 제거 ([BLANK_AUDIO], (music), *laughter*, ♪ 등)
        if (text.hasPrefix("[") && text.hasSuffix("]"))
            || (text.hasPrefix("(") && text.hasSuffix(")"))
            || (text.hasPrefix("*") && text.hasSuffix("*"))
            || (text.hasPrefix("♪") && text.hasSuffix("♪")) {
            return nil
        }

        // 3. 문장 내 인라인 비발화 태그 제거
        text = text.replacingOccurrences(of: "\\[[^\\]]+\\]", with: " ", options: .regularExpression)
            .replacingOccurrences(
                of: "\\([^\\)]*(?:blank|inaudible|music|noise|silence|applause|laughter|foreign|무음|음악|잡음|외국어)[^\\)]*\\)",
                with: " ",
                options: [.regularExpression, .caseInsensitive]
            )
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }

        // 4. 문자나 숫자가 1개 이상 포함되어야 유효한 발화로 인정 ("..", "...", "-", "?" 등 차단)
        let hasAlphanumeric = text.unicodeScalars.contains { CharacterSet.alphanumerics.contains($0) }
        guard hasAlphanumeric else { return nil }

        return text
    }

    // MARK: - 단어 단위(Word-Level) 인라인 WebVTT 빌더

    public static func buildWordLevelVTT(from tokens: [RawSpeechSegment]) -> String {
        let sentences = mergeIntoSentences(tokens)
        guard !sentences.isEmpty else { return "WEBVTT\n\n" }

        var lines: [String] = ["WEBVTT", ""]
        var tokenIdx = 0

        for item in sentences {
            lines.append("\(formatVTTTime(item.start)) --> \(formatVTTTime(item.end))")

            var sentenceWords: [RawSpeechSegment] = []
            while tokenIdx < tokens.count && tokens[tokenIdx].start < (item.end + 0.05) {
                sentenceWords.append(tokens[tokenIdx])
                tokenIdx += 1
            }

            if sentenceWords.isEmpty {
                lines.append(item.text)
            } else {
                var bodyParts: [String] = []
                for (wIdx, w) in sentenceWords.enumerated() {
                    let wText = w.text.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !wText.isEmpty else { continue }
                    if wIdx == 0 {
                        bodyParts.append(wText)
                    } else {
                        bodyParts.append("<\(formatVTTTime(w.start))>\(wText)")
                    }
                }
                lines.append(bodyParts.joined(separator: " "))
            }
            lines.append("")
        }
        return lines.joined(separator: "\n")
    }

    public static func formatVTTTime(_ seconds: Double) -> String {
        let totalMs = max(0, Int((seconds * 1000.0).rounded()))
        return String(
            format: "%02d:%02d:%02d.%03d",
            totalMs / 3_600_000,
            (totalMs % 3_600_000) / 60_000,
            (totalMs % 60_000) / 1000,
            totalMs % 1000
        )
    }

    // MARK: - SRT 포맷 빌더

    public static func buildSRT(from sentences: [RawSpeechSegment]) -> String {
        var lines: [String] = []
        lines.reserveCapacity(sentences.count * 4)
        for (idx, item) in sentences.enumerated() {
            let nextStart = idx + 1 < sentences.count ? sentences[idx + 1].start : item.end
            let clampedEnd = max(item.start + 0.2, min(item.end, max(item.start + 0.2, nextStart)))
            lines.append("\(idx + 1)")
            lines.append("\(formatSRTTime(item.start)) --> \(formatSRTTime(clampedEnd))")
            lines.append(item.text)
            lines.append("")
        }
        return lines.joined(separator: "\n")
    }

    public static func formatSRTTime(_ seconds: Double) -> String {
        let totalMs = max(0, Int((seconds * 1000.0).rounded()))
        return String(
            format: "%02d:%02d:%02d,%03d",
            totalMs / 3_600_000,
            (totalMs % 3_600_000) / 60_000,
            (totalMs % 60_000) / 1000,
            totalMs % 1000
        )
    }

    // MARK: - 토큰을 자연스러운 문장으로 결합

    public static func mergeIntoSentences(_ tokens: [RawSpeechSegment]) -> [RawSpeechSegment] {
        guard !tokens.isEmpty else { return [] }
        var result: [RawSpeechSegment] = []
        var curText = ""
        var curStart = tokens[0].start
        var curEnd = tokens[0].end

        let endPunctuation = CharacterSet(charactersIn: ".?!。？！")

        for token in tokens {
            guard let text = sanitizedRecognizedText(token.text) else { continue }
            if curText.isEmpty {
                curStart = token.start
                curEnd = token.end
                curText = text
            } else {
                let pause = token.start - curEnd
                let isSentenceEnd = curText.unicodeScalars.last.map { endPunctuation.contains($0) } ?? false
                let isTooLong = curText.count >= 90

                if isSentenceEnd || pause > 1.2 || isTooLong {
                    result.append(RawSpeechSegment(start: curStart, end: curEnd, text: curText))
                    curStart = token.start
                    curEnd = token.end
                    curText = text
                } else {
                    curText = smartJoin(curText, text)
                    curEnd = max(curEnd, token.end)
                }
            }
        }

        if !curText.isEmpty {
            result.append(RawSpeechSegment(start: curStart, end: curEnd, text: curText))
        }

        return result
    }

    internal static func smartJoin(_ lhs: String, _ rhs: String) -> String {
        guard !lhs.isEmpty, let ls = lhs.unicodeScalars.last, let rs = rhs.unicodeScalars.first else {
            return lhs.isEmpty ? rhs : lhs + " " + rhs
        }
        let isCJK = { (s: UnicodeScalar) in
            (0x3040...0x30FF).contains(s.value) || (0x4E00...0x9FFF).contains(s.value)
        }
        return (isCJK(ls) && isCJK(rs)) ? lhs + rhs : lhs + " " + rhs
    }
}
