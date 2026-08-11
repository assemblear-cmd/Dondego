package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import dondeg.app.core.common.ApiResult
import dondeg.app.core.data.OrganizerRepository
import dondeg.app.core.model.OrganizerPayouts
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Account-wide Finance. This is the single summary for every monetary total;
 * payout operations remain on the Finance tab of the corresponding event.
 */
@Composable
fun OrganizerPayoutsScreen(
    repository: OrganizerRepository,
    onBack: () -> Unit,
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
            else -> state.data?.let { data -> PayoutsContent(data = data) }
        }
    }
}

@Composable
private fun PayoutsContent(
    data: OrganizerPayouts,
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
    }
}

internal data class PayoutsUiState(
    val loading: Boolean = true,
    val data: OrganizerPayouts? = null,
    val error: String? = null,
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

}
