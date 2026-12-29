package com.androsja.vozual

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.ViewManager
import com.google.android.gms.tasks.OnCompleteListener
import com.google.android.gms.tasks.Task
import com.google.android.play.core.review.ReviewManager
import com.google.android.play.core.review.ReviewManagerFactory
import com.google.android.play.core.review.testing.FakeReviewManager
import java.util.concurrent.Executor

class VozualInAppReviewModule(
  private val reactContext: ReactApplicationContext,
  private val managerFactory: ((Boolean) -> ReviewManager)? = null,
  private val mainThreadRunner: (Runnable) -> Unit = { UiThreadUtil.runOnUiThread(it) },
  private val callbackExecutor: Executor? = null,
) : ReactContextBaseJavaModule(reactContext) {

  private fun <T> attachCompleteListener(task: Task<T>, listener: OnCompleteListener<T>) {
    if (callbackExecutor != null) {
      task.addOnCompleteListener(callbackExecutor, listener)
    } else {
      task.addOnCompleteListener(listener)
    }
  }

  override fun getName(): String = "VozualInAppReview"

  internal fun createReviewManager(useFakeInDebug: Boolean): ReviewManager {
    managerFactory?.let { return it(useFakeInDebug) }
    // Release builds must always use the live Play Store ReviewManager.
    return if (BuildConfig.DEBUG && useFakeInDebug) {
      FakeReviewManager(reactContext)
    } else {
      ReviewManagerFactory.create(reactContext)
    }
  }

  @ReactMethod
  fun requestReview(useFakeInDebug: Boolean, promise: Promise) {
    val initialActivity = reactContext.currentActivity
    if (initialActivity == null || initialActivity.isFinishing || initialActivity.isDestroyed) {
      promise.resolve(false)
      return
    }

    val manager = createReviewManager(useFakeInDebug)
    attachCompleteListener(manager.requestReviewFlow()) { requestTask ->
      if (!requestTask.isSuccessful) {
        val error = requestTask.exception
        promise.reject("in-app-review-request-failed", error?.message, error)
        return@attachCompleteListener
      }

      val reviewInfo = requestTask.result
      mainThreadRunner(Runnable {
        val currentActivity = reactContext.currentActivity
        if (currentActivity == null || currentActivity.isFinishing || currentActivity.isDestroyed) {
          promise.resolve(false)
          return@Runnable
        }
        attachCompleteListener(manager.launchReviewFlow(currentActivity, reviewInfo)) { flowTask ->
          if (flowTask.isSuccessful) {
            promise.resolve(true)
          } else {
            val flowError = flowTask.exception
            promise.reject("in-app-review-launch-failed", flowError?.message, flowError)
          }
        }
      })
    }
  }
}

class VozualInAppReviewPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(VozualInAppReviewModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
