package cl.dondego.stories.script

/** Instagram's story editor as the script meets it, on a 1440x3088 phone. */
class FakeInstagram(
    private val signedInAs: String = "dondego_santiago",
    private val words: Words = Words(),
) : Screen {
    data class Words(
        val stickers: String = "Stickers",
        val link: String = "Link Sticker",
        val done: String = "Done",
        val customText: String? = "Customize sticker text",
        val share: String = "Your story",
        val ownProfile: String = "Edit profile",
    )

    enum class At { ELSEWHERE, PROFILE, EDITOR, TRAY, LINK_FORM, HOME }

    override val width = 1440
    override val height = 3088

    /** The 9:16 picture, which starts below the status bar. */
    val picture = Box(0, 120, 1440, 2680)

    var at = At.ELSEWHERE
    var linkInTray = true
    var refusesLink = false
    var closesAfterSharing = true
    /** What a drag falls short of: the finger has to travel before it counts. */
    var touchSlop = 30
    var sticky = false
    var pictureIsNamed = false

    var shared = 0
    var sticker: Box? = null
    var stickerSays = ""
    var url = ""
    private var search = ""
    private var text: String? = null
    private var clock = 0L
    private var profile = ""

    override fun now() = clock

    override fun sleep(millis: Long) {
        clock += millis
    }

    override fun openProfile(account: String) {
        at = At.PROFILE
        profile = account
    }

    override fun openComposer(sourceApplication: String) {
        check(sourceApplication == "dondego")
        at = At.EDITOR
    }

    private fun button(says: String, y: Int = 400) = Node(says, "", Box(1200, y, 1400, y + 120), handle = says)

    private fun field(name: String, value: String, focused: Boolean) =
        Node(value, name, Box(100, 900, 1300, 1000), editable = true, focused = focused, handle = name)

    override fun nodes(): List<Node> = when (at) {
        At.ELSEWHERE -> emptyList()
        At.PROFILE -> listOf(Node(profile, "", Box(0, 100, 600, 200))) +
            if (profile == signedInAs) button(words.ownProfile) else button("Follow")
        At.EDITOR -> listOfNotNull(
            Node("", "", picture).takeIf { pictureIsNamed },
            Node("", words.stickers, Box(1250, 380, 1380, 510), handle = words.stickers),
            button(words.share, 2740),
            sticker?.let { Node("", "Sticker. Touch and hold to reposition.", picture) },
            sticker?.let { Node(stickerSays, "", it) },
        )
        At.TRAY -> listOf(field("search", search.ifEmpty { "Search" }, focused = false)) +
            listOfNotNull(button(words.link).takeIf { linkInTray || search == "link" }, button("Location"))
        At.LINK_FORM -> listOfNotNull(
            // The tray under the form is still there.
            field("search", search.ifEmpty { "Search" }, focused = false).takeIf { search.isNotEmpty() },
            field("url", url.ifEmpty { "URL" }, focused = text == null),
            words.customText?.takeIf { text == null }?.let { button(it, 1100) },
            text?.let { field("text", it, focused = true) },
            button(words.done, 300),
        )
        At.HOME -> listOf(button("Your story", 300))
    }

    override fun tap(node: Node) {
        when (node.handle) {
            words.stickers -> at = At.TRAY
            words.link -> at = At.LINK_FORM
            words.customText -> text = ""
            words.done -> if (!refusesLink) {
                stickerSays = text?.takeIf { it.isNotEmpty() }?.uppercase()
                    ?: url.substringAfter("://").substringBefore('/').uppercase()
                sticker = Box(420, 1330, 1020, 1470)
                at = At.EDITOR
            }
            words.share -> {
                shared += 1
                if (closesAfterSharing) at = At.HOME
            }
        }
    }

    override fun type(node: Node, text: String) {
        when (node.handle) {
            "search" -> search = text
            "url" -> url = text
            "text" -> this.text = text
        }
    }

    override fun drag(fromX: Int, fromY: Int, toX: Int, toY: Int) {
        val held = sticker ?: return
        check(fromX in held.left..held.right && fromY in held.top..held.bottom) { "missed the sticker" }
        if (sticky) return
        val asked = toY - fromY
        val moved = if (asked > 0) maxOf(0, asked - touchSlop) else minOf(0, asked + touchSlop)
        sticker = held.copy(top = held.top + moved, bottom = held.bottom + moved)
    }
}
