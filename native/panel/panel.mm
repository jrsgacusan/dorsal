#import <AppKit/AppKit.h>
#import <objc/message.h>
#include <napi.h>

static NSWindow *WindowFrom(const Napi::CallbackInfo &info) {
  if (info.Length() < 1 || !info[0].IsBuffer()) return nil;
  Napi::Buffer<char> buffer = info[0].As<Napi::Buffer<char>>();
  if (buffer.Length() < sizeof(NSView *)) return nil;
  NSView *view = *reinterpret_cast<NSView *__unsafe_unretained *>(buffer.Data());
  return view ? view.window : nil;
}

static const void *kDorsalPanelKey = &kDorsalPanelKey;
static NSMutableSet<NSString *> *patchedClasses;

static void PatchStyleMask(Class cls) {
  if (!patchedClasses) patchedClasses = [NSMutableSet set];
  NSString *name = NSStringFromClass(cls);
  if ([patchedClasses containsObject:name]) return;
  [patchedClasses addObject:name];
  Method inherited = class_getInstanceMethod(cls, @selector(styleMask));
  IMP original = method_getImplementation(inherited);
  IMP replacement = imp_implementationWithBlock(^NSWindowStyleMask(NSWindow *self) {
    NSWindowStyleMask mask = ((NSWindowStyleMask (*)(id, SEL))original)(self, @selector(styleMask));
    if (!objc_getAssociatedObject(self, kDorsalPanelKey)) return mask;
    return (mask & ~NSWindowStyleMaskTitled) | NSWindowStyleMaskNonactivatingPanel;
  });
  if (!class_addMethod(cls, @selector(styleMask), replacement, method_getTypeEncoding(inherited))) {
    method_setImplementation(class_getInstanceMethod(cls, @selector(styleMask)), replacement);
  }
}

static Napi::Value MakeNonActivating(const Napi::CallbackInfo &info) {
  NSWindow *window = WindowFrom(info);
  if (!window) return Napi::Boolean::New(info.Env(), false);
  SEL setter = NSSelectorFromString(@"_setPreventsActivation:");
  if (![window respondsToSelector:setter]) return Napi::Boolean::New(info.Env(), false);
  PatchStyleMask([window class]);
  objc_setAssociatedObject(window, kDorsalPanelKey, @YES, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  ((void (*)(id, SEL, BOOL))objc_msgSend)(window, setter, YES);
  window.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
                              NSWindowCollectionBehaviorFullScreenAuxiliary |
                              NSWindowCollectionBehaviorStationary |
                              NSWindowCollectionBehaviorIgnoresCycle;
  window.hidesOnDeactivate = NO;
  return Napi::Boolean::New(info.Env(), true);
}

static Napi::Value MakeKey(const Napi::CallbackInfo &info) {
  NSWindow *window = WindowFrom(info);
  if (!window) return Napi::Boolean::New(info.Env(), false);
  [window makeKeyWindow];
  return Napi::Boolean::New(info.Env(), window.isKeyWindow);
}

static Napi::Value ResignKey(const Napi::CallbackInfo &info) {
  NSWindow *window = WindowFrom(info);
  if (!window) return Napi::Boolean::New(info.Env(), false);
  [window resignKeyWindow];
  NSRunningApplication *front = NSWorkspace.sharedWorkspace.frontmostApplication;
  if (front && front.processIdentifier != NSProcessInfo.processInfo.processIdentifier) {
    [front activateWithOptions:0];
  }
  return Napi::Boolean::New(info.Env(), true);
}

static Napi::Value Info(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  NSWindow *window = WindowFrom(info);
  if (!window) return env.Null();
  Napi::Object result = Napi::Object::New(env);
  SEL getter = NSSelectorFromString(@"_preventsActivation");
  if ([window respondsToSelector:getter]) {
    result.Set("preventsActivation", Napi::Boolean::New(env, ((BOOL (*)(id, SEL))objc_msgSend)(window, getter)));
  } else {
    result.Set("preventsActivation", env.Null());
  }
  result.Set("className", Napi::String::New(env, NSStringFromClass([window class]).UTF8String));
  result.Set("nonactivatingMask", Napi::Boolean::New(env, (window.styleMask & NSWindowStyleMaskNonactivatingPanel) != 0));
  result.Set("isKey", Napi::Boolean::New(env, window.isKeyWindow));
  result.Set("level", Napi::Number::New(env, window.level));
  result.Set("collectionBehavior", Napi::Number::New(env, window.collectionBehavior));
  result.Set("appActive", Napi::Boolean::New(env, NSApp.isActive));
  return result;
}

static Napi::Value Screens(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  NSArray<NSScreen *> *screens = NSScreen.screens;
  Napi::Array result = Napi::Array::New(env);
  uint32_t index = 0;
  for (NSScreen *screen in screens) {
    NSNumber *number = screen.deviceDescription[@"NSScreenNumber"];
    if (!number) continue;
    Napi::Object entry = Napi::Object::New(env);
    entry.Set("id", Napi::Number::New(env, number.unsignedIntValue));
    entry.Set("safeAreaTop", Napi::Number::New(env, screen.safeAreaInsets.top));
    NSRect left = screen.auxiliaryTopLeftArea;
    NSRect right = screen.auxiliaryTopRightArea;
    if (!NSIsEmptyRect(left) && !NSIsEmptyRect(right)) {
      Napi::Object notch = Napi::Object::New(env);
      notch.Set("left", Napi::Number::New(env, NSMaxX(left)));
      notch.Set("right", Napi::Number::New(env, NSMinX(right)));
      entry.Set("notch", notch);
    } else {
      entry.Set("notch", env.Null());
    }
    result.Set(index++, entry);
  }
  return result;
}

static Napi::Object Init(Napi::Env env, Napi::Object exports) {
  exports.Set("makeNonActivating", Napi::Function::New(env, MakeNonActivating));
  exports.Set("makeKey", Napi::Function::New(env, MakeKey));
  exports.Set("resignKey", Napi::Function::New(env, ResignKey));
  exports.Set("info", Napi::Function::New(env, Info));
  exports.Set("screens", Napi::Function::New(env, Screens));
  return exports;
}

NODE_API_MODULE(dorsal_panel, Init)
