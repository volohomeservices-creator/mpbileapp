const { withMainApplication, withDangerousMod, withGradleProperties } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const ALARM_MODULE_KT = `package com.volohome.app

import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class VoloAlarmModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    private val main = Handler(Looper.getMainLooper())
    private var mediaPlayer: MediaPlayer? = null
    private var vibrator: android.os.Vibrator? = null
    private val release = Runnable {
      vibrator?.cancel()
      vibrator = null
      mediaPlayer?.release()
      mediaPlayer = null
    }
    private lateinit var reactContextForAlarm: android.content.Context
    private val play = Runnable {
      val attrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
      try {
        val motor = reactContextForAlarm.getSystemService(android.os.Vibrator::class.java)
        vibrator = motor
        val pattern = longArrayOf(0, 180, 85, 180, 85, 180, 250)
        if (android.os.Build.VERSION.SDK_INT >= 26) {
          motor?.vibrate(android.os.VibrationEffect.createWaveform(pattern, 0), attrs)
        } else {
          motor?.vibrate(pattern, 0, attrs)
        }
      } catch (error: Exception) {
        android.util.Log.w("VoloAlarm", "Unable to vibrate", error)
      }
      val player = MediaPlayer()
      try {
        player.setAudioAttributes(attrs)
        requireNotNull(reactContextForAlarm.resources.openRawResourceFd(R.raw.volo_job_alert)).use { fd ->
          player.setDataSource(fd.fileDescriptor, fd.startOffset, fd.length)
        }
        player.isLooping = true
        player.prepare()
        player.start()
        mediaPlayer = player
      } catch (error: Exception) {
        player.release()
        android.util.Log.w("VoloAlarm", "Unable to play job bell", error)
      }
    }
    private fun clear() {
      main.removeCallbacks(play)
      main.removeCallbacks(release)
      release.run()
    }
  }

  override fun getName(): String = "VoloAlarm"

  @ReactMethod
  fun startJobBell(expiresAt: Double, channelPlaying: Boolean) {
    main.post {
      clear()
      reactContextForAlarm = reactApplicationContext.applicationContext
      val remaining = expiresAt.toLong() - System.currentTimeMillis()
      // Android already plays the first bell for a background notification.
      val delay = if (channelPlaying) 960L else 0L
      if (remaining > delay) {
        main.postDelayed(play, delay)
        main.postDelayed(release, remaining)
      }
    }
  }

  @ReactMethod
  fun stopAlarm() {
    main.post { clear() }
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
import android.os.Build`;

const CHANNEL_SETUP = `    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val notificationManager = getSystemService(NotificationManager::class.java)
      if (notificationManager != null) {
        // 1. Urgent Partner Job Alarm Channel
        val alarmUri = android.net.Uri.parse("android.resource://" + packageName + "/raw/volo_job_alert")
        val alarmAttrs = AudioAttributes.Builder()
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .setUsage(AudioAttributes.USAGE_ALARM)
          .build()

        val urgentChannel = NotificationChannel(
          "volo_urgent_alarm_v3",
          "Incoming Job Alarms",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Loud alarm alerts for new Partner service requests"
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 180, 85, 180, 85, 180, 250)
          setSound(alarmUri, alarmAttrs)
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
      const raw = path.join(modConfig.modRequest.platformProjectRoot, 'app/src/main/res/raw');
      fs.mkdirSync(raw, { recursive: true });
      fs.copyFileSync(path.join(__dirname, '../assets/sounds/volo_job_alert.wav'), path.join(raw, 'volo_job_alert.wav'));
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'VoloAlarmModule.kt'), ALARM_MODULE_KT, 'utf8');
      return modConfig;
    },
  ]);

  return withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    contents = contents.replace('import android.media.RingtoneManager\n', '');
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

    // Replace the previously generated channels when prebuilding an existing Android tree.
    if (contents.includes('volo_urgent_alarm_v2')) {
      contents = contents.replace(
        /    if \(Build.VERSION.SDK_INT >= Build.VERSION_CODES.O\) \{(?:(?!    if \(Build.VERSION.SDK_INT)[\s\S])*?volo_urgent_alarm_v2[\s\S]*?createNotificationChannel\(generalChannel\)\s*\}\s*\}/,
        CHANNEL_SETUP
      );
    }
    if (!contents.includes('volo_urgent_alarm_v3')) {
      contents = contents.replace(
        'ApplicationLifecycleDispatcher.onApplicationCreate(this)',
        `ApplicationLifecycleDispatcher.onApplicationCreate(this)\n${CHANNEL_SETUP}`
      );
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
};
