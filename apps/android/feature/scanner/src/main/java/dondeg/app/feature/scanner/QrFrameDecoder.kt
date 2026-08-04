package dondeg.app.feature.scanner

import androidx.camera.core.ImageProxy
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.MultiFormatReader
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer

/**
 * Turns a camera frame into the string a QR encodes, using zxing on the
 * luminance (Y) plane only — colour is irrelevant to a QR and copying the
 * chroma planes would just cost allocations on every frame.
 *
 * The decoder is deliberately dumb about tickets: it hands whatever it read to
 * the caller, and the server decides whether it means anything.
 *
 * Not thread-safe — one instance per analysis thread.
 */
internal class QrFrameDecoder {
    private val reader = MultiFormatReader().apply {
        setHints(
            mapOf(
                DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE),
                DecodeHintType.TRY_HARDER to true,
                DecodeHintType.CHARACTER_SET to "UTF-8",
            ),
        )
    }

    /** Reused across frames; grown only when the camera resolution changes. */
    private var luminance = ByteArray(0)

    fun decode(image: ImageProxy): String? {
        val width = image.width
        val height = image.height
        if (width <= 0 || height <= 0) return null

        val pixels = width * height
        if (luminance.size < pixels) luminance = ByteArray(pixels)
        if (!image.copyLuminanceInto(luminance)) return null

        val crop = centeredCrop(width, height)
        val source = PlanarYUVLuminanceSource(
            luminance,
            width,
            height,
            crop.left,
            crop.top,
            crop.width,
            crop.height,
            false,
        )

        // Hybrid handles the usual case (a bright screen against a dark room).
        // The global histogram rescues low-contrast frames the hybrid splits
        // wrongly, and the inverted pass reads dark-mode tickets that render
        // the QR white-on-black.
        return source.read()
            ?: source.readWithGlobalHistogram()
            ?: source.invert().read()
    }

    // Receivers are LuminanceSource, not the planar subtype: invert() widens
    // to the base type, and the inverted pass has to go through here too.
    private fun LuminanceSource.read(): String? =
        decodeOrNull(BinaryBitmap(HybridBinarizer(this)))

    private fun LuminanceSource.readWithGlobalHistogram(): String? =
        decodeOrNull(BinaryBitmap(GlobalHistogramBinarizer(this)))

    private fun decodeOrNull(bitmap: BinaryBitmap): String? = try {
        reader.decodeWithState(bitmap).text.takeIf { it.isNotBlank() }
    } catch (_: ReaderException) {
        // "No QR in this frame" is the common case, not an error.
        null
    } catch (_: IllegalArgumentException) {
        // zxing rejects degenerate crops (e.g. a 0-height frame mid-rotation).
        null
    } finally {
        reader.reset()
    }
}

internal data class CropRect(val left: Int, val top: Int, val width: Int, val height: Int)

/**
 * The square the analyser actually looks at: centred, [CROP_FRACTION] of the
 * shorter side. It matches the on-screen reticle, so staff aim at a target
 * that means something, and decoding a smaller region is markedly faster.
 */
internal fun centeredCrop(width: Int, height: Int): CropRect {
    val side = (minOf(width, height) * CROP_FRACTION).toInt().coerceAtLeast(1)
    return CropRect(
        left = (width - side) / 2,
        top = (height - side) / 2,
        width = side,
        height = side,
    )
}

internal const val CROP_FRACTION = 0.72f

/**
 * Copies the Y plane into [out] as tightly packed width×height bytes.
 * Camera buffers are padded — row stride exceeds the width, and on some
 * devices the pixel stride exceeds 1 — so the rows have to be walked rather
 * than bulk-copied. Returns false if the buffer is shorter than it claims.
 */
private fun ImageProxy.copyLuminanceInto(out: ByteArray): Boolean {
    val plane = planes.firstOrNull() ?: return false
    val buffer = plane.buffer.also { it.rewind() }
    val rowStride = plane.rowStride
    val pixelStride = plane.pixelStride

    if (rowStride == width && pixelStride == 1) {
        if (buffer.remaining() < width * height) return false
        buffer.get(out, 0, width * height)
        return true
    }

    val row = ByteArray(rowStride)
    var offset = 0
    for (y in 0 until height) {
        val start = y * rowStride
        if (start >= buffer.limit()) return false
        buffer.position(start)
        val available = minOf(rowStride, buffer.remaining())
        if (available < (width - 1) * pixelStride + 1) return false
        buffer.get(row, 0, available)
        if (pixelStride == 1) {
            System.arraycopy(row, 0, out, offset, width)
        } else {
            for (x in 0 until width) out[offset + x] = row[x * pixelStride]
        }
        offset += width
    }
    return true
}
