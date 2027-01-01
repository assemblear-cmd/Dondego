package cl.dondego.stories.script

import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt

enum class Outcome {
    /** The story is on its way to the account. */
    SHARED,

    /** Everything is in place and only the last tap was left out. */
    REHEARSED,

    /** The site took the draft back, so nothing was shared. */
    TAKEN_BACK,
}

/**
 * Publishes one story with a link sticker, by the same taps a person would make.
 *
 * Every step waits for what it needs to be on the screen and gives up when it is
 * not. Nothing is public before the last tap, so giving up costs nothing.
 */
class StoryScript(
    private val screen: Screen,
    private val draft: Draft,
    /** Asks the site whether the story may go out. Called right before it does. */
    private val mayShare: () -> Boolean,
) {
    private val ui = draft.ui
    private val deadline = screen.now() + LIMIT

    fun run(): Outcome {
        checkAccount()
        openComposer()
        addSticker()
        placeSticker()
        if (draft.rehearsal) return Outcome.REHEARSED

        val share = waitFor("кнопку «Ваша история»") { find(ui.share) }
        if (!mayShare()) return Outcome.TAKEN_BACK
        // Once, whatever follows: a second tap could be a second story.
        screen.tap(share)
        waitFor("закрытия редактора", SHARE_WAIT) { Unit.takeIf { find(ui.stickers) == null } }
        // Instagram uploads in the background; leaving at once may stop it.
        screen.sleep(UPLOAD_PAUSE)
        return Outcome.SHARED
    }

    /** A phone may hold several accounts, and the story goes to the one that is open. */
    private fun checkAccount() {
        screen.openProfile(draft.account)
        waitFor("профиль @${draft.account} как свой (в Instagram открыт другой аккаунт?)", START_WAIT) {
            find(ui.ownProfile)?.takeIf {
                nodes().any { draft.account in it.text || draft.account in it.description }
            }
        }
    }

    private fun openComposer() {
        screen.openComposer(ui.sourceApplication)
        waitFor("редактор сторис", START_WAIT) { find(ui.stickers) }
        // The buttons come before the picture.
        screen.sleep(PAUSE)
    }

    private fun addSticker() {
        screen.tap(waitFor("кнопку стикеров") { find(ui.stickers) })
        val sticker = waitOrNull(SHORT_WAIT) { find(ui.linkSticker) } ?: run {
            screen.type(waitFor("поиск стикеров") { field() }, ui.stickerSearch)
            waitFor("стикер «Ссылка»") { find(ui.linkSticker) }
        }
        screen.tap(sticker)

        // The sticker tray has a field of its own, and it may take a moment to go.
        val address = waitFor("поле для ссылки") { find(ui.done)?.let { field() } }
        screen.type(address, draft.linkUrl)
        val typed = draft.linkUrl.substringAfter("://")
        waitFor("введённую ссылку") { nodes().find { it.editable && typed in it.text } }

        // Without it the sticker shows the seller's domain, which will do.
        waitOrNull(SHORT_WAIT) { find(ui.stickerText) }?.let { button ->
            screen.tap(button)
            waitOrNull(SHORT_WAIT) { field { typed !in it.text } }
                ?.let { screen.type(it, draft.linkText) }
        }
        screen.sleep(PAUSE)
        screen.tap(waitFor("кнопку «Готово»") { find(ui.done) })
        waitFor("стикер на сторис") { placed() }
        screen.sleep(PAUSE)
    }

    /**
     * Instagram drops the sticker on the middle of the picture, which is the
     * poster. It goes into the room left for it below.
     */
    private fun placeSticker() {
        val first = waitFor("стикер на сторис") { placed() }
        val picture = picture(first)
        val scale = picture.width / PICTURE_WIDTH
        val target = picture.top + ((draft.linkTop + draft.stickerHeight / 2f) * scale).roundToInt()
        val slack = (SLACK * scale).roundToInt()

        var sticker = first
        repeat(DRAGS) {
            val away = target - sticker.box.centerY
            if (abs(away) <= slack) return
            // Held by its left end: the bin opens at the bottom, in the middle.
            val x = sticker.box.left + sticker.box.width / 5
            screen.drag(x, sticker.box.centerY, x, sticker.box.centerY + away)
            screen.sleep(PAUSE)
            sticker = waitFor("стикер после переноса") { placed() }
        }
        if (abs(target - sticker.box.centerY) > slack) {
            stuck("Стикер не встал под афишу: он на ${sticker.box.centerY}, а нужно на $target")
        }
    }

    /** The story's picture on the screen: by its shape, or around the new sticker. */
    private fun picture(sticker: Node): Box {
        val width = min(screen.width.toFloat(), screen.height * PICTURE_RATIO)
        val shaped = nodes().map { it.box }.find {
            abs(it.width - width) < width * 0.03f && abs(it.width - it.height * PICTURE_RATIO) < width * 0.02f
        }
        if (shaped != null) return shaped
        val height = (width / PICTURE_RATIO).roundToInt()
        val top = sticker.box.centerY - height / 2
        return Box(0, top, width.roundToInt(), top + height)
    }

    /** The sticker on the picture. What it says has the truest outline. */
    private fun placed(): Node? {
        if (find(ui.share) == null) return null
        val host = draft.linkUrl.substringAfter("://").substringBefore('/').removePrefix("www.")
        val small = nodes().filter { !it.editable && it.box.height < screen.height / 4 }
        return small.find { node -> listOf(draft.linkText, host).any { node.says(it) } }
            ?: small.find { node ->
                ui.placedSticker.any { node.description.startsWith(it, ignoreCase = true) }
            }
    }

    private fun nodes() = screen.nodes()

    /** The first of the names that is on the screen. */
    private fun find(names: List<String>): Node? {
        val nodes = nodes()
        return names.firstNotNullOfOrNull { name -> nodes.find { !it.editable && it.says(name) } }
    }

    private fun field(accepts: (Node) -> Boolean = { true }): Node? {
        val fields = nodes().filter { it.editable && it.text != ui.stickerSearch && accepts(it) }
        return fields.find { it.focused } ?: fields.firstOrNull()
    }

    private fun Node.says(name: String) = listOf(text, description).any {
        it.trim().trimEnd('…', '.').trim().equals(name, ignoreCase = true)
    }

    private fun <T> waitOrNull(millis: Long, look: () -> T?): T? {
        val until = min(screen.now() + millis, deadline)
        while (true) {
            look()?.let { return it }
            if (screen.now() >= until) return null
            screen.sleep(LOOK_EVERY)
        }
    }

    private fun <T> waitFor(what: String, millis: Long = WAIT, look: () -> T?): T =
        waitOrNull(millis, look) ?: stuck("Не дождался: $what")

    private fun stuck(message: String): Nothing = throw StuckException(message, describe(nodes()))

    companion object {
        /** Below the five minutes the site gives the phone for one attempt. */
        const val LIMIT = 200_000L
        private const val START_WAIT = 30_000L
        private const val WAIT = 15_000L
        private const val SHORT_WAIT = 5_000L
        private const val SHARE_WAIT = 30_000L
        private const val UPLOAD_PAUSE = 15_000L
        private const val PAUSE = 1_500L
        private const val LOOK_EVERY = 400L

        private const val PICTURE_WIDTH = 1080f
        private const val PICTURE_RATIO = 9f / 16f

        /** How far off the sticker may end up; the picture leaves more than this. */
        private const val SLACK = 30f
        private const val DRAGS = 3

        private const val DESCRIBED_NODES = 150

        /** The screen in words, for whoever has to find out what changed on it. */
        fun describe(nodes: List<Node>): String =
            nodes.filter { it.text.isNotBlank() || it.description.isNotBlank() || it.editable }
                .take(DESCRIBED_NODES)
                .joinToString("\n") { node ->
                    val says = listOf(node.text, node.description).filter { it.isNotBlank() }
                        .joinToString(" | ") { it.take(80).replace('\n', ' ') }
                    val field = if (node.editable) "[поле] " else ""
                    with(node.box) { "$field$says ($left,$top $right,$bottom)" }
                }
                .ifEmpty { "Instagram не на экране" }
    }
}
