package com.androsja.vozual

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule

class VozualBuildConfigModule(
  reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "VozualBuildConfig"

  override fun getConstants(): Map<String, Any> = mapOf(
    "accessPolicyTestBuild" to BuildConfig.ACCESS_POLICY_TEST_BUILD,
  )
}
