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
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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
 * The dashboard is deliberately only an event picker. Attendance, scanning
 * and finance are scoped to the event screen so an organizer can never act on
 * an ambiguous account-wide total.
 */
@Composable
fun OrganizerScreen(
    repository: OrganizerRepository,
    session: SessionUser?,
    onSignIn: () -> Unit,
    onOpenEvent: (String) -> Unit,
    currentLanguage: String,
    onLanguageSelected: (String) -> Unit,
    darkTheme: Boolean,
    onThemeSelected: (Boolean) -> Unit,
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
        state.loading && state.events == null -> OrganizerLoading()
        state.error != null && state.events == null ->
            OrganizerError(message = state.error!!, onRetry = viewModel::load)
        else -> state.events?.let { events ->
            DashboardContent(
                events = events,
                onOpenEvent = onOpenEvent,
                currentLanguage = currentLanguage,
                onLanguageSelected = onLanguageSelected,
                darkTheme = darkTheme,
                onThemeSelected = onThemeSelected,
            )
        }
    }
}

@Composable
private fun DashboardContent(
    events: List<OrganizerEvent>,
    onOpenEvent: (String) -> Unit,
    currentLanguage: String,
    onLanguageSelected: (String) -> Unit,
    darkTheme: Boolean,
    onThemeSelected: (Boolean) -> Unit,
) {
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
                    darkTheme = darkTheme,
                    onThemeSelected = onThemeSelected,
                )
            }
        }
        item {
            SectionHeader(title = stringResource(R.string.organizer_your_events))
        }
        if (events.isEmpty()) {
            item { EmptyCard(stringResource(R.string.organizer_no_events)) }
        } else {
            items(events, key = { it.id }) { event ->
                EventRow(event = event, onClick = { onOpenEvent(event.id) })
            }
        }
    }
}

@Composable
internal fun OrganizerSettingsMenu(
    currentLanguage: String,
    onLanguageSelected: (String) -> Unit,
    darkTheme: Boolean,
    onThemeSelected: (Boolean) -> Unit,
    iconTint: Color = MaterialTheme.colorScheme.onBackground,
) {
    var expanded by remember { mutableStateOf(false) }
    val languages = listOf("en" to "English", "es" to "Español")

    Box {
        IconButton(onClick = { expanded = true }) {
            Icon(
                imageVector = Icons.Outlined.Settings,
                contentDescription = stringResource(R.string.organizer_settings),
                tint = iconTint,
            )
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            Text(
                text = stringResource(R.string.organizer_settings_language),
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.Bold,
            )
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
            HorizontalDivider()
            Text(
                text = stringResource(R.string.organizer_settings_theme),
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.Bold,
            )
            listOf(false, true).forEach { isDark ->
                DropdownMenuItem(
                    text = {
                        Text(
                            stringResource(
                                if (isDark) R.string.organizer_theme_dark else R.string.organizer_theme_light,
                            ),
                        )
                    },
                    onClick = {
                        expanded = false
                        if (isDark != darkTheme) onThemeSelected(isDark)
                    },
                    leadingIcon = {
                        Icon(
                            imageVector = if (isDark) Icons.Outlined.DarkMode else Icons.Outlined.LightMode,
                            contentDescription = null,
                        )
                    },
                    trailingIcon = if (isDark == darkTheme) {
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
    val events: List<OrganizerEvent>? = null,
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
            when (val result = repository.events()) {
                is ApiResult.Success -> _state.update {
                    it.copy(loading = false, events = result.value, error = null)
                }
                else -> _state.update {
                    it.copy(loading = false, error = result.errorMessage())
                }
            }
        }
    }
}
