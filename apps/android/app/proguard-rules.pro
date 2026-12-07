# Keep JavaScript bridge classes and annotated methods for WebView
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep public class com.example.lovecheck.LoveCheckBridge {
    *;
}

# Keep WorkManager worker constructors
-keep class com.example.lovecheck.LatestWidgetImageWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Keep Credential Manager / Google ID classes used reflectively
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-keep class com.google.android.gms.auth.api.identity.** { *; }

# Keep Firebase Messaging service
-keep class com.example.lovecheck.MyFirebaseMessagingService { *; }

# Strip debug Log.d / Log.v in release builds
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
}
