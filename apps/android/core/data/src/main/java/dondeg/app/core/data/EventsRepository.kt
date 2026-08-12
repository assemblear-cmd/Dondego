package dondeg.app.core.data

import dondeg.app.core.common.ApiResult
import dondeg.app.core.common.map
import dondeg.app.core.model.EventDetail
import dondeg.app.core.model.EventKind
import dondeg.app.core.model.EventPage
import dondeg.app.core.model.TicketClaim
import dondeg.app.core.model.OrganizerGeneratedTicket
import dondeg.app.core.network.CheckoutItem
import dondeg.app.core.network.CheckoutRequest
import dondeg.app.core.network.DondeGoApi
import dondeg.app.core.network.EventSummaryDto
import dondeg.app.core.network.OrganizerTicketEmailRequest
import dondeg.app.core.network.OrganizerTicketGenerateRequest
import dondeg.app.core.network.safeApiCall

class EventsRepository(
    private val api: DondeGoApi,
) {
    /**
     * Server-filtered event list. Category filtering happens on the backend
     * so results always agree with the count-driven category strip.
     */
    suspend fun events(
        category: String? = null,
        query: String? = null,
        page: Int = 1,
    ): ApiResult<EventPage> = safeApiCall {
        api.events(
            page = page,
            category = category,
            query = query?.trim()?.takeIf { it.isNotEmpty() },
        )
    }.map { response ->
        EventPage(
            items = response.items.map(EventSummaryDto::toModel),
            page = response.page,
            total = response.total,
            hasMore = response.hasMore,
        )
    }

    /**
     * Takes tickets for a DondeGO event without leaving the app. The backend
     * decides what the order is worth: a free one comes back already issued,
     * anything payable comes back as a Stripe session to open in a browser.
     * Quantities and prices are never trusted from here — the route recomputes
     * both from the ticket-type rows.
     */
    suspend fun claimTickets(
        eventId: String,
        buyerName: String,
        buyerEmail: String,
        ticketTypeId: String,
        quantity: Int = 1,
    ): ApiResult<TicketClaim> = safeApiCall {
        api.checkout(
            CheckoutRequest(
                // The wire id carries an "event_" prefix the checkout route
                // does not know; it keys off the raw Event row id.
                eventId = eventId.removePrefix("event_"),
                buyerName = buyerName,
                buyerEmail = buyerEmail,
                items = listOf(CheckoutItem(ticketTypeId = ticketTypeId, quantity = quantity)),
            ),
        )
    }.map { response ->
        TicketClaim(orderId = response.orderId, issued = response.free, paymentUrl = response.url)
    }

    suspend fun generateOrganizerTickets(
        eventId: String,
        ticketTypeId: String,
        guestNames: List<String>,
    ): ApiResult<List<OrganizerGeneratedTicket>> = safeApiCall {
        api.generateOrganizerTickets(
            id = eventId.removePrefix("event_"),
            body = OrganizerTicketGenerateRequest(
                ticketTypeId = ticketTypeId,
                guestNames = guestNames,
            ),
        )
    }.map { response ->
        response.tickets.map { ticket ->
            OrganizerGeneratedTicket(
                id = ticket.id,
                attendeeName = ticket.attendeeName,
                ticketTypeName = ticket.ticketTypeName,
                qrPayload = ticket.qrPayload,
            )
        }
    }

    suspend fun emailOrganizerTicket(
        eventId: String,
        ticketId: String,
        email: String,
    ): ApiResult<Unit> = safeApiCall {
        api.emailOrganizerTicket(
            id = eventId.removePrefix("event_"),
            ticketId = ticketId,
            body = OrganizerTicketEmailRequest(email.trim()),
        )
    }.map { Unit }

    suspend fun detail(kind: EventKind, id: String): ApiResult<EventDetail> = safeApiCall {
        when (kind) {
            EventKind.Native -> api.nativeEvent(id)
            else -> api.scrapedEvent(id)
        }
    }.map { it.event.toModel() }
}
