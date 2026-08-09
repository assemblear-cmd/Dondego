package dondeg.app.feature.organizer

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import dondeg.app.core.common.ApiResult
import dondeg.app.core.designsystem.DondeGoSuccess
import dondeg.app.core.designsystem.formatMoney
import dondeg.app.core.model.OrganizerEventStatus
import dondeg.app.core.model.PayoutStatus
import dondeg.app.core.model.ScannerAccessStatus
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoField
import java.util.Locale

// Shared chrome for the organizer console. Everything user-facing comes from
// string resources, and every status label mirrors the web's own table so the
// two consoles never disagree about what "In review" means.

/** Whole CLP, the unit the ledger stores and the only one shown anywhere. */
fun clp(amount: Long): String = formatMoney(amount, "CLP")

@Composable
fun organizerStatusLabel(status: OrganizerEventStatus): String = when (status) {
    OrganizerEventStatus.Draft -> stringResource(R.string.organizer_status_draft)
    OrganizerEventStatus.Submitted,
    OrganizerEventStatus.InReview,
    OrganizerEventStatus.Approved,
    -> stringResource(R.string.organizer_status_in_review)
    OrganizerEventStatus.Published -> stringResource(R.string.organizer_status_published)
    OrganizerEventStatus.Rejected -> stringResource(R.string.organizer_status_rejected)
    OrganizerEventStatus.Cancelled,
    OrganizerEventStatus.Archived,
    OrganizerEventStatus.Completed,
    -> stringResource(R.string.organizer_status_archived)
    OrganizerEventStatus.Unknown -> stringResource(R.string.organizer_status_unknown)
}

@Composable
fun payoutStatusLabel(status: PayoutStatus): String = when (status) {
    PayoutStatus.Pending -> stringResource(R.string.organizer_payout_status_pending)
    PayoutStatus.InReview -> stringResource(R.string.organizer_payout_status_in_review)
    PayoutStatus.Approved -> stringResource(R.string.organizer_payout_status_approved)
    PayoutStatus.Processing -> stringResource(R.string.organizer_payout_status_processing)
    PayoutStatus.Paid -> stringResource(R.string.organizer_payout_status_paid)
    PayoutStatus.Rejected -> stringResource(R.string.organizer_payout_status_rejected)
    PayoutStatus.Cancelled -> stringResource(R.string.organizer_payout_status_cancelled)
    PayoutStatus.Failed -> stringResource(R.string.organizer_payout_status_failed)
    PayoutStatus.Unknown -> stringResource(R.string.organizer_status_unknown)
}

@Composable
fun accessStatusLabel(status: ScannerAccessStatus): String = when (status) {
    ScannerAccessStatus.Invited -> stringResource(R.string.organizer_access_invited)
    ScannerAccessStatus.Active -> stringResource(R.string.organizer_access_active)
    ScannerAccessStatus.Revoked -> stringResource(R.string.organizer_access_revoked)
    ScannerAccessStatus.Unknown -> stringResource(R.string.organizer_status_unknown)
}

@Composable
fun statusTone(status: OrganizerEventStatus): Color = when (status) {
    OrganizerEventStatus.Published -> DondeGoSuccess
    OrganizerEventStatus.Rejected -> MaterialTheme.colorScheme.primary
    OrganizerEventStatus.Draft -> MaterialTheme.colorScheme.onSurfaceVariant
    else -> Color(0xFFB26A00)
}

@Composable
fun payoutTone(status: PayoutStatus): Color = when (status) {
    PayoutStatus.Paid, PayoutStatus.Approved -> DondeGoSuccess
    PayoutStatus.Rejected, PayoutStatus.Failed -> MaterialTheme.colorScheme.primary
    PayoutStatus.Cancelled -> MaterialTheme.colorScheme.onSurfaceVariant
    else -> Color(0xFFB26A00)
}

@Composable
fun StatusChip(label: String, tone: Color, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(8.dp),
        color = tone.copy(alpha = 0.12f),
        contentColor = tone,
    ) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.Bold,
        )
    }
}

/** Two-column stat tiles, matching the web dashboard's card grid. */
@Composable
fun StatGrid(stats: List<Pair<String, String>>, modifier: Modifier = Modifier) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        stats.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { (label, value) ->
                    StatCard(label = label, value = value, modifier = Modifier.weight(1f))
                }
                // Keeps a lone tile at half width instead of stretching it.
                if (row.size == 1) Spacer(modifier = Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun StatCard(label: String, value: String, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                text = value,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun SectionHeader(
    title: String,
    modifier: Modifier = Modifier,
    action: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        action?.invoke()
    }
}

@Composable
fun OrganizerTopBar(
    title: String,
    onBack: (() -> Unit)?,
    actions: @Composable () -> Unit = {},
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Outlined.ArrowBack,
                    contentDescription = stringResource(R.string.organizer_back),
                )
            }
        } else {
            Spacer(modifier = Modifier.width(16.dp))
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.ExtraBold,
            modifier = Modifier
                .weight(1f)
                .padding(vertical = 12.dp),
        )
        actions()
    }
}

@Composable
fun OrganizerLoading(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentAlignment = Alignment.Center,
    ) {
        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
    }
}

@Composable
fun OrganizerError(message: String, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            text = stringResource(R.string.organizer_error_title),
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        TextButton(onClick = onRetry) { Text(stringResource(R.string.organizer_retry)) }
    }
}

@Composable
fun OrganizerSignedOut(onSignIn: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = stringResource(R.string.organizer_signed_out_title),
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = stringResource(R.string.organizer_signed_out_body),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(modifier = Modifier.height(16.dp))
        Button(onClick = onSignIn) { Text(stringResource(R.string.organizer_sign_in)) }
    }
}

@Composable
fun EmptyCard(message: String, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Text(
            text = message,
            modifier = Modifier.padding(16.dp),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
fun ConfirmDialog(
    title: String,
    body: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { Text(body) },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text(confirmLabel, color = MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.organizer_cancel)) }
        },
    )
}

// --- Date and time ----------------------------------------------------------

private val naiveFormatter: DateTimeFormatter =
    DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm", Locale.US)
private val naiveDisplayFormatter: DateTimeFormatter =
    DateTimeFormatter.ofPattern("EEE, MMM d · HH:mm", Locale.US)

/**
 * ISO instant to the naive `yyyy-MM-ddTHH:mm` UTC wall-clock string the event
 * routes take. Matches the web form, which round-trips the same slice of
 * `toISOString()` — both clients must agree or an event would move on save.
 */
fun isoToFormValue(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    return runCatching {
        naiveFormatter.format(Instant.parse(iso).atZone(ZoneOffset.UTC))
    }.getOrDefault(iso.take(16))
}

/** Human-readable rendering of a naive form value; blank stays blank. */
fun formatFormValue(value: String): String {
    if (value.isBlank()) return ""
    return runCatching {
        naiveDisplayFormatter.format(naiveFormatter.parse(value))
    }.getOrDefault(value)
}

/**
 * Read-only field that opens a date picker and then a time picker. Both work
 * in UTC on purpose: the value they produce is the UTC wall clock the backend
 * stores, identical to what the web form submits.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateTimeField(
    label: String,
    value: String,
    enabled: Boolean,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var showDate by remember { mutableStateOf(false) }
    var showTime by remember { mutableStateOf(false) }
    var pendingDate by remember { mutableStateOf("") }

    val parsed = runCatching { naiveFormatter.parse(value) }.getOrNull()
    val initialMillis = runCatching {
        LocalDate.parse(value.take(10)).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
    }.getOrNull()

    Column(modifier = modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = formatFormValue(value),
            onValueChange = {},
            modifier = Modifier.fillMaxWidth(),
            readOnly = true,
            enabled = false,
            label = { Text(label) },
            shape = RoundedCornerShape(8.dp),
        )
        TextButton(onClick = { showDate = true }, enabled = enabled) {
            Text(stringResource(R.string.organizer_form_pick_date))
        }
    }

    if (showDate) {
        val dateState = rememberDatePickerState(initialSelectedDateMillis = initialMillis)
        DatePickerDialog(
            onDismissRequest = { showDate = false },
            confirmButton = {
                TextButton(onClick = {
                    dateState.selectedDateMillis?.let { millis ->
                        pendingDate = Instant.ofEpochMilli(millis)
                            .atZone(ZoneOffset.UTC)
                            .toLocalDate()
                            .toString()
                        showDate = false
                        showTime = true
                    }
                }) { Text(stringResource(R.string.organizer_form_pick_time)) }
            },
            dismissButton = {
                TextButton(onClick = { showDate = false }) {
                    Text(stringResource(R.string.organizer_cancel))
                }
            },
        ) {
            DatePicker(state = dateState)
        }
    }

    if (showTime) {
        val timeState = rememberTimePickerState(
            initialHour = parsed?.let {
                runCatching { it.get(ChronoField.HOUR_OF_DAY) }.getOrNull()
            } ?: 20,
            initialMinute = parsed?.let {
                runCatching { it.get(ChronoField.MINUTE_OF_HOUR) }.getOrNull()
            } ?: 0,
            is24Hour = true,
        )
        AlertDialog(
            onDismissRequest = { showTime = false },
            confirmButton = {
                TextButton(onClick = {
                    onChange(
                        String.format(
                            Locale.US,
                            "%sT%02d:%02d",
                            pendingDate,
                            timeState.hour,
                            timeState.minute,
                        ),
                    )
                    showTime = false
                }) { Text(stringResource(R.string.organizer_save)) }
            },
            dismissButton = {
                TextButton(onClick = { showTime = false }) {
                    Text(stringResource(R.string.organizer_cancel))
                }
            },
            text = { TimePicker(state = timeState) },
        )
    }
}

// --- Errors and posters -----------------------------------------------------

/**
 * The server's own message wins whenever there is one — organizer routes
 * return actionable text ("Quantity cannot go below 12 already sold") that is
 * far more useful to read than a status line.
 */
fun <T> ApiResult<T>.errorMessage(): String = when (this) {
    is ApiResult.Success -> ""
    is ApiResult.HttpError -> message
    is ApiResult.NetworkError -> throwable.message.orEmpty()
    is ApiResult.UnknownError -> throwable.message.orEmpty()
}

@Composable
fun PosterThumb(coverImage: String?, title: String, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .size(56.dp)
            .background(Color(0xFF16141A), RoundedCornerShape(8.dp)),
        contentAlignment = Alignment.Center,
    ) {
        if (coverImage.isNullOrBlank()) {
            // No poster chosen: the black title card, the same fallback the
            // web renders through TitlePoster.
            Text(
                text = title.take(2).uppercase(Locale.US),
                style = MaterialTheme.typography.titleMedium,
                color = Color.White,
                fontWeight = FontWeight.ExtraBold,
            )
        } else {
            AsyncImage(
                model = coverImage,
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
            )
        }
    }
}
