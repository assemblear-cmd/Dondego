package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import dondeg.app.core.model.OrganizerEvent
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Every event the account organizes — the app's organizer events list. */
@Composable
fun OrganizerEventsScreen(
    repository: OrganizerRepository,
    onBack: () -> Unit,
    onOpenEvent: (String) -> Unit,
    onCreateEvent: () -> Unit,
) {
    val viewModel = viewModel { OrganizerEventsViewModel(repository) }
    val state by viewModel.state.collectAsStateWithLifecycle()

    // Reload on every entry so an event created or deleted elsewhere in the
    // app shows up without a manual refresh.
    LaunchedEffect(Unit) { viewModel.load() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        OrganizerTopBar(
            title = stringResource(R.string.organizer_events_title),
            onBack = onBack,
        )
        when {
            state.loading && state.events == null -> OrganizerLoading()
            state.error != null && state.events == null ->
                OrganizerError(message = state.error!!, onRetry = viewModel::load)
            else -> EventList(
                events = state.events.orEmpty(),
                onOpenEvent = onOpenEvent,
                onCreateEvent = onCreateEvent,
            )
        }
    }
}

@Composable
private fun EventList(
    events: List<OrganizerEvent>,
    onOpenEvent: (String) -> Unit,
    onCreateEvent: () -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Button(onClick = onCreateEvent, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.organizer_create_event))
            }
        }
        if (events.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_no_events)) }
        } else {
            items(events, key = { it.id }) { event ->
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    EventRow(event = event, onClick = { onOpenEvent(event.id) })
                    Text(
                        text = stringResource(
                            R.string.organizer_events_sold,
                            event.soldTickets,
                            event.ticketTypeCount,
                        ),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}

internal data class EventsUiState(
    val loading: Boolean = true,
    val events: List<OrganizerEvent>? = null,
    val error: String? = null,
)

internal class OrganizerEventsViewModel(
    private val repository: OrganizerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(EventsUiState())
    val state: StateFlow<EventsUiState> = _state

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            when (val result = repository.events()) {
                is ApiResult.Success -> _state.update {
                    it.copy(loading = false, events = result.value, error = null)
                }
                else -> _state.update { it.copy(loading = false, error = result.errorMessage()) }
            }
        }
    }
}
