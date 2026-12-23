package ee.sukoda.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        // High: a new wish shows on the screen and makes a sound. Firebase's own channel only sits in the list.
        // The name is in the phone's language and follows it, so the channel is told again at every start.
        manager.createNotificationChannel(
            NotificationChannel("sukoda", getString(R.string.notice_channel), NotificationManager.IMPORTANCE_HIGH)
        )
        manager.deleteNotificationChannel("fcm_fallback_notification_channel")
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "sukoda/notices").setMethodCallHandler { call, result ->
            // Whether the system asks the person about notices: from Android 13 on (lib/push.dart asks)
            if (call.method == "asks") return@setMethodCallHandler result.success(Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
            // This app's page of the phone's notification settings (openSettings)
            val page = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            } else {
                Intent(Settings.ACTION_SETTINGS)
            }
            startActivity(page)
            result.success(null)
        }
    }
}
