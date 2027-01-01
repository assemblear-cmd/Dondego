package cl.dondego.stories

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast

/** Connects the phone to the site, and shows what the service has been doing. */
class MainActivity : Activity() {
    private val settings by lazy { Settings(this) }
    private val clock = Handler(Looper.getMainLooper())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        findViewById<Button>(R.id.connect).setOnClickListener { connect() }
        findViewById<Button>(R.id.open_settings).setOnClickListener {
            startActivity(Intent(ACTION_ACCESSIBILITY_SETTINGS))
        }
        findViewById<Button>(R.id.check).setOnClickListener { StoryService.running?.check(asked = true) }
        if (savedInstanceState == null) fillKey(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        fillKey(intent)
    }

    override fun onResume() {
        super.onResume()
        keepFresh()
    }

    override fun onPause() {
        super.onPause()
        clock.removeCallbacksAndMessages(null)
    }

    /** The service works on its own, and the system switches it on and off. */
    private fun keepFresh() {
        refresh()
        clock.postDelayed(::keepFresh, REFRESH_EVERY)
    }

    /** From the link on the site. Any page could make one, so it connects nothing by itself. */
    private fun fillKey(intent: Intent) {
        val key = intent.data?.takeIf { it.isHierarchical }?.getQueryParameter("token") ?: return
        findViewById<EditText>(R.id.key).setText(key)
    }

    private fun connect() {
        val field = findViewById<EditText>(R.id.key)
        val key = field.text.toString().trim()
        if (!Settings.isKey(key)) {
            Toast.makeText(this, R.string.key_wrong, Toast.LENGTH_LONG).show()
            return
        }
        settings.key = key
        field.text.clear()
        StoryService.running?.check(asked = true)
    }

    private fun refresh() {
        val connected = settings.key != null
        val allowed = StoryService.running != null
        findViewById<TextView>(R.id.key_state).setText(if (connected) R.string.key_saved else R.string.key_missing)
        findViewById<TextView>(R.id.access_state).setText(if (allowed) R.string.access_on else R.string.access_off)
        findViewById<View>(R.id.open_settings).visibility = if (allowed) View.GONE else View.VISIBLE
        findViewById<View>(R.id.check).isEnabled = connected && allowed
        findViewById<TextView>(R.id.log).text = when {
            !hasInstagram() -> getString(R.string.instagram_missing)
            else -> settings.log.ifBlank { getString(R.string.work_idle) }
        }
    }

    private fun hasInstagram() = try {
        packageManager.getPackageInfo(INSTAGRAM, 0)
        true
    } catch (_: PackageManager.NameNotFoundException) {
        false
    }

    private companion object {
        const val REFRESH_EVERY = 1_000L
    }
}
