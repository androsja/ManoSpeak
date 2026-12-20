package com.androsja.vozual

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineNemoEncDecCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.File
import java.io.FileOutputStream
import java.lang.ref.WeakReference
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** Owns local Sherpa-ONNX ASR while VOZUAL listens in Home or PiP. */
class VoiceListeningService : Service() {

  @Volatile private var destroyed = false
  @Volatile private var foregroundStarted = false
  @Volatile private var hasReachedReadyState = false
  @Volatile private var finishRequested = false
  private val stopRequested = AtomicBoolean(false)
  @Volatile private var captureThread: Thread? = null
  @Volatile private var audioRecord: AudioRecord? = null
  private var recognizer: OfflineRecognizer? = null
  private var vad: Vad? = null
  private val recognizedSegments = mutableListOf<String>()

  override fun onCreate() {
    super.onCreate()
    activeService = WeakReference(this)
    startPending.set(false)
    ensureForeground()
    sendSpeechEvent(EVENT_FOREGROUND_PROMOTED)
  }

  private fun ensureForeground() {
    if (foregroundStarted) return
    createNotificationChannel()
    val foregroundType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
    } else {
      0
    }
    val initialNotification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("VOZUAL está escuchando")
      .setContentText("El reconocimiento se realiza localmente en este teléfono.")
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setOngoing(true)
      .build()
    ServiceCompat.startForeground(this, NOTIFICATION_ID, initialNotification, foregroundType)
    foregroundStarted = true

    val stopIntent = Intent(this, VoiceListeningService::class.java).apply {
      action = ACTION_STOP_LISTENING
    }
    val stopPendingIntent = PendingIntent.getService(
      this,
      STOP_REQUEST_CODE,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("VOZUAL está escuchando")
      .setContentText("El reconocimiento se realiza localmente en este teléfono.")
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setOngoing(true)
      .addAction(android.R.drawable.ic_media_pause, "Detener", stopPendingIntent)
    packageManager.getLaunchIntentForPackage(packageName)?.let { launchIntent ->
      notification.setContentIntent(PendingIntent.getActivity(
        this,
        OPEN_APP_REQUEST_CODE,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      ))
    }
    getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification.build())
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    ensureForeground()
    startPending.set(false)
    if (pendingStop.getAndSet(false) || intent?.action == ACTION_STOP_LISTENING) {
      if (intent?.action == ACTION_STOP_LISTENING) {
        sendSpeechEvent(EVENT_STOPPED)
      }
      stopSelf()
      return START_NOT_STICKY
    }
    if (!hasMicrophonePermission()) {
      sendSpeechEvent(EVENT_ERROR, error = ERROR_MICROPHONE_PERMISSION_DENIED)
      stopSelf()
      return START_NOT_STICKY
    }
    if (!hasModelFiles(this)) {
      Log.w(TAG, "Sherpa Spanish model files are missing")
      sendSpeechEvent(EVENT_ERROR, error = ERROR_MODEL_MISSING)
      stopSelf()
      return START_NOT_STICKY
    }
    if (captureThread == null) startSherpaCapture()
    return START_NOT_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    destroyed = true
    foregroundStarted = false
    stopRequested.set(true)
    hasReachedReadyState = false
    try { audioRecord?.stop() } catch (_: Exception) { }
    // The capture thread releases native resources once decoding has stopped.
    sendSpeechEvent(EVENT_END)
    if (activeService?.get() === this) {
      activeService = null
      startPending.set(false)
      pendingStop.set(false)
    }
    super.onDestroy()
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    sendSpeechEvent(EVENT_STOPPED)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  private fun startSherpaCapture() {
    captureThread = Thread({ runCaptureLoop() }, "VozualSherpaAudio").also { it.start() }
  }

  private fun runCaptureLoop() {
    val decoder = ThreadPoolExecutor(
      1, 1, 0L, TimeUnit.MILLISECONDS, ArrayBlockingQueue<Runnable>(12),
      { task -> Thread(task, "VozualSherpaDecoder") },
    )
    val decodeFailure = AtomicReference<Exception?>()
    var completingPhrase = false
    try {
      val files = modelFiles(this)
      copyVadAssetIfNeeded(files.vad)
      val modelConfig = OfflineModelConfig(
        nemo = OfflineNemoEncDecCtcModelConfig(model = files.model.absolutePath),
        tokens = files.tokens.absolutePath,
        numThreads = MODEL_THREADS,
        provider = "cpu",
      )
      recognizer = OfflineRecognizer(
        null,
        OfflineRecognizerConfig(
          featConfig = FeatureConfig(sampleRate = SAMPLE_RATE, featureDim = 80, dither = 0.0f),
          modelConfig = modelConfig,
        ),
      )
      vad = Vad(
        null,
        VadModelConfig(
          sileroVadModelConfig = SileroVadModelConfig(
            model = files.vad.absolutePath,
            threshold = VAD_THRESHOLD,
            minSilenceDuration = VAD_MIN_SILENCE_SECONDS,
            minSpeechDuration = VAD_MIN_SPEECH_SECONDS,
            maxSpeechDuration = VAD_MAX_SPEECH_SECONDS,
          ),
          sampleRate = SAMPLE_RATE,
          numThreads = 1,
          provider = "cpu",
        ),
      )
      val bufferBytes = AudioRecord.getMinBufferSize(
        SAMPLE_RATE,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
      )
      if (bufferBytes <= 0) throw IllegalStateException("No se pudo configurar el micrófono.")
      val recorder = AudioRecord(
        MediaRecorder.AudioSource.VOICE_RECOGNITION,
        SAMPLE_RATE,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
        maxOf(bufferBytes * 2, SAMPLE_RATE / 2),
      )
      if (recorder.state != AudioRecord.STATE_INITIALIZED) {
        recorder.release()
        throw IllegalStateException("Android no pudo abrir el micrófono.")
      }
      audioRecord = recorder
      if (destroyed) return
      recorder.startRecording()
      hasReachedReadyState = true
      sendSpeechEvent(EVENT_START)
      Log.i(TAG, "Sherpa-ONNX local CTC recognizer started")

      val pcm = ShortArray(1024)
      var activeSpeechSamples = 0L
      while (!destroyed && !stopRequested.get()) {
        decodeFailure.get()?.let { throw it }
        val count = recorder.read(pcm, 0, pcm.size, AudioRecord.READ_BLOCKING)
        if (count < 0) throw IllegalStateException("No se pudo leer el micrófono ($count).")
        if (count > 0) {
          val samples = FloatArray(count) { index -> pcm[index] / 32768.0f }
          val activeVad = vad
          activeVad?.acceptWaveform(samples)
          if (activeVad?.isSpeechDetected() == true) {
            activeSpeechSamples += count
            // Sherpa's maxSpeechDuration only adjusts VAD thresholds; it is
            // not a hard limit. Bound continuous audio explicitly so speech
            // or background voices cannot postpone every result indefinitely.
            if (activeSpeechSamples >= MAX_SEGMENT_SAMPLES) {
              activeVad.flush()
              activeSpeechSamples = 0L
            }
          } else {
            activeSpeechSamples = 0L
          }
          submitAvailableSegments(decoder, decodeFailure)
        }
        if (finishRequested) {
          vad?.flush()
          submitAvailableSegments(decoder, decodeFailure)
          completingPhrase = true
          break
        }
      }
    } catch (error: SecurityException) {
      Log.e(TAG, "Microphone permission was revoked", error)
      sendSpeechEvent(EVENT_ERROR, error = ERROR_MICROPHONE_PERMISSION_DENIED)
    } catch (error: Exception) {
      Log.e(TAG, "Sherpa speech recognition failed", error)
      if (!destroyed && !stopRequested.get()) {
        sendSpeechEvent(EVENT_ERROR, error = ERROR_CAPTURE_FAILED)
      }
    } finally {
      hasReachedReadyState = false
      try { audioRecord?.stop() } catch (_: Exception) { }
      audioRecord?.release()
      audioRecord = null
      if (completingPhrase) decoder.shutdown() else decoder.shutdownNow()
      // An in-flight native decode may finish after Android stops the service.
      // Keep its recognizer alive until the worker has returned.
      decoder.awaitTermination(Long.MAX_VALUE, TimeUnit.NANOSECONDS)
      if (completingPhrase && !destroyed) {
        val failure = decodeFailure.get()
        if (failure == null) finishCurrentPhraseResult()
        else sendSpeechEvent(EVENT_ERROR, error = ERROR_CAPTURE_FAILED)
        sendSpeechEvent(EVENT_END)
      }
      releaseSherpa()
      captureThread = null
    }
  }

  private fun submitAvailableSegments(decoder: ThreadPoolExecutor, failure: AtomicReference<Exception?>) {
    val activeVad = vad ?: return
    while (!activeVad.empty()) {
      val samples = activeVad.front().samples
      activeVad.pop()
      if (samples.isEmpty()) continue
      val queuedAt = SystemClock.elapsedRealtime()
      Log.i(TAG, "Speech segment ready audioMs=${samples.size * 1000L / SAMPLE_RATE} pending=${decoder.queue.size}")
      try {
        decoder.execute {
          if (!destroyed && failure.get() == null) {
            try {
              decodeSegment(samples, queuedAt)
            } catch (error: Exception) {
              failure.compareAndSet(null, error)
            }
          }
        }
      } catch (error: RejectedExecutionException) {
        throw IllegalStateException("La transcripción se atrasó. Vuelve a activar el micrófono.", error)
      }
    }
  }

  private fun decodeSegment(samples: FloatArray, queuedAt: Long) {
    val startedAt = SystemClock.elapsedRealtime()
    val activeRecognizer = recognizer ?: return
    val stream = activeRecognizer.createStream()
    try {
      stream.acceptWaveform(samples, SAMPLE_RATE)
      activeRecognizer.decode(stream)
      val text = activeRecognizer.getResult(stream).text.trim()
      Log.i(TAG, "Speech segment decoded audioMs=${samples.size * 1000L / SAMPLE_RATE} waitMs=${startedAt - queuedAt} decodeMs=${SystemClock.elapsedRealtime() - startedAt} hasText=${text.isNotEmpty()}")
      if (destroyed || text.isEmpty()) return
      if (listeningMode == MODE_CONTINUOUS) {
        sendSpeechEvent(EVENT_RESULTS, arrayListOf(text))
      } else {
        recognizedSegments.add(text)
        val joined = recognizedSegments.joinToString(" ")
        sendSpeechEvent(EVENT_PARTIAL_RESULTS, arrayListOf(joined))
      }
    } finally {
      stream.release()
    }
  }

  private fun finishCurrentPhraseResult() {
    val phrase = recognizedSegments.joinToString(" ").trim()
    if (phrase.isNotEmpty()) sendSpeechEvent(EVENT_RESULTS, arrayListOf(phrase))
    recognizedSegments.clear()
  }

  private fun releaseSherpa() {
    try { vad?.release() } catch (_: Exception) { }
    vad = null
    try { recognizer?.release() } catch (_: Exception) { }
    recognizer = null
  }

  private fun copyVadAssetIfNeeded(target: File) {
    if (target.isFile && target.length() > 0) return
    target.parentFile?.mkdirs()
    assets.open("sherpa/silero_vad.onnx").use { input ->
      FileOutputStream(target).use { output -> input.copyTo(output) }
    }
  }

  private fun hasMicrophonePermission(): Boolean =
    ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
      PackageManager.PERMISSION_GRANTED

  private fun sendSpeechEvent(event: String, values: ArrayList<String>? = null, error: String? = null) {
    PictureInPictureModule.emitSpeechEvent(event, values, error)
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Escucha continua de VOZUAL", NotificationManager.IMPORTANCE_LOW)
        .apply { description = "Mantiene activo el micrófono de VOZUAL durante la traducción." },
    )
  }

  companion object {
    private const val TAG = "VozualSherpaAsr"
    private const val SAMPLE_RATE = 16000
    private const val MODEL_THREADS = 4
    private const val VAD_THRESHOLD = 0.5f
    private const val VAD_MIN_SILENCE_SECONDS = 0.25f
    private const val VAD_MIN_SPEECH_SECONDS = 0.15f
    private const val VAD_MAX_SPEECH_SECONDS = 2.0f
    private const val MAX_SEGMENT_SAMPLES = SAMPLE_RATE * 2L
    private const val MODE_CONTINUOUS = "continuous"
    private const val CHANNEL_ID = "vozual_voice_listening"
    private const val NOTIFICATION_ID = 2701
    private const val STOP_REQUEST_CODE = 2702
    private const val OPEN_APP_REQUEST_CODE = 2703
    const val ACTION_SPEECH_EVENT = "com.androsja.vozual.VOZUAL_SPEECH_EVENT"
    const val EXTRA_EVENT = "event"
    const val EXTRA_VALUES = "values"
    const val EXTRA_ERROR = "error"
    const val EVENT_START = "start"
    const val EVENT_FOREGROUND_PROMOTED = "foregroundPromoted"
    const val EVENT_PARTIAL_RESULTS = "partialResults"
    const val EVENT_RESULTS = "results"
    const val EVENT_END = "end"
    const val EVENT_ERROR = "error"
    const val EVENT_STOPPED = "stopped"
    const val ACTION_STOP_LISTENING = "com.androsja.vozual.STOP_VOICE_LISTENING"
    const val ERROR_MICROPHONE_PERMISSION_DENIED = "microphone_permission_denied"
    private const val ERROR_CAPTURE_FAILED = "local_capture_failed"
    const val ERROR_MODEL_MISSING = "sherpa_model_missing"

    @Volatile private var activeService: WeakReference<VoiceListeningService>? = null
    @Volatile private var listeningMode: String = "phrase"
    private val startPending = AtomicBoolean(false)
    private val pendingStop = AtomicBoolean(false)

    fun markStartRequested() {
      pendingStop.set(false)
      startPending.set(true)
    }

    fun clearStartRequested() {
      startPending.set(false)
      pendingStop.set(false)
    }

    fun isStartPending(): Boolean = startPending.get()

    fun requestPendingStop() {
      pendingStop.set(true)
    }

    fun setListeningMode(mode: String) { listeningMode = mode }
    fun finishCurrentPhrase(): Boolean {
      val service = activeService?.get() ?: return false
      if (service.destroyed || !service.hasReachedReadyState) return false
      service.finishRequested = true
      return true
    }
    fun hasReadyRecognition(): Boolean = activeService?.get()?.hasReachedReadyState == true
    fun isActive(): Boolean = activeService?.get()?.destroyed == false
    fun hasModelFiles(context: android.content.Context): Boolean {
      val files = modelFiles(context)
      return files.model.isFile && files.tokens.isFile && files.model.length() > 0 && files.tokens.length() > 0
    }
    private data class ModelFiles(val model: File, val tokens: File, val vad: File)
    private fun modelFiles(context: android.content.Context): ModelFiles {
      val directory = File(context.getExternalFilesDir(null) ?: context.filesDir, "sherpa-es")
      return ModelFiles(
        File(directory, "model.onnx"),
        File(directory, "tokens.txt"),
        File(context.filesDir, "sherpa/silero_vad.onnx"),
      )
    }
  }
}
