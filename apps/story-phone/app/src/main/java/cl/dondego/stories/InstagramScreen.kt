package cl.dondego.stories

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Intent
import android.graphics.Path
import android.graphics.Rect
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import cl.dondego.stories.script.Box
import cl.dondego.stories.script.Node
import cl.dondego.stories.script.Screen
import cl.dondego.stories.script.StoppedException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

const val INSTAGRAM = "com.instagram.android"

/** The real Instagram, read and tapped through the accessibility service. */
class InstagramScreen(
    private val service: AccessibilityService,
    private val picture: Uri,
    private val stopped: () -> Boolean,
) : Screen {
    private val bounds = service.getSystemService(WindowManager::class.java).maximumWindowMetrics.bounds
    override val width = bounds.width()
    override val height = bounds.height()

    override fun openProfile(account: String) {
        val profile = Uri.parse("https://www.instagram.com/").buildUpon().appendPath(account).build()
        start(Intent(Intent.ACTION_VIEW, profile).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK))
    }

    override fun openComposer(sourceApplication: String) {
        service.grantUriPermission(INSTAGRAM, picture, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        start(
            Intent("com.instagram.share.ADD_TO_STORY")
                .setDataAndType(picture, "image/jpeg")
                .putExtra("source_application", sourceApplication)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
        )
    }

    private fun start(intent: Intent) {
        service.startActivity(intent.setPackage(INSTAGRAM).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    override fun nodes(): List<Node> {
        val found = mutableListOf<Node>()
        service.windows.mapNotNull { it.root }
            .filter { it.packageName == INSTAGRAM }
            .forEach { collect(it, found, 0) }
        return found
    }

    private fun collect(info: AccessibilityNodeInfo, into: MutableList<Node>, depth: Int) {
        if (!info.isVisibleToUser || depth > MAX_DEPTH) return
        val box = Rect().also(info::getBoundsInScreen)
        into += Node(
            text = info.text?.toString().orEmpty(),
            description = info.contentDescription?.toString().orEmpty(),
            box = Box(box.left, box.top, box.right, box.bottom),
            editable = info.isEditable,
            focused = info.isFocused,
            handle = info,
        )
        for (index in 0 until info.childCount) info.getChild(index)?.let { collect(it, into, depth + 1) }
    }

    override fun tap(node: Node) {
        // A label is often only painted on the button around it.
        var target = node.handle as? AccessibilityNodeInfo
        repeat(BUTTON_DEPTH) {
            if (target?.isClickable == false) target = target?.parent
        }
        if (target?.isClickable == true && target?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true) return
        val (x, y) = node.box.centerX to node.box.centerY
        gesture(Path().apply { moveTo(x.toFloat(), y.toFloat()) }, TAP)
    }

    override fun type(node: Node, text: String) {
        val field = node.handle as? AccessibilityNodeInfo ?: return
        field.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        field.performAction(
            AccessibilityNodeInfo.ACTION_SET_TEXT,
            Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
            },
        )
    }

    override fun drag(fromX: Int, fromY: Int, toX: Int, toY: Int) {
        gesture(
            Path().apply {
                moveTo(fromX.toFloat(), fromY.toFloat())
                lineTo(toX.toFloat(), toY.toFloat())
            },
            DRAG,
        )
    }

    /** Returns once the finger is up. */
    private fun gesture(path: Path, millis: Long) {
        val lifted = CountDownLatch(1)
        val stroke = GestureDescription.StrokeDescription(path, 0, millis)
        val callback = object : AccessibilityService.GestureResultCallback() {
            override fun onCompleted(description: GestureDescription?) = lifted.countDown()

            override fun onCancelled(description: GestureDescription?) = lifted.countDown()
        }
        val sent = service.dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), callback, null)
        if (sent) lifted.await(millis + GESTURE_GRACE, TimeUnit.MILLISECONDS)
    }

    override fun sleep(millis: Long) {
        val until = now() + millis
        while (now() < until) {
            if (stopped()) throw StoppedException()
            SystemClock.sleep(minOf(STOP_CHECK, until - now()).coerceAtLeast(1))
        }
        if (stopped()) throw StoppedException()
    }

    override fun now() = SystemClock.elapsedRealtime()

    private companion object {
        const val MAX_DEPTH = 60
        const val BUTTON_DEPTH = 4
        const val TAP = 60L
        /** Slow enough to be a drag and not a throw. */
        const val DRAG = 1_000L
        const val GESTURE_GRACE = 3_000L
        const val STOP_CHECK = 100L
    }
}
