package com.androsja.vozual

import android.os.Build
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.runBlocking
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class LocalContextAiModule(
  reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private val statusExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val inferenceExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val downloadExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private val downloadInProgress = AtomicBoolean(false)
  private val warmupRequested = AtomicBoolean(false)
  private val model: GenerativeModel by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
    Generation.getClient()
  }

  override fun getName(): String = MODULE_NAME

  @ReactMethod
  fun getStatus(promise: Promise) {
    if (!supportsPromptApi()) {
      promise.resolve(STATUS_UNSUPPORTED)
      return
    }
    statusExecutor.execute {
      try {
        promise.resolve(statusName(runBlocking { model.checkStatus() }))
      } catch (_: Exception) {
        promise.resolve(STATUS_UNAVAILABLE)
      }
    }
  }

  /** Checks AICore and warms/downloads its managed model away from the UI thread. */
  @ReactMethod
  fun prepare(promise: Promise) {
    if (!supportsPromptApi()) {
      promise.resolve(STATUS_UNSUPPORTED)
      return
    }
    statusExecutor.execute {
      try {
        when (val status = runBlocking { model.checkStatus() }) {
          FeatureStatus.AVAILABLE -> {
            requestWarmup()
            promise.resolve(STATUS_AVAILABLE)
          }
          FeatureStatus.DOWNLOADABLE -> {
            startModelDownload()
            promise.resolve(STATUS_DOWNLOADING)
          }
          FeatureStatus.DOWNLOADING -> promise.resolve(STATUS_DOWNLOADING)
          else -> {
            if (status == FeatureStatus.UNAVAILABLE) promise.resolve(STATUS_UNAVAILABLE)
            else promise.resolve(STATUS_UNAVAILABLE)
          }
        }
      } catch (_: Exception) {
        promise.resolve(STATUS_UNAVAILABLE)
      }
    }
  }

  @ReactMethod
  fun generate(prompt: String, promise: Promise) {
    if (!supportsPromptApi()) {
      promise.reject(ERROR_UNSUPPORTED, "On-device contextual AI is not supported on this Android version.")
      return
    }
    if (prompt.isBlank() || prompt.length > MAX_PROMPT_LENGTH) {
      promise.reject(ERROR_INVALID_PROMPT, "The local sign-selection prompt is invalid.")
      return
    }

    inferenceExecutor.execute {
      try {
        val status = runBlocking { model.checkStatus() }
        if (status != FeatureStatus.AVAILABLE) {
          if (status == FeatureStatus.DOWNLOADABLE) startModelDownload()
          promise.reject(ERROR_NOT_READY, "On-device contextual AI is not ready.")
          return@execute
        }

        val request = generateContentRequest(TextPart(prompt)) {
          temperature = 0.0f
          topK = 1
          candidateCount = 1
          maxOutputTokens = MAX_OUTPUT_TOKENS
        }
        val response = runBlocking { model.generateContent(request) }
        val text = response.candidates.firstOrNull()?.text?.trim().orEmpty()
        if (text.isEmpty()) {
          promise.reject(ERROR_EMPTY_RESPONSE, "On-device contextual AI returned an empty response.")
        } else {
          promise.resolve(text)
        }
      } catch (_: Exception) {
        // No transcript or model output is logged. JS applies the basic local
        // matcher if AICore is unavailable, busy, or rejects this inference.
        promise.reject(ERROR_INFERENCE, "On-device contextual AI could not analyze this phrase.")
      }
    }
  }

  private fun requestWarmup() {
    if (!warmupRequested.compareAndSet(false, true)) return
    downloadExecutor.execute {
      try {
        runBlocking { model.warmup() }
      } catch (_: Exception) {
        warmupRequested.set(false)
      }
    }
  }

  private fun startModelDownload() {
    if (!downloadInProgress.compareAndSet(false, true)) return
    downloadExecutor.execute {
      try {
        runBlocking {
          model.download().collect { }
          if (model.checkStatus() == FeatureStatus.AVAILABLE) model.warmup()
        }
        warmupRequested.set(true)
      } catch (_: Exception) {
        // AICore owns this download. A later voice session may retry it.
      } finally {
        downloadInProgress.set(false)
      }
    }
  }

  private fun supportsPromptApi(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O

  private fun statusName(status: Int): String = when (status) {
    FeatureStatus.AVAILABLE -> STATUS_AVAILABLE
    FeatureStatus.DOWNLOADABLE -> STATUS_DOWNLOADABLE
    FeatureStatus.DOWNLOADING -> STATUS_DOWNLOADING
    else -> STATUS_UNAVAILABLE
  }

  companion object {
    const val MODULE_NAME = "VozualLocalContextAi"
    const val STATUS_AVAILABLE = "available"
    const val STATUS_DOWNLOADABLE = "downloadable"
    const val STATUS_DOWNLOADING = "downloading"
    const val STATUS_UNAVAILABLE = "unavailable"
    const val STATUS_UNSUPPORTED = "unsupported"

    private const val MAX_PROMPT_LENGTH = 18_000
    private const val MAX_OUTPUT_TOKENS = 64
    private const val ERROR_UNSUPPORTED = "LOCAL_AI_UNSUPPORTED"
    private const val ERROR_INVALID_PROMPT = "LOCAL_AI_INVALID_PROMPT"
    private const val ERROR_NOT_READY = "LOCAL_AI_NOT_READY"
    private const val ERROR_EMPTY_RESPONSE = "LOCAL_AI_EMPTY_RESPONSE"
    private const val ERROR_INFERENCE = "LOCAL_AI_INFERENCE_FAILED"
  }
}
