const { withMainApplication, withDangerousMod, withGradleProperties } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const ALARM_MODULE_KT = `package com.volohome.app

import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class VoloAlarmModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    private var mediaPlayer: MediaPlayer? = null
  }

  override fun getName(): String = "VoloAlarm"

  @ReactMethod
  fun startAlarm() {
    stopAlarm()
    try {
      val alarmUri =
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
          ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
          ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
          ?: return

      val player = MediaPlayer().apply {
        setDataSource(reactApplicationContext, alarmUri)
        setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        )
        isLooping = true
        prepare()
        start()
      }
      mediaPlayer = player
    } catch (_: Exception) {
      // Fallback safely if audio focus or device alarm URI is unavailable
    }
  }

  @ReactMethod
  fun stopAlarm() {
    try {
      mediaPlayer?.let {
        if (it.isPlaying) it.stop()
        it.release()
      }
    } catch (_: Exception) {
    } finally {
      mediaPlayer = null
    }
  }
}

class VoloAlarmPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(VoloAlarmModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

const CHANNEL_IMPORTS = `import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build`;

const CHANNEL_SETUP = `    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val notificationManager = getSystemService(NotificationManager::class.java)
      if (notificationManager != null) {
        // 1. Urgent Partner Job Alarm Channel (Alarm Sound + High Priority + Vibration)
        val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
          ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
          ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val alarmAttrs = AudioAttributes.Builder()
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .setUsage(AudioAttributes.USAGE_ALARM)
          .build()

        val urgentChannel = NotificationChannel(
          "volo_urgent_alarm_v2",
          "Incoming Job Alarms",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Loud alarm alerts for new Partner service requests"
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
          setSound(alarmUri, alarmAttrs)
          setBypassDnd(true)
          lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }
        notificationManager.createNotificationChannel(urgentChannel)

        // 2. General Notifications Channel (Standard single-ding for Customers & Partners)
        val generalChannel = NotificationChannel(
          "volo_general_notifications",
          "General Updates",
          NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
          description = "Booking updates, KYC status, and account alerts"
          enableVibration(true)
        }
        notificationManager.createNotificationChannel(generalChannel)
      }
    }`;

module.exports = function withUrgentNotificationChannel(config) {
  config = withGradleProperties(config, (modConfig) => {
    const props = modConfig.modResults;
    const setProp = (key, value) => {
      const idx = props.findIndex((p) => p.type === 'property' && p.key === key);
      if (idx >= 0) props[idx].value = value;
      else props.push({ type: 'property', key, value });
    };
    setProp('org.gradle.jvmargs', '-Xmx4096m -XX:MaxMetaspaceSize=1024m');
    setProp('org.gradle.workers.max', '2');
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const targetDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app/src/main/java/com/volohome/app'
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'VoloAlarmModule.kt'), ALARM_MODULE_KT, 'utf8');
      return modConfig;
    },
  ]);

  return withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes('NotificationChannel')) {
      contents = contents.replace(
        'import android.app.Application',
        `import android.app.Application\n${CHANNEL_IMPORTS}`
      );
    }

    if (!contents.includes('VoloAlarmPackage')) {
      contents = contents.replace(
        '// add(MyReactNativePackage())',
        '// add(MyReactNativePackage())\n          add(VoloAlarmPackage())'
      );
    }

    if (!contents.includes('volo_urgent_alarm_v2')) {
      contents = contents.replace(
        'ApplicationLifecycleDispatcher.onApplicationCreate(this)',
        `ApplicationLifecycleDispatcher.onApplicationCreate(this)\n${CHANNEL_SETUP}`
      );
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
};
