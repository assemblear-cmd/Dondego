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
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import dondeg.app.core.designsystem.formatEventDateTime
import dondeg.app.core.model.OrganizerEvent
import dondeg.app.core.model.OrganizerSummary
import dondeg.app.core.model.PayoutRequest
import dondeg.app.core.model.PromotionOrderSummary
import dondeg.app.core.model.SessionUser
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Organizer dashboard — the app's version of the web organizer landing page.
 *
 * Access matches the web exactly: any signed-in account may organize events,
 * and per-event ownership is enforced server-side on every call. There is no
 * separate organizer role to check for, so this screen only gates on sign-in.
 *
 * Every number on screen is derived from the ledger by the backend. The device
 * never adds up money.
 */
@Composable
fun OrganizerScreen(
    repository: OrganizerRepository,
    session: SessionUser?,
    onSignIn: () -> Unit,
    onOpenWeb: () -> Unit,
    onGoToScanner: () -> Unit,
    onOpenEvents: () -> Unit,
    onOpenEvent: (String) -> Unit,
    onCreateEvent: () -> Unit,
    onOpenPayouts: () -> Unit,
) {
    if (session == null) {
        OrganizerSignedOut(onSignIn = onSignIn)
        return
    }

    val viewModel = viewModel(key = "organizer-${session.id}") {
        OrganizerDashboardViewModel(repository)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()

    // This is a money screen: re-read it every time it comes forward rather
    // than showing a balance that was true several screens ago.
    LaunchedEffect(Unit) { viewModel.load() }

    when {
        state.loading && state.summary == null -> OrganizerLoading()
        state.error != null && state.summary == null ->
            OrganizerError(message = state.error!!, onRetry = viewModel::load)
        else -> state.summary?.let { summary ->
            DashboardContent(
                summary = summary,
                onOpenWeb = onOpenWeb,
                onGoToScanner = onGoToScanner,
                onOpenEvents = onOpenEvents,
                onOpenEvent = onOpenEvent,
                onCreateEvent = onCreateEvent,
                onOpenPayouts = onOpenPayouts,
            )
        }
    }
}

@Composable
private fun DashboardContent(
    summary: OrganizerSummary,
    onOpenWeb: () -> Unit,
    onGoToScanner: () -> Unit,
    onOpenEvents: () -> Unit,
    onOpenEvent: (String) -> Unit,
    onCreateEvent: () -> Unit,
    onOpenPayouts: () -> Unit,
) {
    val stats = listOf(
        stringResource(R.string.organizer_stat_tickets_sold) to summary.soldTickets.toString(),
        stringResource(R.string.organizer_stat_checked_in) to summary.checkedInTickets.toString(),
        stringResource(R.string.organizer_stat_gross) to clp(summary.balances.grossClp),
        stringResource(R.string.organizer_stat_commission) to clp(summary.balances.commissionClp),
        stringResource(R.string.organizer_stat_net) to clp(summary.balances.netClp),
        stringResource(R.string.organizer_stat_pending) to clp(summary.balances.pendingClp),
        stringResource(R.string.organizer_stat_available) to clp(summary.balances.availableClp),
        stringResource(R.string.organizer_stat_paid_out) to clp(summary.balances.paidOutClp),
    )

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Text(
                text = stringResource(R.string.organizer_dashboard_title),
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.ExtraBold,
            )
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onCreateEvent, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.organizer_create_event))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = onGoToScanner, modifier = Modifier.weight(1f)) {
                        Text(stringResource(R.string.organizer_scan))
                    }
                    OutlinedButton(onClick = onOpenPayouts, modifier = Modifier.weight(1f)) {
                        Text(stringResource(R.string.organizer_payouts))
                    }
                }
            }
        }
        item { StatGrid(stats = stats) }

        item {
            SectionHeader(
                title = stringResource(R.string.organizer_your_events),
                action = {
                    TextButton(onClick = onOpenEvents) {
                        Text(stringResource(R.string.organizer_all_events))
                    }
                },
            )
        }
        if (summary.events.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_no_events)) }
        } else {
            items(summary.events, key = { it.id }) { event ->
                EventRow(event = event, onClick = { onOpenEvent(event.id) })
            }
        }

        item { SectionHeader(title = stringResource(R.string.organizer_payout_requests)) }
        if (summary.payouts.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_no_payouts)) }
        } else {
            items(summary.payouts, key = { it.id }) { payout -> PayoutRow(payout = payout) }
        }

        item { SectionHeader(title = stringResource(R.string.organizer_promotion_orders)) }
        if (summary.promotionOrders.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_no_promotions)) }
        } else {
            items(summary.promotionOrders, key = { it.id }) { order -> PromotionRow(order = order) }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = stringResource(R.string.organizer_promotion_web_note),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedButton(onClick = onOpenWeb, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.organizer_open_web))
                }
            }
        }
    }
}

@Composable
internal fun EventRow(event: OrganizerEvent, onClick: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PosterThumb(coverImage = event.coverImage, title = event.title)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = event.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = formatEventDateTime(event.startsAt)
                        ?: stringResource(R.string.organizer_tba),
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
}

@Composable
private fun PayoutRow(payout: PayoutRequest) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = payout.eventTitle,
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = clp(payout.amountClp),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            StatusChip(
                label = payoutStatusLabel(payout.status),
                tone = payoutTone(payout.status),
            )
        }
    }
}

@Composable
private fun PromotionRow(order: PromotionOrderSummary) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                text = order.eventTitle,
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = stringResource(
                    R.string.organizer_promotion_items,
                    order.itemCount,
                    clp(order.totalClp),
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

// --- State and ViewModel ----------------------------------------------------

internal data class DashboardUiState(
    val loading: Boolean = true,
    val summary: OrganizerSummary? = null,
    val error: String? = null,
)

internal class OrganizerDashboardViewModel(
    private val repository: OrganizerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(DashboardUiState())
    val state: StateFlow<DashboardUiState> = _state

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            when (val result = repository.summary()) {
                is ApiResult.Success -> _state.update {
                    it.copy(loading = false, summary = result.value, error = null)
                }
                else -> _state.update {
                    it.copy(loading = false, error = result.errorMessage())
                }
            }
        }
    }
}
