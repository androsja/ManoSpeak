package com.androsja.vozual

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.webkit.WebView
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

import com.mrousavy.camera.frameprocessors.FrameProcessorPluginRegistry

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(SpeechAudioPackage())
          add(PictureInPicturePackage())
          add(LocalContextAiPackage())
          add(PlayBillingPackage())
          add(VozualBuildConfigPackage())
          add(VozualAppUpdatePackage())
          add(VozualInAppReviewPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val updatesChannel = NotificationChannel(
        "vozual_updates",
        getString(R.string.app_name),
        NotificationManager.IMPORTANCE_DEFAULT,
      )
      getSystemService(NotificationManager::class.java).createNotificationChannel(updatesChannel)
    }
    if (BuildConfig.DEBUG) {
      WebView.setWebContentsDebuggingEnabled(true)
    }
    loadReactNative(this)

    FrameProcessorPluginRegistry.addFrameProcessorPlugin("media_pipe_holistic") { proxy, options ->
        MediaPipeFrameProcessorPlugin(proxy, options)
    }
  }
}
