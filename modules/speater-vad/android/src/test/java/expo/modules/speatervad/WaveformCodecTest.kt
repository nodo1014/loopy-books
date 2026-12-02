package expo.modules.speatervad

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Spec §4 B-2/B-5: `.wf` round-trip must be bit-identical and every corrupt input
 * must decode to `null` (never throw) so the caller silently re-analyses.
 */
class WaveformCodecTest {

  private fun makeWaveform(frameCount: Int, duration: Double = 3312.5): WaveformData {
    val amplitudes = FloatArray(frameCount) { i -> ((i % 97) + 1) * 0.000_1f }
    val dbLevels = FloatArray(frameCount) { i -> -1.0f - (i % 61) * 0.5f }
    val peakDBLevels = FloatArray(frameCount) { i -> (i % 13) * 0.25f - 6.0f }
    return WaveformData(
      amplitudes = amplitudes,
      dbLevels = dbLevels,
      peakDBLevels = peakDBLevels,
      duration = duration,
      samplesPerSecond = 40,
      averageNoiseFloorDB = -57.0598f,
      peakDB = -5.0363f
    )
  }

  private fun <T> requireDecoded(value: T?): T {
    assertNotNull("decode() must not return null for a valid payload", value)
    return value!!
  }

  private fun rawBits(values: FloatArray): IntArray =
    IntArray(values.size) { java.lang.Float.floatToRawIntBits(values[it]) }

  private fun writeIntLe(bytes: ByteArray, offset: Int, value: Int) {
    bytes[offset] = (value and 0xff).toByte()
    bytes[offset + 1] = ((value ushr 8) and 0xff).toByte()
    bytes[offset + 2] = ((value ushr 16) and 0xff).toByte()
    bytes[offset + 3] = ((value ushr 24) and 0xff).toByte()
  }

  // region round-trip

  @Test
  fun roundTripPreservesEveryFloatBit() {
    val source = makeWaveform(frameCount = 5_000)

    val out = requireDecoded(WaveformCodec.decode(WaveformCodec.encode(source)))

    assertArrayEquals(rawBits(source.amplitudes), rawBits(out.amplitudes))
    assertArrayEquals(rawBits(source.dbLevels), rawBits(out.dbLevels))
    assertArrayEquals(rawBits(source.peakDBLevels), rawBits(out.peakDBLevels))

    // 헤더 스칼라: 모두 f32/int 로 정확히 표현 가능한 값이므로 delta 0 비교가 성립
    assertEquals(source.duration, out.duration, 0.0)
    assertEquals(source.samplesPerSecond, out.samplesPerSecond)
    assertEquals(source.averageNoiseFloorDB, out.averageNoiseFloorDB, 0.0f)
    assertEquals(source.peakDB, out.peakDB, 0.0f)
  }

  @Test
  fun roundTripPreservesSpecialFloatBitPatterns() {
    val specials = floatArrayOf(
      0.0f, -0.0f,
      1.0e-9f, -1.0e-9f,
      Float.MIN_VALUE, -Float.MIN_VALUE,
      Float.MAX_VALUE, -Float.MAX_VALUE,
      Float.POSITIVE_INFINITY, Float.NEGATIVE_INFINITY,
      Float.NaN
    )
    val source = WaveformData(
      amplitudes = specials,
      dbLevels = specials,
      peakDBLevels = specials,
      duration = 1.0,
      samplesPerSecond = 1,
      averageNoiseFloorDB = -0.0f,
      peakDB = Float.MIN_VALUE
    )

    val out = requireDecoded(WaveformCodec.decode(WaveformCodec.encode(source)))
    assertArrayEquals(rawBits(specials), rawBits(out.amplitudes))
    assertArrayEquals(rawBits(specials), rawBits(out.dbLevels))
    assertArrayEquals(rawBits(specials), rawBits(out.peakDBLevels))
  }

  @Test
  fun emptyWaveformRoundTripsAsHeaderOnlyFile() {
    val source = makeWaveform(frameCount = 0)

    val bytes = WaveformCodec.encode(source)
    assertEquals(28, bytes.size)

    val out = requireDecoded(WaveformCodec.decode(bytes))
    assertEquals(0, out.amplitudes.size)
    assertEquals(0, out.dbLevels.size)
    assertEquals(0, out.peakDBLevels.size)
    assertEquals(3312.5, out.duration, 0.0)
    assertEquals(40, out.samplesPerSecond)
  }

  @Test
  fun encodedSizeIsHeaderPlusThreeFloatArrays() {
    val frameCount = 65_747 // real 55-minute episode
    val bytes = WaveformCodec.encode(makeWaveform(frameCount = frameCount))
    assertEquals(28 + 3 * frameCount * 4, bytes.size)
    assertEquals(788_992, bytes.size) // 스펙 §4 B-2 의 "789KB"
  }

  // endregion

  // region header layout (spec §4 B-2 offset table)

  @Test
  fun encodedHeaderMatchesDocumentedOffsets() {
    val source = makeWaveform(frameCount = 17)
    val bytes = WaveformCodec.encode(source)

    assertEquals("VCWF", String(bytes, 0, 4, Charsets.US_ASCII))
    val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    assertEquals(1, buffer.getShort(4).toInt() and 0xFFFF)   // u16 version
    assertEquals(0, buffer.getShort(6).toInt() and 0xFFFF)   // u16 reserved
    assertEquals(source.duration.toFloat(), buffer.getFloat(8), 0.0f)
    assertEquals(source.samplesPerSecond, buffer.getInt(12))
    assertEquals(source.averageNoiseFloorDB, buffer.getFloat(16), 0.0f)
    assertEquals(source.peakDB, buffer.getFloat(20), 0.0f)
    assertEquals(17, buffer.getInt(24))
    // 첫 float 는 offset 28 에 little-endian 으로 저장된다
    assertEquals(source.amplitudes[0], buffer.getFloat(28), 0.0f)
    // dbLevels 는 amplitudes 바로 뒤(28 + n*4)
    assertEquals(source.dbLevels[0], buffer.getFloat(28 + 17 * 4), 0.0f)
    // peakDBLevels 는 그 뒤(28 + n*8)
    assertEquals(source.peakDBLevels[0], buffer.getFloat(28 + 17 * 8), 0.0f)
  }

  @Test
  fun durationIsStoredAsFloat32() {
    // 포맷은 f32 duration 을 요구하므로 double 정밀도는 보존되지 않는다(의도된 손실).
    val source = makeWaveform(frameCount = 1, duration = 3312.123456)
    val out = requireDecoded(WaveformCodec.decode(WaveformCodec.encode(source)))
    assertEquals(3312.123456f.toDouble(), out.duration, 0.0)
  }

  // endregion

  // region corrupt input → null (no exceptions)

  @Test
  fun emptyByteArrayReturnsNull() {
    assertNull(WaveformCodec.decode(ByteArray(0)))
  }

  @Test
  fun truncatedHeaderReturnsNull() {
    val valid = WaveformCodec.encode(makeWaveform(frameCount = 8))
    assertNull(WaveformCodec.decode(valid.copyOfRange(0, 27)))
    assertNull(WaveformCodec.decode(valid.copyOfRange(0, 10)))
    assertNull(WaveformCodec.decode(valid.copyOfRange(0, 4)))
  }

  @Test
  fun truncatedPayloadReturnsNull() {
    val valid = WaveformCodec.encode(makeWaveform(frameCount = 100))
    assertNull(WaveformCodec.decode(valid.copyOf(valid.size - 1)))
    assertNull(WaveformCodec.decode(valid.copyOf(valid.size - 12)))
    assertNull(WaveformCodec.decode(valid.copyOfRange(0, 28)))
  }

  @Test
  fun magicMismatchReturnsNull() {
    val valid = WaveformCodec.encode(makeWaveform(frameCount = 4))
    for (i in 0 until 4) {
      val corrupted = valid.copyOf()
      corrupted[i] = (corrupted[i].toInt() xor 0x01).toByte()
      assertNull("magic byte $i", WaveformCodec.decode(corrupted))
    }
  }

  @Test
  fun versionMismatchReturnsNull() {
    val valid = WaveformCodec.encode(makeWaveform(frameCount = 4))
    val corrupted = valid.copyOf()
    corrupted[4] = 2 // version = 2 (LE u16)
    corrupted[5] = 0
    assertNull(WaveformCodec.decode(corrupted))
  }

  @Test
  fun frameCountBeyondPayloadReturnsNull() {
    val valid = WaveformCodec.encode(makeWaveform(frameCount = 10))

    val oneTooMany = valid.copyOf()
    writeIntLe(oneTooMany, 24, 11)
    assertNull(WaveformCodec.decode(oneTooMany))

    val absurd = valid.copyOf()
    writeIntLe(absurd, 24, Int.MAX_VALUE)
    assertNull(WaveformCodec.decode(absurd))
  }

  @Test
  fun negativeFrameCountReturnsNull() {
    val valid = WaveformCodec.encode(makeWaveform(frameCount = 10))
    val corrupted = valid.copyOf()
    writeIntLe(corrupted, 24, -1)
    assertNull(WaveformCodec.decode(corrupted))
  }

  // endregion

  @Test
  fun mismatchedArrayLengthsAreZeroPadded() {
    // 모델은 세 배열 길이가 같다고 보장하지 않는다 → 가장 긴 길이 기준, 부족분은 0f.
    val source = WaveformData(
      amplitudes = floatArrayOf(1f, 2f, 3f),
      dbLevels = floatArrayOf(-1f, -2f),
      peakDBLevels = floatArrayOf(9f),
      duration = 3.0,
      samplesPerSecond = 1,
      averageNoiseFloorDB = -60f,
      peakDB = 0f
    )

    val out = requireDecoded(WaveformCodec.decode(WaveformCodec.encode(source)))
    assertArrayEquals(floatArrayOf(1f, 2f, 3f), out.amplitudes, 0.0f)
    assertArrayEquals(floatArrayOf(-1f, -2f, 0f), out.dbLevels, 0.0f)
    assertArrayEquals(floatArrayOf(9f, 0f, 0f), out.peakDBLevels, 0.0f)
    assertTrue(out.amplitudes.size == out.dbLevels.size && out.dbLevels.size == out.peakDBLevels.size)
  }
}
