package expo.modules.speatervad

import java.util.Locale

/**
 * 1:1 Kotlin port of ios/SpeechTranscriptionFormatting.swift.
 * Sanitizes recognized tokens, merges short bursts into natural sentences,
 * and builds valid WebVTT and SRT subtitle payloads.
 */
object SpeechTranscriptionFormatting {
  private val BRACKET_TAG_REGEX = Regex("\\[[^\\]]+\\]")
  private val PAREN_NOISE_REGEX = Regex(
    "\\([^)]*(?:blank|inaudible|music|noise|silence|applause|laughter|foreign|무음|음악|잡음|외국어)[^)]*\\)",
    RegexOption.IGNORE_CASE
  )
  private val MULTI_SPACE_REGEX = Regex("\\s+")
  private val END_PUNCTUATION = setOf('.', '?', '!', '。', '？', '！')

  /**
   * Sanitizes recognized text:
   * - Strips non-speech markers ([BLANK_AUDIO], (music), *laughter*, ♪, etc.)
   * - Rejects dummy strings, punctuation-only fragments, or empty text.
   */
  fun sanitizedRecognizedText(raw: String): String? {
    var text = raw.trim()
    if (text.isEmpty()) return null

    // 1. Entire text wrapped in a single set of brackets, parentheses, asterisks, music notes
    if (text.matches(Regex("^\\([^()]*\\)$")) ||
        text.matches(Regex("^\\[[^\\[\\]]*\\]$")) ||
        text.matches(Regex("^\\*[^\\*]*\\*$")) ||
        text.matches(Regex("^♪[^♪]*♪$"))
    ) {
      return null
    }

    // 3. Inline non-speech tags
    text = BRACKET_TAG_REGEX.replace(text, " ")
    text = PAREN_NOISE_REGEX.replace(text, " ")
    text = MULTI_SPACE_REGEX.replace(text, " ").trim()
    if (text.isEmpty()) return null

    // 4. Must contain at least one letter or digit
    val hasAlphanumeric = text.any { it.isLetterOrDigit() }
    if (!hasAlphanumeric) return null

    return text
  }

  internal fun smartJoin(lhs: String, rhs: String): String {
    if (lhs.isEmpty()) return rhs
    if (rhs.isEmpty()) return lhs
    val lastChar = lhs.last()
    val firstChar = rhs.first()

    val isCjk = { c: Char ->
      c in '\u3040'..'\u30FF' || c in '\u4E00'..'\u9FFF'
    }

    return if (isCjk(lastChar) && isCjk(firstChar)) {
      lhs + rhs
    } else {
      "$lhs $rhs"
    }
  }

  /**
   * Groups sequential speech segments into coherent sentences based on:
   * 1. Sentence-ending punctuation (.?!。？！)
   * 2. Inter-segment pause (> 1.2s)
   * 3. Max sentence length (>= 90 chars)
   */
  fun mergeIntoSentences(tokens: List<AndroidSpeechSegment>): List<AndroidSpeechSegment> {
    if (tokens.isEmpty()) return emptyList()
    val result = mutableListOf<AndroidSpeechSegment>()
    var curText = ""
    var curStart = tokens[0].start
    var curEnd = tokens[0].end

    for (token in tokens) {
      val text = sanitizedRecognizedText(token.text) ?: continue
      if (curText.isEmpty()) {
        curStart = token.start
        curEnd = token.end
        curText = text
      } else {
        val pause = token.start - curEnd
        val isSentenceEnd = curText.lastOrNull()?.let { it in END_PUNCTUATION } ?: false
        val isTooLong = curText.length >= 90

        if (isSentenceEnd || pause > 1.2 || isTooLong) {
          result.add(AndroidSpeechSegment(curStart, curEnd, curText))
          curStart = token.start
          curEnd = token.end
          curText = text
        } else {
          curText = smartJoin(curText, text)
          curEnd = maxOf(curEnd, token.end)
        }
      }
    }

    if (curText.isNotEmpty()) {
      result.add(AndroidSpeechSegment(curStart, curEnd, curText))
    }

    return result
  }

  fun formatVttTimestamp(seconds: Double): String {
    val totalMs = maxOf(0L, (seconds * 1000.0).toLong())
    val h = totalMs / 3600000
    val m = (totalMs % 3600000) / 60000
    val s = (totalMs % 60000) / 1000
    val ms = totalMs % 1000
    return String.format(Locale.US, "%02d:%02d:%02d.%03d", h, m, s, ms)
  }

  fun formatSrtTimestamp(seconds: Double): String {
    val totalMs = maxOf(0L, (seconds * 1000.0).toLong())
    val h = totalMs / 3600000
    val m = (totalMs % 3600000) / 60000
    val s = (totalMs % 60000) / 1000
    val ms = totalMs % 1000
    return String.format(Locale.US, "%02d:%02d:%02d,%03d", h, m, s, ms)
  }

  fun buildWebVTT(segments: List<AndroidSpeechSegment>): String {
    val sb = StringBuilder("WEBVTT\n\n")
    for ((idx, seg) in segments.withIndex()) {
      sb.append("${idx + 1}\n")
      sb.append("${formatVttTimestamp(seg.start)} --> ${formatVttTimestamp(seg.end)}\n")
      sb.append("${seg.text}\n\n")
    }
    return sb.toString()
  }

  fun buildSRT(segments: List<AndroidSpeechSegment>): String {
    val sb = StringBuilder()
    for ((idx, seg) in segments.withIndex()) {
      val nextStart = if (idx + 1 < segments.size) segments[idx + 1].start else seg.end
      val clampedEnd = maxOf(seg.start + 0.2, minOf(seg.end, maxOf(seg.start + 0.2, nextStart)))
      sb.append("${idx + 1}\n")
      sb.append("${formatSrtTimestamp(seg.start)} --> ${formatSrtTimestamp(clampedEnd)}\n")
      sb.append("${seg.text}\n\n")
    }
    return sb.toString()
  }
}
