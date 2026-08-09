package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
import dondeg.app.core.designsystem.categoryLabel
import dondeg.app.core.model.OrganizerEventInput
import dondeg.app.core.model.TicketTypeInput
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

// Category slugs mirror EVENT_CATEGORIES in src/lib/taxonomy.ts. The visible
// name comes from the design system's own label table, so an unfamiliar slug
// degrades to a readable string instead of crashing on a missing resource.
private val EVENT_CATEGORIES = listOf(
    "concierto",
    "festival",
    "exposicion",
    "charla",
    "obra-de-teatro",
    "evento-interactivo",
    "comedia",
    "fiesta-y-vida-nocturna",
    "networking",
    "negocios",
    "tecnologia",
    "gastronomia",
    "curso-taller",
    "salud-y-bienestar",
    "deportes",
    "familia",
    "cine",
    "beneficencia",
    "religion-espiritualidad",
    "otros",
)

private val santiago: ZoneId = ZoneId.of("America/Santiago")
private val formValueFormatter: DateTimeFormatter =
    DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm", Locale.US)

/**
 * Tomorrow at 20:00 Santiago, expressed as the UTC wall clock the form posts.
 * Same starting point the web's default schedule picks, so a name-only event
 * lands on the same slot whichever client created it.
 */
private fun defaultSchedule(): Pair<String, String> {
    val start = ZonedDateTime.now(santiago)
        .plusDays(1)
        .withHour(20)
        .withMinute(0)
        .withSecond(0)
        .withNano(0)
    val end = start.plusHours(3)
    return formValueFormatter.format(start.withZoneSameInstant(ZoneOffset.UTC)) to
        formValueFormatter.format(end.withZoneSameInstant(ZoneOffset.UTC))
}

/**
 * Create or edit an event. The title is the only required field — everything
 * else has a documented default, which is what lets an organizer go from
 * "Create event" to "Submit" on one screen, exactly as on the web.
 *
 * Editing is only offered while the event is DRAFT or REJECTED; the backend
 * refuses it in any other status, and the event screen hides the entry point.
 */
@Composable
fun OrganizerEventFormScreen(
    repository: OrganizerRepository,
    eventId: String?,
    onBack: () -> Unit,
    onSaved: (String) -> Unit,
) {
    val viewModel = viewModel(key = "organizer-form-${eventId.orEmpty()}") {
        OrganizerEventFormViewModel(repository, eventId)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()

    LaunchedEffect(state.savedEventId) {
        state.savedEventId?.let(onSaved)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        OrganizerTopBar(
            title = stringResource(
                if (eventId == null) {
                    R.string.organizer_form_create_title
                } else {
                    R.string.organizer_form_edit_title
                },
            ),
            onBack = onBack,
        )
        when {
            state.loading -> OrganizerLoading()
            state.loadError != null ->
                OrganizerError(message = state.loadError!!, onRetry = viewModel::load)
            else -> FormBody(state = state, viewModel = viewModel, isCreate = eventId == null)
        }
    }
}

@Composable
private fun FormBody(
    state: EventFormUiState,
    viewModel: OrganizerEventFormViewModel,
    isCreate: Boolean,
) {
    val input = state.input

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            FormField(
                label = stringResource(R.string.organizer_form_name),
                value = input.title,
                onChange = { viewModel.update { copy(title = it) } },
            )
        }
        item {
            Text(
                text = stringResource(R.string.organizer_form_name_hint),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_short_description),
                value = input.shortDescription,
                onChange = { viewModel.update { copy(shortDescription = it) } },
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_description),
                value = input.description,
                onChange = { viewModel.update { copy(description = it) } },
                singleLine = false,
            )
        }
        item {
            CategoryPicker(
                selected = input.category,
                onSelect = { viewModel.update { copy(category = it) } },
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_address),
                value = input.address,
                onChange = { viewModel.update { copy(address = it) } },
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_city),
                value = input.city,
                onChange = { viewModel.update { copy(city = it) } },
            )
        }
        item {
            DateTimeField(
                label = stringResource(R.string.organizer_form_starts),
                value = input.startsAt,
                enabled = true,
                onChange = { viewModel.update { copy(startsAt = it) } },
            )
        }
        item {
            DateTimeField(
                label = stringResource(R.string.organizer_form_ends),
                value = input.endsAt,
                enabled = true,
                onChange = { viewModel.update { copy(endsAt = it) } },
            )
        }
        item {
            Text(
                text = stringResource(R.string.organizer_form_date_note),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = stringResource(R.string.organizer_form_type),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = input.isFree,
                        onClick = { viewModel.update { copy(isFree = true) } },
                        label = { Text(stringResource(R.string.organizer_form_free)) },
                    )
                    FilterChip(
                        selected = !input.isFree,
                        onClick = { viewModel.update { copy(isFree = false) } },
                        label = { Text(stringResource(R.string.organizer_form_paid)) },
                    )
                }
            }
        }
        if (isCreate) {
            item {
                Text(
                    text = stringResource(R.string.organizer_form_first_ticket),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.Bold,
                )
            }
            item {
                FormField(
                    label = stringResource(R.string.organizer_ticket_name),
                    value = state.ticketName,
                    onChange = viewModel::onTicketName,
                )
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(modifier = Modifier.weight(1f)) {
                        FormField(
                            label = stringResource(R.string.organizer_ticket_price),
                            value = state.ticketPrice,
                            onChange = viewModel::onTicketPrice,
                            enabled = !input.isFree,
                        )
                    }
                    Box(modifier = Modifier.weight(1f)) {
                        FormField(
                            label = stringResource(R.string.organizer_ticket_quantity),
                            value = state.ticketQuantity,
                            onChange = viewModel::onTicketQuantity,
                        )
                    }
                }
            }
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_cover),
                value = input.coverImage,
                onChange = { viewModel.update { copy(coverImage = it) } },
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_rules),
                value = input.rules,
                onChange = { viewModel.update { copy(rules = it) } },
                singleLine = false,
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_contact_name),
                value = input.contactName,
                onChange = { viewModel.update { copy(contactName = it) } },
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_contact_email),
                value = input.contactEmail,
                onChange = { viewModel.update { copy(contactEmail = it) } },
            )
        }
        item {
            FormField(
                label = stringResource(R.string.organizer_form_contact_phone),
                value = input.contactPhone,
                onChange = { viewModel.update { copy(contactPhone = it) } },
            )
        }

        if (state.titleMissing) {
            item {
                Text(
                    text = stringResource(R.string.organizer_form_name_required),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        state.saveError?.let { error ->
            item {
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = { viewModel.save(publish = false) },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !state.saving,
                ) {
                    Text(
                        stringResource(
                            when {
                                state.saving -> R.string.organizer_saving
                                isCreate -> R.string.organizer_form_save_draft
                                else -> R.string.organizer_save
                            },
                        ),
                    )
                }
                if (isCreate) {
                    OutlinedButton(
                        onClick = { viewModel.save(publish = true) },
                        modifier = Modifier.fillMaxWidth(),
                        enabled = !state.saving,
                    ) {
                        Text(stringResource(R.string.organizer_form_publish))
                    }
                }
            }
        }
    }
}

@Composable
private fun FormField(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    singleLine: Boolean = true,
    enabled: Boolean = true,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = Modifier.fillMaxWidth(),
        label = { Text(label) },
        singleLine = singleLine,
        enabled = enabled,
        minLines = if (singleLine) 1 else 3,
        shape = RoundedCornerShape(8.dp),
    )
}

@Composable
private fun CategoryPicker(selected: String, onSelect: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Column {
        Text(
            text = stringResource(R.string.organizer_form_category),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Box {
            OutlinedButton(onClick = { expanded = true }, modifier = Modifier.fillMaxWidth()) {
                Text(categoryLabel(selected))
            }
            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                EVENT_CATEGORIES.forEach { slug ->
                    DropdownMenuItem(
                        text = { Text(categoryLabel(slug)) },
                        onClick = {
                            onSelect(slug)
                            expanded = false
                        },
                    )
                }
            }
        }
    }
}

// --- State and ViewModel ----------------------------------------------------

internal data class EventFormUiState(
    val loading: Boolean = false,
    val loadError: String? = null,
    val input: OrganizerEventInput = OrganizerEventInput(title = ""),
    val ticketName: String = "",
    val ticketPrice: String = "0",
    val ticketQuantity: String = "100",
    val saving: Boolean = false,
    val saveError: String? = null,
    val titleMissing: Boolean = false,
    val savedEventId: String? = null,
)

internal class OrganizerEventFormViewModel(
    private val repository: OrganizerRepository,
    private val eventId: String?,
) : ViewModel() {
    private val _state = MutableStateFlow(EventFormUiState())
    val state: StateFlow<EventFormUiState> = _state

    init {
        if (eventId == null) {
            val (start, end) = defaultSchedule()
            _state.update { it.copy(input = it.input.copy(startsAt = start, endsAt = end)) }
        } else {
            load()
        }
    }

    fun load() {
        val id = eventId ?: return
        viewModelScope.launch {
            _state.update { it.copy(loading = true, loadError = null) }
            when (val result = repository.event(id)) {
                is ApiResult.Success -> {
                    val detail = result.value
                    _state.update {
                        it.copy(
                            loading = false,
                            input = OrganizerEventInput(
                                title = detail.event.title,
                                shortDescription = detail.shortDescription,
                                description = detail.description,
                                category = detail.category,
                                address = detail.address,
                                city = detail.city,
                                startsAt = isoToFormValue(detail.event.startsAt),
                                endsAt = isoToFormValue(detail.event.endsAt),
                                isFree = detail.event.isFree,
                                coverImage = detail.event.coverImage.orEmpty(),
                                rules = detail.rules,
                                contactName = detail.contactName,
                                contactEmail = detail.contactEmail,
                                contactPhone = detail.contactPhone,
                            ),
                        )
                    }
                }
                else -> _state.update {
                    it.copy(loading = false, loadError = result.errorMessage())
                }
            }
        }
    }

    fun update(transform: OrganizerEventInput.() -> OrganizerEventInput) {
        _state.update {
            it.copy(input = it.input.transform(), saveError = null, titleMissing = false)
        }
    }

    fun onTicketName(value: String) = _state.update { it.copy(ticketName = value) }

    fun onTicketPrice(value: String) =
        _state.update { it.copy(ticketPrice = value.filter(Char::isDigit)) }

    fun onTicketQuantity(value: String) =
        _state.update { it.copy(ticketQuantity = value.filter(Char::isDigit)) }

    fun save(publish: Boolean) {
        val snapshot = _state.value
        if (snapshot.input.title.isBlank()) {
            // The one field the backend also refuses to default. Flagged rather
            // than messaged here so the copy stays in string resources.
            _state.update { it.copy(titleMissing = true) }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(saving = true, saveError = null, titleMissing = false) }
            val result = if (eventId == null) {
                repository.createEvent(
                    input = snapshot.input,
                    ticket = snapshot.toTicketInput(),
                    publish = publish,
                )
            } else {
                repository.updateEvent(eventId, snapshot.input)
            }
            when (result) {
                is ApiResult.Success -> _state.update {
                    it.copy(saving = false, savedEventId = result.value)
                }
                else -> _state.update {
                    it.copy(saving = false, saveError = result.errorMessage())
                }
            }
        }
    }

    /**
     * A first ticket type is only sent when the organizer actually filled one
     * in. Otherwise the backend applies its own default for a free event, and
     * refuses to submit a paid one until a ticket type exists.
     */
    private fun EventFormUiState.toTicketInput(): TicketTypeInput? {
        if (ticketName.isBlank() && ticketQuantity.isBlank()) return null
        val price = if (input.isFree) 0L else ticketPrice.toLongOrNull() ?: 0L
        return TicketTypeInput(
            name = ticketName.ifBlank { if (input.isFree) "Free entry" else "General admission" },
            priceClp = price,
            quantity = ticketQuantity.toIntOrNull() ?: 100,
        )
    }
}
