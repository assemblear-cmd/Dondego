package dondeg.app.feature.scanner

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.FlashOff
import androidx.compose.material.icons.outlined.FlashOn
import androidx.compose.material.icons.outlined.Keyboard
import androidx.compose.material.icons.outlined.QrCodeScanner
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import dondeg.app.core.common.ApiResult
import dondeg.app.core.data.ScannerRepository
import dondeg.app.core.designsystem.DondeGoSuccess
import dondeg.app.core.designsystem.formatEventDateTime
import dondeg.app.core.model.ScanOutcome
import dondeg.app.core.model.ScanResult
import dondeg.app.core.model.ScannableEvent
import dondeg.app.core.model.SessionUser
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Staff check-in. Tickets are read with the camera and verified on the server;
 * manual entry stays available for a QR the camera cannot read. The event list
 * and the check-in decision are both server-authorized — this screen renders
 * the server's ScanOutcome verbatim and never decides validity itself.
 * Double-scan protection stays atomic on the backend.
 */
@Composable
fun ScannerScreen(
    repository: ScannerRepository,
    session: SessionUser?,
    onSignIn: () -> Unit,
    initialEventId: String? = null,
    onBack: (() -> Unit)? = null,
) {
    if (session == null) {
        SignedOutState(onSignIn = onSignIn)
        return
    }

    val viewModel = viewModel(key = "scanner-${session.id}-${initialEventId.orEmpty()}") {
        ScannerViewModel(repository, initialEventId)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()

    val selected = state.selectedEvent
    when {
        state.loading -> LoadingState()
        state.loadError != null -> ErrorState(message = state.loadError!!, onRetry = viewModel::load)
        state.requestedEventUnavailable -> ErrorState(
            message = stringResource(R.string.scanner_event_unavailable),
            onRetry = viewModel::load,
        )
        selected != null -> ScanEventView(
            event = selected,
            state = state,
            viewModel = viewModel,
            onBack = onBack ?: viewModel::clearEvent,
        )
        else -> EventPicker(
            events = state.events,
            onSelect = viewModel::selectEvent,
        )
    }
}

@Composable
private fun SignedOutState(onSignIn: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(
            Icons.Outlined.QrCodeScanner,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(48.dp),
        )
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            text = stringResource(R.string.scanner_signed_out_title),
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = stringResource(R.string.scanner_signed_out_body),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(modifier = Modifier.height(16.dp))
        Button(onClick = onSignIn) { Text(stringResource(R.string.scanner_sign_in)) }
    }
}

@Composable
private fun LoadingState() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentAlignment = Alignment.Center,
    ) {
        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
    }
}

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            text = stringResource(R.string.scanner_error_title),
            style = MaterialTheme.typography.headlineSmall,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        TextButton(onClick = onRetry) { Text(stringResource(R.string.scanner_retry)) }
    }
}

@Composable
private fun EventPicker(
    events: List<ScannableEvent>,
    onSelect: (ScannableEvent) -> Unit,
) {
    if (events.isEmpty()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = stringResource(R.string.scanner_no_events_title),
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = stringResource(R.string.scanner_no_events_body),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text(
                    text = stringResource(R.string.scanner_title),
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontWeight = FontWeight.ExtraBold,
                )
                Text(
                    text = stringResource(R.string.scanner_pick_event),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        items(events, key = { it.id }) { event ->
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onSelect(event) },
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    EventPoster(event = event)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = event.title,
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.onBackground,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = formatEventDateTime(event.startsAt)
                                ?: stringResource(R.string.scanner_tba),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun EventPoster(event: ScannableEvent) {
    val posterModifier = Modifier
        .size(width = 72.dp, height = 96.dp)
        .clip(RoundedCornerShape(8.dp))

    if (event.coverImage.isNullOrBlank()) {
        Box(
            modifier = posterModifier.background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = event.title.trim().take(1).uppercase(),
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.Bold,
            )
        }
    } else {
        AsyncImage(
            model = event.coverImage,
            contentDescription = event.title,
            contentScale = ContentScale.Crop,
            modifier = posterModifier,
        )
    }
}

@Composable
private fun ScanEventView(
    event: ScannableEvent,
    state: ScannerUiState,
    viewModel: ScannerViewModel,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val feedback = rememberScanFeedback()
    var cameraGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    var permissionAsked by remember { mutableStateOf(false) }
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        cameraGranted = granted
        permissionAsked = true
    }

    LaunchedEffect(Unit) {
        if (!cameraGranted) permissionLauncher.launch(Manifest.permission.CAMERA)
    }

    // The beep/buzz fires once per outcome, keyed on the scan counter so two
    // identical results in a row are both announced.
    LaunchedEffect(state.outcomeSeq) {
        state.outcome?.let { feedback.signal(it.result) }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Outlined.ArrowBack,
                    contentDescription = stringResource(R.string.scanner_back),
                )
            }
            Text(
                text = event.title,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f),
            )
            if (state.torchAvailable && cameraGranted) {
                IconButton(onClick = viewModel::toggleTorch) {
                    Icon(
                        if (state.torchOn) Icons.Outlined.FlashOn else Icons.Outlined.FlashOff,
                        contentDescription = stringResource(
                            if (state.torchOn) R.string.scanner_torch_off else R.string.scanner_torch_on,
                        ),
                        tint = if (state.torchOn) {
                            MaterialTheme.colorScheme.primary
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                    )
                }
            }
            IconButton(onClick = viewModel::toggleManualEntry) {
                Icon(
                    Icons.Outlined.Keyboard,
                    contentDescription = stringResource(R.string.scanner_manual_toggle),
                    tint = if (state.manualOpen) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                )
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(1f)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color.Black),
            ) {
                when {
                    state.cameraError != null -> CameraUnavailable(
                        message = state.cameraError!!,
                        onUseManual = viewModel::openManualEntry,
                    )
                    cameraGranted -> CameraQrScanner(
                        // Freeze decoding while a result is on screen or a
                        // check-in is in flight, so one ticket cannot be read
                        // twice while staff read the answer.
                        paused = state.outcome != null || state.scanning,
                        torchOn = state.torchOn,
                        onTorchAvailable = viewModel::onTorchAvailable,
                        onCameraError = viewModel::onCameraError,
                        onQrDecoded = viewModel::onQrDecoded,
                        modifier = Modifier.fillMaxSize(),
                    )
                    else -> CameraPermissionPrompt(
                        denied = permissionAsked,
                        onGrant = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                        onUseManual = viewModel::openManualEntry,
                    )
                }

                if (state.scanning) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color.Black.copy(alpha = 0.35f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(color = Color.White)
                    }
                }
            }

            SessionTally(checkedIn = state.checkedInCount, rejected = state.rejectedCount)

            state.outcome?.let { outcome ->
                ScanResultCard(outcome = outcome)
                OutlinedButton(
                    onClick = viewModel::clearOutcome,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.scanner_scan_again))
                }
            }

            if (state.manualOpen) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = stringResource(R.string.scanner_manual_title),
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.Bold,
                    )
                    OutlinedTextField(
                        value = state.token,
                        onValueChange = viewModel::onToken,
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        shape = RoundedCornerShape(8.dp),
                        label = { Text(stringResource(R.string.scanner_manual_hint)) },
                    )
                    Button(
                        onClick = viewModel::submit,
                        modifier = Modifier.fillMaxWidth(),
                        enabled = !state.scanning && state.token.isNotBlank(),
                    ) {
                        Text(stringResource(R.string.scanner_submit))
                    }
                    Text(
                        text = stringResource(R.string.scanner_manual_note),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (state.recent.isNotEmpty()) {
                RecentScans(recent = state.recent)
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun CameraPermissionPrompt(
    denied: Boolean,
    onGrant: () -> Unit,
    onUseManual: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(
            Icons.Outlined.QrCodeScanner,
            contentDescription = null,
            tint = Color.White,
            modifier = Modifier.size(40.dp),
        )
        Spacer(modifier = Modifier.height(10.dp))
        Text(
            text = stringResource(
                if (denied) R.string.scanner_camera_denied else R.string.scanner_camera_needed,
            ),
            style = MaterialTheme.typography.bodyMedium,
            color = Color.White,
        )
        Spacer(modifier = Modifier.height(12.dp))
        Button(onClick = onGrant) { Text(stringResource(R.string.scanner_camera_grant)) }
        TextButton(onClick = onUseManual) {
            Text(stringResource(R.string.scanner_camera_manual), color = Color.White)
        }
    }
}

@Composable
private fun CameraUnavailable(message: String, onUseManual: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = stringResource(R.string.scanner_camera_failed),
            style = MaterialTheme.typography.titleSmall,
            color = Color.White,
            fontWeight = FontWeight.Bold,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            color = Color.White.copy(alpha = 0.8f),
        )
        TextButton(onClick = onUseManual) {
            Text(stringResource(R.string.scanner_camera_manual), color = Color.White)
        }
    }
}

@Composable
private fun SessionTally(checkedIn: Int, rejected: Int) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        TallyChip(
            label = stringResource(R.string.scanner_tally_checked_in, checkedIn),
            tone = DondeGoSuccess,
        )
        TallyChip(
            label = stringResource(R.string.scanner_tally_rejected, rejected),
            tone = MaterialTheme.colorScheme.primary,
        )
    }
}

@Composable
private fun TallyChip(label: String, tone: Color) {
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = tone.copy(alpha = 0.12f),
        contentColor = tone,
    ) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun RecentScans(recent: List<ScanOutcome>) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            text = stringResource(R.string.scanner_recent),
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onBackground,
            fontWeight = FontWeight.Bold,
        )
        recent.forEach { outcome ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = outcome.ticket?.let { ticket ->
                        listOfNotNull(ticket.attendeeName, ticket.ticketTypeName).joinToString(" · ")
                    } ?: outcome.message,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = stringResource(scanResultLabel(outcome.result)),
                    style = MaterialTheme.typography.labelSmall,
                    color = scanResultTone(outcome.result),
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun ScanResultCard(outcome: ScanOutcome) {
    val tone = scanResultTone(outcome.result)
    Surface(
        color = tone.copy(alpha = 0.12f),
        contentColor = tone,
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                text = stringResource(scanResultLabel(outcome.result)),
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.ExtraBold,
            )
            Text(
                text = outcome.message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )
            outcome.ticket?.let { ticket ->
                ticket.attendeeName?.let {
                    Text(
                        text = stringResource(R.string.scanner_attendee, it),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Text(
                    text = stringResource(R.string.scanner_ticket_type, ticket.ticketTypeName),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun scanResultTone(result: ScanResult): Color = when (result) {
    ScanResult.Valid -> DondeGoSuccess
    ScanResult.AlreadyUsed -> Color(0xFFB26A00)
    else -> MaterialTheme.colorScheme.primary
}

private fun scanResultLabel(result: ScanResult): Int = when (result) {
    ScanResult.Valid -> R.string.scanner_result_valid
    ScanResult.AlreadyUsed -> R.string.scanner_result_already_used
    ScanResult.Invalid -> R.string.scanner_result_invalid
    ScanResult.Cancelled -> R.string.scanner_result_cancelled
    ScanResult.Refunded -> R.string.scanner_result_refunded
    ScanResult.Expired -> R.string.scanner_result_expired
    ScanResult.EventMismatch -> R.string.scanner_result_event_mismatch
    ScanResult.NoAccess -> R.string.scanner_result_no_access
    ScanResult.Unknown -> R.string.scanner_result_unknown
}

// --- State & ViewModel -------------------------------------------------------

internal data class ScannerUiState(
    val loading: Boolean = true,
    val events: List<ScannableEvent> = emptyList(),
    val loadError: String? = null,
    val selectedEvent: ScannableEvent? = null,
    val token: String = "",
    val scanning: Boolean = false,
    val outcome: ScanOutcome? = null,
    /** Bumped per outcome so identical consecutive results still re-trigger feedback. */
    val outcomeSeq: Int = 0,
    val manualOpen: Boolean = false,
    val torchOn: Boolean = false,
    val torchAvailable: Boolean = false,
    val cameraError: String? = null,
    val checkedInCount: Int = 0,
    val rejectedCount: Int = 0,
    val recent: List<ScanOutcome> = emptyList(),
    val requestedEventUnavailable: Boolean = false,
)

internal class ScannerViewModel(
    private val repository: ScannerRepository,
    private val initialEventId: String? = null,
) : ViewModel() {
    private val _state = MutableStateFlow(ScannerUiState())
    val state: StateFlow<ScannerUiState> = _state

    /** Last camera read, to ignore the same code the camera sees ~30 times a second. */
    private var lastDecoded: String = ""
    private var lastDecodedAt: Long = 0L
    private var autoClearJob: Job? = null

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, loadError = null) }
            when (val result = repository.events(initialEventId)) {
                is ApiResult.Success -> _state.update { current ->
                    val selected = initialEventId?.let { requested ->
                        result.value.firstOrNull { it.id == requested }
                    }
                    current.copy(
                        loading = false,
                        events = result.value,
                        selectedEvent = selected,
                        requestedEventUnavailable = initialEventId != null && selected == null,
                    )
                }
                is ApiResult.HttpError -> _state.update {
                    it.copy(loading = false, loadError = result.message)
                }
                is ApiResult.NetworkError -> _state.update {
                    it.copy(loading = false, loadError = result.throwable.message.orEmpty())
                }
                is ApiResult.UnknownError -> _state.update {
                    it.copy(loading = false, loadError = result.throwable.message.orEmpty())
                }
            }
        }
    }

    fun selectEvent(event: ScannableEvent) {
        resetDebounce()
        _state.update {
            it.copy(
                selectedEvent = event,
                token = "",
                outcome = null,
                cameraError = null,
                checkedInCount = 0,
                rejectedCount = 0,
                recent = emptyList(),
            )
        }
    }

    fun clearEvent() {
        autoClearJob?.cancel()
        resetDebounce()
        _state.update {
            it.copy(selectedEvent = null, token = "", outcome = null, torchOn = false)
        }
    }

    fun onToken(value: String) = _state.update { it.copy(token = value) }

    fun toggleTorch() = _state.update { it.copy(torchOn = !it.torchOn) }

    fun onTorchAvailable(available: Boolean) =
        _state.update { it.copy(torchAvailable = available) }

    fun onCameraError(error: Throwable) = _state.update {
        it.copy(cameraError = error.message ?: error::class.java.simpleName, manualOpen = true)
    }

    fun toggleManualEntry() = _state.update { it.copy(manualOpen = !it.manualOpen) }

    fun openManualEntry() = _state.update { it.copy(manualOpen = true) }

    fun clearOutcome() {
        autoClearJob?.cancel()
        resetDebounce()
        _state.update { it.copy(outcome = null, token = "") }
    }

    /**
     * A code read off the camera. The same code arriving again within
     * [REPEAT_WINDOW_MS] is ignored so one ticket held in frame produces one
     * check-in attempt, not a stream of them.
     */
    fun onQrDecoded(value: String) {
        val snapshot = _state.value
        if (snapshot.scanning || snapshot.outcome != null) return
        val now = System.currentTimeMillis()
        if (value == lastDecoded && now - lastDecodedAt < REPEAT_WINDOW_MS) return
        lastDecoded = value
        lastDecodedAt = now
        verify(value)
    }

    fun submit() {
        val token = _state.value.token
        if (token.isBlank()) return
        // Manual entry is a deliberate act — it bypasses the camera debounce.
        resetDebounce()
        verify(token)
    }

    private fun verify(value: String) {
        val event = _state.value.selectedEvent ?: return
        if (_state.value.scanning) return
        autoClearJob?.cancel()
        viewModelScope.launch {
            _state.update { it.copy(scanning = true) }
            val outcome = when (val result = repository.scan(event.id, value)) {
                is ApiResult.Success -> result.value
                is ApiResult.HttpError -> ScanOutcome(ScanResult.Unknown, result.message, null)
                is ApiResult.NetworkError ->
                    ScanOutcome(ScanResult.Unknown, result.throwable.message.orEmpty(), null)
                is ApiResult.UnknownError ->
                    ScanOutcome(ScanResult.Unknown, result.throwable.message.orEmpty(), null)
            }
            _state.update { current ->
                current.copy(
                    scanning = false,
                    token = "",
                    outcome = outcome,
                    outcomeSeq = current.outcomeSeq + 1,
                    checkedInCount = current.checkedInCount +
                        if (outcome.result == ScanResult.Valid) 1 else 0,
                    rejectedCount = current.rejectedCount +
                        if (outcome.result == ScanResult.Valid) 0 else 1,
                    recent = (listOf(outcome) + current.recent).take(RECENT_LIMIT),
                )
            }
            // A valid ticket clears itself so the queue keeps moving; anything
            // else stays up until staff dismiss it, because it needs a person.
            if (outcome.result == ScanResult.Valid) {
                autoClearJob = viewModelScope.launch {
                    delay(VALID_HOLD_MS)
                    _state.update { it.copy(outcome = null) }
                }
            }
        }
    }

    private fun resetDebounce() {
        lastDecoded = ""
        lastDecodedAt = 0L
    }

    private companion object {
        const val REPEAT_WINDOW_MS = 3_000L
        const val VALID_HOLD_MS = 1_800L
        const val RECENT_LIMIT = 6
    }
}
