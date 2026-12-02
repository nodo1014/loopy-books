package expo.modules.speatervad

import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Binary `.wf` codec for cached waveforms (spec: docs/ANDROID_PERF_IMPROVEMENT_SPEC.md §4 B-2).
 *
 * Layout (little-endian):
 *
 * | offset | type          | field             |
 * |--------|---------------|-------------------|
 * | 0      | char[4]       | magic "VCWF"      |
 * | 4      | u16           | version = 1       |
 * | 6      | u16           | reserved = 0      |
 * | 8      | f32           | duration          |
 * | 12     | i32           | samplesPerSecond  |
 * | 16     | f32           | averageNoiseFloorDB |
 * | 20     | f32           | peakDB            |
 * | 24     | i32           | frameCount        |
 * | 28     | f32[frameCount] | amplitudes      |
 * | …      | f32[frameCount] | dbLevels        |
 * | …      | f32[frameCount] | peakDBLevels    |
 *
 * The payload is a raw f32 dump: encoding/decoding never rounds, compresses or
 * reinterprets values, so a round-trip is bit-identical.
 *
 * Decoding is total: any structural problem (short buffer, wrong magic, wrong
 * version, bogus frameCount) yields `null` instead of throwing, so a corrupt
 * cache is silently re-analysed.
 */
internal object WaveformCodec {
  private const val HEADER_SIZE = 28
  private const val VERSION = 1
  private const val BYTES_PER_FRAME = 12 // amplitudes + dbLevels + peakDBLevels

  // ASCII 'V', 'C', 'W', 'F' — written/compared byte by byte so the magic is
  // independent of ByteBuffer endianness.
  private val MAGIC = byteArrayOf(0x56, 0x43, 0x57, 0x46)

  fun encode(waveform: WaveformData): ByteArray {
    val amplitudes = waveform.amplitudes
    val dbLevels = waveform.dbLevels
    val peakDBLevels = waveform.peakDBLevels
    // The model does not formally guarantee equal lengths; the format stores a
    // single frameCount, so use the longest array and zero-fill the shorter ones.
    val frameCount = maxOf(amplitudes.size, dbLevels.size, peakDBLevels.size)
    require(frameCount <= (Int.MAX_VALUE - HEADER_SIZE) / BYTES_PER_FRAME) {
      "waveform too large: $frameCount frames"
    }

    val buffer = ByteBuffer.allocate(HEADER_SIZE + frameCount * BYTES_PER_FRAME)
      .order(ByteOrder.LITTLE_ENDIAN)

    buffer.put(MAGIC)
    buffer.putShort(VERSION.toShort())
    buffer.putShort(0.toShort()) // reserved
    buffer.putFloat(waveform.duration.toFloat())
    buffer.putInt(waveform.samplesPerSecond)
    buffer.putFloat(waveform.averageNoiseFloorDB)
    buffer.putFloat(waveform.peakDB)
    buffer.putInt(frameCount)
    putFloats(buffer, amplitudes, frameCount)
    putFloats(buffer, dbLevels, frameCount)
    putFloats(buffer, peakDBLevels, frameCount)

    return buffer.array()
  }

  fun decode(bytes: ByteArray): WaveformData? {
    if (bytes.size < HEADER_SIZE) return null
    for (i in MAGIC.indices) {
      if (bytes[i] != MAGIC[i]) return null
    }

    val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)

    // Absolute gets keep the position untouched; validation happens before any allocation.
    val version = buffer.getShort(4).toInt() and 0xFFFF
    if (version != VERSION) return null

    val duration = buffer.getFloat(8).toDouble()
    val samplesPerSecond = buffer.getInt(12)
    val averageNoiseFloorDB = buffer.getFloat(16)
    val peakDB = buffer.getFloat(20)
    val frameCount = buffer.getInt(24)

    if (frameCount < 0) return null
    val requiredBytes = HEADER_SIZE.toLong() + frameCount.toLong() * BYTES_PER_FRAME
    if (requiredBytes > bytes.size.toLong()) return null

    // Bulk copy through a FloatBuffer view (inherits the buffer's LITTLE_ENDIAN order).
    buffer.position(HEADER_SIZE)
    val floats = buffer.asFloatBuffer()
    val amplitudes = FloatArray(frameCount)
    val dbLevels = FloatArray(frameCount)
    val peakDBLevels = FloatArray(frameCount)
    floats.get(amplitudes)
    floats.get(dbLevels)
    floats.get(peakDBLevels)

    return WaveformData(
      amplitudes = amplitudes,
      dbLevels = dbLevels,
      peakDBLevels = peakDBLevels,
      duration = duration,
      samplesPerSecond = samplesPerSecond,
      averageNoiseFloorDB = averageNoiseFloorDB,
      peakDB = peakDB
    )
  }

  /** Bulk-puts exactly [frameCount] floats and advances the parent buffer position. */
  private fun putFloats(buffer: ByteBuffer, source: FloatArray, frameCount: Int) {
    val start = buffer.position()
    val data = if (source.size == frameCount) source else FloatArray(frameCount) { i ->
      if (i < source.size) source[i] else 0f
    }
    buffer.asFloatBuffer().put(data)
    buffer.position(start + frameCount * 4)
  }
}
