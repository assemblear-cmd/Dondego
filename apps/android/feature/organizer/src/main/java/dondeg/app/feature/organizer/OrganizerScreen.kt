package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import dondeg.app.core.designsystem.formatEventDateTime
import dondeg.app.core.model.OrganizerEvent
import dondeg.app.core.model.OrganizerSummary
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
 * The dashboard stays operational: attendance and events live here, while all
 * amounts are shown on the dedicated Finance screen.
 */
@Composable
fun OrganizerScreen(
    repository: OrganizerRepository,
    session: SessionUser?,
    onSignIn: () -> Unit,
    onGoToScanner: () -> Unit,
    onOpenEvents: () -> Unit,
    onOpenEvent: (String) -> Unit,
    onOpenFinance: () -> Unit,
    currentLanguage: String,
    onLanguageSelected: (String) -> Unit,
) {
    if (session == null) {
        OrganizerSignedOut(onSignIn = onSignIn)
        return
    }

    val viewModel = viewModel(key = "organizer-${session.id}") {
        OrganizerDashboardViewModel(repository)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()

    // Re-read whenever the dashboard comes forward so event and check-in
    // counts do not lag behind the scanner.
    LaunchedEffect(Unit) { viewModel.load() }

    when {
        state.loading && state.summary == null -> OrganizerLoading()
        state.error != null && state.summary == null ->
            OrganizerError(message = state.error!!, onRetry = viewModel::load)
        else -> state.summary?.let { summary ->
            DashboardContent(
                summary = summary,
                onGoToScanner = onGoToScanner,
                onOpenEvents = onOpenEvents,
                onOpenEvent = onOpenEvent,
                onOpenFinance = onOpenFinance,
                currentLanguage = currentLanguage,
                onLanguageSelected = onLanguageSelected,
            )
        }
    }
}

@Composable
private fun DashboardContent(
    summary: OrganizerSummary,
    onGoToScanner: () -> Unit,
    onOpenEvents: () -> Unit,
    onOpenEvent: (String) -> Unit,
    onOpenFinance: () -> Unit,
    currentLanguage: String,
    onLanguageSelected: (String) -> Unit,
) {
    val stats = listOf(
        stringResource(R.string.organizer_stat_tickets_sold) to summary.soldTickets.toString(),
        stringResource(R.string.organizer_stat_checked_in) to summary.checkedInTickets.toString(),
    )

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.organizer_dashboard_title),
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.ExtraBold,
                )
                Spacer(modifier = Modifier.weight(1f))
                OrganizerSettingsMenu(
                    currentLanguage = currentLanguage,
                    onLanguageSelected = onLanguageSelected,
                )
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onOpenEvents, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.organizer_your_events))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = onGoToScanner, modifier = Modifier.weight(1f)) {
                        Text(stringResource(R.string.organizer_scan))
                    }
                    OutlinedButton(onClick = onOpenFinance, modifier = Modifier.weight(1f)) {
                        Text(stringResource(R.string.organizer_finance))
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
    }
}

@Composable
private fun OrganizerSettingsMenu(
    currentLanguage: String,
    onLanguageSelected: (String) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val languages = listOf("en" to "English", "es" to "Español")

    Box {
        TextButton(onClick = { expanded = true }) {
            Text(stringResource(R.string.organizer_settings))
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            languages.forEach { (tag, label) ->
                DropdownMenuItem(
                    text = { Text(label) },
                    onClick = {
                        expanded = false
                        if (tag != currentLanguage) onLanguageSelected(tag)
                    },
                    trailingIcon = if (tag == currentLanguage) {
                        { Icon(Icons.Outlined.Check, contentDescription = null) }
                    } else {
                        null
                    },
                )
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
