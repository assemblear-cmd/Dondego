package dondeg.app.feature.tickets

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.WindowManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalContext

/**
 * Holds the screen at full brightness, and awake, for as long as a ticket QR
 * is on screen — then puts both back.
 *
 * This is the single biggest factor in whether a door scanner reads a phone.
 * Venues are dark, auto-brightness reads the room and dims the panel, and a
 * dim QR on a glossy screen is what makes staff ask people to "try again".
 * The window override applies to this app only; the system setting is never
 * touched, so nothing leaks out of the ticket screen.
 */
@Composable
internal fun KeepScreenBrightForQr() {
    val context = LocalContext.current
    DisposableEffect(context) {
        val window = context.findActivity()?.window
        if (window == null) {
            onDispose { }
        } else {
            val previous = window.attributes.screenBrightness
            window.attributes = window.attributes.apply {
                screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL
            }
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            onDispose {
                window.attributes = window.attributes.apply { screenBrightness = previous }
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }
}

private fun Context.findActivity(): Activity? {
    var current: Context? = this
    while (current is ContextWrapper) {
        if (current is Activity) return current
        current = current.baseContext
    }
    return null
}
