package dondeg.app.feature.scanner

import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.Executors
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Live QR viewfinder. Frames are decoded on a background executor and the
 * decoded string is handed up on the main thread; this composable holds no
 * ticket logic and makes no validity decision.
 *
 * While [paused] is true the preview keeps running (so staff can keep aiming)
 * but frames are dropped without decoding — that is how the caller freezes
 * scanning while a result is on screen.
 */
@Composable
internal fun CameraQrScanner(
    paused: Boolean,
    torchOn: Boolean,
    onTorchAvailable: (Boolean) -> Unit,
    onCameraError: (Throwable) -> Unit,
    onQrDecoded: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val previewView = remember(context) {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
    }
    val analysisExecutor = remember { Executors.newSingleThreadExecutor() }
    val mainExecutor = remember(context) { ContextCompat.getMainExecutor(context) }
    var provider by remember { mutableStateOf<ProcessCameraProvider?>(null) }
    var camera by remember { mutableStateOf<Camera?>(null) }

    // The analyser runs on its own thread and outlives individual
    // recompositions, so it reads the latest callbacks through these holders
    // rather than the ones captured when it was installed.
    val pausedNow by rememberUpdatedState(paused)
    val decodedNow by rememberUpdatedState(onQrDecoded)
    val torchNow by rememberUpdatedState(onTorchAvailable)
    val errorNow by rememberUpdatedState(onCameraError)

    DisposableEffect(analysisExecutor) {
        onDispose { analysisExecutor.shutdown() }
    }

    LaunchedEffect(lifecycleOwner, previewView) {
        val cameraProvider = try {
            ProcessCameraProvider.getInstance(context).await()
        } catch (error: Throwable) {
            errorNow(error)
            return@LaunchedEffect
        }
        provider = cameraProvider

        val preview = Preview.Builder().build().apply {
            setSurfaceProvider(previewView.surfaceProvider)
        }

        val decoder = QrFrameDecoder()
        val analysis = ImageAnalysis.Builder()
            // Decoding is slower than the frame rate; dropping stale frames
            // keeps the reading current instead of building a backlog.
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
            .apply {
                setAnalyzer(analysisExecutor) { image ->
                    try {
                        if (!pausedNow) {
                            decoder.decode(image)?.let { value ->
                                mainExecutor.execute { decodedNow(value) }
                            }
                        }
                    } catch (_: Throwable) {
                        // A frame that fails to decode is not worth surfacing;
                        // the next one is milliseconds away.
                    } finally {
                        image.close()
                    }
                }
            }

        try {
            cameraProvider.unbindAll()
            camera = cameraProvider.bindToLifecycle(
                lifecycleOwner,
                CameraSelector.DEFAULT_BACK_CAMERA,
                preview,
                analysis,
            ).also { bound -> torchNow(bound.cameraInfo.hasFlashUnit()) }
        } catch (error: Throwable) {
            errorNow(error)
        }
    }

    // Leaving the scanner tab must release the camera even when the activity
    // itself stays resumed, so unbind explicitly rather than trusting the
    // lifecycle alone.
    DisposableEffect(provider) {
        val bound = provider
        onDispose {
            camera = null
            bound?.unbindAll()
        }
    }

    LaunchedEffect(camera, torchOn) {
        val control = camera?.cameraControl ?: return@LaunchedEffect
        runCatching { control.enableTorch(torchOn) }
    }

    Box(modifier = modifier) {
        AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
        ReticleOverlay(dimmed = paused, modifier = Modifier.fillMaxSize())
    }
}

/**
 * Marks the square the decoder actually reads, so staff aim at the region
 * being analysed rather than at the whole frame. The scrim is drawn as four
 * rects around the target instead of punched out with a blend mode, which
 * renders the same on every device.
 */
@Composable
private fun ReticleOverlay(dimmed: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val side = minOf(size.width, size.height) * CROP_FRACTION
        val left = (size.width - side) / 2f
        val top = (size.height - side) / 2f
        val right = left + side
        val bottom = top + side
        val scrim = Color.Black.copy(alpha = if (dimmed) 0.55f else 0.35f)

        drawRect(color = scrim, topLeft = Offset.Zero, size = Size(size.width, top))
        drawRect(
            color = scrim,
            topLeft = Offset(0f, bottom),
            size = Size(size.width, size.height - bottom),
        )
        drawRect(color = scrim, topLeft = Offset(0f, top), size = Size(left, side))
        drawRect(
            color = scrim,
            topLeft = Offset(right, top),
            size = Size(size.width - right, side),
        )

        // Corner brackets rather than a closed frame: less visual noise over
        // the ticket being read.
        val corner = side * 0.12f
        val strokeWidth = 4.dp.toPx()
        val bracket = Color.White.copy(alpha = 0.9f)
        listOf(
            Offset(left, top) to Offset(left + corner, top),
            Offset(left, top) to Offset(left, top + corner),
            Offset(right, top) to Offset(right - corner, top),
            Offset(right, top) to Offset(right, top + corner),
            Offset(left, bottom) to Offset(left + corner, bottom),
            Offset(left, bottom) to Offset(left, bottom - corner),
            Offset(right, bottom) to Offset(right - corner, bottom),
            Offset(right, bottom) to Offset(right, bottom - corner),
        ).forEach { (start, end) ->
            drawLine(color = bracket, start = start, end = end, strokeWidth = strokeWidth)
        }
    }
}

/** Bridges CameraX's ListenableFuture into a cancellable suspend call. */
private suspend fun <T> ListenableFuture<T>.await(): T = suspendCancellableCoroutine { cont ->
    addListener(
        {
            try {
                cont.resume(get())
            } catch (error: Throwable) {
                cont.resumeWithException(error)
            }
        },
        Runnable::run,
    )
    cont.invokeOnCancellation { cancel(false) }
}
