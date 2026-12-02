package expo.modules.speatervad

data class AndroidSpeechSegment(
  val start: Double,
  val end: Double,
  val text: String
) {
  fun toDictionary(): Map<String, Any> = mapOf(
    "start" to start,
    "end" to end,
    "text" to text
  )
}

data class AndroidTranscriptionResult(
  val sentences: List<AndroidSpeechSegment>,
  val vttText: String,
  val srtText: String,
  val audioDuration: Double = 0.0
)

data class SpeechEngineCapability(
  val isRecognitionAvailable: Boolean,
  val isOnDeviceAvailable: Boolean,
  val isFileAudioSourceSupported: Boolean
) {
  val canTranscribeAudioFile: Boolean
    get() = isOnDeviceAvailable && isFileAudioSourceSupported
}

sealed class SpeechTranscriptionException(message: String, cause: Throwable? = null) : Exception(message, cause) {
  class UnsupportedDevice(message: String) : SpeechTranscriptionException(message)
  class ServiceUnavailable(message: String) : SpeechTranscriptionException(message)
  class NoSpeechDetected(message: String = "오디오에서 음성을 인식하지 못했습니다. 오디오 파일과 언어 설정을 확인해 주세요.") : SpeechTranscriptionException(message)
  class RecognitionFailed(message: String, cause: Throwable? = null) : SpeechTranscriptionException(message, cause)
}
