package cl.dondego.stories

import cl.dondego.stories.script.Draft
import cl.dondego.stories.script.Ui
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** The site's queue of stories: src/app/api/v1/story-phone. */
class Site(private val key: String, private val base: String = BuildConfig.API_BASE) {
    class Refused(val status: Int, message: String) : IOException(message)

    /** How many stories are waiting. The call also tells the site the phone is alive. */
    fun waiting(): Int = post("claim", JSONObject().put("take", false)).getInt("waiting")

    /** The next story, which has to be worked on at once, or null. */
    fun take(): Draft? = post("claim", JSONObject().put("take", true)).optJSONObject("draft")?.let(::readDraft)

    /** False when the site has taken the story back. */
    fun maySay(draft: Draft, result: String): Boolean = try {
        post("drafts/${draft.id}", JSONObject().put("result", result))
        true
    } catch (refused: Refused) {
        if (refused.status != HttpURLConnection.HTTP_CONFLICT) throw refused
        false
    }

    fun failed(draft: Draft, error: String, screen: String?) {
        val report = JSONObject().put("result", "failed").put("error", error.take(MAX_ERROR))
        if (screen != null) report.put("screen", screen.take(MAX_SCREEN))
        post("drafts/${draft.id}", report)
    }

    fun download(address: String, file: File) {
        val url = URL(address)
        // Plain http only from a developer's own machine, as the site itself then is.
        if (url.protocol != "https" && !base.startsWith("http:")) throw IOException("Картинка не по https")
        val connection = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = TIMEOUT
            readTimeout = TIMEOUT
        }
        try {
            if (connection.responseCode != HttpURLConnection.HTTP_OK) {
                throw IOException("Картинка: HTTP ${connection.responseCode}")
            }
            file.parentFile?.mkdirs()
            connection.inputStream.use { from -> file.outputStream().use { from.copyTo(it) } }
        } finally {
            connection.disconnect()
        }
    }

    private fun post(path: String, body: JSONObject): JSONObject {
        val connection = (URL("$base/api/v1/story-phone/$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = TIMEOUT
            readTimeout = TIMEOUT
            doOutput = true
            // The key must not follow a redirect to somewhere else.
            instanceFollowRedirects = false
            setRequestProperty("Authorization", "Bearer $key")
            setRequestProperty("Content-Type", "application/json")
        }
        try {
            connection.outputStream.use { it.write(body.toString().toByteArray()) }
            val status = connection.responseCode
            if (status != HttpURLConnection.HTTP_OK) {
                throw Refused(
                    status,
                    if (status == HttpURLConnection.HTTP_UNAUTHORIZED) "ключ больше не действует" else "HTTP $status",
                )
            }
            return JSONObject(connection.inputStream.use { it.reader().readText() })
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        /** The site sleeps when nobody visits it, and takes a minute to wake. */
        private const val TIMEOUT = 90_000
        private const val MAX_ERROR = 500
        private const val MAX_SCREEN = 20_000

        fun readDraft(json: JSONObject): Draft {
            val link = json.getJSONObject("link")
            val ui = json.getJSONObject("ui")
            val labels = ui.getJSONObject("labels")
            fun names(control: String) = labels.getJSONArray(control).strings()
            return Draft(
                id = json.getString("id"),
                title = json.getString("title"),
                account = json.getString("account"),
                rehearsal = json.getBoolean("rehearsal"),
                imageUrl = json.getString("imageUrl"),
                linkUrl = link.getString("url"),
                linkText = link.getString("text"),
                linkTop = json.getInt("linkTop"),
                stickerHeight = json.getInt("stickerHeight"),
                ui = Ui(
                    sourceApplication = ui.getString("sourceApplication"),
                    stickerSearch = ui.getString("stickerSearch"),
                    ownProfile = names("ownProfile"),
                    stickers = names("stickers"),
                    linkSticker = names("linkSticker"),
                    stickerText = names("stickerText"),
                    done = names("done"),
                    placedSticker = names("placedSticker"),
                    share = names("share"),
                ),
            )
        }

        private fun JSONArray.strings() = List(length()) { getString(it) }
    }
}
