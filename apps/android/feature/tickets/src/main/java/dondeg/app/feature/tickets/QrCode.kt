package dondeg.app.feature.tickets

import android.graphics.Bitmap
import android.graphics.Color
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.WriterException
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/**
 * Renders the opaque server payload ("DGO1.<token>") into a QR bitmap. The app
 * only displays the string the backend gave it — it never parses or constructs
 * the token. Verification is server-side.
 *
 * The bitmap is produced at one pixel per QR module and scaled up by the UI
 * with nearest-neighbour filtering, so the modules stay square and hard-edged
 * at any display size. Encoding a 720px bitmap and letting it be resampled is
 * both slower and blurrier, and blur is what makes a door scanner hesitate.
 */
fun encodeQrBitmap(payload: String): Bitmap? {
    val hints = mapOf(
        // Q (25%) over M (15%): a ticket QR is read off a scratched, greasy,
        // half-reflective phone screen, and the payload is short enough that
        // the extra redundancy costs only a few modules.
        EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.Q,
        EncodeHintType.MARGIN to QUIET_ZONE_MODULES,
        EncodeHintType.CHARACTER_SET to "UTF-8",
    )

    val matrix = try {
        // Requesting 0x0 makes zxing fall back to the code's natural size, so
        // its scale factor stays at 1 and what comes back is exactly one pixel
        // per module plus the quiet zone.
        QRCodeWriter().encode(payload, BarcodeFormat.QR_CODE, 0, 0, hints)
    } catch (_: WriterException) {
        // An unencodable payload is a server bug, not something the ticket
        // holder can act on; the screen shows a concise retry message.
        return null
    } catch (_: IllegalArgumentException) {
        return null
    }

    val width = matrix.width
    val height = matrix.height
    if (width <= 0 || height <= 0) return null

    // One bulk setPixels beats width*height setPixel calls by orders of
    // magnitude — the old loop did half a million JNI round trips per ticket.
    val pixels = IntArray(width * height)
    for (y in 0 until height) {
        val row = y * width
        for (x in 0 until width) {
            pixels[row + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
        }
    }

    return Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply {
        setPixels(pixels, 0, width, 0, 0, width, height)
    }
}

/** Modules of white kept around the code; below 4 many readers stop locking on. */
private const val QUIET_ZONE_MODULES = 4
