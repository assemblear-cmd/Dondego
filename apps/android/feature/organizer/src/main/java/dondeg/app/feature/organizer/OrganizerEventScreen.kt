package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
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
import dondeg.app.core.designsystem.formatTimestamp
import dondeg.app.core.model.EventFinanceDetail
import dondeg.app.core.model.MODERATION_EVENT_STATUSES
import dondeg.app.core.model.OrganizerAttendee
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
    currentLanguage: String,
    onLanguageSelected: (String) -> Unit,
    darkTheme: Boolean,
    onThemeSelected: (Boolean) -> Unit,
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
            actions = {
                OrganizerSettingsMenu(
                    currentLanguage = currentLanguage,
                    onLanguageSelected = onLanguageSelected,
                    darkTheme = darkTheme,
                    onThemeSelected = onThemeSelected,
                    iconTint = MaterialTheme.colorScheme.onBackground,
                )
            },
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
    val titles = listOf(
        EventTab.Overview to stringResource(R.string.organizer_tab_overview),
        EventTab.Tickets to stringResource(R.string.organizer_tab_tickets),
        EventTab.Access to stringResource(R.string.organizer_tab_access),
        EventTab.Finance to stringResource(R.string.organizer_tab_finance),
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
                    selectedContentColor = MaterialTheme.colorScheme.onBackground,
                    unselectedContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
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
                onOpenFinance = { tab = EventTab.Finance },
            )
            EventTab.Tickets -> TicketsTab(detail = detail, state = state, viewModel = viewModel)
            EventTab.Access -> AccessTab(detail = detail, state = state, viewModel = viewModel)
            EventTab.Finance -> FinanceTab(state = state, viewModel = viewModel)
        }
    }

    if (state.attendanceScope != null) {
        AttendanceDialog(state = state, viewModel = viewModel)
    }
}

@Composable
private fun OverviewTab(
    detail: OrganizerEventDetail,
    state: EventUiState,
    viewModel: OrganizerEventViewModel,
    onEdit: () -> Unit,
    onGoToScanner: () -> Unit,
    onOpenFinance: () -> Unit,
) {
    var confirmDelete by remember { mutableStateOf(false) }
    val event = detail.event
    val inModeration = event.status in MODERATION_EVENT_STATUSES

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

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AttendanceCard(
                    label = stringResource(
                        if (event.isFree) {
                            R.string.organizer_stat_registrations
                        } else {
                            R.string.organizer_stat_tickets_sold
                        },
                    ),
                    value = detail.finance.soldTickets,
                    onClick = { viewModel.openAttendance(AttendanceScope.Registrations) },
                    modifier = Modifier.weight(1f),
                )
                AttendanceCard(
                    label = stringResource(R.string.organizer_stat_checked_in),
                    value = detail.finance.checkedInTickets,
                    onClick = { viewModel.openAttendance(AttendanceScope.CheckedIn) },
                    modifier = Modifier.weight(1f),
                )
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = onEdit,
                    modifier = Modifier.fillMaxWidth(),
                    enabled = event.editable,
                ) {
                    Text(stringResource(R.string.organizer_edit_event))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = onGoToScanner,
                        modifier = Modifier.weight(1f),
                        // Nothing can be checked in at a door that has not been
                        // verified yet, so moderation locks the scanner.
                        enabled = !inModeration,
                    ) {
                        Text(stringResource(R.string.organizer_scan))
                    }
                    OutlinedButton(onClick = onOpenFinance, modifier = Modifier.weight(1f)) {
                        Text(stringResource(R.string.organizer_finance))
                    }
                }
                if (inModeration) {
                    Text(
                        text = stringResource(R.string.organizer_locked_scanner),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (!event.editable) {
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
private fun AttendanceCard(
    label: String,
    value: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier.clickable(onClick = onClick),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(
                text = value.toString(),
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.ExtraBold,
            )
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun AttendanceDialog(state: EventUiState, viewModel: OrganizerEventViewModel) {
    val scope = state.attendanceScope ?: return
    val registrations = scope == AttendanceScope.Registrations
    AlertDialog(
        onDismissRequest = viewModel::closeAttendance,
        title = {
            Text(
                stringResource(
                    if (registrations) {
                        R.string.organizer_registrations_title
                    } else {
                        R.string.organizer_checked_in_title
                    },
                ),
            )
        },
        confirmButton = {
            TextButton(onClick = viewModel::closeAttendance) {
                Text(stringResource(R.string.organizer_close))
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = stringResource(R.string.organizer_attendee),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    if (registrations) {
                        Text(
                            text = stringResource(R.string.organizer_check_in_status),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
                when {
                    state.attendanceLoading && state.attendees.isEmpty() ->
                        CircularProgressIndicator(
                            modifier = Modifier.align(Alignment.CenterHorizontally),
                        )
                    state.attendanceError != null && state.attendees.isEmpty() -> {
                        Text(
                            text = state.attendanceError,
                            color = MaterialTheme.colorScheme.primary,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        TextButton(onClick = viewModel::retryAttendance) {
                            Text(stringResource(R.string.organizer_retry))
                        }
                    }
                    state.attendees.isEmpty() -> Text(
                        text = stringResource(R.string.organizer_attendance_empty),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    else -> LazyColumn(
                        modifier = Modifier.heightIn(max = 440.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        items(state.attendees, key = { it.id }) { attendee ->
                            AttendeeRow(attendee = attendee, showStatus = registrations)
                        }
                        if (state.attendees.size < state.attendanceTotal) {
                            item {
                                TextButton(
                                    onClick = viewModel::loadMoreAttendance,
                                    enabled = !state.attendanceLoading,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        if (state.attendanceLoading) {
                                            stringResource(R.string.organizer_loading)
                                        } else {
                                            stringResource(R.string.organizer_load_more)
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
    )
}

@Composable
private fun AttendeeRow(attendee: OrganizerAttendee, showStatus: Boolean) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = attendee.name,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = attendee.email,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (showStatus) {
            Icon(
                imageVector = if (attendee.checkedIn) Icons.Outlined.Check else Icons.Outlined.Close,
                contentDescription = stringResource(
                    if (attendee.checkedIn) {
                        R.string.organizer_checked_in_yes
                    } else {
                        R.string.organizer_checked_in_no
                    },
                ),
                tint = if (attendee.checkedIn) DondeGoSuccess else MaterialTheme.colorScheme.primary,
            )
        }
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
                            text = formatTimestamp(entry.createdAt).orEmpty(),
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

internal enum class AttendanceScope { Registrations, CheckedIn }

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
    val attendanceScope: AttendanceScope? = null,
    val attendanceLoading: Boolean = false,
    val attendees: List<OrganizerAttendee> = emptyList(),
    val attendanceTotal: Int = 0,
    val attendancePage: Int = 0,
    val attendanceError: String? = null,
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

    fun openAttendance(scope: AttendanceScope) {
        _state.update {
            it.copy(
                attendanceScope = scope,
                attendanceLoading = false,
                attendees = emptyList(),
                attendanceTotal = 0,
                attendancePage = 0,
                attendanceError = null,
            )
        }
        loadAttendance(page = 1)
    }

    fun closeAttendance() = _state.update {
        it.copy(
            attendanceScope = null,
            attendanceLoading = false,
            attendees = emptyList(),
            attendanceError = null,
        )
    }

    fun retryAttendance() = loadAttendance(page = 1)

    fun loadMoreAttendance() {
        val snapshot = _state.value
        if (!snapshot.attendanceLoading && snapshot.attendees.size < snapshot.attendanceTotal) {
            loadAttendance(page = snapshot.attendancePage + 1)
        }
    }

    private fun loadAttendance(page: Int) {
        val scope = _state.value.attendanceScope ?: return
        if (_state.value.attendanceLoading) return
        viewModelScope.launch {
            _state.update { it.copy(attendanceLoading = true, attendanceError = null) }
            when (
                val result = repository.attendees(
                    eventId = eventId,
                    checkedInOnly = scope == AttendanceScope.CheckedIn,
                    page = page,
                )
            ) {
                is ApiResult.Success -> _state.update { current ->
                    if (current.attendanceScope != scope) current
                    else current.copy(
                        attendanceLoading = false,
                        attendees = if (page == 1) {
                            result.value.attendees
                        } else {
                            current.attendees + result.value.attendees
                        },
                        attendanceTotal = result.value.total,
                        attendancePage = result.value.page,
                        attendanceError = null,
                    )
                }
                else -> _state.update {
                    it.copy(attendanceLoading = false, attendanceError = result.errorMessage())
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
