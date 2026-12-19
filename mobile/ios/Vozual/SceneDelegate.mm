#import "SceneDelegate.h"
#import "AppDelegate.h"

#import <GoogleSignIn/GoogleSignIn.h>
#import <React/RCTLinkingManager.h>

@implementation SceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }

  UIWindowScene *windowScene = (UIWindowScene *)scene;
  AppDelegate *appDelegate = (AppDelegate *)UIApplication.sharedApplication.delegate;

  if (self.window == nil) {
    UIWindow *window = [[UIWindow alloc] initWithWindowScene:windowScene];
    [appDelegate.reactNativeFactory startReactNativeWithModuleName:appDelegate.moduleName
                                                          inWindow:window
                                                 initialProperties:appDelegate.initialProps
                                                     launchOptions:appDelegate.vozualLaunchOptions];
    self.window = window;
    appDelegate.window = window;
  } else {
    [self.window makeKeyAndVisible];
  }

  if (connectionOptions.URLContexts.count > 0) {
    [self scene:scene openURLContexts:connectionOptions.URLContexts];
  }

  for (NSUserActivity *userActivity in connectionOptions.userActivities) {
    [self scene:scene continueUserActivity:userActivity];
  }
}

- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  for (UIOpenURLContext *context in URLContexts) {
    NSURL *url = context.URL;
    if ([GIDSignIn.sharedInstance handleURL:url]) {
      continue;
    }
    [RCTLinkingManager application:UIApplication.sharedApplication openURL:url options:@{}];
  }
}

- (void)scene:(UIScene *)scene continueUserActivity:(NSUserActivity *)userActivity
{
  [RCTLinkingManager application:UIApplication.sharedApplication
            continueUserActivity:userActivity
              restorationHandler:^(__unused NSArray<id<UIUserActivityRestoring>> *restorableObjects) {}];
}

@end
