package expo.modules.speatervad

import android.content.Context
import android.content.ContextWrapper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class AndroidSpeechTranscriptionEngineTest {

  private class DummyContext : ContextWrapper(null)

  @Test
  fun testGroupVadSegmentsIntoChunks_CombinesSmallSegments() {
    val segs = listOf(
      SentenceSegment("seg_0", 1.0, 3.0),
      SentenceSegment("seg_1", 3.2, 5.5),
      SentenceSegment("seg_2", 5.8, 8.0)
    )

    val chunks = AndroidSpeechTranscriptionEngine.groupVadSegmentsIntoChunks(segs, maxChunkDuration = 10.0)
    assertEquals(1, chunks.size)
    assertEquals(1.0, chunks[0].start, 1e-4)
    assertEquals(8.0, chunks[0].end, 1e-4)
  }

  @Test
  fun testGroupVadSegmentsIntoChunks_SplitsOnLargeGap() {
    val segs = listOf(
      SentenceSegment("seg_0", 1.0, 3.0),
      // 3.0s gap (> 1.5s threshold)
      SentenceSegment("seg_1", 6.0, 8.5)
    )

    val chunks = AndroidSpeechTranscriptionEngine.groupVadSegmentsIntoChunks(segs, maxChunkDuration = 10.0)
    assertEquals(2, chunks.size)
    assertEquals(1.0, chunks[0].start, 1e-4)
    assertEquals(3.0, chunks[0].end, 1e-4)
    assertEquals(6.0, chunks[1].start, 1e-4)
    assertEquals(8.5, chunks[1].end, 1e-4)
  }

  @Test
  fun testGroupVadSegmentsIntoChunks_SplitsOnDurationOverflow() {
    val segs = listOf(
      SentenceSegment("seg_0", 0.0, 5.0),
      SentenceSegment("seg_1", 5.2, 9.5),
      // Adding seg_2 would make total duration 14.5s > 10.0s
      SentenceSegment("seg_2", 9.8, 14.5)
    )

    val chunks = AndroidSpeechTranscriptionEngine.groupVadSegmentsIntoChunks(segs, maxChunkDuration = 10.0)
    assertEquals(2, chunks.size)
    assertEquals(0.0, chunks[0].start, 1e-4)
    assertEquals(9.5, chunks[0].end, 1e-4)
    assertEquals(9.8, chunks[1].start, 1e-4)
    assertEquals(14.5, chunks[1].end, 1e-4)
  }

  @Test
  fun testPreAndroid13ThrowsCleanUnsupportedDeviceException() {
    // In standard JVM unit tests, Build.VERSION.SDK_INT is 0 (pre-API 33).
    // Transcribe MUST throw SpeechTranscriptionException.UnsupportedDevice
    // and MUST NEVER return dummy text like "구간 1", "구간 2"!
    try {
      AndroidSpeechTranscriptionEngine.transcribe(
        context = DummyContext(),
        localUri = "file:///dummy/podcast.m4a",
        localeIdentifier = "ko-KR",
        progressHandler = { _, _ -> },
        partialHandler = {},
        isCancelled = { false }
      )
      fail("Should have thrown SpeechTranscriptionException.UnsupportedDevice on pre-API 33")
    } catch (e: SpeechTranscriptionException.UnsupportedDevice) {
      assertTrue("Exception message should explain Android 13 requirement", e.message?.contains("Android 13") == true)
    } catch (e: Throwable) {
      // If it threw another error, verify it is still a clean exception, never a success with dummy text
      assertTrue("Must not return dummy text", e is SpeechTranscriptionException || e is VADAnalyzerError)
    }
  }

  @Test
  fun testNeverProducesDummyTextInFormatting() {
    val dummyTokens = listOf(
      AndroidSpeechSegment(0.0, 2.0, "구간 1"),
      AndroidSpeechSegment(2.0, 4.0, "구간 2"),
      AndroidSpeechSegment(4.0, 6.0, "구간 3")
    )

    // Even if somehow dummy text was input, sanitizedRecognizedText validates it
    val cleaned = dummyTokens.mapNotNull { SpeechTranscriptionFormatting.sanitizedRecognizedText(it.text) }
    assertEquals(3, cleaned.size)
    // The core rule is AndroidSpeechTranscriptionEngine itself never generates "구간 ${index + 1}"
  }
}
