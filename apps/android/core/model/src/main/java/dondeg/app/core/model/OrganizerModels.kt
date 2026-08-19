package dondeg.app.core.model

// Organizer console domain models. Every enum carries an `Unknown` arm so a
// backend that grows a new status does not crash a shipped build — same rule
// the scanner models follow.
//
// Money is always whole CLP as the ledger stores it; the device never computes
// a balance, it only renders what the server derived.

enum class OrganizerEventStatus {
    Draft,
    Submitted,
    InReview,
    Approved,
    Published,
    Rejected,
    Cancelled,
    Archived,
    Completed,
    Unknown,
}

/**
 * Sent to moderation and not yet through it. Approved sits here too: approval
 * alone does not publish an event, and until it is published there is no door
 * to check anybody in at.
 */
val MODERATION_EVENT_STATUSES = setOf(
    OrganizerEventStatus.Submitted,
    OrganizerEventStatus.InReview,
    OrganizerEventStatus.Approved,
)

fun organizerEventStatus(raw: String): OrganizerEventStatus = when (raw) {
    "DRAFT" -> OrganizerEventStatus.Draft
    "SUBMITTED" -> OrganizerEventStatus.Submitted
    "IN_REVIEW" -> OrganizerEventStatus.InReview
    "APPROVED" -> OrganizerEventStatus.Approved
    "PUBLISHED" -> OrganizerEventStatus.Published
    "REJECTED" -> OrganizerEventStatus.Rejected
    "CANCELLED" -> OrganizerEventStatus.Cancelled
    "ARCHIVED" -> OrganizerEventStatus.Archived
    "COMPLETED" -> OrganizerEventStatus.Completed
    else -> OrganizerEventStatus.Unknown
}

enum class TicketTypeStatus { Draft, Active, Paused, SoldOut, Archived, Unknown }

fun ticketTypeStatus(raw: String): TicketTypeStatus = when (raw) {
    "DRAFT" -> TicketTypeStatus.Draft
    "ACTIVE" -> TicketTypeStatus.Active
    "PAUSED" -> TicketTypeStatus.Paused
    "SOLD_OUT" -> TicketTypeStatus.SoldOut
    "ARCHIVED" -> TicketTypeStatus.Archived
    else -> TicketTypeStatus.Unknown
}

/** Wire value for [TicketTypeStatus]; Unknown is never sent back to the server. */
fun TicketTypeStatus.wire(): String = when (this) {
    TicketTypeStatus.Draft -> "DRAFT"
    TicketTypeStatus.Active -> "ACTIVE"
    TicketTypeStatus.Paused -> "PAUSED"
    TicketTypeStatus.SoldOut -> "SOLD_OUT"
    TicketTypeStatus.Archived -> "ARCHIVED"
    TicketTypeStatus.Unknown -> "ACTIVE"
}

enum class ScannerAccessStatus { Invited, Active, Revoked, Unknown }

fun scannerAccessStatus(raw: String): ScannerAccessStatus = when (raw) {
    "INVITED" -> ScannerAccessStatus.Invited
    "ACTIVE" -> ScannerAccessStatus.Active
    "REVOKED" -> ScannerAccessStatus.Revoked
    else -> ScannerAccessStatus.Unknown
}

enum class PayoutStatus {
    Pending,
    InReview,
    Approved,
    Processing,
    Paid,
    Rejected,
    Cancelled,
    Failed,
    Unknown,
}

fun payoutStatus(raw: String): PayoutStatus = when (raw) {
    "PENDING" -> PayoutStatus.Pending
    "IN_REVIEW" -> PayoutStatus.InReview
    "APPROVED" -> PayoutStatus.Approved
    "PROCESSING" -> PayoutStatus.Processing
    "PAID" -> PayoutStatus.Paid
    "REJECTED" -> PayoutStatus.Rejected
    "CANCELLED" -> PayoutStatus.Cancelled
    "FAILED" -> PayoutStatus.Failed
    else -> PayoutStatus.Unknown
}

enum class PromotionOrderStatus {
    Requested,
    PendingPayment,
    Paid,
    PendingReview,
    Approved,
    Rejected,
    Fulfilled,
    Cancelled,
    Unknown,
}

fun promotionOrderStatus(raw: String): PromotionOrderStatus = when (raw) {
    "REQUESTED" -> PromotionOrderStatus.Requested
    "PENDING_PAYMENT" -> PromotionOrderStatus.PendingPayment
    "PAID" -> PromotionOrderStatus.Paid
    "PENDING_REVIEW" -> PromotionOrderStatus.PendingReview
    "APPROVED" -> PromotionOrderStatus.Approved
    "REJECTED" -> PromotionOrderStatus.Rejected
    "FULFILLED" -> PromotionOrderStatus.Fulfilled
    "CANCELLED" -> PromotionOrderStatus.Cancelled
    else -> PromotionOrderStatus.Unknown
}

data class OrganizerBalances(
    val grossClp: Long = 0,
    val commissionClp: Long = 0,
    val netClp: Long = 0,
    val pendingClp: Long = 0,
    val availableClp: Long = 0,
    val paidOutClp: Long = 0,
)

data class EventFinance(
    val soldTickets: Int = 0,
    val checkedInTickets: Int = 0,
    val grossClp: Long = 0,
    val commissionClp: Long = 0,
    val netClp: Long = 0,
    val paidOutClp: Long = 0,
    val availableClp: Long = 0,
    val isCompleted: Boolean = false,
)

data class OrganizerEvent(
    val id: String,
    val title: String,
    val status: OrganizerEventStatus,
    val startsAt: String?,
    val endsAt: String?,
    val isFree: Boolean,
    val coverImage: String?,
    val editable: Boolean,
    val ticketTypeCount: Int = 0,
    val soldTickets: Int = 0,
)

data class OrganizerTicketType(
    val id: String,
    val name: String,
    val description: String,
    val priceClp: Long,
    val currency: String,
    val quantity: Int,
    val sold: Int,
    val perOrderLimit: Int?,
    val salesStartAt: String?,
    val salesEndAt: String?,
    val status: TicketTypeStatus,
)

data class ScannerGrant(
    val id: String,
    val email: String,
    val status: ScannerAccessStatus,
    val createdAt: String,
)

data class PayoutRequest(
    val id: String,
    val eventId: String,
    val eventTitle: String,
    val amountClp: Long,
    val status: PayoutStatus,
    val notes: String?,
    val adminNotes: String?,
    val createdAt: String,
    val paidAt: String?,
    val cancellable: Boolean,
)

data class PromotionOrderSummary(
    val id: String,
    val eventTitle: String,
    val itemCount: Int,
    val totalClp: Long,
    val status: PromotionOrderStatus,
    val createdAt: String,
)

data class OrganizerSummary(
    val balances: OrganizerBalances,
    val soldTickets: Int,
    val checkedInTickets: Int,
    val events: List<OrganizerEvent>,
    val payouts: List<PayoutRequest>,
    val promotionOrders: List<PromotionOrderSummary>,
)

/** Editable event fields, exactly the set the web organizer form exposes. */
data class OrganizerEventDetail(
    val event: OrganizerEvent,
    val shortDescription: String,
    val description: String,
    val category: String,
    val venue: String,
    val address: String,
    val city: String,
    val rules: String,
    val contactName: String,
    val contactEmail: String,
    val contactPhone: String,
    val moderationNotes: String?,
    val completedAt: String?,
    val submittable: Boolean,
    val deletable: Boolean,
    val archived: Boolean,
    val finance: EventFinance,
    val ticketTypes: List<OrganizerTicketType>,
    val scannerAccess: List<ScannerGrant>,
)

data class OrganizerAttendee(
    val id: String,
    val name: String,
    val email: String,
    val checkedIn: Boolean,
    val checkedInAt: String?,
)

data class OrganizerAttendancePage(
    val page: Int,
    val pageSize: Int,
    val total: Int,
    val attendees: List<OrganizerAttendee>,
)

data class LedgerEntry(
    val id: String,
    val type: String,
    val amountClp: Long,
    val description: String?,
    val createdAt: String,
)

data class EventFinanceDetail(
    val eventId: String,
    val eventTitle: String,
    val eventStatus: OrganizerEventStatus,
    val finance: EventFinance,
    val ledger: List<LedgerEntry>,
    val payouts: List<PayoutRequest>,
)

data class CompletedEventRef(val id: String, val title: String)

data class OrganizerPayouts(
    val balances: OrganizerBalances,
    val payouts: List<PayoutRequest>,
    val completedEvents: List<CompletedEventRef>,
)

/**
 * Event create/edit payload. `startsAt` / `endsAt` are naive
 * `yyyy-MM-ddTHH:mm` strings in **UTC wall-clock**, which is the exact shape
 * the web organizer form round-trips (see src/lib/organizer/defaults.ts) — the
 * two clients must agree, or the same event would land on a different instant
 * depending on where it was created.
 */
data class OrganizerEventInput(
    val title: String,
    val shortDescription: String = "",
    val description: String = "",
    val category: String = "otros",
    val address: String = "",
    val city: String = "",
    val startsAt: String = "",
    val endsAt: String = "",
    val isFree: Boolean = true,
    val coverImage: String = "",
    val rules: String = "",
    val contactName: String = "",
    val contactEmail: String = "",
    val contactPhone: String = "",
)

data class TicketTypeInput(
    val name: String,
    val description: String = "",
    val priceClp: Long = 0,
    val currency: String = "CLP",
    val quantity: Int = 100,
    val status: TicketTypeStatus = TicketTypeStatus.Active,
)
