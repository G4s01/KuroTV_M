package expo.modules.kurodevicecontrols

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Resources
import android.hardware.display.DisplayManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.view.ViewTreeObserver
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.lang.ref.WeakReference
import java.security.MessageDigest
import kotlin.math.roundToInt

class KuroDeviceControlsModule : Module() {
  companion object {
    private const val BATTERY_OPT_REQUEST_CODE = 7401
    private const val EVENT_BATTERY_STATUS_CHANGED = "onBatteryOptimizationStatusChanged"
    private const val SHA256_BUFFER_SIZE = 64 * 1024
    private val HEX_CHARS = "0123456789abcdef".toCharArray()
    private val ROTATION_IMMERSIVE_SETTLE_DELAYS_MS = longArrayOf(180L, 400L)
  }

  @Volatile
  private var isObservingBatteryStatus = false

  @Volatile
  private var isImmersiveModeEnabled = false

  private val mainHandler = Handler(Looper.getMainLooper())
  private var immersiveDecorViewRef: WeakReference<View>? = null
  private var immersiveFocusListener: ViewTreeObserver.OnWindowFocusChangeListener? = null
  private var immersiveDisplayManager: DisplayManager? = null
  private var immersiveDisplayListener: DisplayManager.DisplayListener? = null
  private val pendingRotationRefreshRunnables = mutableListOf<Runnable>()
  private var rotationRefreshToken: Long = 0L
  private var lastImmersiveRotation: Int = -1

  private fun getAudioManager(): AudioManager? {
    val ctx = appContext.reactContext ?: return null
    return ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  }

  private fun resolveLocalFile(fileUri: String): File {
    val trimmed = fileUri.trim()
    if (trimmed.isEmpty()) {
      throw IllegalArgumentException("File URI cannot be empty")
    }
    if (trimmed.contains('\u0000')) {
      throw IllegalArgumentException("File URI contains null byte")
    }

    val lower = trimmed.lowercase()
    val path = when {
      lower.startsWith("file:") -> {
        val parsed = Uri.parse(trimmed)
        if (!parsed.authority.isNullOrEmpty()) {
          throw IllegalArgumentException("Unsupported file URI authority")
        }
        val parsedPath = parsed.path ?: throw IllegalArgumentException("Invalid file URI path")
        if (parsedPath.isEmpty()) {
          throw IllegalArgumentException("File URI path cannot be empty")
        }
        if (parsedPath.contains('\u0000')) {
          throw IllegalArgumentException("File URI path contains null byte")
        }
        parsedPath
      }
      trimmed.contains("://") -> {
        throw IllegalArgumentException("Only file:// URIs and local paths are supported")
      }
      else -> trimmed
    }

    val file = File(path)
    if (!file.exists()) {
      throw IllegalArgumentException("File does not exist: $path")
    }
    if (!file.isFile) {
      throw IllegalArgumentException("Path is not a regular file: $path")
    }
    if (!file.canRead()) {
      throw IllegalArgumentException("File is not readable: $path")
    }
    return file
  }

  private suspend fun computeSha256Hex(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(SHA256_BUFFER_SIZE)
    BufferedInputStream(FileInputStream(file), SHA256_BUFFER_SIZE).use { input ->
      while (true) {
        currentCoroutineContext().ensureActive()
        val bytesRead = input.read(buffer)
        if (bytesRead == -1) break
        if (bytesRead > 0) {
          digest.update(buffer, 0, bytesRead)
        }
      }
    }
    val hashBytes = digest.digest()
    val hexChars = CharArray(hashBytes.size * 2)
    for (i in hashBytes.indices) {
      val value = hashBytes[i].toInt() and 0xFF
      hexChars[i * 2] = HEX_CHARS[value ushr 4]
      hexChars[i * 2 + 1] = HEX_CHARS[value and 0x0F]
    }
    return String(hexChars)
  }

  private fun buildBatteryOptimizationStatus(ctx: Context?): Map<String, Any> {
    val manufacturer = (Build.MANUFACTURER ?: "").trim()
    val sdkInt = Build.VERSION.SDK_INT
    if (ctx == null || sdkInt < Build.VERSION_CODES.M) {
      return mapOf(
        "isSupported" to false,
        "isIgnoringBatteryOptimizations" to true,
        "isBackgroundRestricted" to false,
        "isUnrestricted" to true,
        "manufacturer" to manufacturer,
        "sdkInt" to sdkInt
      )
    }

    val pm = ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager
    val isIgnoring = try {
      pm?.isIgnoringBatteryOptimizations(ctx.packageName) ?: true
    } catch (_: Exception) {
      true
    }

    val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
    val isBgRestricted = if (sdkInt >= Build.VERSION_CODES.P) {
      try {
        am?.isBackgroundRestricted ?: false
      } catch (_: Exception) {
        false
      }
    } else {
      false
    }

    val isUnrestricted = isIgnoring && !isBgRestricted
    return mapOf(
      "isSupported" to true,
      "isIgnoringBatteryOptimizations" to isIgnoring,
      "isBackgroundRestricted" to isBgRestricted,
      "isUnrestricted" to isUnrestricted,
      "manufacturer" to manufacturer,
      "sdkInt" to sdkInt
    )
  }

  private fun launchSystemIntent(intent: Intent, requestCode: Int? = null): Boolean {
    val activity = appContext.currentActivity
    if (activity != null) {
      return try {
        if (requestCode != null) {
          activity.startActivityForResult(intent, requestCode)
        } else {
          activity.startActivity(intent)
        }
        true
      } catch (_: Exception) {
        false
      }
    }

    val ctx = appContext.reactContext ?: return false
    return try {
      val fallbackIntent = Intent(intent).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(fallbackIntent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun openPerAppBatterySettingsInternal(ctx: Context): Map<String, Any>? {
    val oemDescriptor = "${Build.MANUFACTURER ?: ""} ${Build.BRAND ?: ""}".lowercase()
    val isXiaomiFamily =
      oemDescriptor.contains("xiaomi") ||
      oemDescriptor.contains("redmi") ||
      oemDescriptor.contains("poco")
    val isSamsung = oemDescriptor.contains("samsung")

    // 1. OEM per-app power saving screen on Xiaomi / Redmi / POCO (MIUI & HyperOS)
    if (isXiaomiFamily) {
      val appLabel = try {
        ctx.applicationInfo.loadLabel(ctx.packageManager)?.toString()?.takeIf { it.isNotBlank() }
      } catch (_: Exception) {
        null
      } ?: "KuroTV"

      val miuiAppBatteryIntent = Intent().apply {
        component = ComponentName(
          "com.miui.powerkeeper",
          "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"
        )
        putExtra("package_name", ctx.packageName)
        putExtra("package_label", appLabel)
        putExtra("package_uid", ctx.applicationInfo.uid)
      }
      if (launchSystemIntent(miuiAppBatteryIntent)) {
        return mapOf(
          "launched" to true,
          "alreadyUnrestricted" to false,
          "method" to "miui_app_battery"
        )
      }
    }

    // 2. Direct per-app battery usage / restriction screen on AOSP / Pixel / Motorola / Sony
    // (skip on Samsung One UI where VIEW_ADVANCED_POWER_USAGE_DETAIL may redirect to generic App Info)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !isSamsung) {
      val packageUri = Uri.fromParts("package", ctx.packageName, null)
      val advancedPowerIntent = Intent("android.settings.VIEW_ADVANCED_POWER_USAGE_DETAIL").apply {
        data = packageUri
      }
      if (launchSystemIntent(advancedPowerIntent)) {
        return mapOf(
          "launched" to true,
          "alreadyUnrestricted" to false,
          "method" to "app_battery_usage"
        )
      }

      val legacyAppBatteryIntent = Intent("android.settings.APP_BATTERY_SETTINGS").apply {
        data = packageUri
      }
      if (launchSystemIntent(legacyAppBatteryIntent)) {
        return mapOf(
          "launched" to true,
          "alreadyUnrestricted" to false,
          "method" to "app_battery_usage"
        )
      }
    }

    return null
  }

  private fun openBatteryOptimizationSettingsInternal(
    ctx: Context,
    allowAllAppsListFallback: Boolean = true
  ): Map<String, Any> {
    openPerAppBatterySettingsInternal(ctx)?.let { return it }

    if (allowAllAppsListFallback) {
      val oemDescriptor = "${Build.MANUFACTURER ?: ""} ${Build.BRAND ?: ""}".lowercase()
      val isXiaomiFamily =
        oemDescriptor.contains("xiaomi") ||
        oemDescriptor.contains("redmi") ||
        oemDescriptor.contains("poco")

      if (isXiaomiFamily) {
        val miuiBatteryListIntent = Intent("miui.intent.action.POWER_HIDE_MODE_APP_LIST").apply {
          addCategory(Intent.CATEGORY_DEFAULT)
        }
        if (launchSystemIntent(miuiBatteryListIntent)) {
          return mapOf(
            "launched" to true,
            "alreadyUnrestricted" to false,
            "method" to "miui_battery_list"
          )
        }
      }

      // 3. Standard Android system Battery Optimization list
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val batteryListIntent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        if (launchSystemIntent(batteryListIntent)) {
          return mapOf(
            "launched" to true,
            "alreadyUnrestricted" to false,
            "method" to "battery_list"
          )
        }
      }
    }

    // 4. Fallback to KuroTV App Info details if no dedicated per-app battery screen is exported
    val appDetailsIntent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
      data = Uri.fromParts("package", ctx.packageName, null)
    }
    if (launchSystemIntent(appDetailsIntent)) {
      return mapOf(
        "launched" to true,
        "alreadyUnrestricted" to false,
        "method" to "app_details"
      )
    }

    val generalSettingsIntent = Intent(Settings.ACTION_SETTINGS)
    if (launchSystemIntent(generalSettingsIntent)) {
      return mapOf(
        "launched" to true,
        "alreadyUnrestricted" to false,
        "method" to "system_settings"
      )
    }

    return mapOf(
      "launched" to false,
      "alreadyUnrestricted" to false,
      "method" to "none"
    )
  }

  private fun emitCurrentBatteryStatusIfPossible() {
    val ctx = appContext.reactContext ?: return
    try {
      sendEvent(EVENT_BATTERY_STATUS_CHANGED, buildBatteryOptimizationStatus(ctx))
    } catch (_: Exception) {
    }
  }

  private fun getSystemMaxBrightness(): Float {
    try {
      val res = Resources.getSystem()
      val resId = res.getIdentifier("config_screenBrightnessSettingMaximum", "integer", "android")
      if (resId != 0) {
        val max = res.getInteger(resId)
        if (max > 0) return max.toFloat()
      }
    } catch (_: Exception) {
    }
    return 255f
  }

  private fun applyWindowBrightness(value: Float) {
    val activity = appContext.currentActivity ?: return
    val clamped = if (value < 0f) {
      WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
    } else {
      value.coerceIn(0.005f, 1.0f)
    }
    activity.runOnUiThread {
      try {
        val window = activity.window ?: return@runOnUiThread
        val lp = window.attributes
        if (lp.screenBrightness != clamped) {
          lp.screenBrightness = clamped
          window.attributes = lp
        }
      } catch (_: Exception) {
      }
    }
  }

  private fun getDisplayIdAndRotation(activity: Activity): Pair<Int, Int>? {
    return try {
      val display = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        activity.display
      } else {
        @Suppress("DEPRECATION")
        activity.windowManager?.defaultDisplay
      }
      if (display != null) Pair(display.displayId, display.rotation) else null
    } catch (_: Exception) {
      null
    }
  }

  private fun applyImmersiveSystemBars(activity: Activity) {
    if (activity.isFinishing || activity.isDestroyed) return
    val window = activity.window ?: return
    val decorView = window.decorView
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      WindowCompat.setDecorFitsSystemWindows(window, false)
    }
    WindowInsetsControllerCompat(window, decorView).apply {
      systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      hide(WindowInsetsCompat.Type.systemBars())
    }
    ViewCompat.requestApplyInsets(decorView)
  }

  private fun clearPendingRotationRefreshes() {
    rotationRefreshToken += 1L
    for (runnable in pendingRotationRefreshRunnables) {
      mainHandler.removeCallbacks(runnable)
    }
    pendingRotationRefreshRunnables.clear()
  }

  private fun syncImmersiveBarsOrRefreshRotation(
    activity: Activity,
    reassertNextFrame: Boolean = false
  ) {
    val currentRotation = getDisplayIdAndRotation(activity)?.second
    if (
      currentRotation != null &&
      lastImmersiveRotation != -1 &&
      currentRotation != lastImmersiveRotation
    ) {
      lastImmersiveRotation = currentRotation
      refreshImmersiveSystemBarsForRotation(activity)
      return
    }
    applyImmersiveSystemBars(activity)
    if (reassertNextFrame) {
      activity.window?.decorView?.post {
        if (isImmersiveModeEnabled) {
          try {
            applyImmersiveSystemBars(appContext.currentActivity ?: activity)
          } catch (_: Exception) {
          }
        }
      }
    }
  }

  private fun refreshImmersiveSystemBarsForRotation(activity: Activity) {
    if (!isImmersiveModeEnabled || activity.isFinishing || activity.isDestroyed) return
    val window = activity.window ?: return
    val decorView = window.decorView

    clearPendingRotationRefreshes()
    val token = rotationRefreshToken

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      WindowCompat.setDecorFitsSystemWindows(window, false)
    }
    // Cycle systemBarsBehavior and request layout across a frame boundary so Android's
    // InsetsController / DisplayPolicy flushes transient swipe edge and bar gravity when
    // rotating 180 deg in-place (90 <-> 270) where dimensions and config orientation stay unchanged.
    WindowInsetsControllerCompat(window, decorView).systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
    decorView.requestLayout()

    val nextFrameRunnable = Runnable {
      if (!isImmersiveModeEnabled || rotationRefreshToken != token) return@Runnable
      val activeActivity = appContext.currentActivity ?: activity
      if (!activeActivity.isFinishing && !activeActivity.isDestroyed) {
        try {
          applyImmersiveSystemBars(activeActivity)
          activeActivity.window?.decorView?.requestLayout()
        } catch (_: Exception) {
        }
      }
    }
    decorView.post(nextFrameRunnable)

    for (delayMs in ROTATION_IMMERSIVE_SETTLE_DELAYS_MS) {
      val settleRunnable = Runnable {
        if (!isImmersiveModeEnabled || rotationRefreshToken != token) return@Runnable
        val settledActivity = appContext.currentActivity ?: activity
        if (!settledActivity.isFinishing && !settledActivity.isDestroyed) {
          try {
            applyImmersiveSystemBars(settledActivity)
          } catch (_: Exception) {
          }
        }
      }
      pendingRotationRefreshRunnables.add(settleRunnable)
      mainHandler.postDelayed(settleRunnable, delayMs)
    }
  }

  private fun detachImmersiveFocusListener() {
    val listener = immersiveFocusListener ?: return
    val decorView = immersiveDecorViewRef?.get()
    immersiveFocusListener = null
    immersiveDecorViewRef = null
    if (decorView != null) {
      val removeTask = Runnable {
        try {
          val vto = decorView.viewTreeObserver
          if (vto.isAlive) {
            vto.removeOnWindowFocusChangeListener(listener)
          }
        } catch (_: Exception) {
        }
      }
      if (Looper.myLooper() == Looper.getMainLooper()) {
        removeTask.run()
      } else {
        decorView.post(removeTask)
      }
    }
  }

  private fun detachImmersiveDisplayListener() {
    clearPendingRotationRefreshes()
    lastImmersiveRotation = -1
    val listener = immersiveDisplayListener ?: return
    val dm = immersiveDisplayManager
    immersiveDisplayListener = null
    immersiveDisplayManager = null
    try {
      dm?.unregisterDisplayListener(listener)
    } catch (_: Exception) {
    }
  }

  private fun attachImmersiveDisplayListener(activity: Activity) {
    if (immersiveDisplayListener != null) {
      return
    }
    val initialInfo = getDisplayIdAndRotation(activity)
    if (initialInfo != null) {
      lastImmersiveRotation = initialInfo.second
    }
    val dm = (appContext.reactContext ?: activity.applicationContext)
      ?.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager ?: return
    val listener = object : DisplayManager.DisplayListener {
      override fun onDisplayAdded(displayId: Int) = Unit
      override fun onDisplayRemoved(displayId: Int) = Unit
      override fun onDisplayChanged(displayId: Int) {
        if (!isImmersiveModeEnabled) return
        val currentActivity = appContext.currentActivity ?: return
        val info = getDisplayIdAndRotation(currentActivity) ?: return
        if (info.first != displayId) return
        if (info.second != lastImmersiveRotation) {
          lastImmersiveRotation = info.second
          currentActivity.runOnUiThread {
            try {
              refreshImmersiveSystemBarsForRotation(currentActivity)
            } catch (_: Exception) {
            }
          }
        }
      }
    }
    dm.registerDisplayListener(listener, mainHandler)
    immersiveDisplayManager = dm
    immersiveDisplayListener = listener
  }

  private fun attachImmersiveFocusListener(activity: Activity) {
    val decorView = activity.window?.decorView ?: return
    if (immersiveDecorViewRef?.get() === decorView && immersiveFocusListener != null) {
      return
    }
    detachImmersiveFocusListener()
    val listener = ViewTreeObserver.OnWindowFocusChangeListener { hasFocus ->
      if (hasFocus && isImmersiveModeEnabled) {
        syncImmersiveBarsOrRefreshRotation(appContext.currentActivity ?: activity)
      }
    }
    val vto = decorView.viewTreeObserver
    if (vto.isAlive) {
      vto.addOnWindowFocusChangeListener(listener)
      immersiveDecorViewRef = WeakReference(decorView)
      immersiveFocusListener = listener
    }
  }

  override fun definition() = ModuleDefinition {
    Name("KuroDeviceControls")

    Events(EVENT_BATTERY_STATUS_CHANGED)

    OnStartObserving(EVENT_BATTERY_STATUS_CHANGED) {
      isObservingBatteryStatus = true
    }

    OnStopObserving(EVENT_BATTERY_STATUS_CHANGED) {
      isObservingBatteryStatus = false
    }

    OnActivityEntersForeground {
      if (isObservingBatteryStatus) {
        emitCurrentBatteryStatusIfPossible()
      }
      if (isImmersiveModeEnabled) {
        appContext.currentActivity?.let { activity ->
          activity.runOnUiThread {
            if (isImmersiveModeEnabled) {
              try {
                attachImmersiveFocusListener(activity)
                attachImmersiveDisplayListener(activity)
                syncImmersiveBarsOrRefreshRotation(activity)
              } catch (_: Exception) {
              }
            }
          }
        }
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == BATTERY_OPT_REQUEST_CODE || isObservingBatteryStatus) {
        emitCurrentBatteryStatusIfPossible()
      }
    }

    Function("getSupportedAbis") {
      Build.SUPPORTED_ABIS?.filterNotNull() ?: emptyList<String>()
    }

    AsyncFunction("computeFileSha256") Coroutine { fileUri: String ->
      withContext(Dispatchers.IO) {
        val file = resolveLocalFile(fileUri)
        computeSha256Hex(file)
      }
    }

    Function("getBatteryOptimizationStatus") {
      buildBatteryOptimizationStatus(appContext.reactContext)
    }

    Function("requestIgnoreBatteryOptimizations") {
      val ctx = appContext.reactContext ?: return@Function mapOf(
        "launched" to false,
        "alreadyUnrestricted" to false,
        "method" to "none"
      )
      val status = buildBatteryOptimizationStatus(ctx)

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && status["isIgnoringBatteryOptimizations"] == false) {
        val requestIntent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
          data = Uri.parse("package:${ctx.packageName}")
        }
        if (launchSystemIntent(requestIntent, BATTERY_OPT_REQUEST_CODE)) {
          return@Function mapOf(
            "launched" to true,
            "alreadyUnrestricted" to false,
            "method" to "request_dialog"
          )
        }
      }

      if (status["isUnrestricted"] == true) {
        val perAppResult = openBatteryOptimizationSettingsInternal(ctx, allowAllAppsListFallback = false)
        return@Function perAppResult.toMutableMap().apply {
          this["alreadyUnrestricted"] = true
        }
      }

      openBatteryOptimizationSettingsInternal(ctx, allowAllAppsListFallback = false)
    }

    Function("openBatteryOptimizationSettings") {
      val ctx = appContext.reactContext ?: return@Function mapOf(
        "launched" to false,
        "alreadyUnrestricted" to false,
        "method" to "none"
      )
      openBatteryOptimizationSettingsInternal(ctx)
    }

    Function("getSystemVolumeInfo") {
      val audioManager = getAudioManager()
      if (audioManager == null) {
        return@Function mapOf(
          "volume" to 1.0,
          "currentStep" to 15,
          "maxSteps" to 15
        )
      }
      val maxSteps = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
      val currentStep = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, maxSteps)
      val normalized = (currentStep.toDouble() / maxSteps.toDouble()).coerceIn(0.0, 1.0)
      mapOf(
        "volume" to normalized,
        "currentStep" to currentStep,
        "maxSteps" to maxSteps
      )
    }

    Function("setSystemVolume") { volume: Double ->
      val audioManager = getAudioManager()
      if (audioManager == null) {
        return@Function mapOf(
          "volume" to volume.coerceIn(0.0, 1.0),
          "currentStep" to 15,
          "maxSteps" to 15
        )
      }
      val maxSteps = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
      val clamped = volume.coerceIn(0.0, 1.0)
      val targetStep = (clamped * maxSteps).roundToInt().coerceIn(0, maxSteps)
      try {
        val currentStep = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
        if (currentStep != targetStep) {
          // flags = 0 updates the real Android STREAM_MUSIC hardware volume without showing the OS toast over our HUD
          audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, targetStep, 0)
        }
      } catch (_: Exception) {
      }
      val effectiveStep = try {
        audioManager.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, maxSteps)
      } catch (_: Exception) {
        targetStep
      }
      val normalized = (effectiveStep.toDouble() / maxSteps.toDouble()).coerceIn(0.0, 1.0)
      mapOf(
        "volume" to normalized,
        "currentStep" to effectiveStep,
        "maxSteps" to maxSteps
      )
    }

    Function("getSystemBrightness") {
      val ctx = appContext.reactContext ?: return@Function 0.5
      try {
        val raw = Settings.System.getInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128)
        val systemMax = getSystemMaxBrightness()
        val effectiveMax = if (raw > systemMax) {
          if (raw > 2048) 4095f else 2047f
        } else {
          systemMax
        }
        (raw.toFloat() / effectiveMax).toDouble().coerceIn(0.0, 1.0)
      } catch (_: Exception) {
        0.5
      }
    }

    Function("getWindowBrightness") {
      val activity = appContext.currentActivity ?: return@Function -1.0
      try {
        val current = activity.window?.attributes?.screenBrightness ?: -1f
        if (current < 0f) -1.0 else current.toDouble().coerceIn(0.0, 1.0)
      } catch (_: Exception) {
        -1.0
      }
    }

    Function("setWindowBrightness") { brightness: Double ->
      applyWindowBrightness(brightness.toFloat())
    }

    Function("restoreSystemBrightness") {
      applyWindowBrightness(WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE)
    }

    Function("setImmersiveMode") { enabled: Boolean, keepNavBarHiddenOnExit: Boolean ->
      isImmersiveModeEnabled = enabled
      val activity = appContext.currentActivity
      if (activity == null) {
        if (!enabled) {
          mainHandler.post {
            if (!isImmersiveModeEnabled) {
              detachImmersiveFocusListener()
              detachImmersiveDisplayListener()
            }
          }
        }
        return@Function
      }
      activity.runOnUiThread {
        try {
          val window = activity.window ?: return@runOnUiThread
          val decorView = window.decorView
          if (enabled && isImmersiveModeEnabled) {
            attachImmersiveFocusListener(activity)
            attachImmersiveDisplayListener(activity)
            syncImmersiveBarsOrRefreshRotation(activity, reassertNextFrame = true)
          } else if (!isImmersiveModeEnabled) {
            detachImmersiveFocusListener()
            detachImmersiveDisplayListener()
            WindowInsetsControllerCompat(window, decorView).apply {
              systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
              show(WindowInsetsCompat.Type.statusBars())
              if (keepNavBarHiddenOnExit) {
                hide(WindowInsetsCompat.Type.navigationBars())
              } else {
                show(WindowInsetsCompat.Type.navigationBars())
              }
            }
          }
        } catch (_: Exception) {
        }
      }
    }

    OnActivityDestroys {
      isImmersiveModeEnabled = false
      detachImmersiveFocusListener()
      detachImmersiveDisplayListener()
      applyWindowBrightness(WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE)
    }
  }
}
