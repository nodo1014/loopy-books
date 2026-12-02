package expo.modules.speatervad

import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.languageid.LanguageIdentification
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions

sealed class AndroidTranslationException(val code: String, message: String) : Exception(message) {
  class Unsupported : AndroidTranslationException("E_TRANSLATE_UNSUPPORTED", "해당 언어 조합은 온디바이스 번역을 지원하지 않습니다.")
  class NotInstalled : AndroidTranslationException("E_TRANSLATE_NOT_INSTALLED", "온디바이스 번역 언어 팩이 설치되어 있지 않습니다.")
}

object AndroidOnDeviceTranslationService {
  private val lock = Any()

  private fun toMlKitLanguage(raw: String?): String? {
    val norm = raw?.trim()?.lowercase()?.replace('_', '-') ?: return null
    if (norm.isEmpty() || norm == "auto" || norm == "und") return null
    val base = norm.split('-').firstOrNull().orEmpty()
    val mapped = when {
      norm.startsWith("zh") -> TranslateLanguage.CHINESE
      else -> TranslateLanguage.fromLanguageTag(base)
    }
    return mapped?.takeIf { TranslateLanguage.getAllLanguages().contains(it) }
  }

  private fun identifyLanguage(sampleText: String?): String? {
    val clean = sampleText?.trim()?.take(400) ?: return null
    if (clean.isEmpty()) return null
    val client = LanguageIdentification.getClient()
    return try {
      val tag = Tasks.await(client.identifyLanguage(clean))
      toMlKitLanguage(tag)
    } catch (_: Throwable) {
      null
    } finally {
      runCatching { client.close() }
    }
  }

  private fun isModelDownloaded(mlLang: String): Boolean {
    val model = TranslateRemoteModel.Builder(mlLang).build()
    return runCatching {
      Tasks.await(RemoteModelManager.getInstance().isModelDownloaded(model))
    }.getOrDefault(false)
  }

  fun getStatus(
    sourceLang: String?,
    targetLang: String,
    sampleText: String? = null
  ): String {
    val targetMl = toMlKitLanguage(targetLang) ?: return "unsupported"
    val sourceMl = toMlKitLanguage(sourceLang) ?: identifyLanguage(sampleText)

    if (sourceMl == null) {
      return if (sourceLang.isNullOrBlank() || sourceLang.equals("auto", ignoreCase = true)) {
        "supported"
      } else {
        "unsupported"
      }
    }

    if (sourceMl == targetMl) {
      return "unsupported"
    }

    val srcDownloaded = isModelDownloaded(sourceMl)
    val dstDownloaded = isModelDownloaded(targetMl)
    return if (srcDownloaded && dstDownloaded) "installed" else "supported"
  }

  fun prepareLanguagePack(sourceLang: String, targetLang: String): String {
    val sourceMl = toMlKitLanguage(sourceLang)
      ?: throw AndroidTranslationException.Unsupported()
    val targetMl = toMlKitLanguage(targetLang)
      ?: throw AndroidTranslationException.Unsupported()
    if (sourceMl == targetMl) {
      throw AndroidTranslationException.Unsupported()
    }

    val options = TranslatorOptions.Builder()
      .setSourceLanguage(sourceMl)
      .setTargetLanguage(targetMl)
      .build()
    val translator = Translation.getClient(options)
    try {
      val conditions = DownloadConditions.Builder().build()
      Tasks.await(translator.downloadModelIfNeeded(conditions))
    } finally {
      runCatching { translator.close() }
    }
    return getStatus(sourceLang, targetLang)
  }

  fun translateBatch(
    texts: List<String>,
    sourceLang: String?,
    targetLang: String,
    allowDownloadPrompt: Boolean
  ): List<String> {
    if (texts.isEmpty()) return emptyList()
    val targetMl = toMlKitLanguage(targetLang)
      ?: throw AndroidTranslationException.Unsupported()

    val sample = texts.firstOrNull { it.isNotBlank() }
    val sourceMl = toMlKitLanguage(sourceLang) ?: identifyLanguage(sample)
      ?: throw AndroidTranslationException.Unsupported()

    if (sourceMl == targetMl) {
      return texts
    }

    val installed = isModelDownloaded(sourceMl) && isModelDownloaded(targetMl)
    if (!installed && !allowDownloadPrompt) {
      throw AndroidTranslationException.NotInstalled()
    }

    synchronized(lock) {
      val options = TranslatorOptions.Builder()
        .setSourceLanguage(sourceMl)
        .setTargetLanguage(targetMl)
        .build()
      val translator = Translation.getClient(options)
      try {
        if (!installed) {
          val conditions = DownloadConditions.Builder().build()
          Tasks.await(translator.downloadModelIfNeeded(conditions))
        }
        return texts.map { paragraph ->
          val trimmed = paragraph.trim()
          if (trimmed.isEmpty()) {
            ""
          } else {
            Tasks.await(translator.translate(trimmed))
          }
        }
      } finally {
        runCatching { translator.close() }
      }
    }
  }
}
