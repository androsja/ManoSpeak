package com.androsja.vozual

import android.app.Activity
import android.app.Application
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.google.android.gms.tasks.Tasks
import com.google.android.play.core.review.ReviewInfo
import com.google.android.play.core.review.ReviewManager
import com.google.android.play.core.review.testing.FakeReviewManager
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.concurrent.Executor

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [34])
class VozualInAppReviewModuleTest {

  private fun mockContextWithRealActivity(): Pair<ReactApplicationContext, Activity> {
    val app = RuntimeEnvironment.getApplication()
    val activity = Robolectric.buildActivity(Activity::class.java).setup().get()

    val reactContext = mock(ReactApplicationContext::class.java)
    `when`(reactContext.currentActivity).thenReturn(activity)
    `when`(reactContext.applicationContext).thenReturn(app)
    `when`(reactContext.baseContext).thenReturn(app)
    `when`(reactContext.packageName).thenReturn(app.packageName)
    `when`(reactContext.packageManager).thenReturn(app.packageManager)
    return reactContext to activity
  }

  @Test
  fun resolvesFalseWithoutLaunchingWhenActivityIsUnavailable() {
    val reactContext = mock(ReactApplicationContext::class.java)
    `when`(reactContext.currentActivity).thenReturn(null)
    val manager = mock(ReviewManager::class.java)
    val promise = mock(Promise::class.java)

    val module = VozualInAppReviewModule(
      reactContext = reactContext,
      managerFactory = { manager },
      mainThreadRunner = { it.run() },
      callbackExecutor = Executor { it.run() },
    )
    module.requestReview(useFakeInDebug = true, promise = promise)

    verify(promise).resolve(false)
    verify(manager, never()).requestReviewFlow()
  }

  @Test
  fun completesOfficialFakeReviewManagerFlowInLocalTests() {
    val app = RuntimeEnvironment.getApplication()
    val (reactContext, _) = mockContextWithRealActivity()
    val fakeManager = FakeReviewManager(app)
    val promise = mock(Promise::class.java)

    val module = VozualInAppReviewModule(
      reactContext = reactContext,
      managerFactory = { fakeManager },
      mainThreadRunner = { it.run() },
      callbackExecutor = Executor { it.run() },
    )
    module.requestReview(useFakeInDebug = true, promise = promise)

    verify(promise).resolve(true)
  }

  @Test
  fun selectsFakeReviewManagerOnlyWhenDebugAndRequested() {
    val (reactContext, _) = mockContextWithRealActivity()
    val module = VozualInAppReviewModule(reactContext = reactContext)

    val selected = module.createReviewManager(useFakeInDebug = true)
    if (BuildConfig.DEBUG) {
      assertTrue(selected is FakeReviewManager)
    }

    val nonFakeSelected = module.createReviewManager(useFakeInDebug = false)
    assertTrue(nonFakeSelected !is FakeReviewManager)
  }

  @Test
  fun launchesProvidedReviewManagerOnMainThreadAndRejectsOnFailure() {
    val (reactContext, activity) = mockContextWithRealActivity()
    val manager = mock(ReviewManager::class.java)
    val reviewInfo = mock(ReviewInfo::class.java)
    val promise = mock(Promise::class.java)

    `when`(manager.requestReviewFlow()).thenReturn(Tasks.forResult(reviewInfo))
    `when`(manager.launchReviewFlow(activity, reviewInfo)).thenReturn(Tasks.forResult(null))

    val module = VozualInAppReviewModule(
      reactContext = reactContext,
      managerFactory = { manager },
      mainThreadRunner = { it.run() },
      callbackExecutor = Executor { it.run() },
    )
    module.requestReview(useFakeInDebug = false, promise = promise)

    verify(manager).launchReviewFlow(activity, reviewInfo)
    verify(promise).resolve(true)

    val failingManager = mock(ReviewManager::class.java)
    val failingPromise = mock(Promise::class.java)
    val failure = RuntimeException("play-review-unavailable")
    `when`(failingManager.requestReviewFlow()).thenReturn(Tasks.forException(failure))

    val failingModule = VozualInAppReviewModule(
      reactContext = reactContext,
      managerFactory = { failingManager },
      mainThreadRunner = { it.run() },
      callbackExecutor = Executor { it.run() },
    )
    failingModule.requestReview(useFakeInDebug = false, promise = failingPromise)

    verify(failingPromise).reject("in-app-review-request-failed", "play-review-unavailable", failure)
    assertSame(activity, reactContext.currentActivity)
  }
}
