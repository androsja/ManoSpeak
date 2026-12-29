#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(VozualInAppReview, NSObject)
RCT_EXTERN_METHOD(requestReview:(BOOL)useFakeInDebug resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
