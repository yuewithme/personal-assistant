package cn.secretary

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.*
import javax.crypto.AEADBadTagException

class ContractTest {
    private val vectors=JSONObject(javaClass.getResourceAsStream("/wire.json")!!.bufferedReader().readText())
    private fun bytes(n: Int, offset: Int)=ByteArray(n) { (it+offset).toByte() }
    private val salt=bytes(32,64)
    private fun key(purpose: String, reverse: Boolean=false): ByteArray {
        // Deterministic test scalars 00..1f / 20..3f, PKCS#8. Never used by app identities.
        val pkcs8="302e020100300506032b656e04220420".chunked(2).map { it.toInt(16).toByte() }.toByteArray()
        return Wire.derive(Wire.privateKey(pkcs8+bytes(32,if(reverse)32 else 0)),
            vectors.getString(if(reverse)"a" else "b"),salt,purpose)
    }
    @Test fun fixedNodeHandshake() {
        val k=key("lan")
        assertEquals(vectors.getString("lan"),k.hex())
        assertArrayEquals(key("lan",true),k)
        val bytes=vectors.getString("auth").toByteArray()
        val packet=Wire.seal(k,bytes,"request/0",bytes(12,128))
        assertEquals(vectors.getString("packet"),packet.b64())
        assertArrayEquals(bytes,Wire.open(k,packet,"request/0"))
        assertThrows(AEADBadTagException::class.java) { Wire.open(k,packet,"response/0") }
        assertThrows(AEADBadTagException::class.java) { Wire.open(k,packet,"request/1") }
    }
    @Test fun splitReverseAndAuthenticate() {
        val k=key("mailbox")
        assertEquals(vectors.getString("mailbox"),k.hex())
        val message=("{\"note\":\""+"测试".repeat(12000)+"\"}").toByteArray()
        var i=0
        val aad="[\"phone\",\"pc\"]"
        val parts=Wire.pack(k,salt,aad,message,bytes(16,96)) { bytes(12,128+12*i++) }.toList()
        assertEquals(2,parts.size)
        parts.forEachIndexed { index, packet ->
            assertTrue(packet.size<65536)
            assertEquals(vectors.getJSONArray("chunks").getString(index),digest(packet))
        }
        val plain=parts.reversed().map { Wire.unpack(key("mailbox",true),aad,it) }.sortedBy { it.index }
        assertEquals(2,plain.first().count)
        assertEquals(plain.first().id,plain.last().id)
        assertArrayEquals(message,plain[0].data+plain[1].data)
        val bad=parts[0].clone()
        bad[70]=(bad[70].toInt() xor 1).toByte()
        assertThrows(AEADBadTagException::class.java) { Wire.unpack(k,aad,bad) }
        assertThrows(AEADBadTagException::class.java) { Wire.unpack(k,"[\"pc\",\"phone\"]",parts[0]) }
    }
    private val today=ZonedDateTime.of(2026,12,14,9,0,0,0,ZoneId.of("Asia/Shanghai"))
    private fun input(text: String,choice: String?=null)=parseChineseTime(text,choice,today)
    @Test fun honestTime() {
        assertEquals(listOf(Kind.TODO,Kind.NOTE,Kind.LEDGER,Kind.ITEM,Kind.CONTACT),
            listOf("买五金铰链","速记 尺寸","午餐 35","书桌抽屉 2根跳线","林总借走充电器").map(::classify))
        assertNull(input("买五金铰链").notify)
        assertEquals(listOf("18:00","20:00","21:00"),input("明晚拿快递").choices)
        assertEquals(today.plusDays(1).withHour(20).toInstant().toEpochMilli(),input("明晚拿快递","20:00").notify)
        assertEquals(today.plusDays(3).withHour(14).toInstant().toEpochMilli(),input("周四两点问安装").event)
        val c=input("我要在明天下午三点一刻开会，提前半小时叫我")
        assertEquals("开会",c.title)
        assertEquals(today.plusDays(1).withHour(15).withMinute(15).toInstant().toEpochMilli(),c.event)
        assertEquals(1800000L,c.event!!-c.notify!!)
    }
    private val t=Reminder("task","机密事项",event_time_ms=100L,notify_time_ms=100L,latest_op_id="base",updated_at_ms=1)
    @Test fun alarmPermissionsAndSequence() {
        assertEquals("PERMISSION_BLOCKED",mode(false,true))
        assertEquals("INEXACT_FALLBACK",mode(true,false))
        assertEquals("EXACT",mode(true,true))
        val blocked=ack(t,null,"PERMISSION_BLOCKED",2,10)
        val applied=t.withAck(blocked,"phone")
        assertNull(applied.actual_notify_time_ms)
        assertEquals(applied,applied.withAck(ack(t,100,"EXACT",1,30),"phone"))
        assertEquals("EXACT",applied.withAck(ack(t,100,"EXACT",3,10),"phone").schedule_mode)
        assertThrows(IllegalArgumentException::class.java) { ack(t,null,"EXACT",2) }
    }
    @Test fun twoHeadsAndDecision() {
        val base=t.change("RESCHEDULE","a",200).withAck(ack(t.change("RESCHEDULE","a",200),200,"EXACT",3),"phone")
        val second=t.change("RESCHEDULE","b",300)
        val fork=merge(base,"phone",second,"pc")
        assertEquals(2,fork.forks.size)
        assertEquals("a",fork.scheduled_op_id)
        assertEquals(200L,fork.actual_notify_time_ms)
        val next=fork.change("RESOLVE_CONFLICT","new",300)
        assertThrows(IllegalArgumentException::class.java) { merge(fork,"phone",next,"pc",listOf("a","old")) }
        val result=merge(fork,"phone",next,"pc",listOf("b","a"))
        assertNull(result.conflict_fork_json)
        assertEquals("new",result.latest_op_id)
        assertEquals(300L,result.notify_time_ms)
        assertEquals(result,Reminder.read(result.json()))
        assertEquals(listOf(1L..1L,3L..5L),missing(0,listOf(6,2,6)))
        assertEquals(emptyList<LongRange>(),missing(6,emptyList()))
    }
    @Test fun groupedScreens() {
        val a=Entry("a","SCREENSHOT",1,1,group_uid="album",origin_device_id="p",latest_op_id="x",updated_at_ms=1)
        val b=a.copy(record_uid="b",group_uid=null,captured_at_ms=15001)
        assertEquals("album",group(a,b))
        assertEquals("b",group(a,b.copy(captured_at_ms=15002)))
        assertEquals("b",group(a,b.copy(project_uid="project")))
        assertEquals("b",group(a,b.copy(origin_device_id="other")))
    }
    @Test fun lockscreenAndDismiss() {
        assertEquals("个人秘书 · 1 项到期提醒",notificationText(t,false))
        assertEquals(t.title,notificationText(t,true))
        val dismissed=t.change("DISMISS","swipe")
        assertFalse(dismissed.closed)
        assertEquals("DISMISSED_UNRESOLVED",dismissed.status)
        assertTrue(dismissed.change("COMPLETE","done").closed)
    }
    @Test fun adjustedDays() {
        val data=JSONObject("""{"year":2026,"days":[{"date":"2026-02-15","isOffDay":false},{"date":"2026-02-18","isOffDay":true}]}""")
        assertTrue(workday(data,LocalDate.of(2026,2,15)))
        assertFalse(workday(data,LocalDate.of(2026,2,18)))
        assertThrows(IllegalArgumentException::class.java) { workday(data,LocalDate.of(2029,2,1)) }
    }
}
