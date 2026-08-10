package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import dondeg.app.core.common.ApiResult
import dondeg.app.core.data.OrganizerRepository
import dondeg.app.core.designsystem.DondeGoSuccess
import dondeg.app.core.designsystem.formatEventDateTime
import dondeg.app.core.model.EventFinanceDetail
import dondeg.app.core.model.OrganizerEventDetail
import dondeg.app.core.model.OrganizerEventStatus
import dondeg.app.core.model.OrganizerTicketType
import dondeg.app.core.model.ScannerAccessStatus
import dondeg.app.core.model.ScannerGrant
import dondeg.app.core.model.TicketTypeInput
import dondeg.app.core.model.TicketTypeStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * One event, with the four areas the web splits across sub-pages: overview and
 * moderation, ticket types, scanner access, and finance.
 *
 * Nothing here decides what the organizer is allowed to do — `submittable`,
 * `deletable` and `editable` all come from the server, which re-checks each of
 * them when the corresponding request arrives.
 */
@Composable
fun OrganizerEventScreen(
    repository: OrganizerRepository,
    eventId: String,
    onBack: () -> Unit,
    onEdit: (String) -> Unit,
    onGoToScanner: () -> Unit,
    onDeleted: () -> Unit,
) {
    val viewModel = viewModel(key = "organizer-event-$eventId") {
        OrganizerEventViewModel(repository, eventId)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { viewModel.load() }
    LaunchedEffect(state.deleted) { if (state.deleted) onDeleted() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        OrganizerTopBar(
            title = state.detail?.event?.title.orEmpty(),
            onBack = onBack,
        )
        when {
            state.loading && state.detail == null -> OrganizerLoading()
            state.error != null && state.detail == null ->
                OrganizerError(message = state.error!!, onRetry = viewModel::load)
            else -> state.detail?.let { detail ->
                EventTabs(
                    detail = detail,
                    state = state,
                    viewModel = viewModel,
                    onEdit = { onEdit(eventId) },
                    onGoToScanner = onGoToScanner,
                )
            }
        }
    }
}

private enum class EventTab { Overview, Tickets, Access, Finance }

@Composable
private fun EventTabs(
    detail: OrganizerEventDetail,
    state: EventUiState,
    viewModel: OrganizerEventViewModel,
    onEdit: () -> Unit,
    onGoToScanner: () -> Unit,
) {
    var tab by remember { mutableStateOf(EventTab.Overview) }
    // A free event earns nothing, owes no commission and can never request a
    // payout, so the money side of the console does not exist for it: no
    // Finance tab, and no amounts anywhere in the tabs that remain.
    val isFree = detail.event.isFree
    val titles = listOfNotNull(
        EventTab.Overview to stringResource(R.string.organizer_tab_overview),
        EventTab.Tickets to stringResource(R.string.organizer_tab_tickets),
        EventTab.Access to stringResource(R.string.organizer_tab_access),
        if (isFree) null else (EventTab.Finance to stringResource(R.string.organizer_tab_finance)),
    )

    // The finance tab is a separate query; fetch it the first time it opens
    // rather than on every event view.
    LaunchedEffect(tab) { if (tab == EventTab.Finance) viewModel.loadFinance() }

    Column(modifier = Modifier.fillMaxSize()) {
        PrimaryScrollableTabRow(
            selectedTabIndex = titles.indexOfFirst { it.first == tab },
            containerColor = MaterialTheme.colorScheme.background,
            edgePadding = 12.dp,
        ) {
            titles.forEach { (value, label) ->
                Tab(
                    selected = tab == value,
                    onClick = { tab = value },
                    text = { Text(label) },
                )
            }
        }
        when (tab) {
            EventTab.Overview -> OverviewTab(
                detail = detail,
                state = state,
                viewModel = viewModel,
                onEdit = onEdit,
                onGoToScanner = onGoToScanner,
            )
            EventTab.Tickets -> TicketsTab(detail = detail, state = state, viewModel = viewModel)
            EventTab.Access -> AccessTab(detail = detail, state = state, viewModel = viewModel)
            EventTab.Finance -> FinanceTab(state = state, viewModel = viewModel)
        }
    }
}

@Composable
private fun OverviewTab(
    detail: OrganizerEventDetail,
    state: EventUiState,
    viewModel: OrganizerEventViewModel,
    onEdit: () -> Unit,
    onGoToScanner: () -> Unit,
) {
    var confirmDelete by remember { mutableStateOf(false) }
    val event = detail.event

    // Attendance for every event; revenue and net only where money can exist.
    val stats = listOfNotNull(
        stringResource(R.string.organizer_stat_ticket_types) to detail.ticketTypes.size.toString(),
        stringResource(
            if (event.isFree) {
                R.string.organizer_stat_registrations
            } else {
                R.string.organizer_stat_tickets_sold
            },
        ) to detail.finance.soldTickets.toString(),
        stringResource(R.string.organizer_stat_checked_in) to
            detail.finance.checkedInTickets.toString(),
        if (event.isFree) {
            null
        } else {
            stringResource(R.string.organizer_stat_revenue) to clp(detail.finance.grossClp)
        },
        if (event.isFree) {
            null
        } else {
            stringResource(R.string.organizer_stat_organizer_net) to clp(detail.finance.netClp)
        },
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                PosterThumb(coverImage = event.coverImage, title = event.title)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = formatEventDateTime(event.startsAt)
                            ?: stringResource(R.string.organizer_tba),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    Text(
                        text = stringResource(
                            if (event.isFree) {
                                R.string.organizer_event_free
                            } else {
                                R.string.organizer_event_paid
                            },
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                StatusChip(
                    label = organizerStatusLabel(event.status),
                    tone = statusTone(event.status),
                )
            }
        }

        val moderationNotes = detail.moderationNotes
        if (event.status == OrganizerEventStatus.Rejected && !moderationNotes.isNullOrBlank()) {
            item {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.surface,
                    ),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = stringResource(R.string.organizer_rejected_title),
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = moderationNotes,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        Text(
                            text = stringResource(R.string.organizer_rejected_body),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        if (detail.archived) {
            item {
                EmptyCard(
                    stringResource(
                        if (event.isFree) {
                            R.string.organizer_archived_body_free
                        } else {
                            R.string.organizer_archived_body
                        },
                    ),
                )
            }
        }

        item { StatGrid(stats = stats) }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onGoToScanner, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.organizer_scan))
                }
                if (event.editable) {
                    Button(onClick = onEdit, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.organizer_edit_event))
                    }
                } else {
                    Text(
                        text = stringResource(R.string.organizer_locked_editing),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (detail.submittable) {
                    Button(
                        onClick = viewModel::submit,
                        modifier = Modifier.fillMaxWidth(),
                        enabled = !state.busy,
                    ) {
                        Text(stringResource(R.string.organizer_submit_review))
                    }
                }
            }
        }

        state.actionError?.let { error ->
            item {
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        if (state.submitted) {
            item {
                Text(
                    text = stringResource(R.string.organizer_submitted),
                    style = MaterialTheme.typography.bodySmall,
                    color = DondeGoSuccess,
                )
            }
        }

        item { SectionHeader(title = stringResource(R.string.organizer_delete_event)) }
        item {
            if (detail.deletable) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = stringResource(R.string.organizer_delete_event_body),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedButton(
                        onClick = { confirmDelete = true },
                        modifier = Modifier.fillMaxWidth(),
                        enabled = !state.busy,
                    ) {
                        Text(stringResource(R.string.organizer_delete))
                    }
                }
            } else {
                EmptyCard(stringResource(R.string.organizer_delete_blocked))
            }
        }
    }

    if (confirmDelete) {
        ConfirmDialog(
            title = stringResource(R.string.organizer_delete_confirm, event.title),
            body = stringResource(R.string.organizer_delete_event_body),
            confirmLabel = stringResource(R.string.organizer_delete),
            onConfirm = {
                confirmDelete = false
                viewModel.delete()
            },
            onDismiss = { confirmDelete = false },
        )
    }
}

@Composable
private fun TicketsTab(
    detail: OrganizerEventDetail,
    state: EventUiState,
    viewModel: OrganizerEventViewModel,
) {
    var editing by remember { mutableStateOf<OrganizerTicketType?>(null) }
    var adding by remember { mutableStateOf(false) }
    val editable = detail.event.editable

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (detail.event.isFree) {
            item {
                Text(
                    text = stringResource(R.string.organizer_free_event_note),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        if (!editable) {
            item {
                Text(
                    text = stringResource(R.string.organizer_tickets_locked),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        state.actionError?.let { error ->
            item {
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        if (detail.ticketTypes.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_no_ticket_types)) }
        } else {
            items(detail.ticketTypes, key = { it.id }) { type ->
                TicketTypeRow(
                    type = type,
                    isFreeEvent = detail.event.isFree,
                    onClick = { if (editable) editing = type },
                )
            }
        }
        if (editable) {
            item {
                Button(onClick = { adding = true }, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.organizer_add_ticket_type))
                }
            }
        }
    }

    val target = editing
    if (adding || target != null) {
        TicketTypeDialog(
            initial = target,
            isFreeEvent = detail.event.isFree,
            busy = state.busy,
            onDismiss = {
                adding = false
                editing = null
            },
            onSave = { input ->
                if (target == null) viewModel.addTicketType(input)
                else viewModel.editTicketType(target.id, input)
                adding = false
                editing = null
            },
        )
    }
}

@Composable
private fun TicketTypeRow(
    type: OrganizerTicketType,
    isFreeEvent: Boolean,
    onClick: () -> Unit,
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = type.name,
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = stringResource(
                        R.string.organizer_ticket_sold_of,
                        type.sold,
                        type.quantity,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Text(
                // A free event never prints an amount, not even "$0".
                text = if (isFreeEvent) {
                    stringResource(R.string.organizer_ticket_free)
                } else {
                    clp(type.priceClp)
                },
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

@Composable
private fun TicketTypeDialog(
    initial: OrganizerTicketType?,
    isFreeEvent: Boolean,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSave: (TicketTypeInput) -> Unit,
) {
    var name by remember { mutableStateOf(initial?.name.orEmpty()) }
    var description by remember { mutableStateOf(initial?.description.orEmpty()) }
    var price by remember { mutableStateOf((initial?.priceClp ?: 0L).toString()) }
    var quantity by remember { mutableStateOf((initial?.quantity ?: 100).toString()) }
    var status by remember { mutableStateOf(initial?.status ?: TicketTypeStatus.Active) }

    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(
                enabled = !busy && name.isNotBlank(),
                onClick = {
                    onSave(
                        TicketTypeInput(
                            name = name,
                            description = description,
                            // A free event only accepts 0; the backend rejects
                            // anything else, so never offer a price field.
                            priceClp = if (isFreeEvent) 0L else price.toLongOrNull() ?: 0L,
                            quantity = quantity.toIntOrNull() ?: 1,
                            status = status,
                        ),
                    )
                },
            ) { Text(stringResource(R.string.organizer_save)) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.organizer_cancel)) }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text(stringResource(R.string.organizer_ticket_name)) },
                    singleLine = true,
                    shape = RoundedCornerShape(8.dp),
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text(stringResource(R.string.organizer_ticket_description)) },
                    shape = RoundedCornerShape(8.dp),
                )
                if (!isFreeEvent) {
                    OutlinedTextField(
                        value = price,
                        onValueChange = { price = it.filter(Char::isDigit) },
                        label = { Text(stringResource(R.string.organizer_ticket_price)) },
                        singleLine = true,
                        shape = RoundedCornerShape(8.dp),
                    )
                }
                OutlinedTextField(
                    value = quantity,
                    onValueChange = { quantity = it.filter(Char::isDigit) },
                    label = { Text(stringResource(R.string.organizer_ticket_quantity)) },
                    singleLine = true,
                    shape = RoundedCornerShape(8.dp),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        TicketTypeStatus.Active,
                        TicketTypeStatus.Paused,
                        TicketTypeStatus.Draft,
                    ).forEach { option ->
                        FilterChip(
                            selected = status == option,
                            onClick = { status = option },
                            label = { Text(option.name) },
                        )
                    }
                }
            }
        },
    )
}

@Composable
private fun AccessTab(
    detail: OrganizerEventDetail,
    state: EventUiState,
    viewModel: OrganizerEventViewModel,
) {
    var email by remember { mutableStateOf("") }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Text(
                text = stringResource(R.string.organizer_access_body),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        item {
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text(stringResource(R.string.organizer_access_email)) },
                singleLine = true,
                shape = RoundedCornerShape(8.dp),
            )
        }
        item {
            Button(
                onClick = {
                    viewModel.grantAccess(email)
                    email = ""
                },
                modifier = Modifier.fillMaxWidth(),
                enabled = !state.busy && email.isNotBlank(),
            ) {
                Text(stringResource(R.string.organizer_access_grant))
            }
        }
        state.actionError?.let { error ->
            item {
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        if (detail.scannerAccess.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_access_none)) }
        } else {
            items(detail.scannerAccess, key = { it.id }) { grant ->
                GrantRow(
                    grant = grant,
                    busy = state.busy,
                    onRevoke = { viewModel.revokeAccess(grant.id) },
                )
            }
        }
    }
}

@Composable
private fun GrantRow(grant: ScannerGrant, busy: Boolean, onRevoke: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = grant.email,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Text(
                    text = accessStatusLabel(grant.status),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (grant.status != ScannerAccessStatus.Revoked) {
                TextButton(onClick = onRevoke, enabled = !busy) {
                    Text(stringResource(R.string.organizer_access_revoke))
                }
            }
        }
    }
}

@Composable
private fun FinanceTab(state: EventUiState, viewModel: OrganizerEventViewModel) {
    val finance = state.finance
    val financeError = state.financeError
    when {
        state.financeLoading && finance == null -> OrganizerLoading()
        financeError != null && finance == null ->
            OrganizerError(message = financeError, onRetry = viewModel::loadFinance)
        finance != null -> FinanceContent(finance = finance, state = state, viewModel = viewModel)
    }
}

@Composable
private fun FinanceContent(
    finance: EventFinanceDetail,
    state: EventUiState,
    viewModel: OrganizerEventViewModel,
) {
    val stats = listOf(
        stringResource(R.string.organizer_stat_tickets_sold) to
            finance.finance.soldTickets.toString(),
        stringResource(R.string.organizer_stat_checked_in) to
            finance.finance.checkedInTickets.toString(),
        stringResource(R.string.organizer_stat_gross) to clp(finance.finance.grossClp),
        stringResource(R.string.organizer_stat_commission) to clp(finance.finance.commissionClp),
        stringResource(R.string.organizer_stat_net) to clp(finance.finance.netClp),
        stringResource(R.string.organizer_stat_paid_out) to clp(finance.finance.paidOutClp),
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { StatGrid(stats = stats) }

        item {
            if (!finance.finance.isCompleted) {
                EmptyCard(stringResource(R.string.organizer_payout_locked))
            } else if (finance.finance.availableClp > 0) {
                Button(
                    onClick = viewModel::requestPayout,
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !state.busy,
                ) {
                    Text(
                        stringResource(
                            R.string.organizer_payout_request_amount,
                            clp(finance.finance.availableClp),
                        ),
                    )
                }
            } else {
                EmptyCard(stringResource(R.string.organizer_payout_none_available))
            }
        }
        state.actionError?.let { error ->
            item {
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }

        if (finance.payouts.isNotEmpty()) {
            item { SectionHeader(title = stringResource(R.string.organizer_payout_requests)) }
            items(finance.payouts, key = { it.id }) { payout ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "${clp(payout.amountClp)} · " +
                            formatEventDateTime(payout.createdAt).orEmpty(),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                    StatusChip(
                        label = payoutStatusLabel(payout.status),
                        tone = payoutTone(payout.status),
                    )
                }
            }
        }

        item { SectionHeader(title = stringResource(R.string.organizer_ledger)) }
        if (finance.ledger.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_ledger_empty)) }
        } else {
            items(finance.ledger, key = { it.id }) { entry ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = entry.type.replace('_', ' '),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onBackground,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = formatEventDateTime(entry.createdAt).orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Text(
                        text = (if (entry.amountClp >= 0) "+" else "") + clp(entry.amountClp),
                        style = MaterialTheme.typography.bodySmall,
                        color = if (entry.amountClp >= 0) {
                            DondeGoSuccess
                        } else {
                            MaterialTheme.colorScheme.primary
                        },
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

// --- State and ViewModel ----------------------------------------------------

internal data class EventUiState(
    val loading: Boolean = true,
    val detail: OrganizerEventDetail? = null,
    val error: String? = null,
    val busy: Boolean = false,
    val actionError: String? = null,
    val submitted: Boolean = false,
    val deleted: Boolean = false,
    val financeLoading: Boolean = false,
    val finance: EventFinanceDetail? = null,
    val financeError: String? = null,
)

internal class OrganizerEventViewModel(
    private val repository: OrganizerRepository,
    private val eventId: String,
) : ViewModel() {
    private val _state = MutableStateFlow(EventUiState())
    val state: StateFlow<EventUiState> = _state

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            when (val result = repository.event(eventId)) {
                is ApiResult.Success -> _state.update {
                    it.copy(loading = false, detail = result.value, error = null)
                }
                else -> _state.update { it.copy(loading = false, error = result.errorMessage()) }
            }
        }
    }

    fun loadFinance() {
        viewModelScope.launch {
            _state.update { it.copy(financeLoading = true, financeError = null) }
            when (val result = repository.finance(eventId)) {
                is ApiResult.Success -> _state.update {
                    it.copy(financeLoading = false, finance = result.value, financeError = null)
                }
                else -> _state.update {
                    it.copy(financeLoading = false, financeError = result.errorMessage())
                }
            }
        }
    }

    fun submit() = runAction(markSubmitted = true) { repository.submitEvent(eventId) }

    fun delete() {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, actionError = null) }
            when (val result = repository.deleteEvent(eventId)) {
                is ApiResult.Success -> _state.update { it.copy(busy = false, deleted = true) }
                else -> _state.update { it.copy(busy = false, actionError = result.errorMessage()) }
            }
        }
    }

    fun addTicketType(input: TicketTypeInput) =
        runAction { repository.createTicketType(eventId, input) }

    fun editTicketType(ticketTypeId: String, input: TicketTypeInput) =
        runAction { repository.updateTicketType(ticketTypeId, input) }

    fun grantAccess(email: String) = runAction { repository.grantScannerAccess(eventId, email) }

    fun revokeAccess(grantId: String) = runAction { repository.revokeScannerAccess(grantId) }

    /** Full available balance, matching the web's one-click payout button. */
    fun requestPayout() = runAction(reloadFinance = true) { repository.requestPayout(eventId) }

    /**
     * Every mutation re-reads the event afterwards instead of patching state
     * locally: one write can change status, editability and the ledger at once,
     * and the server is the only thing that knows the new truth.
     */
    private fun <T> runAction(
        markSubmitted: Boolean = false,
        reloadFinance: Boolean = false,
        block: suspend () -> ApiResult<T>,
    ) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, actionError = null, submitted = false) }
            when (val result = block()) {
                is ApiResult.Success -> {
                    _state.update { it.copy(busy = false, submitted = markSubmitted) }
                    load()
                    if (reloadFinance) loadFinance()
                }
                else -> _state.update { it.copy(busy = false, actionError = result.errorMessage()) }
            }
        }
    }
}
