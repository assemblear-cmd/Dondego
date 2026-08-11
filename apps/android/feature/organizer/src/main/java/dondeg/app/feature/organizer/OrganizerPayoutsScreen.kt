package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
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
import dondeg.app.core.model.OrganizerPayouts
import dondeg.app.core.model.PayoutRequest
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Account-wide Finance. Requests are created from an event's finance tab; this
 * screen contains every amount and can cancel one DondeGO has not approved yet —
 * cancelling releases the ledger hold back into the available balance, which
 * the backend does inside a transaction.
 */
@Composable
fun OrganizerPayoutsScreen(
    repository: OrganizerRepository,
    onBack: () -> Unit,
    onOpenEvent: (String) -> Unit,
) {
    val viewModel = viewModel { OrganizerPayoutsViewModel(repository) }
    val state by viewModel.state.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { viewModel.load() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        OrganizerTopBar(
            title = stringResource(R.string.organizer_payouts_title),
            onBack = onBack,
        )
        when {
            state.loading && state.data == null -> OrganizerLoading()
            state.error != null && state.data == null ->
                OrganizerError(message = state.error!!, onRetry = viewModel::load)
            else -> state.data?.let { data ->
                PayoutsContent(
                    data = data,
                    actionError = state.actionError,
                    busyId = state.busyPayoutId,
                    onCancel = viewModel::cancel,
                    onOpenEvent = onOpenEvent,
                )
            }
        }
    }
}

@Composable
private fun PayoutsContent(
    data: OrganizerPayouts,
    actionError: String?,
    busyId: String?,
    onCancel: (String) -> Unit,
    onOpenEvent: (String) -> Unit,
) {
    val stats = listOf(
        stringResource(R.string.organizer_stat_gross) to clp(data.balances.grossClp),
        stringResource(R.string.organizer_stat_commission) to clp(data.balances.commissionClp),
        stringResource(R.string.organizer_stat_net) to clp(data.balances.netClp),
        stringResource(R.string.organizer_balance_pending) to clp(data.balances.pendingClp),
        stringResource(R.string.organizer_balance_available) to clp(data.balances.availableClp),
        stringResource(R.string.organizer_balance_paid_out) to clp(data.balances.paidOutClp),
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { StatGrid(stats = stats) }
        item {
            Text(
                text = stringResource(R.string.organizer_payouts_body),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (actionError != null) {
            item {
                Text(
                    text = actionError,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        if (data.completedEvents.isNotEmpty()) {
            item { SectionHeader(title = stringResource(R.string.organizer_status_archived)) }
            items(data.completedEvents, key = { it.id }) { event ->
                TextButton(onClick = { onOpenEvent(event.id) }) { Text(event.title) }
            }
        }

        item { SectionHeader(title = stringResource(R.string.organizer_payout_requests)) }
        if (data.payouts.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_no_payouts)) }
        } else {
            items(data.payouts, key = { it.id }) { payout ->
                PayoutCard(
                    payout = payout,
                    busy = busyId == payout.id,
                    onCancel = { onCancel(payout.id) },
                )
            }
        }
    }
}

@Composable
private fun PayoutCard(payout: PayoutRequest, busy: Boolean, onCancel: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${clp(payout.amountClp)} · ${payout.eventTitle}",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = stringResource(
                            R.string.organizer_payout_requested_at,
                            formatEventDateTime(payout.createdAt).orEmpty(),
                        ),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    payout.paidAt?.let { paidAt ->
                        Text(
                            text = stringResource(
                                R.string.organizer_payout_paid_at,
                                formatEventDateTime(paidAt).orEmpty(),
                            ),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    payout.adminNotes?.takeIf { it.isNotBlank() }?.let { note ->
                        Text(
                            text = stringResource(R.string.organizer_payout_admin_note, note),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                StatusChip(
                    label = payoutStatusLabel(payout.status),
                    tone = payoutTone(payout.status),
                )
            }
            if (payout.cancellable) {
                TextButton(onClick = onCancel, enabled = !busy) {
                    Text(stringResource(R.string.organizer_payout_cancel))
                }
            }
        }
    }
}

internal data class PayoutsUiState(
    val loading: Boolean = true,
    val data: OrganizerPayouts? = null,
    val error: String? = null,
    val actionError: String? = null,
    val busyPayoutId: String? = null,
)

internal class OrganizerPayoutsViewModel(
    private val repository: OrganizerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(PayoutsUiState())
    val state: StateFlow<PayoutsUiState> = _state

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            when (val result = repository.payouts()) {
                is ApiResult.Success -> _state.update {
                    it.copy(loading = false, data = result.value, error = null)
                }
                else -> _state.update { it.copy(loading = false, error = result.errorMessage()) }
            }
        }
    }

    fun cancel(payoutId: String) {
        viewModelScope.launch {
            _state.update { it.copy(busyPayoutId = payoutId, actionError = null) }
            when (val result = repository.cancelPayout(payoutId)) {
                is ApiResult.Success -> {
                    _state.update { it.copy(busyPayoutId = null) }
                    // Balances move when a hold is released, so re-read instead
                    // of patching the cancelled row in place.
                    load()
                }
                else -> _state.update {
                    it.copy(busyPayoutId = null, actionError = result.errorMessage())
                }
            }
        }
    }
}
