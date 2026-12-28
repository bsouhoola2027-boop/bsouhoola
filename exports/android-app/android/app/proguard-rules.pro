# Capacitor & WebView ProGuard keep rules
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*
-keepclassmembers enum * { *; }
-dontwarn com.google.firebase.**
