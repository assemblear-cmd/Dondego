package cl.dondego.stories.script

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class StoryScriptTest {
    private val ui = Ui(
        sourceApplication = "dondego",
        stickerSearch = "link",
        ownProfile = listOf("Edit profile", "Editar perfil"),
        stickers = listOf("Stickers", "Pegatinas"),
        linkSticker = listOf("Link Sticker", "Link", "Enlace"),
        stickerText = listOf("Customize sticker text", "Personalizar texto del sticker"),
        done = listOf("Done", "Listo"),
        placedSticker = listOf("Sticker."),
        share = listOf("Your story", "Tu historia"),
    )
    private val draft = Draft(
        id = "d1",
        title = "El Cascanueces",
        account = "dondego_santiago",
        rehearsal = false,
        imageUrl = "https://host.test/story.jpg",
        linkUrl = "https://seller.test/events/1?a=b",
        linkText = "Entradas e información",
        linkTop = 1470,
        stickerHeight = 150,
        ui = ui,
    )
    private var asked = 0

    private fun run(instagram: FakeInstagram, draft: Draft = this.draft, mayShare: Boolean = true) =
        StoryScript(instagram, draft) {
            asked += 1
            assertEquals("asked only once all is in place", 0, instagram.shared)
            mayShare
        }.run()

    private fun stuck(instagram: FakeInstagram, draft: Draft = this.draft): StuckException {
        try {
            run(instagram, draft)
        } catch (error: StuckException) {
            return error
        }
        fail("the script should have given up")
        throw AssertionError()
    }

    /** The sticker is inside the room the picture leaves for it, give or take the slack. */
    private fun assertInPlace(instagram: FakeInstagram) {
        val scale = instagram.picture.width / 1080f
        val middle = instagram.picture.top + (draft.linkTop + draft.stickerHeight / 2) * scale
        assertEquals(middle, instagram.sticker!!.centerY.toFloat(), 30 * scale + 1)
    }

    @Test
    fun `shares the story once, with the event's own link below the poster`() {
        val instagram = FakeInstagram()
        assertEquals(Outcome.SHARED, run(instagram))
        assertEquals(1, instagram.shared)
        assertEquals(1, asked)
        assertEquals(draft.linkUrl, instagram.url)
        assertEquals("ENTRADAS E INFORMACIÓN", instagram.stickerSays)
        assertInPlace(instagram)
    }

    @Test
    fun `finds its way in Spanish`() {
        val words = FakeInstagram.Words(
            "Pegatinas", "Enlace", "Listo", "Personalizar texto del sticker", "Tu historia", "Editar perfil",
        )
        val instagram = FakeInstagram(words = words)
        assertEquals(Outcome.SHARED, run(instagram))
        assertInPlace(instagram)
    }

    @Test
    fun `searches for the link sticker when it is not in sight`() {
        val instagram = FakeInstagram().apply { linkInTray = false }
        assertEquals(Outcome.SHARED, run(instagram))
        assertEquals(draft.linkUrl, instagram.url)
    }

    @Test
    fun `lets the sticker show the seller's address when its text cannot be changed`() {
        val instagram = FakeInstagram(words = FakeInstagram.Words(customText = null))
        assertEquals(Outcome.SHARED, run(instagram))
        assertEquals("SELLER.TEST", instagram.stickerSays)
        assertInPlace(instagram)
    }

    @Test
    fun `measures by the picture when Instagram shows its outline`() {
        val instagram = FakeInstagram().apply { pictureIsNamed = true }
        run(instagram)
        assertInPlace(instagram)
    }

    @Test
    fun `stops a rehearsal before the last tap`() {
        val instagram = FakeInstagram()
        assertEquals(Outcome.REHEARSED, run(instagram, draft.copy(rehearsal = true)))
        assertEquals(0, instagram.shared)
        assertEquals(0, asked)
        assertEquals(FakeInstagram.At.EDITOR, instagram.at)
        assertInPlace(instagram)
    }

    @Test
    fun `does not share what the site has taken back`() {
        val instagram = FakeInstagram()
        assertEquals(Outcome.TAKEN_BACK, run(instagram, mayShare = false))
        assertEquals(0, instagram.shared)
    }

    @Test
    fun `goes no further when another account is open`() {
        val instagram = FakeInstagram(signedInAs = "serg.example")
        assertTrue(stuck(instagram).message!!.contains("@dondego_santiago"))
        assertEquals(FakeInstagram.At.PROFILE, instagram.at)
    }

    @Test
    fun `does not share without a link, and says what was on the screen`() {
        val instagram = FakeInstagram().apply { refusesLink = true }
        assertTrue(stuck(instagram).screen.contains("[поле] https://seller.test"))
        assertEquals(0, instagram.shared)
    }

    @Test
    fun `does not share a sticker that stayed on the poster`() {
        val instagram = FakeInstagram().apply { sticky = true }
        assertTrue(stuck(instagram).message!!.contains("не встал под афишу"))
        assertEquals(0, instagram.shared)
    }

    @Test
    fun `names the control that Instagram renamed`() {
        val instagram = FakeInstagram(words = FakeInstagram.Words(stickers = "Add-ons"))
        val error = stuck(instagram)
        assertTrue(error.message!!.contains("редактор"))
        assertTrue(error.screen.contains("Add-ons"))
    }

    @Test
    fun `never taps share twice`() {
        val instagram = FakeInstagram().apply { closesAfterSharing = false }
        assertTrue(stuck(instagram).message!!.contains("закрытия"))
        assertEquals(1, instagram.shared)
    }

    @Test
    fun `gives up well inside the time the site allows`() {
        val instagram = FakeInstagram().apply { refusesLink = true }
        stuck(instagram)
        assertTrue(instagram.now() < 5 * 60_000L)
        assertFalse(StoryScript.LIMIT >= 5 * 60_000L)
    }
}
