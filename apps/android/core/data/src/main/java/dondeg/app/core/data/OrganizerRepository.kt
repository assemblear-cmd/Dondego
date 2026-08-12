package dondeg.app.core.data

import dondeg.app.core.common.ApiResult
import dondeg.app.core.common.map
import dondeg.app.core.model.CompletedEventRef
import dondeg.app.core.model.EventFinance
import dondeg.app.core.model.EventFinanceDetail
import dondeg.app.core.model.LedgerEntry
import dondeg.app.core.model.OrganizerBalances
import dondeg.app.core.model.OrganizerAttendancePage
import dondeg.app.core.model.OrganizerAttendee
import dondeg.app.core.model.OrganizerEvent
import dondeg.app.core.model.OrganizerEventDetail
import dondeg.app.core.model.OrganizerEventInput
import dondeg.app.core.model.OrganizerPayouts
import dondeg.app.core.model.OrganizerSummary
import dondeg.app.core.model.OrganizerTicketType
import dondeg.app.core.model.PayoutRequest
import dondeg.app.core.model.PromotionOrderSummary
import dondeg.app.core.model.ScannerGrant
import dondeg.app.core.model.TicketTypeInput
import dondeg.app.core.model.organizerEventStatus
import dondeg.app.core.model.payoutStatus
import dondeg.app.core.model.promotionOrderStatus
import dondeg.app.core.model.scannerAccessStatus
import dondeg.app.core.model.ticketTypeStatus
import dondeg.app.core.model.wire
import dondeg.app.core.network.CompletedEventDto
import dondeg.app.core.network.DondeGoApi
import dondeg.app.core.network.EventFinanceDto
import dondeg.app.core.network.LedgerEntryDto
import dondeg.app.core.network.OrganizerBalancesDto
import dondeg.app.core.network.OrganizerAttendeeDto
import dondeg.app.core.network.OrganizerEventDto
import dondeg.app.core.network.OrganizerEventRequest
import dondeg.app.core.network.OrganizerEventTicketRequest
import dondeg.app.core.network.OrganizerTicketTypeDto
import dondeg.app.core.network.PayoutCreateRequest
import dondeg.app.core.network.PayoutRequestDto
import dondeg.app.core.network.PromotionOrderDto
import dondeg.app.core.network.ScannerGrantDto
import dondeg.app.core.network.ScannerGrantRequest
import dondeg.app.core.network.TicketTypeRequest
import dondeg.app.core.network.safeApiCall

/**
 * Organizer console data access.
 *
 * Reads come from the `api/v1/organizer` endpoints; writes go to the same
 * `api/organizer` routes the web console posts to, so validation, the
 * moderation state machine and every ledger write have one implementation
 * shared by both clients. The device decides nothing: event ownership, payout
 * eligibility and publishing are all re-checked server-side on each call.
 */
class OrganizerRepository(
    private val api: DondeGoApi,
) {
    suspend fun summary(): ApiResult<OrganizerSummary> =
        safeApiCall { api.organizerSummary() }.map { response ->
            OrganizerSummary(
                balances = response.balances.toModel(),
                soldTickets = response.soldTickets,
                checkedInTickets = response.checkedInTickets,
                events = response.events.map(OrganizerEventDto::toModel),
                payouts = response.payouts.map(PayoutRequestDto::toModel),
                promotionOrders = response.promotionOrders.map(PromotionOrderDto::toModel),
            )
        }

    suspend fun events(): ApiResult<List<OrganizerEvent>> =
        safeApiCall { api.organizerEvents() }
            .map { response -> response.events.map(OrganizerEventDto::toModel) }

    suspend fun event(id: String): ApiResult<OrganizerEventDetail> =
        safeApiCall { api.organizerEvent(id) }.map { response ->
            OrganizerEventDetail(
                event = response.event.toModel(),
                shortDescription = response.event.shortDescription,
                description = response.event.description,
                category = response.event.category,
                venue = response.event.venue,
                address = response.event.address,
                city = response.event.city,
                rules = response.event.rules,
                contactName = response.event.contactName,
                contactEmail = response.event.contactEmail,
                contactPhone = response.event.contactPhone,
                moderationNotes = response.event.moderationNotes,
                completedAt = response.event.completedAt,
                submittable = response.event.submittable,
                deletable = response.event.deletable,
                archived = response.event.archived,
                finance = response.finance.toModel(),
                ticketTypes = response.ticketTypes.map(OrganizerTicketTypeDto::toModel),
                scannerAccess = response.scannerAccess.map(ScannerGrantDto::toModel),
            )
        }

    suspend fun finance(eventId: String): ApiResult<EventFinanceDetail> =
        safeApiCall { api.organizerEventFinance(eventId) }.map { response ->
            EventFinanceDetail(
                eventId = response.eventId,
                eventTitle = response.eventTitle,
                eventStatus = organizerEventStatus(response.eventStatus),
                finance = response.finance.toModel(),
                ledger = response.ledger.map(LedgerEntryDto::toModel),
                payouts = response.payouts.map(PayoutRequestDto::toModel),
            )
        }

    suspend fun attendees(
        eventId: String,
        checkedInOnly: Boolean,
        page: Int = 1,
    ): ApiResult<OrganizerAttendancePage> =
        safeApiCall {
            api.organizerEventAttendees(
                id = eventId,
                scope = if (checkedInOnly) "checked-in" else "registrations",
                page = page,
            )
        }.map { response ->
            OrganizerAttendancePage(
                page = response.page,
                pageSize = response.pageSize,
                total = response.total,
                attendees = response.attendees.map(OrganizerAttendeeDto::toModel),
            )
        }

    suspend fun payouts(): ApiResult<OrganizerPayouts> =
        safeApiCall { api.organizerPayouts() }.map { response ->
            OrganizerPayouts(
                balances = response.balances.toModel(),
                payouts = response.payouts.map(PayoutRequestDto::toModel),
                completedEvents = response.completedEvents.map(CompletedEventDto::toModel),
            )
        }

    // --- Mutations ---------------------------------------------------------

    /**
     * Creates a draft. [publish] additionally hands it to moderation in the
     * same request, which is what the web "Publish" button does — a failure
     * then leaves no half-published event behind.
     */
    suspend fun createEvent(
        input: OrganizerEventInput,
        ticket: TicketTypeInput? = null,
        publish: Boolean = false,
    ): ApiResult<String> =
        safeApiCall {
            api.createOrganizerEvent(
                input.toRequest(
                    ticket = ticket?.let {
                        OrganizerEventTicketRequest(
                            name = it.name,
                            price = it.priceClp,
                            quantity = it.quantity,
                            currency = it.currency,
                        )
                    },
                    publish = publish,
                ),
            )
        }.map { it.event.id }

    suspend fun updateEvent(id: String, input: OrganizerEventInput): ApiResult<String> =
        safeApiCall { api.updateOrganizerEvent(id, input.toRequest()) }.map { it.event.id }

    suspend fun deleteEvent(id: String): ApiResult<Unit> =
        safeApiCall { api.deleteOrganizerEvent(id) }.map { }

    suspend fun submitEvent(id: String): ApiResult<Unit> =
        safeApiCall { api.submitOrganizerEvent(id) }.map { }

    suspend fun createTicketType(eventId: String, input: TicketTypeInput): ApiResult<String> =
        safeApiCall { api.createTicketType(eventId, input.toRequest()) }.map { it.ticketType.id }

    suspend fun updateTicketType(ticketTypeId: String, input: TicketTypeInput): ApiResult<String> =
        safeApiCall { api.updateTicketType(ticketTypeId, input.toRequest()) }
            .map { it.ticketType.id }

    suspend fun grantScannerAccess(eventId: String, email: String): ApiResult<String> =
        safeApiCall { api.grantScannerAccess(eventId, ScannerGrantRequest(email.trim())) }
            .map { it.grant.id }

    suspend fun revokeScannerAccess(grantId: String): ApiResult<Unit> =
        safeApiCall { api.revokeScannerAccess(grantId) }.map { }

    /** [amountClp] null → the backend pays out the full available balance. */
    suspend fun requestPayout(eventId: String, amountClp: Long? = null): ApiResult<String> =
        safeApiCall {
            api.requestPayout(PayoutCreateRequest(eventId = eventId, amountClp = amountClp))
        }.map { it.payout.id }

    suspend fun cancelPayout(payoutId: String): ApiResult<Unit> =
        safeApiCall { api.cancelPayout(payoutId) }.map { }
}

// --- Wire → model -----------------------------------------------------------

private fun OrganizerBalancesDto.toModel() = OrganizerBalances(
    grossClp = grossClp,
    commissionClp = commissionClp,
    netClp = netClp,
    pendingClp = pendingClp,
    availableClp = availableClp,
    paidOutClp = paidOutClp,
)

private fun EventFinanceDto.toModel() = EventFinance(
    soldTickets = soldTickets,
    checkedInTickets = checkedInTickets,
    grossClp = grossClp,
    commissionClp = commissionClp,
    netClp = netClp,
    paidOutClp = paidOutClp,
    availableClp = availableClp,
    isCompleted = isCompleted,
)

private fun OrganizerEventDto.toModel() = OrganizerEvent(
    id = id,
    title = title,
    status = organizerEventStatus(status),
    startsAt = startsAt,
    endsAt = endsAt,
    isFree = isFree,
    coverImage = coverImage,
    editable = editable,
    ticketTypeCount = ticketTypeCount,
    soldTickets = soldTickets,
)

private fun OrganizerTicketTypeDto.toModel() = OrganizerTicketType(
    id = id,
    name = name,
    description = description,
    priceClp = priceClp,
    currency = currency,
    quantity = quantity,
    sold = sold,
    perOrderLimit = perOrderLimit,
    salesStartAt = salesStartAt,
    salesEndAt = salesEndAt,
    status = ticketTypeStatus(status),
)

private fun OrganizerAttendeeDto.toModel() = OrganizerAttendee(
    id = id,
    name = name,
    email = email,
    checkedIn = checkedIn,
    checkedInAt = checkedInAt,
)

private fun ScannerGrantDto.toModel() = ScannerGrant(
    id = id,
    email = email,
    status = scannerAccessStatus(status),
    createdAt = createdAt,
)

private fun PayoutRequestDto.toModel() = PayoutRequest(
    id = id,
    eventId = eventId,
    eventTitle = eventTitle,
    amountClp = amountClp,
    status = payoutStatus(status),
    notes = notes,
    adminNotes = adminNotes,
    createdAt = createdAt,
    paidAt = paidAt,
    cancellable = cancellable,
)

private fun PromotionOrderDto.toModel() = PromotionOrderSummary(
    id = id,
    eventTitle = eventTitle,
    itemCount = itemCount,
    totalClp = totalClp,
    status = promotionOrderStatus(status),
    createdAt = createdAt,
)

private fun LedgerEntryDto.toModel() = LedgerEntry(
    id = id,
    type = type,
    amountClp = amountClp,
    description = description,
    createdAt = createdAt,
)

private fun CompletedEventDto.toModel() = CompletedEventRef(id = id, title = title)

// --- Model → wire -----------------------------------------------------------

private fun OrganizerEventInput.toRequest(
    ticket: OrganizerEventTicketRequest? = null,
    publish: Boolean? = null,
) = OrganizerEventRequest(
    title = title.trim(),
    shortDescription = shortDescription.trim(),
    description = description.trim(),
    category = category,
    address = address.trim(),
    city = city.trim(),
    startsAt = startsAt,
    endsAt = endsAt,
    eventType = if (isFree) "free" else "paid",
    coverImage = coverImage.trim(),
    rules = rules.trim(),
    contactName = contactName.trim(),
    contactEmail = contactEmail.trim(),
    contactPhone = contactPhone.trim(),
    ticket = ticket,
    publish = publish,
)

private fun TicketTypeInput.toRequest() = TicketTypeRequest(
    name = name.trim(),
    description = description.trim(),
    price = priceClp,
    currency = currency,
    quantity = quantity,
    status = status.wire(),
)
