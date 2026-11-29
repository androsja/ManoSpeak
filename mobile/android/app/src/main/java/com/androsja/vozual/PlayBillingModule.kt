package com.androsja.vozual

import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.*
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

/** Play supplies prices and receipts; the server alone grants entitlements. */
class PlayBillingModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context), PurchasesUpdatedListener {
  companion object {
    private const val PRODUCT = "vozual_plus"
    private val PLANS = setOf("monthly", "annual")
  }
  private val handler = Handler(Looper.getMainLooper())
  private val waiters = mutableListOf<Pair<Promise, () -> Unit>>()
  private var connecting = false
  private var checkoutPromise: Promise? = null
  private val client = BillingClient.newBuilder(context)
    .setListener(this)
    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
    .enableAutoServiceReconnection()
    .build()

  override fun getName() = "VozualPlayBilling"

  private fun connected(promise: Promise, action: () -> Unit) {
    handler.post {
      if (client.isReady) { action(); return@post }
      waiters.add(promise to action)
      handler.postDelayed({
        val waiting = waiters.firstOrNull { it.first === promise }
        if (waiting != null) {
          waiters.remove(waiting)
          promise.reject("play-unavailable", "Google Play connection timed out.")
        }
      }, 30000)
      if (connecting) return@post
      connecting = true
      client.startConnection(object : BillingClientStateListener {
        override fun onBillingSetupFinished(result: BillingResult) {
          handler.post {
            connecting = false
            val pending = waiters.toList()
            waiters.clear()
            pending.forEach { (waitingPromise, block) ->
              if (result.responseCode == BillingClient.BillingResponseCode.OK) block()
              else waitingPromise.reject("play-unavailable", "Google Play is unavailable.")
            }
          }
        }
        override fun onBillingServiceDisconnected() { connecting = false }
      })
    }
  }

  private fun queryDetails(promise: Promise, action: (ProductDetails) -> Unit) {
    val product = QueryProductDetailsParams.Product.newBuilder()
      .setProductId(PRODUCT).setProductType(BillingClient.ProductType.SUBS).build()
    client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(listOf(product)).build()) { result, response ->
      val productDetails = response.productDetailsList.firstOrNull { it.productId == PRODUCT }
      if (result.responseCode != BillingClient.BillingResponseCode.OK || productDetails == null) {
        promise.reject("products-unavailable", "VOZUAL Plus is unavailable for this Google Play account.")
      } else {
        action(productDetails)
      }
    }
  }

  @ReactMethod
  fun getPlans(promise: Promise) = connected(promise) {
    queryDetails(promise) { product ->
      val plans = Arguments.createArray()
      product.subscriptionOfferDetails.orEmpty().filter { it.basePlanId in PLANS && it.offerId == null }.forEach { offer ->
        val phase = offer.pricingPhases.pricingPhaseList.singleOrNull()
        if (phase != null && phase.priceAmountMicros > 0
          && phase.recurrenceMode == ProductDetails.RecurrenceMode.INFINITE_RECURRING
          && ((offer.basePlanId == "monthly" && phase.billingPeriod == "P1M")
            || (offer.basePlanId == "annual" && phase.billingPeriod == "P1Y"))) {
          plans.pushMap(Arguments.createMap().apply {
            putString("id", offer.basePlanId)
            putString("price", phase.formattedPrice)
            putString("currency", phase.priceCurrencyCode)
            putString("period", phase.billingPeriod)
          })
        }
      }
      promise.resolve(plans)
    }
  }

  @ReactMethod
  fun purchase(planId: String, obfuscatedAccountId: String, promise: Promise) = connected(promise) {
    if (planId !in PLANS || !obfuscatedAccountId.matches(Regex("[a-f0-9]{64}"))) {
      promise.reject("invalid-request", "Invalid subscription request.")
      return@connected
    }
    if (checkoutPromise != null) {
      promise.reject("purchase-in-progress", "A purchase is already in progress.")
      return@connected
    }
    // Refresh offer tokens immediately before checkout; never persist them.
    queryDetails(promise) { product ->
      val offer = product.subscriptionOfferDetails?.firstOrNull { it.basePlanId == planId && it.offerId == null }
      if (offer == null) {
        promise.reject("products-unavailable", "This plan is unavailable.")
        return@queryDetails
      }
      handler.post {
        val activity = context.currentActivity
        if (activity == null || checkoutPromise != null) {
          promise.reject("purchase-unavailable", "Checkout is unavailable.")
          return@post
        }
        checkoutPromise = promise
        val params = BillingFlowParams.newBuilder()
          .setObfuscatedAccountId(obfuscatedAccountId)
          .setProductDetailsParamsList(listOf(BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(product).setOfferToken(offer.offerToken).build()))
          .build()
        val result = client.launchBillingFlow(activity, params)
        if (result.responseCode != BillingClient.BillingResponseCode.OK) {
          checkoutPromise = null
          promise.reject(if (result.responseCode == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED)
            "already-owned" else "purchase-unavailable", "Google Play could not start checkout.")
        }
      }
    }
  }

  private fun receipts(items: List<Purchase>): WritableArray = Arguments.createArray().apply {
    items.filter { PRODUCT in it.products }.forEach { purchase ->
      pushMap(Arguments.createMap().apply {
        putString("token", purchase.purchaseToken)
        putBoolean("pending", purchase.purchaseState != Purchase.PurchaseState.PURCHASED)
      })
    }
  }

  override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
    val promise = checkoutPromise
    checkoutPromise = null
    when (result.responseCode) {
      BillingClient.BillingResponseCode.OK -> {
        val payload = receipts(purchases.orEmpty())
        if (promise != null) promise.resolve(payload)
        else context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("VozualPlayPurchasesUpdated", payload)
      }
      BillingClient.BillingResponseCode.USER_CANCELED -> promise?.reject("purchase-cancelled", "Purchase cancelled.")
      BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> promise?.reject("already-owned", "Restore the existing purchase.")
      else -> promise?.reject("purchase-failed", "Google Play did not complete the purchase.")
    }
  }

  @ReactMethod
  fun restore(promise: Promise) = connected(promise) {
    client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()) { result, items ->
      if (result.responseCode == BillingClient.BillingResponseCode.OK) promise.resolve(receipts(items))
      else promise.reject("restore-failed", "Google Play purchases could not be restored.")
    }
  }

  @ReactMethod fun addListener(eventName: String) = Unit
  @ReactMethod fun removeListeners(count: Int) = Unit

  override fun invalidate() {
    handler.post {
      waiters.forEach { it.first.reject("billing-closed", "Billing closed.") }
      waiters.clear()
      checkoutPromise?.reject("billing-closed", "Billing closed.")
      checkoutPromise = null
      client.endConnection()
    }
    super.invalidate()
  }
}
