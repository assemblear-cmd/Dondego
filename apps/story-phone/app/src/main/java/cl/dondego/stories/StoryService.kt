package cl.dondego.stories

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import cl.dondego.stories.script.Draft
import cl.dondego.stories.script.Outcome
import cl.dondego.stories.script.StoppedException
import cl.dondego.stories.script.StoryScript
import cl.dondego.stories.script.StuckException
import java.io.File
import java.util.concurrent.Executors

/**
 * Takes stories from the site and publishes them in Instagram.
 *
 * It looks for work every hour, whenever the phone is unlocked, and when asked
 * to. A phone locked with a code is left alone until its owner unlocks it: no
 * app can do that, and none should.
 */
class StoryService : AccessibilityService() {
    private val worker = Executors.newSingleThreadExecutor()
    private val settings by lazy { Settings(this) }
    private val banner by lazy { Banner(this) }

    @Volatile
    private var lastCheck = NEVER

    private val unlocked = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (SystemClock.elapsedRealtime() - lastCheck >= PAUSE_BETWEEN_CHECKS) check()
        }
    }

    override fun onServiceConnected() {
        running = this
        // Android would answer from a copy of the screen that it does not always
        // renew, and the script would wait for what is already there.
        isCacheEnabled = false
        ContextCompat.registerReceiver(
            this,
            unlocked,
            IntentFilter(Intent.ACTION_USER_PRESENT),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        HourlyJob.schedule(this)
        check()
    }

    override fun onUnbind(intent: Intent?): Boolean {
        running = null
        unregisterReceiver(unlocked)
        worker.shutdownNow()
        return super.onUnbind(intent)
    }

    // The screen is read when the script needs it, not as it changes.
    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit

    override fun onInterrupt() = Unit

    /** Looks for work, one check at a time. [asked] when the owner pressed the button. */
    fun check(asked: Boolean = false, done: () -> Unit = {}) {
        worker.execute {
            try {
                work(asked)
            } catch (error: Exception) {
                // Whatever it was, the next check must still come.
                settings.note(getString(R.string.log_unreachable, error.message ?: error.javaClass.simpleName))
                lastCheck = NEVER
            } finally {
                banner.hide()
                done()
            }
        }
    }

    private fun work(asked: Boolean) {
        lastCheck = SystemClock.elapsedRealtime()
        val site = Site(settings.key ?: return)
        val waiting = site.waiting()
        if (waiting == 0) {
            if (asked) settings.note(getString(R.string.log_checked))
            return
        }
        if (getSystemService(KeyguardManager::class.java).isDeviceLocked) {
            settings.note(getString(R.string.log_locked, waiting))
            lastCheck = NEVER
            return
        }
        if (!asked && System.currentTimeMillis() < settings.postponedUntil) return
        wake()
        if (!banner.countDown(if (asked) SHORT_NOTICE else NOTICE)) {
            settings.postponedUntil = System.currentTimeMillis() + HOUR
            settings.note(getString(R.string.log_postponed))
            return
        }
        repeat(waiting) {
            val goOn = publish(site, site.take() ?: return)
            if (!goOn) return
        }
    }

    private fun wake() {
        val awake = getSystemService(PowerManager::class.java).isInteractive
        val covered = getSystemService(KeyguardManager::class.java).isKeyguardLocked
        if (awake && !covered) return
        startActivity(Intent(this, WakeActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        SystemClock.sleep(WAKING)
    }

    /** False when the next story had better wait for another time. */
    private fun publish(site: Site, draft: Draft): Boolean {
        banner.show(
            getString(if (draft.rehearsal) R.string.banner_rehearsing else R.string.banner_working),
            getString(R.string.banner_stop),
        )
        try {
            val picture = File(cacheDir, "stories/story.jpg")
            site.download(draft.imageUrl, picture)
            val address = FileProvider.getUriForFile(this, "$packageName.files", picture)
            val screen = InstagramScreen(this, address) { banner.pressed }
            when (StoryScript(screen, draft) { site.maySay(draft, "sharing") }.run()) {
                Outcome.SHARED -> settings.note(getString(R.string.log_shared, draft.title))
                Outcome.TAKEN_BACK -> settings.note(getString(R.string.log_taken_back, draft.title))
                Outcome.REHEARSED -> {
                    site.maySay(draft, "rehearsed")
                    settings.note(getString(R.string.log_rehearsed, draft.title))
                    // Left in the editor, to be looked at.
                    return false
                }
            }
            performGlobalAction(GLOBAL_ACTION_HOME)
            return true
        } catch (error: Exception) {
            val message = when (error) {
                is StuckException, is StoppedException -> error.message.orEmpty()
                else -> "${error.javaClass.simpleName}: ${error.message}"
            }
            settings.note(getString(R.string.log_failed, draft.title, message))
            performGlobalAction(GLOBAL_ACTION_HOME)
            site.failed(draft, message, (error as? StuckException)?.screen)
            return false
        }
    }

    companion object {
        /** The service while the system has it switched on. */
        @Volatile
        var running: StoryService? = null
            private set

        private const val HOUR = 3_600_000L
        private const val PAUSE_BETWEEN_CHECKS = 10 * 60_000L

        /** The next unlock checks again, however soon it comes. */
        private const val NEVER = -PAUSE_BETWEEN_CHECKS

        private const val NOTICE = 10
        private const val SHORT_NOTICE = 3
        private const val WAKING = 2_000L
    }
}
