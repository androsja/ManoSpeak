import Foundation
import React
import StoreKit
import UIKit

@objc(VozualInAppReview)
final class VozualInAppReview: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(requestReview:resolver:rejecter:)
  func requestReview(
    _ useFakeInDebug: Bool,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    Task { @MainActor in
      let activeScene = UIApplication.shared.connectedScenes
        .compactMap { $0 as? UIWindowScene }
        .first { $0.activationState == .foregroundActive }
      guard let scene = activeScene else {
        resolve(false)
        return
      }
      if #available(iOS 16.0, *) {
        AppStore.requestReview(in: scene)
      } else {
        SKStoreReviewController.requestReview(in: scene)
      }
      resolve(true)
    }
  }
}
