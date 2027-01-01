# Capacitor & WebView ProGuard keep rules
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
-keepclassmembers enum * { *; }
-keep class com.bsouhoola.app.NativeGoogleAuthPlugin { *; }
-keep class com.google.android.gms.auth.api.signin.** { *; }
-dontwarn com.google.firebase.**
