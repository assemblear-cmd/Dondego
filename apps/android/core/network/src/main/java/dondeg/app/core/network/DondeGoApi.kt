package dondeg.app.core.network

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

interface DondeGoApi {
    // --- Discovery (public) ---

    @GET("api/v1/feed")
    suspend fun feed(): FeedResponse

    @GET("api/v1/events")
    suspend fun events(
        @Query("page") page: Int = 1,
        @Query("pageSize") pageSize: Int = 20,
        @Query("category") category: String? = null,
        @Query("query") query: String? = null,
        @Query("kind") kind: String? = null,
        @Query("date") date: String? = null,
        @Query("weekend") weekend: Boolean? = null,
    ): PagedResponse<EventSummaryDto>

    @GET("api/v1/events/native/{id}")
    suspend fun nativeEvent(@Path("id") id: String): EventDetailResponse

    @GET("api/v1/events/scraped/{id}")
    suspend fun scrapedEvent(@Path("id") id: String): EventDetailResponse

    // --- Auth (mobile: token in body, sent back as Bearer) ---

    @POST("api/v1/auth/login")
    suspend fun login(@Body body: LoginRequest): AuthResponse

    @POST("api/v1/auth/register")
    suspend fun register(@Body body: RegisterRequest): AuthResponse

    @POST("api/v1/auth/google")
    suspend fun googleAuth(@Body body: GoogleAuthRequest): AuthResponse

    @GET("api/auth/me")
    suspend fun me(): MeResponse

    // --- Registration onboarding & per-account feed preferences ---

    @GET("api/v1/onboarding/options")
    suspend fun onboardingOptions(): OnboardingOptionsResponse

    @GET("api/v1/me/preferences")
    suspend fun myPreferences(): PreferencesDto

    @PUT("api/v1/me/preferences")
    suspend fun updatePreferences(@Body body: PreferencesRequest): PreferencesDto

    // --- Ticket checkout ---
    //
    // Deliberately the *web* checkout route: it reads the Bearer token through
    // getCurrentUser(), and it is where the free-ticket allowance, the
    // inventory reservation and the ledger writes already live. A free order
    // comes back issued (`free: true`); a paid one comes back with a Stripe
    // session URL, which still has to open in a browser.

    @POST("api/checkout")
    suspend fun checkout(@Body body: CheckoutRequest): CheckoutResponse

    @POST("api/organizer/events/{id}/tickets")
    suspend fun generateOrganizerTickets(
        @Path("id") id: String,
        @Body body: OrganizerTicketGenerateRequest,
    ): OrganizerGeneratedTicketsResponse

    @POST("api/organizer/events/{id}/tickets/{ticketId}/email")
    suspend fun emailOrganizerTicket(
        @Path("id") id: String,
        @Path("ticketId") ticketId: String,
        @Body body: OrganizerTicketEmailRequest,
    ): OkResponse

    // --- Account tickets (Bearer required) ---

    // --- Events tab: organized events + liked feed items (Bearer required) ---

    @GET("api/v1/me/events")
    suspend fun myEvents(): EventListResponse

    @GET("api/v1/me/likes")
    suspend fun myLikes(): LikesResponse

    @POST("api/v1/me/likes")
    suspend fun like(@Body body: LikeRequest): LikeResponse

    @HTTP(method = "DELETE", path = "api/v1/me/likes", hasBody = true)
    suspend fun unlike(@Body body: LikeRequest): LikeResponse

    @GET("api/v1/me/tickets")
    suspend fun myTickets(
        @Query("scope") scope: String = "all",
        @Query("page") page: Int = 1,
        @Query("pageSize") pageSize: Int = 50,
    ): PagedResponse<TicketDto>

    @GET("api/v1/me/tickets/{id}")
    suspend fun ticket(@Path("id") id: String): TicketDetailResponse

    // --- Scanner (Bearer required; access enforced server-side) ---

    // `eventId` narrows the response to that one event (published or not), so
    // a scanner opened from an event's console never has to pick a door again.
    @GET("api/v1/scanner/events")
    suspend fun scannerEvents(
        @Query("eventId") eventId: String? = null,
    ): ScannerEventsResponse

    @POST("api/scan")
    suspend fun scan(@Body body: ScanRequest): ScanOutcomeDto

    // --- Organizer console: reads (Bearer required) ---
    //
    // The web console renders these numbers from Prisma inside Server
    // Components, so /api/v1/organizer/* exists to hand mobile the same data.

    @GET("api/v1/organizer/summary")
    suspend fun organizerSummary(): OrganizerSummaryResponse

    @GET("api/v1/organizer/events")
    suspend fun organizerEvents(): OrganizerEventsResponse

    @GET("api/v1/organizer/events/{id}")
    suspend fun organizerEvent(@Path("id") id: String): OrganizerEventDetailResponse

    @GET("api/v1/organizer/events/{id}/attendees")
    suspend fun organizerEventAttendees(
        @Path("id") id: String,
        @Query("scope") scope: String,
        @Query("page") page: Int = 1,
    ): OrganizerAttendeesResponse

    @GET("api/v1/organizer/events/{id}/finance")
    suspend fun organizerEventFinance(@Path("id") id: String): OrganizerFinanceResponse

    @GET("api/v1/organizer/payouts")
    suspend fun organizerPayouts(): OrganizerPayoutsResponse

    // --- Organizer console: mutations ---
    //
    // These deliberately target the *web* console routes rather than a /v1
    // copy: they already accept `Authorization: Bearer` through
    // getCurrentUser(), so validation, the moderation state machine and every
    // ledger write keep exactly one implementation for both clients.

    @POST("api/organizer/events")
    suspend fun createOrganizerEvent(
        @Body body: OrganizerEventRequest,
    ): OrganizerEventMutationResponse

    @PATCH("api/organizer/events/{id}")
    suspend fun updateOrganizerEvent(
        @Path("id") id: String,
        @Body body: OrganizerEventRequest,
    ): OrganizerEventMutationResponse

    @DELETE("api/organizer/events/{id}")
    suspend fun deleteOrganizerEvent(@Path("id") id: String): OkResponse

    @POST("api/organizer/events/{id}/submit")
    suspend fun submitOrganizerEvent(@Path("id") id: String): OkResponse

    @POST("api/organizer/events/{id}/ticket-types")
    suspend fun createTicketType(
        @Path("id") id: String,
        @Body body: TicketTypeRequest,
    ): TicketTypeMutationResponse

    @PATCH("api/organizer/ticket-types/{id}")
    suspend fun updateTicketType(
        @Path("id") id: String,
        @Body body: TicketTypeRequest,
    ): TicketTypeMutationResponse

    @POST("api/organizer/events/{id}/access")
    suspend fun grantScannerAccess(
        @Path("id") id: String,
        @Body body: ScannerGrantRequest,
    ): ScannerGrantMutationResponse

    @DELETE("api/organizer/access/{id}")
    suspend fun revokeScannerAccess(@Path("id") id: String): OkResponse

    @POST("api/organizer/payouts")
    suspend fun requestPayout(@Body body: PayoutCreateRequest): PayoutMutationResponse

    @DELETE("api/organizer/payouts/{id}")
    suspend fun cancelPayout(@Path("id") id: String): OkResponse
}

// --- Shared envelopes ---

@Serializable
data class PagedResponse<T>(
    val items: List<T> = emptyList(),
    val page: Int = 1,
    val pageSize: Int = 20,
    val total: Int = 0,
    val hasMore: Boolean = false,
)

// --- Discovery DTOs ---

@Serializable
data class FeedResponse(
    val categories: List<CategoryDto> = emptyList(),
    val hero: List<EventSummaryDto> = emptyList(),
    val upcoming: PagedResponse<EventSummaryDto> = PagedResponse(),
)

@Serializable
data class CategoryDto(
    val slug: String,
    val count: Int,
)

@Serializable
data class EventSummaryDto(
    val id: String,
    val kind: String,
    val title: String,
    val startsAt: String? = null,
    val venueName: String? = null,
    val imageUrl: String? = null,
    val categories: List<String> = emptyList(),
    val sourceUrl: String? = null,
    val priceText: String? = null,
    val isFree: Boolean = false,
    @SerialName("priceMinor")
    val scrapedPriceMinor: Long? = null,
    val minPriceMinor: Long? = null,
    val currency: String = "CLP",
    /**
     * Owner-only, and only on /api/v1/me/events: the event's moderation
     * status. Public listings omit it, which is what `null` means here.
     */
    val status: String? = null,
    val isPublished: Boolean = false,
)

@Serializable
data class EventDetailResponse(val event: EventDetailDto)

@Serializable
data class EventDetailDto(
    val id: String,
    val kind: String,
    val title: String,
    val shortDescription: String? = null,
    val description: String? = null,
    val category: String? = null,
    val categories: List<String> = emptyList(),
    val startsAt: String? = null,
    val endsAt: String? = null,
    val venueName: String? = null,
    val address: String? = null,
    val city: String? = null,
    val imageUrl: String? = null,
    val isFree: Boolean = false,
    val priceText: String? = null,
    val priceMinor: Long? = null,
    val currency: String = "CLP",
    val sourceUrl: String? = null,
    val organizer: OrganizerDto? = null,
    val theater: TheaterDto? = null,
    val ticketTypes: List<TicketTypeDto> = emptyList(),
)

@Serializable
data class OrganizerDto(val id: String, val name: String)

@Serializable
data class TheaterDto(
    val name: String,
    val slug: String? = null,
    val website: String? = null,
)

@Serializable
data class TicketTypeDto(
    val id: String,
    val name: String,
    val description: String? = null,
    val priceMinor: Long = 0,
    val currency: String = "CLP",
    val status: String = "ACTIVE",
    val remaining: Int = 0,
    val perOrderLimit: Int? = null,
    val salesStartAt: String? = null,
    val salesEndAt: String? = null,
    val onSaleNow: Boolean = false,
)

// --- Auth DTOs ---

@Serializable
data class LoginRequest(val email: String, val password: String)

@Serializable
data class RegisterRequest(
    val name: String,
    val email: String,
    val password: String,
    val role: String = "visitor",
)

@Serializable
data class GoogleAuthRequest(val idToken: String)

// --- Onboarding / preferences DTOs ---

@Serializable
data class OnboardingOptionsResponse(
    val categories: List<CategoryDto> = emptyList(),
    val venues: List<VenueOptionDto> = emptyList(),
)

@Serializable
data class VenueOptionDto(
    val slug: String,
    val name: String,
    val city: String = "Santiago",
    val categories: List<String> = emptyList(),
    val upcomingCount: Int = 0,
)

@Serializable
data class PreferencesDto(
    val preferredCategories: List<String> = emptyList(),
    val preferredVenues: List<String> = emptyList(),
)

// No property defaults: both lists always serialize, PUT replaces the account
// preferences atomically.
@Serializable
data class PreferencesRequest(
    val preferredCategories: List<String>,
    val preferredVenues: List<String>,
)

@Serializable
data class UserDto(
    val id: String,
    val email: String,
    val name: String,
    val role: String = "visitor",
)

@Serializable
data class AuthResponse(val token: String, val user: UserDto)

@Serializable
data class MeResponse(val user: UserDto? = null)

// --- Events tab / likes DTOs ---

@Serializable
data class EventListResponse(val items: List<EventSummaryDto> = emptyList())

@Serializable
data class LikesResponse(
    val items: List<EventSummaryDto> = emptyList(),
    val keys: List<String> = emptyList(),
)

@Serializable
data class LikeRequest(val id: String)

@Serializable
data class LikeResponse(val ok: Boolean = true, val liked: Boolean = false)

// --- Checkout DTOs ---

@Serializable
data class CheckoutItem(
    val ticketTypeId: String,
    val quantity: Int,
    /**
     * Free orders issue one ticket per attendee, so anything past a single
     * seat names each person. Ignored by the backend for paid orders.
     */
    val attendeeNames: List<String>? = null,
)

@Serializable
data class CheckoutRequest(
    val eventId: String,
    val buyerName: String,
    val buyerEmail: String,
    val items: List<CheckoutItem>,
)

/**
 * `free = true` means the tickets already exist and are readable under
 * "My tickets"; otherwise `url` is a Stripe Checkout session to open.
 */
@Serializable
data class CheckoutResponse(
    val orderId: String,
    val free: Boolean = false,
    val url: String? = null,
)

@Serializable
data class OrganizerTicketGenerateRequest(
    val ticketTypeId: String,
    val guestNames: List<String>,
)

@Serializable
data class OrganizerTicketEmailRequest(val email: String)

@Serializable
data class OrganizerGeneratedTicketDto(
    val id: String,
    val attendeeName: String,
    val ticketTypeName: String,
    val qrPayload: String,
)

@Serializable
data class OrganizerGeneratedTicketsResponse(
    val tickets: List<OrganizerGeneratedTicketDto> = emptyList(),
)

// --- Ticket DTOs ---

@Serializable
data class TicketEventDto(
    val id: String,
    val title: String,
    val startsAt: String? = null,
    val venue: String? = null,
    val address: String? = null,
    val city: String? = null,
    val imageUrl: String? = null,
)

@Serializable
data class TicketDto(
    val id: String,
    val status: String,
    val checkedInAt: String? = null,
    val ticketTypeName: String = "",
    val event: TicketEventDto,
)

// --- Scanner DTOs ---

@Serializable
data class ScannerEventsResponse(val events: List<ScannerEventDto> = emptyList())

@Serializable
data class ScannerEventDto(
    val id: String,
    val title: String,
    val startsAt: String? = null,
    val isFree: Boolean = false,
    val coverImage: String? = null,
    val scannerEnabled: Boolean = true,
)

@Serializable
data class ScanRequest(val eventId: String, val value: String)

@Serializable
data class ScanOutcomeDto(
    val result: String,
    val message: String,
    val ticket: ScanTicketDto? = null,
)

@Serializable
data class ScanTicketDto(
    val id: String,
    val attendeeName: String? = null,
    val ticketTypeName: String = "",
    val eventTitle: String = "",
    val checkedInAt: String? = null,
)

@Serializable
data class TicketDetailResponse(val ticket: TicketDetailDto)

@Serializable
data class TicketDetailDto(
    val id: String,
    val status: String,
    val checkedInAt: String? = null,
    val attendeeName: String? = null,
    val ticketTypeName: String = "",
    val qrPayload: String? = null,
    val event: TicketEventDto,
)

// --- Organizer DTOs ---------------------------------------------------------
//
// Amounts are whole CLP as the ledger stores them. Timestamps arrive as ISO-8601
// instants; the *form* fields (startsAt/endsAt, sales windows) are instead the
// naive `yyyy-MM-ddTHH:mm` strings the web organizer form round-trips, so an
// event edited in the app lands on the same instant as one edited in a browser.

@Serializable
data class OrganizerBalancesDto(
    val grossClp: Long = 0,
    val commissionClp: Long = 0,
    val netClp: Long = 0,
    val pendingClp: Long = 0,
    val availableClp: Long = 0,
    val paidOutClp: Long = 0,
)

@Serializable
data class EventFinanceDto(
    val soldTickets: Int = 0,
    val checkedInTickets: Int = 0,
    val grossClp: Long = 0,
    val commissionClp: Long = 0,
    val netClp: Long = 0,
    val paidOutClp: Long = 0,
    val availableClp: Long = 0,
    val isCompleted: Boolean = false,
)

@Serializable
data class OrganizerEventDto(
    val id: String,
    val title: String,
    val status: String = "DRAFT",
    val startsAt: String? = null,
    val endsAt: String? = null,
    val isFree: Boolean = false,
    val coverImage: String? = null,
    val editable: Boolean = false,
    val ticketTypeCount: Int = 0,
    val soldTickets: Int = 0,
    // Detail-only extras; absent from the list endpoint.
    val shortDescription: String = "",
    val description: String = "",
    val category: String = "otros",
    val venue: String = "",
    val address: String = "",
    val city: String = "",
    val rules: String = "",
    val contactName: String = "",
    val contactEmail: String = "",
    val contactPhone: String = "",
    val moderationNotes: String? = null,
    val completedAt: String? = null,
    val isPublished: Boolean = false,
    val submittable: Boolean = false,
    val deletable: Boolean = false,
    val archived: Boolean = false,
)

@Serializable
data class OrganizerTicketTypeDto(
    val id: String,
    val name: String = "",
    val description: String = "",
    val priceClp: Long = 0,
    val currency: String = "CLP",
    val quantity: Int = 0,
    val sold: Int = 0,
    val perOrderLimit: Int? = null,
    val salesStartAt: String? = null,
    val salesEndAt: String? = null,
    val status: String = "ACTIVE",
)

@Serializable
data class ScannerGrantDto(
    val id: String,
    val email: String = "",
    val status: String = "INVITED",
    val createdAt: String = "",
)

@Serializable
data class PayoutRequestDto(
    val id: String,
    val eventId: String = "",
    val eventTitle: String = "",
    val amountClp: Long = 0,
    val status: String = "PENDING",
    val notes: String? = null,
    val adminNotes: String? = null,
    val createdAt: String = "",
    val paidAt: String? = null,
    val cancellable: Boolean = false,
)

@Serializable
data class PromotionOrderDto(
    val id: String,
    val eventTitle: String = "",
    val itemCount: Int = 0,
    val totalClp: Long = 0,
    val status: String = "PENDING_PAYMENT",
    val createdAt: String = "",
)

@Serializable
data class LedgerEntryDto(
    val id: String,
    val type: String = "ADJUSTMENT",
    val amountClp: Long = 0,
    val description: String? = null,
    val createdAt: String = "",
)

@Serializable
data class CompletedEventDto(val id: String, val title: String = "")

@Serializable
data class OrganizerSummaryResponse(
    val balances: OrganizerBalancesDto = OrganizerBalancesDto(),
    val soldTickets: Int = 0,
    val checkedInTickets: Int = 0,
    val events: List<OrganizerEventDto> = emptyList(),
    val payouts: List<PayoutRequestDto> = emptyList(),
    val promotionOrders: List<PromotionOrderDto> = emptyList(),
)

@Serializable
data class OrganizerEventsResponse(val events: List<OrganizerEventDto> = emptyList())

@Serializable
data class OrganizerEventDetailResponse(
    val event: OrganizerEventDto,
    val finance: EventFinanceDto = EventFinanceDto(),
    val ticketTypes: List<OrganizerTicketTypeDto> = emptyList(),
    val scannerAccess: List<ScannerGrantDto> = emptyList(),
)

@Serializable
data class OrganizerAttendeeDto(
    val id: String,
    val name: String = "",
    val email: String = "",
    val checkedIn: Boolean = false,
    val checkedInAt: String? = null,
)

@Serializable
data class OrganizerAttendeesResponse(
    val page: Int = 1,
    val pageSize: Int = 100,
    val total: Int = 0,
    val attendees: List<OrganizerAttendeeDto> = emptyList(),
)

@Serializable
data class OrganizerFinanceResponse(
    val eventId: String,
    val eventTitle: String = "",
    val eventStatus: String = "DRAFT",
    val finance: EventFinanceDto = EventFinanceDto(),
    val ledger: List<LedgerEntryDto> = emptyList(),
    val payouts: List<PayoutRequestDto> = emptyList(),
)

@Serializable
data class OrganizerPayoutsResponse(
    val balances: OrganizerBalancesDto = OrganizerBalancesDto(),
    val payouts: List<PayoutRequestDto> = emptyList(),
    val completedEvents: List<CompletedEventDto> = emptyList(),
)

// --- Organizer mutation payloads --------------------------------------------
//
// No property defaults on request bodies: kotlinx.serialization omits values
// equal to a default, and the backend's zod schemas treat "absent" as "leave
// unchanged". Optional text is sent as "" (which the schemas accept and which
// clears the field); nulls are dropped by `explicitNulls = false`, so a null
// simply means "don't touch this one".

@Serializable
data class OrganizerEventTicketRequest(
    val name: String,
    val price: Long,
    val quantity: Int,
    val currency: String,
)

@Serializable
data class OrganizerEventRequest(
    val title: String,
    val shortDescription: String,
    val description: String,
    val category: String,
    val address: String,
    val city: String,
    val startsAt: String,
    val endsAt: String,
    /** "free" or "paid" — the backend derives `isFree` from this. */
    val eventType: String,
    val coverImage: String,
    val rules: String,
    val contactName: String,
    val contactEmail: String,
    val contactPhone: String,
    /** Create-only: a first ticket type declared straight from the form. */
    val ticket: OrganizerEventTicketRequest? = null,
    /** Create-only: write the draft and hand it to moderation in one request. */
    val publish: Boolean? = null,
)

@Serializable
data class OrganizerEventMutationResponse(val event: OrganizerEventRefDto)

@Serializable
data class OrganizerEventRefDto(val id: String, val status: String = "DRAFT")

@Serializable
data class TicketTypeRequest(
    val name: String,
    val description: String,
    val price: Long,
    val currency: String,
    val quantity: Int,
    val status: String,
    val perOrderLimit: Int? = null,
    val salesStartAt: String? = null,
    val salesEndAt: String? = null,
)

@Serializable
data class TicketTypeMutationResponse(val ticketType: TicketTypeRefDto)

@Serializable
data class TicketTypeRefDto(val id: String, val status: String = "ACTIVE")

@Serializable
data class ScannerGrantRequest(val email: String)

@Serializable
data class ScannerGrantMutationResponse(val grant: ScannerGrantRefDto)

@Serializable
data class ScannerGrantRefDto(val id: String, val status: String = "INVITED")

@Serializable
data class PayoutCreateRequest(
    val eventId: String,
    /** Omitted → the backend pays out the whole available balance. */
    val amountClp: Long? = null,
    val notes: String? = null,
)

@Serializable
data class PayoutMutationResponse(val payout: PayoutRefDto)

@Serializable
data class PayoutRefDto(val id: String, val status: String = "PENDING")

/** `{ "ok": true }` — the shape every organizer delete/submit route returns. */
@Serializable
data class OkResponse(val ok: Boolean = true)
