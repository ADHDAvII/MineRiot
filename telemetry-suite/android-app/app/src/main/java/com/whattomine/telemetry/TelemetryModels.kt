package com.whattomine.telemetry

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class TickerItem(
    val symbol: String,
    val price: String,
    val change: String,
    val tag: String = "",
    val range24h: String = "",
)

data class HardwareTelemetryItem(
    val category: String,
    val model: String,
    val hashrate: String,
    val priceBreakEven: String,
    val efficiency: String,
    val revenue: String,
    val profit: String,
    val topCoinSummary: String,
    val topCoinsRevenue: String,
    val topCoinsProfit: String,
)

data class CustomRepoItem(
    val title: String,
    val subtitle: String,
    val summary: String,
    val details: String,
)

data class TelemetrySnapshot(
    val updatedAtMs: Long,
    val updatedLabel: String,
    val tickers: List<TickerItem>,
    val miners: List<HardwareTelemetryItem>,
    val gpus: List<HardwareTelemetryItem>,
    val customItems: List<CustomRepoItem> = emptyList(),
    val mineriotItems: List<CustomRepoItem> = emptyList(),
    val error: String? = null,
)

enum class ThemeMode {
    AMOLED,
    DARK,
    LIGHT,
    TRANSPARENT;

    companion object {
        fun fromRaw(raw: String?): ThemeMode {
            return entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: AMOLED
        }
    }
}

enum class AccentPalette(val label: String, val hex: String) {
    EMERALD("Emerald", "#10B981"),
    OCEAN("Ocean", "#3B82F6"),
    SUNSET("Sunset", "#F59E0B"),
    VIOLET("Violet", "#8B5CF6");

    companion object {
        fun fromRaw(raw: String?): AccentPalette {
            return entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: EMERALD
        }
    }
}

object TelemetryStore {
    private const val PREFS = "whattomine_telemetry_prefs"
    private const val KEY_SNAPSHOT = "latest_snapshot_v2"
    private const val KEY_INTERVAL = "refresh_interval_sec"
    private const val KEY_THEME = "theme_mode"
    private const val KEY_ACCENT = "accent_palette"
    private const val KEY_GLASS_ALPHA = "glass_alpha_pct"
    private const val KEY_CUSTOM_REPO_URL = "custom_repo_url"
    private const val KEY_CUSTOM_REPO_NAME = "custom_repo_name"
    private const val KEY_ZIP_ITEMS = "local_zip_items"
    private const val KEY_ZIP_NAME = "local_zip_filename"
    private const val KEY_MINER_TARGETS = "miner_ip_targets_v1"
    private const val KEY_LIVE_MINERS = "live_miner_readings_v1"

    fun saveThemeMode(context: Context, mode: ThemeMode) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_THEME, mode.name)
            .apply()
    }

    fun getThemeMode(context: Context): ThemeMode {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_THEME, ThemeMode.AMOLED.name)
        return ThemeMode.fromRaw(raw)
    }

    fun saveAccentPalette(context: Context, accent: AccentPalette) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ACCENT, accent.name)
            .apply()
    }

    fun getAccentPalette(context: Context): AccentPalette {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ACCENT, AccentPalette.EMERALD.name)
        return AccentPalette.fromRaw(raw)
    }

    fun saveGlassAlpha(context: Context, percent: Int) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_GLASS_ALPHA, percent.coerceIn(15, 85))
            .apply()
    }

    fun getGlassAlpha(context: Context): Int {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getInt(KEY_GLASS_ALPHA, 40)
    }

    fun saveCustomRepo(context: Context, name: String, url: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_CUSTOM_REPO_NAME, name.trim().ifBlank { "My Devices / Repo" })
            .putString(KEY_CUSTOM_REPO_URL, url.trim())
            .apply()
    }

    fun getCustomRepoUrl(context: Context): String {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_CUSTOM_REPO_URL, "") ?: ""
    }

    fun getCustomRepoName(context: Context): String {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_CUSTOM_REPO_NAME, "My Devices / Repo") ?: "My Devices / Repo"
    }

    fun saveZipItems(context: Context, items: List<CustomRepoItem>) {
        val arr = JSONArray().apply {
            items.forEach { c ->
                put(JSONObject().apply {
                    put("title", c.title)
                    put("subtitle", c.subtitle)
                    put("summary", c.summary)
                    put("details", c.details)
                })
            }
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ZIP_ITEMS, arr.toString())
            .apply()
    }

    fun loadZipItems(context: Context): List<CustomRepoItem> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_ZIP_ITEMS, null) ?: return emptyList()
        return parseCustomItems(JSONArray(raw))
    }

    fun saveZipFileName(context: Context, name: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_ZIP_NAME, name.trim())
            .apply()
    }

    fun getZipFileName(context: Context): String {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_ZIP_NAME, "") ?: ""
    }

    fun saveIntervalSeconds(context: Context, seconds: Int) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_INTERVAL, seconds.coerceAtLeast(15))
            .apply()
    }

    fun getIntervalSeconds(context: Context): Int {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getInt(KEY_INTERVAL, 60)
    }

    private fun itemsToJson(items: List<HardwareTelemetryItem>): JSONArray {
        return JSONArray().apply {
            items.forEach { item ->
                put(JSONObject().apply {
                    put("category", item.category)
                    put("model", item.model)
                    put("hashrate", item.hashrate)
                    put("priceBreakEven", item.priceBreakEven)
                    put("efficiency", item.efficiency)
                    put("revenue", item.revenue)
                    put("profit", item.profit)
                    put("topCoinSummary", item.topCoinSummary)
                    put("topCoinsRevenue", item.topCoinsRevenue)
                    put("topCoinsProfit", item.topCoinsProfit)
                })
            }
        }
    }

    private fun parseItems(arr: JSONArray?, defaultCategory: String): List<HardwareTelemetryItem> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                add(
                    HardwareTelemetryItem(
                        category = o.optString("category", defaultCategory).ifBlank { defaultCategory },
                        model = o.optString("model"),
                        hashrate = o.optString("hashrate"),
                        priceBreakEven = o.optString("priceBreakEven"),
                        efficiency = o.optString("efficiency"),
                        revenue = o.optString("revenue", "—"),
                        profit = o.optString("profit", "—"),
                        topCoinSummary = o.optString("topCoinSummary", o.optString("topCoins")),
                        topCoinsRevenue = o.optString("topCoinsRevenue", "—"),
                        topCoinsProfit = o.optString("topCoinsProfit", o.optString("topCoins", "—")),
                    )
                )
            }
        }
    }

    private fun parseCustomItems(arr: JSONArray?): List<CustomRepoItem> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                add(
                    CustomRepoItem(
                        title = o.optString("title"),
                        subtitle = o.optString("subtitle"),
                        summary = o.optString("summary"),
                        details = o.optString("details"),
                    )
                )
            }
        }
    }

    fun saveSnapshot(context: Context, snapshot: TelemetrySnapshot) {
        val root = JSONObject().apply {
            put("updatedAtMs", snapshot.updatedAtMs)
            put("updatedLabel", snapshot.updatedLabel)
            put("error", snapshot.error ?: JSONObject.NULL)
            put("tickers", JSONArray().apply {
                snapshot.tickers.forEach { t ->
                    put(JSONObject().apply {
                        put("symbol", t.symbol)
                        put("price", t.price)
                        put("change", t.change)
                        put("tag", t.tag)
                        put("range24h", t.range24h)
                    })
                }
            })
            put("miners", itemsToJson(snapshot.miners))
            put("gpus", itemsToJson(snapshot.gpus))
            put("customItems", JSONArray().apply {
                snapshot.customItems.forEach { c ->
                    put(JSONObject().apply {
                        put("title", c.title)
                        put("subtitle", c.subtitle)
                        put("summary", c.summary)
                        put("details", c.details)
                    })
                }
            })
            put("mineriotItems", JSONArray().apply {
                snapshot.mineriotItems.forEach { c ->
                    put(JSONObject().apply {
                        put("title", c.title)
                        put("subtitle", c.subtitle)
                        put("summary", c.summary)
                        put("details", c.details)
                    })
                }
            })
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SNAPSHOT, root.toString())
            .apply()
    }

    fun loadSnapshot(context: Context): TelemetrySnapshot? {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_SNAPSHOT, null) ?: return null
        return parseFromJson(raw)
    }

    fun parseFromJson(rawJson: String): TelemetrySnapshot? {
        return try {
            val root = JSONObject(rawJson)
            val tickersArr = root.optJSONArray("tickers") ?: JSONArray()
            val tickers = buildList {
                for (i in 0 until tickersArr.length()) {
                    val o = tickersArr.getJSONObject(i)
                    add(
                        TickerItem(
                            symbol = o.optString("symbol"),
                            price = o.optString("price"),
                            change = o.optString("change"),
                            tag = o.optString("tag"),
                            range24h = o.optString("range24h"),
                        )
                    )
                }
            }
            val miners = parseItems(root.optJSONArray("miners"), "ASIC")
            val gpus = parseItems(root.optJSONArray("gpus"), "GPU")
            val customItems = parseCustomItems(root.optJSONArray("customItems"))
            val mineriotItems = parseCustomItems(root.optJSONArray("mineriotItems"))
            val updatedAt = root.optLong("updatedAtMs", System.currentTimeMillis())
            val label = root.optString("updatedLabel").ifBlank { formatTime(updatedAt) }
            val err = if (root.isNull("error")) null else root.optString("error").ifBlank { null }
            TelemetrySnapshot(updatedAt, label, tickers, miners, gpus, customItems, mineriotItems, err)
        } catch (_: Exception) {
            null
        }
    }

    fun formatTime(epochMs: Long): String {
        return SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date(epochMs))
    }

    fun saveMinerTargets(context: Context, targets: List<MinerIpTarget>) {
        val arr = JSONArray().apply {
            targets.forEach { t ->
                put(JSONObject().apply {
                    put("id", t.id)
                    put("name", t.name)
                    put("host", t.host)
                    put("port", t.port)
                    put("protocol", t.protocol)
                    put("target", t.target)
                    put("model", t.model)
                })
            }
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_MINER_TARGETS, arr.toString())
            .apply()
    }

    fun loadMinerTargets(context: Context): List<MinerIpTarget> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_MINER_TARGETS, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        MinerIpTarget(
                            id = o.optString("id"),
                            name = o.optString("name"),
                            host = o.optString("host"),
                            port = o.optInt("port", 4028),
                            protocol = o.optString("protocol", "cgminer"),
                            target = o.optString("target"),
                            model = o.optString("model", "Bitmain Antminer Z15 Pro"),
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun addMinerTarget(context: Context, entry: MinerIpTarget) {
        val next = loadMinerTargets(context).filterNot { it.id == entry.id } + entry
        saveMinerTargets(context, next)
    }

    fun removeMinerTarget(context: Context, id: String) {
        val next = loadMinerTargets(context).filterNot { it.id == id }
        saveMinerTargets(context, next)
        val readings = loadLiveMiners(context).filterNot { it.id == id }
        saveLiveMiners(context, readings)
    }

    fun saveLiveMiners(context: Context, items: List<LiveMinerReading>) {
        val arr = JSONArray().apply {
            items.forEach { m ->
                put(JSONObject().apply {
                    put("id", m.id)
                    put("name", m.name)
                    put("host", m.host)
                    put("port", m.port)
                    put("protocol", m.protocol)
                    put("model", m.model)
                    put("online", m.online)
                    put("status", m.status)
                    put("hashrateDisplay", m.hashrateDisplay)
                    put("tempMaxC", m.tempMaxC ?: JSONObject.NULL)
                    put("fanAvgRpm", m.fanAvgRpm ?: JSONObject.NULL)
                    put("powerW", m.powerW ?: JSONObject.NULL)
                    put("poolUrl", m.poolUrl ?: JSONObject.NULL)
                    put("error", m.error ?: JSONObject.NULL)
                    put("checkedAt", m.checkedAt)
                })
            }
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LIVE_MINERS, arr.toString())
            .apply()
    }

    fun loadLiveMiners(context: Context): List<LiveMinerReading> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_LIVE_MINERS, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        LiveMinerReading(
                            id = o.optString("id"),
                            name = o.optString("name"),
                            host = o.optString("host"),
                            port = o.optInt("port", 4028),
                            protocol = o.optString("protocol", "cgminer"),
                            model = o.optString("model"),
                            online = o.optBoolean("online", false),
                            status = o.optString("status", "OFFLINE"),
                            hashrateDisplay = o.optString("hashrateDisplay", "OFFLINE"),
                            tempMaxC = if (o.isNull("tempMaxC")) null else o.optDouble("tempMaxC"),
                            fanAvgRpm = if (o.isNull("fanAvgRpm")) null else o.optInt("fanAvgRpm"),
                            powerW = if (o.isNull("powerW")) null else o.optDouble("powerW"),
                            poolUrl = if (o.isNull("poolUrl")) null else o.optString("poolUrl").ifBlank { null },
                            error = if (o.isNull("error")) null else o.optString("error").ifBlank { null },
                            checkedAt = o.optString("checkedAt"),
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }
}
