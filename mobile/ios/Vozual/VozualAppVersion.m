#import <React/RCTBridgeModule.h>

@interface VozualAppVersion : NSObject <RCTBridgeModule>
@end

@implementation VozualAppVersion

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (NSDictionary *)constantsToExport
{
  NSString *version = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleShortVersionString"];
  return @{@"appVersion": version ?: @"0.0.0"};
}

@end
