package cl.dondego.stories

import android.app.Activity
import android.app.KeyguardManager
import android.os.Bundle

/** Turns the screen on and slides the lock screen away, when it asks for no code. */
class WakeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        getSystemService(KeyguardManager::class.java).requestDismissKeyguard(
            this,
            object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() = finish()

                override fun onDismissCancelled() = finish()

                override fun onDismissError() = finish()
            },
        )
    }
}
