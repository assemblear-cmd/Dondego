package cl.dondego.stories.script

data class Box(val left: Int, val top: Int, val right: Int, val bottom: Int) {
    val width get() = right - left
    val height get() = bottom - top
    val centerX get() = (left + right) / 2
    val centerY get() = (top + bottom) / 2
}

/** Something on Instagram's screen: what it says, and where it is. */
class Node(
    val text: String,
    val description: String,
    val box: Box,
    val editable: Boolean = false,
    val focused: Boolean = false,
    /** What the screen needs to act on it. */
    val handle: Any? = null,
)

/** Instagram on the phone, as the script sees it. Tests put their own in its place. */
interface Screen {
    val width: Int
    val height: Int

    fun openProfile(account: String)

    fun openComposer(sourceApplication: String)

    /** What is visible in Instagram's windows now; empty when another app is in front. */
    fun nodes(): List<Node>

    fun tap(node: Node)

    fun type(node: Node, text: String)

    fun drag(fromX: Int, fromY: Int, toX: Int, toY: Int)

    /** Throws [StoppedException] once the owner has asked to stop. */
    fun sleep(millis: Long)

    fun now(): Long
}

/** The owner pressed "stop". */
class StoppedException : Exception("Остановлено на телефоне")

/** Instagram did not show what the script was waiting for. */
class StuckException(message: String, val screen: String) : Exception(message)
