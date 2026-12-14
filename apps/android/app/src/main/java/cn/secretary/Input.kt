package cn.secretary

import java.time.*

enum class Kind { TODO, NOTE, LEDGER, CONTACT, ITEM }
data class Capture(val kind: Kind, val title: String, val event: Long? = null, val notify: Long? = null,
                   val choices: List<String> = emptyList(), val lead: Int = 0)

fun classify(s: String): Kind = when {
    Regex("^(速记|笔记|记录一下)").containsMatchIn(s) -> Kind.NOTE
    Regex("抽屉|储物柜|收纳盒|库存").containsMatchIn(s) -> Kind.ITEM
    Regex("借走|借给|借了|答应|欠我|归还|还给").containsMatchIn(s) -> Kind.CONTACT
    Regex("提醒|明天|待办|[0-9一二三四五六七八九十]点").containsMatchIn(s) -> Kind.TODO
    Regex("""(?:花了?|消费|记账|支付|饭|餐|车费|买|¥|￥|\s)\s*\d+(?:\.\d+)?\s*(?:元|块)?$""").containsMatchIn(s) -> Kind.LEDGER
    else -> Kind.TODO
}

private fun numeral(raw: String): Int {
    if (raw.isEmpty()) return 0
    raw.toIntOrNull()?.let { return it }
    val s = raw.replace('两','二').replace('〇','零')
    if ('十' in s) return (if (s.startsWith("十")) 1 else numeral(s.substringBefore('十'))) * 10 + numeral(s.substringAfter('十'))
    return s.fold(0) { n, c -> n * 10 + "零一二三四五六七八九".indexOf(c) }
}

fun parseChineseTime(input: String, choice: String? = null, now: ZonedDateTime = ZonedDateTime.now(),
                     kind: Kind = classify(input.trim())): Capture {
    val text = input.trim()
    if (kind != Kind.TODO && kind != Kind.CONTACT) return Capture(kind, text)
    val early = Regex("""[，,\s]*提前(半|[\d零一二两三四五六七八九十]+)(小时|分钟)(?:提醒我|叫我)?""").find(text)
    val lead = early?.groupValues?.let { if (it[1]=="半") 30 else numeral(it[1]) * if (it[2]=="小时") 60 else 1 } ?: 0
    var body = early?.let { text.removeRange(it.range) } ?: text
    val day = Regex("""今天|明天|后天|明早|今晚|明晚|(下)?(?:周|星期)([一二三四五六日天])|([\d一二三四五六七八九十]+)月([\d零一二三四五六七八九十]+)[日号]""").find(body)
    val d = day?.value.orEmpty()
    val weekday = day?.groupValues?.get(2).orEmpty()
    val period = Regex("凌晨|早上|上午|中午|下午|晚上|傍晚").find(body)?.value.orEmpty()
    val clock = Regex("""([\d零〇一二两三四五六七八九十]+)(?:点|时|[:：])(?:(半|一刻|三刻)|([\d零〇一二两三四五六七八九十]+)分?)?""")
        .find(body.replaceFirst(d, " "))
    val am = d=="明早" || period in listOf("早上","上午")
    val pm = d=="今晚" || d=="明晚" || period in listOf("晚上","傍晚")
    val options = when {
        am -> listOf("07:00","08:00","09:00")
        pm -> listOf("18:00","20:00","21:00")
        period=="中午" -> listOf("11:30","12:00","12:30")
        period=="下午" -> listOf("13:00","15:00","16:00")
        else -> emptyList()
    }
    if (clock == null && choice == null) return Capture(kind, body, choices = options)
    val time = if (clock == null) LocalTime.parse(choice) else {
        val g = clock.groupValues
        var h = numeral(g[1])
        if (h==12 && (am || period=="凌晨")) h=0
        else if (h<12 && (pm || period=="下午" || period=="中午" ||
                (period.isEmpty() && !am && h in 1..6 && !Regex("[:：]").containsMatchIn(clock.value)))) h+=12
        LocalTime.of(h, when(g[2]) { "半" -> 30; "一刻" -> 15; "三刻" -> 45; else -> numeral(g[3]) })
    }
    var date = now.toLocalDate()
    if (weekday.isNotEmpty()) {
        val diff = "一二三四五六日".indexOf(weekday.replace("天","日")) + 1 - date.dayOfWeek.value
        date = date.plusDays((if (d.startsWith("下")) diff + 7 else (diff+7)%7).toLong())
    } else if (d.contains('月')) {
        val g = day!!.groupValues
        val md = MonthDay.of(numeral(g[3]), numeral(g[4]))
        date = LocalDate.of(date.year + (if (md < MonthDay.from(date)) 1 else 0), md.month, md.dayOfMonth)
    } else date = date.plusDays(when { d.startsWith("明") -> 1L; d=="后天" -> 2L; else -> 0L })
    var at = date.atTime(time).atZone(now.zone)
    if (at < now && (d.isEmpty() || weekday.isNotEmpty())) at = at.plusDays(if (d.isEmpty()) 1 else 7)
    require(at.toLocalTime() == time)
    val ms = at.toInstant().toEpochMilli()
    body = body.replaceFirst(d,"").replaceFirst(period,"").replaceFirst(clock?.value.orEmpty(),"")
        .replace(Regex("""^[，,\s]*(?:(?:我要|记得|提醒我|叫我)在?)*[，,\s]*|[。！!]+$"""), "").trim()
    return Capture(kind, body.ifBlank { text }, ms, ms - lead * 60000L, lead = lead)
}
