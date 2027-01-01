package cl.dondego.stories

import android.content.Context
import androidx.core.content.edit
import java.text.DateFormat
import java.util.Date

/** What the app keeps between runs. The file is private to it and in no backup. */
class Settings(context: Context) {
    private val stored = context.getSharedPreferences("stories", Context.MODE_PRIVATE)

    /** The phone's key to the site's queue of stories. It opens nothing else. */
    var key: String?
        get() = stored.getString("key", null)
        set(value) = stored.edit { putString("key", value) }

    var postponedUntil: Long
        get() = stored.getLong("postponedUntil", 0)
        set(value) = stored.edit { putLong("postponedUntil", value) }

    /** The last few things that happened, newest first. */
    val log: String get() = stored.getString("log", null).orEmpty()

    fun note(line: String) {
        val time = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date())
        val lines = listOf("$time  $line") + log.lines().filter { it.isNotBlank() }
        stored.edit { putString("log", lines.take(LOG_LINES).joinToString("\n")) }
    }

    companion object {
        private const val LOG_LINES = 20
        private val KEY = Regex("[A-Za-z0-9_-]{43}")

        fun isKey(value: String) = KEY.matches(value)
    }
}
