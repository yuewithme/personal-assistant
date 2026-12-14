package cn.secretary

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class UpdateTest {
    private val hash="a3".repeat(32)
    private fun manifest()=JSONObject().put("versionName","1.2").put("versionCode",3)
        .put("notes","提醒体验优化").put("sha256",hash).put("size",300000L)
    private val release=Update.read(manifest())

    @Test fun onlyANewerVersionPromptsAndDisabledNotificationsDoNotConsumeIt() {
        assertTrue(release.newer(2,0))
        assertFalse(release.newer(3,0))
        assertFalse(release.newer(4,0))
        assertFalse(release.newer(2,3))
        assertFalse(release.newer(2,4))
        assertFalse(release.shouldNotify(2,false))
        assertTrue(release.shouldNotify(2,true))
        assertFalse(release.shouldNotify(3,true))
        assertFalse(release.shouldNotify(4,true))
    }

    @Test fun rejectMalformedOffersBeforeAccessingFiles() {
        assertThrows(IllegalArgumentException::class.java) { Update.read(manifest().put("sha256","../app")) }
        assertThrows(IllegalArgumentException::class.java) { Update.read(manifest().put("size",0)) }
        assertThrows(IllegalArgumentException::class.java) { Update.read(manifest().put("size",536870913L)) }
    }

    @Test fun onlyInstallTheExactSameAppWithItsExistingSigner() {
        fun verify(pkg: String="cn.secretary", code: Long=3, installed: Long=2, size: Long=300000,
                   digest: String=hash, signatures: Set<String> = setOf("local")) =
            release.verify(pkg,"cn.secretary",installed,code,setOf("local"),signatures,size,digest)
        verify()
        assertThrows(IllegalArgumentException::class.java) { verify(pkg="other") }
        assertThrows(IllegalArgumentException::class.java) { verify(code=4) }
        assertThrows(IllegalArgumentException::class.java) { verify(installed=3) }
        assertThrows(IllegalArgumentException::class.java) { verify(size=299999) }
        assertThrows(IllegalArgumentException::class.java) { verify(digest="00".repeat(32)) }
        assertThrows(IllegalArgumentException::class.java) { verify(signatures=setOf("other")) }
        assertThrows(IllegalArgumentException::class.java) { verify(signatures=emptySet()) }
    }
}
