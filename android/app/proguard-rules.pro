# The page calls these methods by their names.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
