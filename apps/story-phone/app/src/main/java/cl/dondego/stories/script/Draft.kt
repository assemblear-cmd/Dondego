package cl.dondego.stories.script

/** A story to publish, as the site hands it over. */
data class Draft(
    val id: String,
    val title: String,
    val account: String,
    val rehearsal: Boolean,
    val imageUrl: String,
    val linkUrl: String,
    val linkText: String,
    /** Where the sticker goes, in pixels from the top of the 1080x1920 picture. */
    val linkTop: Int,
    val stickerHeight: Int,
    val ui: Ui,
)

/**
 * What Instagram's controls are called. It comes with every draft, so that a
 * renamed button is put right on the site and not on the phone.
 */
data class Ui(
    val sourceApplication: String,
    val stickerSearch: String,
    val ownProfile: List<String>,
    val stickers: List<String>,
    val linkSticker: List<String>,
    val stickerText: List<String>,
    val done: List<String>,
    val placedSticker: List<String>,
    val share: List<String>,
)
