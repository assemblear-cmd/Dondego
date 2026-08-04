package dondeg.app.feature.scanner

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import dondeg.app.core.model.ScanResult

/**
 * Audible and haptic confirmation of a scan. At a door the phone is rarely
 * being looked at — the beep and the buzz are what staff actually go by, so a
 * valid ticket and a rejected one must be distinguishable without the screen.
 */
internal class ScanFeedback(context: Context) {
    private val appContext = context.applicationContext

    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (appContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)
            ?.defaultVibrator
    } else {
        @Suppress("DEPRECATION")
        appContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }

    // ToneGenerator holds an audio track; created lazily and released with the
    // screen. A device with the audio path busy simply gets no tone.
    private val tones: ToneGenerator? = runCatching {
        ToneGenerator(AudioManager.STREAM_NOTIFICATION, TONE_VOLUME)
    }.getOrNull()

    fun signal(result: ScanResult) {
        when (result) {
            ScanResult.Valid -> {
                play(ToneGenerator.TONE_PROP_BEEP, durationMs = 120)
                vibrate(longArrayOf(0, 60))
            }
            ScanResult.AlreadyUsed -> {
                play(ToneGenerator.TONE_PROP_NACK, durationMs = 260)
                vibrate(longArrayOf(0, 60, 90, 60))
            }
            else -> {
                play(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, durationMs = 320)
                vibrate(longArrayOf(0, 220))
            }
        }
    }

    private fun play(tone: Int, durationMs: Int) {
        runCatching { tones?.startTone(tone, durationMs) }
    }

    private fun vibrate(pattern: LongArray) {
        val device = vibrator ?: return
        if (!device.hasVibrator()) return
        runCatching {
            device.vibrate(VibrationEffect.createWaveform(pattern, -1))
        }
    }

    fun release() {
        runCatching { tones?.release() }
    }

    private companion object {
        const val TONE_VOLUME = 80
    }
}

@Composable
internal fun rememberScanFeedback(): ScanFeedback {
    val context = LocalContext.current
    val feedback = remember(context) { ScanFeedback(context) }
    DisposableEffect(feedback) {
        onDispose { feedback.release() }
    }
    return feedback
}
