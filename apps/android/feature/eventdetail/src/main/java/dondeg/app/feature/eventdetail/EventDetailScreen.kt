package dondeg.app.feature.eventdetail

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import dondeg.app.core.common.ApiResult
import dondeg.app.core.data.EventsRepository
import dondeg.app.core.designsystem.DondeGoCoral
import dondeg.app.core.designsystem.DondeGoSuccess
import dondeg.app.core.designsystem.categoryLabel
import dondeg.app.core.designsystem.formatEventDateTime
import dondeg.app.core.designsystem.formatMoney
import dondeg.app.core.designsystem.priceLabel
import dondeg.app.core.model.EventDetail
import dondeg.app.core.model.EventKind
import dondeg.app.core.model.OrganizerGeneratedTicket
import dondeg.app.core.model.SessionUser
import dondeg.app.core.model.TicketTypeInfo
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/**
 * Detail for both event kinds. Native events lead to DondeGO's own checkout
 * (web for now — in-app PaymentSheet is the next phase); scraped events lead
 * to the original source URL. Scraped events never enter DondeGO checkout.
 */
@Composable
fun EventDetailScreen(
    kind: EventKind,
    id: String,
    repository: EventsRepository,
    viewer: SessionUser?,
    nativeWebUrl: (String) -> String,
    onOpenExternal: (String) -> Unit,
    onOpenOrganizer: (String) -> Unit,
    onOpenTickets: () -> Unit,
    onBack: () -> Unit,
) {
    val viewModel = viewModel(key = "$kind/$id") {
        EventDetailViewModel(repository, kind, id)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val claim by viewModel.claim.collectAsStateWithLifecycle()
    val generation by viewModel.generation.collectAsStateWithLifecycle()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Outlined.ArrowBack,
                    contentDescription = stringResource(R.string.event_detail_back),
                )
            }
            Text(
                text = stringResource(R.string.event_detail_title),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )
        }

        when (val current = state) {
            EventDetailUiState.Loading -> Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                    Text(
                        text = stringResource(R.string.event_detail_loading),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            is EventDetailUiState.Error -> Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(24.dp),
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    text = stringResource(R.string.event_detail_error),
                    style = MaterialTheme.typography.headlineSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = current.message,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                TextButton(onClick = viewModel::load) {
                    Text(stringResource(R.string.event_detail_retry))
                }
            }
            is EventDetailUiState.Content -> DetailContent(
                detail = current.detail,
                viewer = viewer,
                claim = claim,
                generation = generation,
                nativeWebUrl = nativeWebUrl,
                onGetTickets = { ticketType ->
                    if (viewer != null) viewModel.claimTickets(viewer, ticketType)
                },
                onOpenExternal = onOpenExternal,
                onOpenOrganizer = onOpenOrganizer,
                onOpenTickets = onOpenTickets,
                onSelectTicketType = viewModel::selectTicketType,
                onGuestNameChange = viewModel::updateGuestName,
                onAddGuest = viewModel::addGuest,
                onRemoveGuest = viewModel::removeGuest,
                onGenerateTickets = viewModel::generateOrganizerTickets,
                onEmailTicket = viewModel::emailOrganizerTicket,
            )
        }
    }
}

@Composable
private fun DetailContent(
    detail: EventDetail,
    viewer: SessionUser?,
    claim: ClaimUiState,
    generation: GenerationUiState,
    nativeWebUrl: (String) -> String,
    onGetTickets: (TicketTypeInfo) -> Unit,
    onOpenExternal: (String) -> Unit,
    onOpenOrganizer: (String) -> Unit,
    onOpenTickets: () -> Unit,
    onSelectTicketType: (String) -> Unit,
    onGuestNameChange: (Int, String) -> Unit,
    onAddGuest: () -> Unit,
    onRemoveGuest: (Int) -> Unit,
    onGenerateTickets: () -> Unit,
    onEmailTicket: (String, String) -> Unit,
) {
    val isOwner = detail.kind == EventKind.Native &&
        viewer != null &&
        detail.organizer?.id == viewer.id
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f),
        ) {
            if (detail.imageUrl != null) {
                AsyncImage(
                    model = detail.imageUrl,
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop,
                )
            } else {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.linearGradient(listOf(DondeGoCoral, Color(0xFF2A0E4F))),
                        ),
                )
            }
        }

        Column(
            modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                detail.categories.take(3).forEach { slug ->
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = MaterialTheme.colorScheme.primaryContainer,
                        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    ) {
                        Text(
                            text = categoryLabel(slug),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
                if (detail.isFree) {
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = DondeGoSuccess.copy(alpha = 0.15f),
                        contentColor = DondeGoSuccess,
                    ) {
                        Text(
                            text = stringResource(R.string.event_detail_free_badge),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }

            Text(
                text = detail.title,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.ExtraBold,
            )

            InfoRow(
                icon = { Icon(Icons.Outlined.CalendarToday, contentDescription = null, modifier = Modifier.size(18.dp)) },
                text = formatEventDateTime(detail.startsAt)
                    ?: stringResource(R.string.event_detail_tba),
            )
            InfoRow(
                icon = { Icon(Icons.Outlined.Place, contentDescription = null, modifier = Modifier.size(18.dp)) },
                text = listOfNotNull(
                    detail.venueName ?: stringResource(R.string.event_detail_venue_tba),
                    detail.address,
                    detail.city,
                ).joinToString(", "),
            )

            val price = priceLabel(
                priceText = detail.priceText,
                priceMinor = detail.priceMinor,
                currency = detail.currency,
                isFree = detail.isFree,
            )
            if (!isOwner && price.isNotEmpty()) {
                Text(
                    text = price,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.Bold,
                )
            }

            if (!isOwner) detail.organizer?.let { organizer ->
                Text(
                    text = stringResource(R.string.event_detail_organizer_label, organizer.name),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (isOwner) {
                Button(
                    onClick = { onOpenOrganizer(detail.id.removePrefix("event_")) },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.event_detail_enter_organizer))
                }
            }

            if (detail.kind == EventKind.Native) {
                NativeTicketsSection(
                    detail = detail,
                    claim = claim,
                    isOwner = isOwner,
                    generation = generation,
                    canClaimInApp = viewer != null,
                    nativeWebUrl = nativeWebUrl,
                    onGetTickets = onGetTickets,
                    onOpenExternal = onOpenExternal,
                    onOpenTickets = onOpenTickets,
                    onSelectTicketType = onSelectTicketType,
                    onGuestNameChange = onGuestNameChange,
                    onAddGuest = onAddGuest,
                    onRemoveGuest = onRemoveGuest,
                    onGenerateTickets = onGenerateTickets,
                    onEmailTicket = onEmailTicket,
                )
            } else {
                ScrapedSourceSection(detail = detail, onOpenExternal = onOpenExternal)
            }

            val about = detail.description ?: detail.shortDescription
            if (!about.isNullOrBlank()) {
                Text(
                    text = stringResource(R.string.event_detail_about),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = about,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }
}

@Composable
private fun NativeTicketsSection(
    detail: EventDetail,
    claim: ClaimUiState,
    isOwner: Boolean,
    generation: GenerationUiState,
    canClaimInApp: Boolean,
    nativeWebUrl: (String) -> String,
    onGetTickets: (TicketTypeInfo) -> Unit,
    onOpenExternal: (String) -> Unit,
    onOpenTickets: () -> Unit,
    onSelectTicketType: (String) -> Unit,
    onGuestNameChange: (Int, String) -> Unit,
    onAddGuest: () -> Unit,
    onRemoveGuest: (Int) -> Unit,
    onGenerateTickets: () -> Unit,
    onEmailTicket: (String, String) -> Unit,
) {
    var generatorExpanded by rememberSaveable { mutableStateOf(false) }
    // The in-app path exists only for a seat that costs nothing: the cheapest
    // type still on sale, and only if that price is zero. Anything else is a
    // payment, and payments leave for the web.
    val freeClaimable = detail.ticketTypes
        .filter { it.onSaleNow && it.remaining > 0 }
        .minByOrNull { it.priceMinor }
        ?.takeIf { it.priceMinor <= 0L }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (detail.ticketTypes.isNotEmpty()) {
            Text(
                text = stringResource(R.string.event_detail_tickets),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
            detail.ticketTypes.forEach { ticketType ->
                TicketTypeRow(ticketType = ticketType)
            }
        }

        if (isOwner) {
            Button(
                onClick = { generatorExpanded = !generatorExpanded },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(stringResource(R.string.event_detail_generate_tickets))
            }
            if (generatorExpanded) {
                OrganizerTicketGenerator(
                    event = detail,
                    eventUrl = nativeWebUrl("/events/${detail.id.removePrefix("event_")}"),
                    ticketTypes = detail.ticketTypes,
                    state = generation,
                    onSelectTicketType = onSelectTicketType,
                    onGuestNameChange = onGuestNameChange,
                    onAddGuest = onAddGuest,
                    onRemoveGuest = onRemoveGuest,
                    onGenerate = onGenerateTickets,
                    onEmail = onEmailTicket,
                )
            }
            return@Column
        }

        if (claim is ClaimUiState.Issued) {
            // The ticket exists now; the only thing left to offer is the way
            // to look at it.
            Text(
                text = stringResource(R.string.event_detail_claimed),
                style = MaterialTheme.typography.bodyMedium,
                color = DondeGoSuccess,
                fontWeight = FontWeight.SemiBold,
            )
            Button(onClick = onOpenTickets, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.event_detail_open_tickets))
            }
            return@Column
        }

        val working = claim is ClaimUiState.Working
        Button(
            onClick = {
                // A free seat is issued through the app's own checkout call.
                // Anything payable, and anyone not signed in, still goes to the
                // web page — card entry never happens in-app, and the backend
                // stays the single owner of order → Stripe → webhook.
                if (canClaimInApp && freeClaimable != null) {
                    onGetTickets(freeClaimable)
                } else {
                    val rawId = detail.id.removePrefix("event_")
                    onOpenExternal(nativeWebUrl("/events/$rawId"))
                }
            },
            enabled = !working,
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (working) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
                Spacer(modifier = Modifier.size(8.dp))
                Text(stringResource(R.string.event_detail_getting_tickets))
            } else {
                Text(stringResource(R.string.event_detail_get_tickets))
            }
        }

        if (claim is ClaimUiState.Failed) {
            Text(
                text = claim.message.ifBlank { stringResource(R.string.event_detail_claim_failed) },
                style = MaterialTheme.typography.bodySmall,
                color = DondeGoCoral,
            )
        }

        Text(
            text = stringResource(
                if (!canClaimInApp && freeClaimable != null) {
                    R.string.event_detail_sign_in_note
                } else {
                    R.string.event_detail_buy_note
                },
            ),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun OrganizerTicketGenerator(
    event: EventDetail,
    eventUrl: String,
    ticketTypes: List<TicketTypeInfo>,
    state: GenerationUiState,
    onSelectTicketType: (String) -> Unit,
    onGuestNameChange: (Int, String) -> Unit,
    onAddGuest: () -> Unit,
    onRemoveGuest: (Int) -> Unit,
    onGenerate: () -> Unit,
    onEmail: (String, String) -> Unit,
) {
    val issuable = ticketTypes.filter { it.remaining > 0 && it.status in listOf("ACTIVE", "PAUSED") }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            text = stringResource(R.string.event_detail_ticket_type),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        issuable.forEach { ticketType ->
            FilterChip(
                selected = state.selectedTicketTypeId == ticketType.id ||
                    (state.selectedTicketTypeId == null && ticketType == issuable.firstOrNull()),
                onClick = { onSelectTicketType(ticketType.id) },
                label = { Text("${ticketType.name} · ${ticketType.remaining}") },
                modifier = Modifier.fillMaxWidth(),
            )
        }

        state.guestNames.forEachIndexed { index, name ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { onGuestNameChange(index, it) },
                    label = { Text(stringResource(R.string.event_detail_guest_name, index + 1)) },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                if (state.guestNames.size > 1) {
                    IconButton(onClick = { onRemoveGuest(index) }) {
                        Icon(
                            Icons.Outlined.Delete,
                            contentDescription = stringResource(R.string.event_detail_remove_guest),
                        )
                    }
                }
            }
        }

        if (state.guestNames.size < 20) {
            TextButton(onClick = onAddGuest) {
                Icon(Icons.Outlined.Add, contentDescription = null)
                Spacer(modifier = Modifier.size(6.dp))
                Text(stringResource(R.string.event_detail_add_guest))
            }
        }
        Button(
            onClick = onGenerate,
            enabled = !state.working && issuable.isNotEmpty() && state.guestNames.all { it.trim().length >= 2 },
            modifier = Modifier.fillMaxWidth(),
        ) {
            if (state.working) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onPrimary,
                )
                Spacer(modifier = Modifier.size(8.dp))
            }
            Text(
                stringResource(
                    if (state.working) R.string.event_detail_generating
                    else R.string.event_detail_generate_tickets,
                ),
            )
        }
        state.error?.let { message ->
            Text(
                text = message.ifBlank { stringResource(R.string.event_detail_generate_failed) },
                style = MaterialTheme.typography.bodySmall,
                color = DondeGoCoral,
            )
        }

        if (state.tickets.isNotEmpty()) {
            Text(
                text = stringResource(R.string.event_detail_generated),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 6.dp),
            )
            state.tickets.forEach { ticket ->
                GeneratedTicketCard(
                    event = event,
                    eventUrl = eventUrl,
                    ticket = ticket,
                    emailing = ticket.id in state.emailing,
                    emailed = ticket.id in state.emailed,
                    emailError = state.emailErrors[ticket.id],
                    onEmail = { email -> onEmail(ticket.id, email) },
                )
            }
        }
    }
}

@Composable
private fun GeneratedTicketCard(
    event: EventDetail,
    eventUrl: String,
    ticket: OrganizerGeneratedTicket,
    emailing: Boolean,
    emailed: Boolean,
    emailError: String?,
    onEmail: (String) -> Unit,
) {
    val context = LocalContext.current
    val bitmap = remember(ticket.qrPayload) { organizerTicketQr(ticket.qrPayload) }
    var email by remember(ticket.id) { mutableStateOf("") }
    val eventAddress = listOfNotNull(event.venueName, event.address, event.city)
        .filter { it.isNotBlank() }
        .joinToString(", ")
        .ifBlank { stringResource(R.string.event_detail_venue_tba) }
    val eventTime = formatEventDateTime(event.startsAt)
        ?: stringResource(R.string.event_detail_tba)
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = event.title,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                text = eventAddress,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = eventTime,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = ticket.attendeeName,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.padding(top = 4.dp),
            )
            Text(
                text = ticket.ticketTypeName,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            bitmap?.let { qr ->
                Surface(color = Color.White, shape = RoundedCornerShape(10.dp)) {
                    Image(
                        bitmap = qr.asImageBitmap(),
                        contentDescription = stringResource(R.string.event_detail_qr_description),
                        filterQuality = FilterQuality.None,
                        modifier = Modifier.padding(8.dp).size(240.dp),
                    )
                }
            }
            Text(
                text = "dondego.cl",
                color = MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.bodyMedium,
                textDecoration = TextDecoration.Underline,
                modifier = Modifier.clickable {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://dondego.cl")))
                },
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Button(
                    onClick = {
                        val saved = bitmap?.let { saveOrganizerTicket(context, it, ticket.id) } == true
                        Toast.makeText(
                            context,
                            if (saved) R.string.event_detail_saved else R.string.event_detail_save_failed,
                            Toast.LENGTH_SHORT,
                        ).show()
                    },
                    enabled = bitmap != null,
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(Icons.Outlined.Save, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.size(6.dp))
                    Text(stringResource(R.string.event_detail_save_ticket))
                }
                Button(
                    onClick = { onEmail(email) },
                    enabled = !emailing && email.contains('@'),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(Icons.Outlined.Email, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.size(6.dp))
                    Text(
                        stringResource(
                            if (emailing) R.string.event_detail_sending else R.string.event_detail_email_copy,
                        ),
                    )
                }
            }
            Button(
                onClick = {
                    val opened = bitmap?.let {
                        shareOrganizerTicket(
                            context = context,
                            bitmap = it,
                            ticketId = ticket.id,
                            eventTitle = event.title,
                            shareText = context.getString(
                                R.string.event_detail_share_invitation,
                                eventUrl,
                            ),
                            chooserTitle = context.getString(R.string.event_detail_share_ticket),
                        )
                    } == true
                    if (!opened) {
                        Toast.makeText(
                            context,
                            R.string.event_detail_share_app_failed,
                            Toast.LENGTH_SHORT,
                        ).show()
                    }
                },
                enabled = bitmap != null,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.size(6.dp))
                Text(stringResource(R.string.event_detail_share_ticket))
            }
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text(stringResource(R.string.event_detail_guest_email)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            if (emailed) {
                Text(stringResource(R.string.event_detail_sent), color = DondeGoSuccess)
            }
            emailError?.let { Text(it, color = DondeGoCoral, style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
private fun TicketTypeRow(ticketType: TicketTypeInfo) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = ticketType.name,
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = when {
                        ticketType.remaining <= 0 -> stringResource(R.string.event_detail_sold_out)
                        !ticketType.onSaleNow -> stringResource(R.string.event_detail_not_on_sale)
                        else -> stringResource(R.string.event_detail_remaining, ticketType.remaining)
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (ticketType.onSaleNow && ticketType.remaining > 0) {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    } else {
                        DondeGoCoral
                    },
                )
            }
            Text(
                text = if (ticketType.priceMinor <= 0L) {
                    stringResource(dondeg.app.core.designsystem.R.string.ds_price_free)
                } else {
                    formatMoney(ticketType.priceMinor, ticketType.currency)
                },
                style = MaterialTheme.typography.titleSmall,
                color = if (ticketType.priceMinor <= 0L) DondeGoSuccess else MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

@Composable
private fun ScrapedSourceSection(
    detail: EventDetail,
    onOpenExternal: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        detail.theater?.let { theater ->
            Text(
                text = "${stringResource(R.string.event_detail_source_label)}: ${theater.name}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        val sourceUrl = detail.sourceUrl
        if (sourceUrl != null) {
            Button(
                onClick = { onOpenExternal(sourceUrl) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(
                    Icons.AutoMirrored.Outlined.OpenInNew,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.size(8.dp))
                Text(stringResource(R.string.event_detail_open_source))
            }
        }
        Text(
            text = stringResource(R.string.event_detail_source_note),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun InfoRow(icon: @Composable () -> Unit, text: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surfaceVariant,
            contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            shape = RoundedCornerShape(6.dp),
        ) {
            Box(modifier = Modifier.padding(6.dp)) { icon() }
        }
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

// --- State & ViewModel -------------------------------------------------------

private sealed interface EventDetailUiState {
    data object Loading : EventDetailUiState
    data class Content(val detail: EventDetail) : EventDetailUiState
    data class Error(val message: String) : EventDetailUiState
}

/** Progress of the in-app "Get tickets" action. */
private sealed interface ClaimUiState {
    data object Idle : ClaimUiState
    data object Working : ClaimUiState
    data object Issued : ClaimUiState
    data class Failed(val message: String) : ClaimUiState
}

private data class GenerationUiState(
    val selectedTicketTypeId: String? = null,
    val guestNames: List<String> = listOf(""),
    val working: Boolean = false,
    val tickets: List<OrganizerGeneratedTicket> = emptyList(),
    val error: String? = null,
    val emailing: Set<String> = emptySet(),
    val emailed: Set<String> = emptySet(),
    val emailErrors: Map<String, String> = emptyMap(),
)

private class EventDetailViewModel(
    private val repository: EventsRepository,
    private val kind: EventKind,
    private val id: String,
) : ViewModel() {
    private val _state = MutableStateFlow<EventDetailUiState>(EventDetailUiState.Loading)
    val state: StateFlow<EventDetailUiState> = _state

    private val _claim = MutableStateFlow<ClaimUiState>(ClaimUiState.Idle)
    val claim: StateFlow<ClaimUiState> = _claim

    private val _generation = MutableStateFlow(GenerationUiState())
    val generation: StateFlow<GenerationUiState> = _generation

    init {
        load()
    }

    /**
     * Takes one free seat for the signed-in viewer. Guarded against a double
     * tap, because a second order would eat a second seat of the attendee's
     * allowance before the first one finished.
     */
    fun claimTickets(viewer: SessionUser, ticketType: TicketTypeInfo) {
        if (_claim.value is ClaimUiState.Working || _claim.value is ClaimUiState.Issued) return
        viewModelScope.launch {
            _claim.value = ClaimUiState.Working
            val result = repository.claimTickets(
                eventId = id,
                buyerName = viewer.name,
                buyerEmail = viewer.email,
                ticketTypeId = ticketType.id,
            )
            _claim.value = when (result) {
                is ApiResult.Success ->
                    if (result.value.issued) {
                        // Seats came out of inventory — the remaining counts on
                        // screen are stale until the event reloads.
                        load()
                        ClaimUiState.Issued
                    } else {
                        // Payable after all — the price changed between the
                        // screen loading and the tap. Say it did not work
                        // rather than claim a ticket that nobody paid for.
                        ClaimUiState.Failed("")
                    }
                is ApiResult.HttpError -> ClaimUiState.Failed(result.message)
                is ApiResult.NetworkError -> ClaimUiState.Failed(result.throwable.message.orEmpty())
                is ApiResult.UnknownError -> ClaimUiState.Failed(result.throwable.message.orEmpty())
            }
        }
    }

    fun selectTicketType(ticketTypeId: String) {
        _generation.value = _generation.value.copy(selectedTicketTypeId = ticketTypeId, error = null)
    }

    fun updateGuestName(index: Int, name: String) {
        val current = _generation.value
        _generation.value = current.copy(
            guestNames = current.guestNames.mapIndexed { position, value ->
                if (position == index) name else value
            },
            error = null,
        )
    }

    fun addGuest() {
        val current = _generation.value
        if (current.guestNames.size >= 20) return
        _generation.value = current.copy(guestNames = current.guestNames + "", error = null)
    }

    fun removeGuest(index: Int) {
        val current = _generation.value
        if (current.guestNames.size <= 1) return
        _generation.value = current.copy(
            guestNames = current.guestNames.filterIndexed { position, _ -> position != index },
            error = null,
        )
    }

    fun generateOrganizerTickets() {
        val current = _generation.value
        if (current.working) return
        val detail = (_state.value as? EventDetailUiState.Content)?.detail ?: return
        val ticketTypeId = current.selectedTicketTypeId
            ?: detail.ticketTypes.firstOrNull { it.remaining > 0 && it.status in listOf("ACTIVE", "PAUSED") }?.id
            ?: return
        val names = current.guestNames.map(String::trim)
        if (names.any { it.length < 2 }) return

        viewModelScope.launch {
            _generation.value = current.copy(working = true, error = null)
            when (val result = repository.generateOrganizerTickets(id, ticketTypeId, names)) {
                is ApiResult.Success -> _generation.value = _generation.value.copy(
                    working = false,
                    tickets = result.value,
                    guestNames = listOf(""),
                )
                is ApiResult.HttpError -> _generation.value = _generation.value.copy(working = false, error = result.message)
                is ApiResult.NetworkError -> _generation.value = _generation.value.copy(working = false, error = result.throwable.message.orEmpty())
                is ApiResult.UnknownError -> _generation.value = _generation.value.copy(working = false, error = result.throwable.message.orEmpty())
            }
        }
    }

    fun emailOrganizerTicket(ticketId: String, email: String) {
        if (ticketId in _generation.value.emailing || !email.contains('@')) return
        viewModelScope.launch {
            _generation.value = _generation.value.copy(
                emailing = _generation.value.emailing + ticketId,
                emailErrors = _generation.value.emailErrors - ticketId,
            )
            when (val result = repository.emailOrganizerTicket(id, ticketId, email)) {
                is ApiResult.Success -> _generation.value = _generation.value.copy(
                    emailing = _generation.value.emailing - ticketId,
                    emailed = _generation.value.emailed + ticketId,
                )
                is ApiResult.HttpError -> finishEmailError(ticketId, result.message)
                is ApiResult.NetworkError -> finishEmailError(ticketId, result.throwable.message.orEmpty())
                is ApiResult.UnknownError -> finishEmailError(ticketId, result.throwable.message.orEmpty())
            }
        }
    }

    private fun finishEmailError(ticketId: String, message: String) {
        _generation.value = _generation.value.copy(
            emailing = _generation.value.emailing - ticketId,
            emailErrors = _generation.value.emailErrors + (ticketId to message),
        )
    }

    fun load() {
        viewModelScope.launch {
            _state.value = EventDetailUiState.Loading
            _state.value = when (val result = repository.detail(kind, id)) {
                is ApiResult.Success -> EventDetailUiState.Content(result.value)
                is ApiResult.HttpError -> EventDetailUiState.Error(result.message)
                is ApiResult.NetworkError -> EventDetailUiState.Error(result.throwable.message.orEmpty())
                is ApiResult.UnknownError -> EventDetailUiState.Error(result.throwable.message.orEmpty())
            }
        }
    }
}
