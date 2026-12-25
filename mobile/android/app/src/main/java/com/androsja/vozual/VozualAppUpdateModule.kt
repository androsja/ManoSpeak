package com.androsja.vozual

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Arguments
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

class VozualAppUpdateModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private val appUpdateManager: AppUpdateManager = AppUpdateManagerFactory.create(reactContext)
  private val installListener = InstallStateUpdatedListener { state ->
    if (state.installStatus() == InstallStatus.DOWNLOADED || state.installStatus() == InstallStatus.DOWNLOADING) {
      val payload = Arguments.createMap().apply {
        putBoolean("downloaded", state.installStatus() == InstallStatus.DOWNLOADED)
        putBoolean("downloading", state.installStatus() == InstallStatus.DOWNLOADING)
      }
      reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("VozualAppUpdateState", payload)
    }
  }

  init {
    appUpdateManager.registerListener(installListener)
  }

  override fun getName(): String = "VozualAppUpdate"

  @ReactMethod
  fun checkForUpdate(promise: Promise) {
    appUpdateManager.appUpdateInfo
      .addOnSuccessListener { info ->
        val downloaded = info.installStatus() == InstallStatus.DOWNLOADED
        val downloading = info.installStatus() == InstallStatus.DOWNLOADING
        val available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE || downloaded || downloading
        val payload = Arguments.createMap().apply {
          putBoolean("available", available)
          putBoolean("downloaded", downloaded)
          putBoolean("downloading", downloading)
          putInt("versionCode", info.availableVersionCode())
        }
        promise.resolve(payload)
      }
      .addOnFailureListener { error ->
        promise.reject("app-update-check-failed", error.message, error)
      }
  }

  @ReactMethod
  fun startFlexibleUpdate(promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null) {
      promise.resolve(false)
      return
    }

    appUpdateManager.appUpdateInfo
      .addOnSuccessListener { info ->
        if (info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE ||
          !info.isUpdateTypeAllowed(AppUpdateOptions.defaultOptions(AppUpdateType.FLEXIBLE))) {
          promise.resolve(false)
          return@addOnSuccessListener
        }
        try {
          val started = appUpdateManager.startUpdateFlowForResult(
            info,
            activity,
            AppUpdateOptions.defaultOptions(AppUpdateType.FLEXIBLE),
            UPDATE_REQUEST_CODE,
          )
          promise.resolve(started)
        } catch (error: Exception) {
          promise.reject("app-update-start-failed", error.message, error)
        }
      }
      .addOnFailureListener { error ->
        promise.reject("app-update-start-failed", error.message, error)
      }
  }

  @ReactMethod
  fun completeFlexibleUpdate(promise: Promise) {
    appUpdateManager.completeUpdate()
      .addOnSuccessListener { promise.resolve(true) }
      .addOnFailureListener { error ->
        promise.reject("app-update-install-failed", error.message, error)
      }
  }

  override fun invalidate() {
    appUpdateManager.unregisterListener(installListener)
    super.invalidate()
  }

  private companion object {
    const val UPDATE_REQUEST_CODE = 7314
  }
}

class VozualAppUpdatePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(VozualAppUpdateModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
