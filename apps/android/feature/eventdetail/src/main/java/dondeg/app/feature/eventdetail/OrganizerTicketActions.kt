package dondeg.app.feature.eventdetail

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import java.io.File
import java.io.FileOutputStream

internal fun organizerTicketQr(payload: String): Bitmap? {
    val matrix = runCatching {
        QRCodeWriter().encode(
            payload,
            BarcodeFormat.QR_CODE,
            720,
            720,
            mapOf(
                EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.Q,
                EncodeHintType.MARGIN to 4,
                EncodeHintType.CHARACTER_SET to "UTF-8",
            ),
        )
    }.getOrNull() ?: return null
    val pixels = IntArray(matrix.width * matrix.height)
    for (y in 0 until matrix.height) {
        for (x in 0 until matrix.width) {
            pixels[y * matrix.width + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
        }
    }
    return Bitmap.createBitmap(matrix.width, matrix.height, Bitmap.Config.ARGB_8888).apply {
        setPixels(pixels, 0, matrix.width, 0, 0, matrix.width, matrix.height)
    }
}

/** Saves to the public Pictures/DondeGO collection on modern Android. */
internal fun saveOrganizerTicket(context: Context, bitmap: Bitmap, ticketId: String): Boolean =
    runCatching {
        val filename = "dondego-ticket-$ticketId.png"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, filename)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/DondeGO")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                ?: return@runCatching false
            resolver.openOutputStream(uri)?.use { output ->
                if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) return@runCatching false
            } ?: return@runCatching false
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            true
        } else {
            // App-owned Pictures needs no broad storage permission on API 26–28.
            val directory = File(context.getExternalFilesDir(Environment.DIRECTORY_PICTURES), "DondeGO")
            directory.mkdirs()
            FileOutputStream(File(directory, filename)).use { output ->
                bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)
            }
        }
    }.getOrDefault(false)

/** Opens the user's share sheet with the QR attached so their own mail app sends it. */
internal fun emailOrganizerTicket(
    context: Context,
    bitmap: Bitmap,
    ticketId: String,
    attendeeName: String,
    chooserTitle: String,
): Boolean = runCatching {
    val directory = File(context.cacheDir, "shared_tickets").apply { mkdirs() }
    val file = File(directory, "dondego-ticket-$ticketId.png")
    FileOutputStream(file).use { output ->
        check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, output))
    }
    val uri: Uri = FileProvider.getUriForFile(
        context,
        "${context.packageName}.fileprovider",
        file,
    )
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_SUBJECT, "DondeGO ticket — $attendeeName")
        putExtra(Intent.EXTRA_TEXT, "Ticket for $attendeeName\nhttps://dondego.cl")
        clipData = android.content.ClipData.newUri(context.contentResolver, file.name, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(Intent.createChooser(intent, chooserTitle))
    true
}.getOrDefault(false)
