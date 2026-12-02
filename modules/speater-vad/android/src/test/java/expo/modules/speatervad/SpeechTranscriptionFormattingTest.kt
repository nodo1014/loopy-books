package expo.modules.speatervad

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SpeechTranscriptionFormattingTest {

  @Test
  fun testSanitizedRecognizedText_NonSpeechTags() {
    assertNull(SpeechTranscriptionFormatting.sanitizedRecognizedText("[BLANK_AUDIO]"))
    assertNull(SpeechTranscriptionFormatting.sanitizedRecognizedText("(music)"))
    assertNull(SpeechTranscriptionFormatting.sanitizedRecognizedText("*laughter*"))
    assertNull(SpeechTranscriptionFormatting.sanitizedRecognizedText("♪"))
    assertNull(SpeechTranscriptionFormatting.sanitizedRecognizedText("(무음)"))
    assertNull(SpeechTranscriptionFormatting.sanitizedRecognizedText("..."))
    assertNull(SpeechTranscriptionFormatting.sanitizedRecognizedText("-"))

    assertEquals(
      "반갑습니다 여러분",
      SpeechTranscriptionFormatting.sanitizedRecognizedText("(잡음) 반갑습니다 [applause] 여러분 (무음)")
    )
  }

  @Test
  fun testSanitizedRecognizedText_ValidSentences() {
    assertEquals("오늘의 팟캐스트를 시작하겠습니다.", SpeechTranscriptionFormatting.sanitizedRecognizedText("  오늘의 팟캐스트를 시작하겠습니다.  "))
    assertEquals("Welcome to the show!", SpeechTranscriptionFormatting.sanitizedRecognizedText("Welcome to the show!"))
  }

  @Test
  fun testSmartJoin() {
    assertEquals("hello world", SpeechTranscriptionFormatting.smartJoin("hello", "world"))
    assertEquals("안녕하세요 반갑습니다", SpeechTranscriptionFormatting.smartJoin("안녕하세요", "반갑습니다"))
    // CJK without space
    assertEquals("日本語テスト", SpeechTranscriptionFormatting.smartJoin("日本語", "テスト"))
  }

  @Test
  fun testMergeIntoSentences_PunctuationAndPause() {
    val tokens = listOf(
      AndroidSpeechSegment(0.0, 1.5, "안녕하세요."),
      AndroidSpeechSegment(1.6, 3.0, "오늘 날씨가 참 좋네요"),
      AndroidSpeechSegment(3.2, 4.5, "산책하기 좋은 날입니다.")
    )

    val sentences = SpeechTranscriptionFormatting.mergeIntoSentences(tokens)
    assertEquals(2, sentences.size)
    assertEquals("안녕하세요.", sentences[0].text)
    assertEquals(0.0, sentences[0].start, 1e-4)
    assertEquals(1.5, sentences[0].end, 1e-4)

    assertEquals("오늘 날씨가 참 좋네요 산책하기 좋은 날입니다.", sentences[1].text)
    assertEquals(1.6, sentences[1].start, 1e-4)
    assertEquals(4.5, sentences[1].end, 1e-4)
  }

  @Test
  fun testMergeIntoSentences_PauseSplit() {
    val tokens = listOf(
      AndroidSpeechSegment(0.0, 2.0, "첫 번째 발화"),
      // 2.0s pause (> 1.2s threshold)
      AndroidSpeechSegment(4.5, 6.0, "두 번째 발화")
    )

    val sentences = SpeechTranscriptionFormatting.mergeIntoSentences(tokens)
    assertEquals(2, sentences.size)
    assertEquals("첫 번째 발화", sentences[0].text)
    assertEquals("두 번째 발화", sentences[1].text)
  }

  @Test
  fun testBuildWebVTTAndSRT() {
    val segments = listOf(
      AndroidSpeechSegment(1.0, 3.5, "안녕하세요."),
      AndroidSpeechSegment(4.0, 6.5, "반갑습니다.")
    )

    val vtt = SpeechTranscriptionFormatting.buildWebVTT(segments)
    assertTrue(vtt.startsWith("WEBVTT\n\n"))
    assertTrue(vtt.contains("00:00:01.000 --> 00:00:03.500"))
    assertTrue(vtt.contains("안녕하세요."))

    val srt = SpeechTranscriptionFormatting.buildSRT(segments)
    assertTrue(srt.contains("1\n00:00:01,000 --> 00:00:03,500\n안녕하세요."))
    assertTrue(srt.contains("2\n00:00:04,000 --> 00:00:06,500\n반갑습니다."))
  }
}
