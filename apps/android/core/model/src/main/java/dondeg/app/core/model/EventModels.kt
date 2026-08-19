package dondeg.app.core.model

enum class EventKind {
    Scraped,
    Native,
    Unknown,
}

data class CategoryCount(
    val slug: String,
    val count: Int,
)

data class EventPage(
    val items: List<EventSummary>,
    val page: Int,
    val total: Int,
    val hasMore: Boolean,
)

data class EventSummary(
    val id: String,
    val kind: EventKind,
    val title: String,
    val startsAt: String?,
    val venueName: String?,
    val imageUrl: String?,
    val categories: List<String>,
    val sourceUrl: String?,
    val minPriceMinor: Long?,
    val priceText: String?,
    val isFree: Boolean,
    val currency: String,
    /**
     * Set only for the signed-in user's own events ("My events"); null on
     * everything the public feed returns.
     */
    val ownerStatus: OrganizerEventStatus? = null,
    /**
     * False for an own event that moderation has not published: it has no
     * public page, so its row opens the organizer screen instead.
     */
    val publiclyVisible: Boolean = true,
)

data class HomeFeed(
    val categories: List<CategoryCount>,
    val hero: List<EventSummary>,
    val upcoming: List<EventSummary>,
    val total: Int,
    val hasMore: Boolean,
)
