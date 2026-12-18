package com.whattomine.telemetry

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.net.URL
import java.util.Locale

data class MinerIpTarget(
    val id: String,
    val name: String,
    val host: String,
    val port: Int,
    val protocol: String,
    val target: String,
    val model: String,
)

data class LiveMinerReading(
    val id: String,
    val name: String,
    val host: String,
    val port: Int,
    val protocol: String,
    val model: String,
    val online: Boolean,
    val status: String,
    val hashrateDisplay: String,
    val tempMaxC: Double?,
    val fanAvgRpm: Int?,
    val powerW: Double?,
    val poolUrl: String?,
    val error: String?,
    val checkedAt: String,
)

/**
 * Direct LAN miner telemetry poller over CGMiner/BMMiner TCP 4028 or HTTP JSON.
 * Never fabricates live readings: unreachable miners return OFFLINE with error details.
 */
object MinerIpPoller {

    fun parseTarget(rawTarget: String, customName: String = "", model: String = "Bitmain Antminer Z15 Pro"): MinerIpTarget {
        val raw = rawTarget.trim()
        require(raw.isNotEmpty()) { "Miner IP or URL required" }

        val cleanModel = model.trim().ifBlank { "Antminer / ASIC" }
        if (raw.startsWith("http://") || raw.startsWith("https://")) {
            val uri = URI(raw)
            val host = uri.host ?: error("Invalid miner URL")
            val port = if (uri.port > 0) uri.port else if (uri.scheme == "https") 443 else 80
            val id = "$host:$port"
            return MinerIpTarget(
                id = id,
                name = customName.trim().ifBlank { host },
                host = host,
                port = port,
                protocol = "http",
                target = raw,
                model = cleanModel,
            )
        }

        var host = raw
        var port = 4028
        if (raw.count { it == ':' } == 1) {
            val parts = raw.split(':')
            host = parts[0].trim()
            port = parts[1].trim().toIntOrNull() ?: 4028
        }
        val proto = if (port in listOf(80, 443, 8080, 8081)) "http" else "cgminer"
        return MinerIpTarget(
            id = "$host:$port",
            name = customName.trim().ifBlank { host },
            host = host,
            port = port,
            protocol = proto,
            target = if (proto == "http") "http://$host:$port" else host,
            model = cleanModel,
        )
    }

    fun parseCgminerJson(target: MinerIpTarget, rawText: String, checkedAt: String): LiveMinerReading {
        val cleaned = rawText.replace("\u0000", "").trim()
        val root = JSONObject(cleaned)

        val summaryObj = extractFirstObject(root, "summary", "SUMMARY")
        val statsRows = extractObjectList(root, "stats", "STATS")
        val poolRows = extractObjectList(root, "pools", "POOLS")

        val hashrateDisplay = extractHashrate(summaryObj, statsRows)
        val temps = mutableListOf<Double>()
        val fans = mutableListOf<Int>()
        var powerW: Double? = null
        var detectedModel: String? = null

        for (row in statsRows) {
            if (detectedModel == null) {
                detectedModel = row.optString("Type").ifBlank { row.optString("Miner") }.ifBlank { null }
            }
            val keys = row.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val kl = key.lowercase(Locale.US)
                val vStr = row.optString(key).trim()
                if (vStr.isEmpty() || vStr == "0") continue
                when {
                    kl.matches(Regex("^temp\\d*(_\\d+)?$|^temp_(chip|pcb|board)\\d*$|^temperature$")) -> {
                        val tv = vStr.split('-')[0].toDoubleOrNull()
                        if (tv != null && tv > 0 && tv < 145) temps.add(tv)
                    }
                    kl.matches(Regex("^fan\\d+$")) -> {
                        val fv = vStr.toDoubleOrNull()?.toInt()
                        if (fv != null && fv > 0) fans.add(fv)
                    }
                    powerW == null && kl in setOf("chain_power", "power", "watt", "watts") -> {
                        val pv = vStr.replace(Regex("[^0-9.]"), "").toDoubleOrNull()
                        if (pv != null && pv > 0) powerW = pv
                    }
                }
            }
        }

        val activePool = poolRows.firstOrNull { it.optString("Status").equals("Alive", ignoreCase = true) }
            ?: poolRows.firstOrNull()

        return LiveMinerReading(
            id = target.id,
            name = target.name,
            host = target.host,
            port = target.port,
            protocol = target.protocol,
            model = detectedModel ?: target.model,
            online = true,
            status = if (hashrateDisplay != "—") "ONLINE" else "IDLE",
            hashrateDisplay = hashrateDisplay,
            tempMaxC = temps.maxOrNull(),
            fanAvgRpm = if (fans.isNotEmpty()) fans.sum() / fans.size else null,
            powerW = powerW,
            poolUrl = activePool?.optString("URL")?.ifBlank { null },
            error = null,
            checkedAt = checkedAt,
        )
    }

    private fun extractFirstObject(root: JSONObject, lowerKey: String, upperKey: String): JSONObject {
        val list = extractObjectList(root, lowerKey, upperKey)
        return list.firstOrNull() ?: JSONObject()
    }

    private fun extractObjectList(root: JSONObject, lowerKey: String, upperKey: String): List<JSONObject> {
        val direct = root.optJSONArray(upperKey)
        if (direct != null) {
            return buildList {
                for (i in 0 until direct.length()) {
                    direct.optJSONObject(i)?.let { add(it) }
                }
            }
        }
        val nested = root.optJSONArray(lowerKey) ?: return emptyList()
        return buildList {
            for (i in 0 until nested.length()) {
                val block = nested.optJSONObject(i) ?: continue
                val inner = block.optJSONArray(upperKey) ?: continue
                for (j in 0 until inner.length()) {
                    inner.optJSONObject(j)?.let { add(it) }
                }
            }
        }
    }

    private fun extractHashrate(summary: JSONObject, stats: List<JSONObject>): String {
        val candidates = listOf(
            "Sol/s" to (summary.optString("Sol/s").ifBlank { summary.optString("sol_s") }),
            "kSol/s" to (summary.optString("KHS 5s").ifBlank { summary.optString("KHS av") }),
            "MH/s" to (summary.optString("MHS 5s").ifBlank { summary.optString("MHS av") }),
            "GH/s" to (summary.optString("GHS 5s").ifBlank { summary.optString("GHS av") }),
        ) + stats.flatMap { row ->
            listOf("GH/s" to (row.optString("GHS 5s").ifBlank { row.optString("GHS av") }))
        }

        for ((unit, raw) in candidates) {
            val num = raw.replace(",", "").trim().toDoubleOrNull() ?: continue
            if (unit == "GH/s" && num >= 1000) {
                return String.format(Locale.US, "%.2f TH/s", num / 1000.0)
            }
            return String.format(Locale.US, "%.2f %s", num, unit)
        }
        return "—"
    }

    fun pollOne(target: MinerIpTarget, nowLabel: String): LiveMinerReading {
        return try {
            val resolved = InetAddress.getByName(target.host)
            require(!resolved.isLinkLocalAddress && !resolved.isMulticastAddress && !resolved.isAnyLocalAddress) {
                "Restricted miner host blocked"
            }
            if (target.protocol == "http") {
                val urlStr = if (target.target.startsWith("http")) target.target else "http://${target.host}:${target.port}/api/v1/summary"
                val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 2500
                    readTimeout = 2500
                    instanceFollowRedirects = false
                    requestMethod = "GET"
                    setRequestProperty("Accept", "application/json")
                }
                val body = try {
                    val code = conn.responseCode
                    if (code !in 200..299) {
                        throw IllegalStateException("HTTP $code")
                    }
                    conn.inputStream.bufferedReader().use { it.readText() }
                } finally {
                    conn.disconnect()
                }
                val obj = JSONObject(body)
                if (obj.has("SUMMARY") || obj.has("STATS") || obj.has("summary")) {
                    parseCgminerJson(target, body, nowLabel)
                } else {
                    val hr = obj.optString("hashrate").ifBlank { "—" }
                    LiveMinerReading(
                        id = target.id,
                        name = target.name,
                        host = target.host,
                        port = target.port,
                        protocol = target.protocol,
                        model = obj.optString("model").ifBlank { target.model },
                        online = true,
                        status = obj.optString("status", "ONLINE").uppercase(Locale.US),
                        hashrateDisplay = hr,
                        tempMaxC = if (obj.has("temp_c")) obj.optDouble("temp_c") else null,
                        fanAvgRpm = if (obj.has("fan_rpm")) obj.optInt("fan_rpm") else null,
                        powerW = if (obj.has("power_w")) obj.optDouble("power_w") else null,
                        poolUrl = obj.optString("pool_url").ifBlank { null },
                        error = null,
                        checkedAt = nowLabel,
                    )
                }
            } else {
                Socket().use { sock ->
                    sock.soTimeout = 2500
                    sock.connect(InetSocketAddress(target.host, target.port), 2500)
                    sock.getOutputStream().write("{\"command\":\"summary+stats+pools\"}\n".toByteArray(Charsets.UTF_8))
                    sock.getOutputStream().flush()
                    val buf = ByteArrayOutputStream()
                    val chunk = ByteArray(2048)
                    val input = sock.getInputStream()
                    while (true) {
                        val read = try {
                            input.read(chunk)
                        } catch (_: Exception) {
                            -1
                        }
                        if (read <= 0) break
                        buf.write(chunk, 0, read)
                        if (chunk[read - 1].toInt() == 0 || chunk[read - 1].toInt() == 10) break
                    }
                    parseCgminerJson(target, buf.toString(Charsets.UTF_8), nowLabel)
                }
            }
        } catch (e: Exception) {
            LiveMinerReading(
                id = target.id,
                name = target.name,
                host = target.host,
                port = target.port,
                protocol = target.protocol,
                model = target.model,
                online = false,
                status = "OFFLINE",
                hashrateDisplay = "OFFLINE",
                tempMaxC = null,
                fanAvgRpm = null,
                powerW = null,
                poolUrl = null,
                error = e.message ?: e.javaClass.simpleName,
                checkedAt = nowLabel,
            )
        }
    }

    fun pollAll(context: Context): List<LiveMinerReading> {
        val targets = TelemetryStore.loadMinerTargets(context)
        if (targets.isEmpty()) return emptyList()
        val now = TelemetryStore.formatTime(System.currentTimeMillis())
        return targets.map { pollOne(it, now) }
    }
}
