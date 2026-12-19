import Foundation
import StoreKit
import React

@objc(VozualStoreKit)
final class VozualStoreKit: RCTEventEmitter {
  override static func moduleName() -> String! { "VozualStoreKit" }
  override static func requiresMainQueueSetup() -> Bool { false }
  override func supportedEvents() -> [String]! { ["VozualApplePurchasesUpdated"] }

  private let productIds = [
    "monthly": "com.androsja.vozual.plus.monthly",
    "annual": "com.androsja.vozual.plus.annual"
  ]
  private var hasListeners = false
  private var purchaseInFlight = false
  private var updatesTask: Task<Void, Never>?

  override init() {
    super.init()
    updatesTask = Task.detached(priority: .utility) { [weak self] in
      for await result in Transaction.updates {
        guard let self else { return }
        guard case .verified(let transaction) = result,
              self.productIds.values.contains(transaction.productID) else { continue }
        if !self.purchaseInFlight && self.hasListeners {
          self.sendEvent(withName: "VozualApplePurchasesUpdated", body: nil)
        }
      }
    }
  }

  deinit {
    updatesTask?.cancel()
  }

  override func invalidate() {
    updatesTask?.cancel()
    updatesTask = nil
    super.invalidate()
  }

  override func startObserving() {
    hasListeners = true
  }

  override func stopObserving() {
    hasListeners = false
  }

  @objc(getPlans:rejecter:)
  func getPlans(resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    Task {
      do {
        let products = try await Product.products(for: Array(productIds.values))
        let plans: [[String: Any]] = products.compactMap { product -> [String: Any]? in
          guard let plan = productIds.first(where: { $0.value == product.id })?.key else { return nil }
          return [
            "id": plan,
            "productId": product.id,
            "price": product.displayPrice,
            "currency": product.priceFormatStyle.currencyCode,
            "period": plan == "monthly" ? "P1M" : "P1Y"
          ] as [String: Any]
        }
        resolve(plans)
      } catch {
        reject("products-unavailable", error.localizedDescription, error)
      }
    }
  }

  @objc(purchase:appAccountToken:resolver:rejecter:)
  func purchase(plan: String, appAccountToken: String,
                resolve: @escaping RCTPromiseResolveBlock,
                reject: @escaping RCTPromiseRejectBlock) {
    guard let productId = productIds[plan], let accountToken = UUID(uuidString: appAccountToken) else {
      reject("invalid-purchase", "Invalid subscription plan or account token.", nil)
      return
    }
    Task {
      purchaseInFlight = true
      defer { purchaseInFlight = false }
      do {
        guard let product = try await Product.products(for: [productId]).first else {
          reject("products-unavailable", "Subscription product is unavailable.", nil)
          return
        }
        switch try await product.purchase(options: [.appAccountToken(accountToken)]) {
        case .success(let result):
          let transaction = try checkVerified(result)
          resolve(["signedTransaction": result.jwsRepresentation,
                   "transactionId": String(transaction.id), "pending": false])
        case .pending:
          resolve(["signedTransaction": NSNull(), "pending": true])
        case .userCancelled:
          reject("purchase-cancelled", "The purchase was cancelled.", nil)
        @unknown default:
          reject("purchase-failed", "The App Store returned an unknown purchase result.", nil)
        }
      } catch {
        reject("purchase-failed", error.localizedDescription, error)
      }
    }
  }

  @objc(finish:resolver:rejecter:)
  func finish(transactionId: String,
              resolve: @escaping RCTPromiseResolveBlock,
              reject: @escaping RCTPromiseRejectBlock) {
    guard let targetId = UInt64(transactionId) else {
      reject("invalid-purchase", "Invalid StoreKit transaction identifier.", nil)
      return
    }
    Task {
      for await result in Transaction.unfinished {
        guard case .verified(let transaction) = result, transaction.id == targetId else { continue }
        await transaction.finish()
        resolve(nil)
        return
      }
      resolve(nil)
    }
  }

  @objc(restore:rejecter:)
  func restore(resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    Task {
      do {
        try await AppStore.sync()
        resolve(await collectEntitlementReceipts())
      } catch {
        reject("restore-failed", error.localizedDescription, error)
      }
    }
  }

  @objc(syncCurrentEntitlements:rejecter:)
  func syncCurrentEntitlements(resolve: @escaping RCTPromiseResolveBlock,
                               reject: @escaping RCTPromiseRejectBlock) {
    Task {
      resolve(await collectEntitlementReceipts())
    }
  }

  private func collectEntitlementReceipts() async -> [[String: Any]] {
    var seenIds = Set<UInt64>()
    var transactions: [[String: Any]] = []

    for await result in Transaction.unfinished {
      guard case .verified(let transaction) = result,
            productIds.values.contains(transaction.productID),
            seenIds.insert(transaction.id).inserted else { continue }
      transactions.append(["signedTransaction": result.jwsRepresentation,
                           "transactionId": String(transaction.id), "pending": false])
    }

    for await result in Transaction.currentEntitlements {
      guard case .verified(let transaction) = result,
            productIds.values.contains(transaction.productID),
            transaction.revocationDate == nil,
            seenIds.insert(transaction.id).inserted else { continue }
      transactions.append(["signedTransaction": result.jwsRepresentation,
                           "transactionId": String(transaction.id), "pending": false])
    }

    return transactions
  }

  private func checkVerified<T>(_ result: VerificationResult<T>) throws -> T {
    switch result {
    case .unverified: throw StoreKitBridgeError.unverifiedTransaction
    case .verified(let value): return value
    }
  }
}

private enum StoreKitBridgeError: Error {
  case unverifiedTransaction
}
