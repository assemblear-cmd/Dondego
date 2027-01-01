package cl.dondego.stories

import android.accessibilityservice.AccessibilityService
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The note over other apps that says the phone is about to move by itself, with
 * the button that prevents it. Top left, where the editor has nothing to tap but
 * its own way out. Called from the worker thread.
 */
class Banner(private val service: AccessibilityService) {
    @Volatile
    var pressed = false
        private set

    private val main = Handler(Looper.getMainLooper())
    private val windows = service.getSystemService(WindowManager::class.java)
    private var view: View? = null
    private lateinit var label: TextView
    private lateinit var button: TextView

    /** Counts down in sight of the owner. False when they chose "later". */
    fun countDown(seconds: Int): Boolean {
        pressed = false
        for (left in seconds downTo 1) {
            show(service.getString(R.string.banner_countdown, left), service.getString(R.string.banner_later))
            val until = SystemClock.elapsedRealtime() + 1_000
            while (SystemClock.elapsedRealtime() < until) {
                if (pressed) return false
                SystemClock.sleep(50)
            }
        }
        return true
    }

    fun show(text: String, action: String) = onMain {
        if (view == null) create()
        label.text = text
        button.text = action
    }

    fun hide() = onMain {
        view?.let(windows::removeView)
        view = null
    }

    private fun create() {
        val dp = service.resources.displayMetrics.density
        fun px(value: Int) = (value * dp).toInt()
        label = TextView(service).apply {
            setTextColor(Color.WHITE)
            textSize = 14f
        }
        button = TextView(service).apply {
            setTextColor(Color.WHITE)
            textSize = 14f
            paintFlags = paintFlags or android.graphics.Paint.UNDERLINE_TEXT_FLAG
            setPadding(px(12), px(8), px(4), px(8))
            setOnClickListener { pressed = true }
        }
        val row = LinearLayout(service).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(px(14), px(2), px(10), px(2))
            background = GradientDrawable().apply {
                setColor(service.getColor(R.color.burgundy))
                cornerRadius = px(20).toFloat()
            }
            addView(label)
            addView(button)
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            // The keyboard stays with Instagram, and the screen stays on.
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = px(8)
            y = px(4)
        }
        windows.addView(row, params)
        view = row
    }

    private fun onMain(action: () -> Unit) {
        val done = CountDownLatch(1)
        main.post {
            try {
                action()
            } finally {
                done.countDown()
            }
        }
        done.await(2, TimeUnit.SECONDS)
    }
}
