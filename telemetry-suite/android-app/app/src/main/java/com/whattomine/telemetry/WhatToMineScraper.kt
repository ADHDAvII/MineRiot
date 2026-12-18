package com.whattomine.telemetry

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.abs

/**
 * Fetches live WhatToMine ASIC (Z15 Pro/Z15/X9/L9, no SHA-256), Top GPUs,
 * CoinGecko Zcash + volatile coins feed, and optional custom repository URLs.
 */
object WhatToMineScraper {
    const val ASICS_URL = "https://whattomine.com/asics?cost=0.0&cost_currency=USD&button=&sort="
    const val GPUS_URL = "https://whattomine.com/gpus?cost=0.0&cost_currency=USD&button=&sort="
    const val MINERIOT_URL = "https://mineriotadhd.web.app"
    const val MARKETS_URL =
        "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,zcash,monero,dogecoin,litecoin,solana,kaspa,bitcoin-cash,ethereum-classic,ravencoin,sui,bittensor,pepe&order=market_cap_desc&sparkline=false&price_change_percentage=24h"
    private const val USER_AGENT =
        "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

    private val POW_SET = setOf("ZEC", "XMR", "LTC", "DOGE", "BCH", "ETC", "KAS", "RVN", "BTC")

    private val EXTRACT_ASICS_JS = """
        (function() {
          const rows = Array.from(document.querySelectorAll('table tbody tr'));
          if (rows.length === 0) return JSON.stringify({ ready: false });

          const tickers = Array.from(document.querySelectorAll('span.tickers a')).map(a => {
            const sym = a.querySelector('img')?.getAttribute('alt') || '';
            const txt = (a.innerText || '').replace(/\s+/g, ' ').trim();
            const m = txt.match(/^(\$[^\s]+)\s+([^\s]+)$/);
            return { symbol: sym || 'COIN', price: m ? m[1] : txt, change: m ? m[2] : '', tag: '⛏️ PoW', range24h: '' };
          });

          const miners = [];
          for (const tr of rows) {
            const cells = Array.from(tr.querySelectorAll('td')).map(td =>
              (td.innerText || '').replace(/\s+/g, ' ').trim()
            );
            if (cells.length < 5) continue;
            const model = cells[0] || '';
            const hashrate = cells[1] || '';
            if (/SHA-256/i.test(hashrate) || /SHA-256/i.test(model)) continue;
            if (!/\b(Z15\s+Pro|Z15|X9|L9)\b/i.test(model)) continue;

            const topRev = cells[5] || '';
            const topProfit = cells[6] || topRev;
            const pairs = topProfit.match(/[A-Za-z0-9.\-]+(?:\s+[A-Za-z0-9.\-]+)?\s+\$[-0-9.,]+/g) || [];
            miners.push({
              category: 'ASIC',
              model: model,
              hashrate: hashrate,
              priceBreakEven: '',
              efficiency: cells[2] || '',
              revenue: cells[3] || '—',
              profit: cells[4] || '—',
              topCoinSummary: pairs.slice(0, 2).join(' · ') || topProfit.slice(0, 40),
              topCoinsRevenue: topRev || '—',
              topCoinsProfit: topProfit || '—'
            });
          }
          if (miners.length === 0) return JSON.stringify({ ready: false });
          return JSON.stringify({ ready: true, tickers: tickers, items: miners });
        })();
    """.trimIndent()

    private val EXTRACT_GPUS_JS = """
        (function() {
          const rows = Array.from(document.querySelectorAll('table tbody tr'));
          if (rows.length === 0) return JSON.stringify({ ready: false });

          const gpus = [];
          for (const tr of rows.slice(0, 8)) {
            const cells = Array.from(tr.querySelectorAll('td')).map(td =>
              (td.innerText || '').replace(/\s+/g, ' ').trim()
            );
            if (cells.length < 6) continue;
            const topRev = cells[6] || '';
            const topProfit = cells[7] || topRev;
            const pairs = topProfit.match(/[A-Za-z0-9.\-]+(?:\s+[A-Za-z0-9.\-]+)?\s+\$[-0-9.,]+/g) || [];
            gpus.push({
              category: 'GPU',
              model: cells[0] || 'GPU',
              hashrate: cells[1] || '',
              priceBreakEven: cells[2] || '—',
              efficiency: cells[3] || '',
              revenue: cells[4] || '—',
              profit: cells[5] || '—',
              topCoinSummary: pairs.slice(0, 2).join(' · ') || topProfit.slice(0, 40),
              topCoinsRevenue: topRev || '—',
              topCoinsProfit: topProfit || '—'
            });
          }
          return JSON.stringify({ ready: true, tickers: [], items: gpus });
        })();
    """.trimIndent()

    private val EXTRACT_MINERIOT_JS = """
        (function() {
          const raw = (document.body ? document.body.innerText : '').trim();
          if (!raw || (!raw.includes('Z15-Alpha') && !raw.includes('Z15-Pro-Alpha'))) return JSON.stringify({ ready: false });
          const lines = raw.split(/\n+/).map(s => s.trim()).filter(Boolean);
          const after = (prefix, offset) => {
            const i = lines.findIndex(l => l.toLowerCase().startsWith(prefix.toLowerCase()));
            return (i >= 0 && i + offset < lines.length) ? lines[i + offset] : '—';
          };
          const hasPro = raw.includes('Z15 Pro') || raw.includes('Z15-Pro-Alpha');
          const items = [
            {
              title: hasPro ? 'Tiwaripur Node • 2x Antminer Z15 Pro' : 'Tiwaripur Node • 2x Antminer Z15',
              subtitle: 'MINERIOT Live (mineriotadhd.web.app)',
              summary: 'Speed: ' + after('TOTAL RIG SPEED', 1) + ' • 24h: ' + after('ACTUAL PROFITABILITY / 24H', 1),
              details: 'Balance: ' + after('UNPAID MINING BALANCE', 1) + ' (' + after('UNPAID MINING BALANCE', 2) + ')\nNext Payout: ' + after('NEXT PAYOUT:', 1) + '\nUPPCL Daily Cost: ' + after('Daily Power Cost:', 1) + '\nRepo Updated: 2x Bitmain Antminer Z15 Pro (1,680 kSol/s · 5,120W)'
            }
          ];
          for (const rig of ['Z15-Pro-Alpha', 'Z15-Pro-Bravo', 'Z15-Alpha', 'Z15-Bravo']) {
            const idx = lines.indexOf(rig);
            if (idx >= 0) {
              const blk = lines.slice(idx, idx + 12);
              const meta = blk.find(b => b.includes('Bitmain Antminer')) || '';
              const spd = blk[blk.indexOf('SPEED') + 1] || '—';
              const tmp = blk[blk.indexOf('TEMP / FANS') + 1] || '—';
              const pwr = blk[blk.indexOf('POWER') + 1] || '—';
              items.push({
                title: rig,
                subtitle: meta.includes('Z15 Pro') ? 'Z15 Pro Rig' : 'Z15 Rig',
                summary: spd + ' • ' + tmp + ' • ' + pwr,
                details: meta + '\nSpeed: ' + spd + '\nTemp: ' + tmp + '\nPower: ' + pwr
              });
            }
          }
          return JSON.stringify({ ready: true, mineriotItems: items });
        })();
    """.trimIndent()

    private val EXTRACT_CUSTOM_JS = """
        (function() {
          const rawText = (document.body ? document.body.innerText : '').trim();
          if (!rawText) return JSON.stringify({ ready: false });

          try {
            const parsed = JSON.parse(rawText);
            const items = [];
            if (Array.isArray(parsed)) {
              for (const entry of parsed.slice(0, 8)) {
                if (entry && typeof entry === 'object') {
                  const keys = Object.keys(entry);
                  const title = String(entry.name || entry.model || entry.id || entry[keys[0]] || 'Device');
                  const summary = keys.slice(0, 3).map(k => k + ': ' + entry[k]).join(' • ');
                  const details = keys.map(k => k + ': ' + JSON.stringify(entry[k])).join('\n');
                  items.push({ title: title, subtitle: 'JSON Feed', summary: summary, details: details });
                } else {
                  items.push({ title: String(entry), subtitle: 'Item', summary: String(entry), details: String(entry) });
                }
              }
            } else if (parsed && typeof parsed === 'object') {
              for (const [k, v] of Object.entries(parsed).slice(0, 10)) {
                const isObj = v && typeof v === 'object';
                items.push({
                  title: k,
                  subtitle: Array.isArray(v) ? ('List (' + v.length + ')') : (isObj ? 'Object' : 'Value'),
                  summary: isObj ? JSON.stringify(v).slice(0, 90) : String(v),
                  details: isObj ? JSON.stringify(v, null, 2) : String(v)
                });
              }
            }
            return JSON.stringify({ ready: true, customItems: items });
          } catch (_e) {
            const rows = Array.from(document.querySelectorAll('table tbody tr')).slice(0, 8);
            const items = [];
            if (rows.length > 0) {
              for (const tr of rows) {
                const cells = Array.from(tr.querySelectorAll('td, th')).map(td =>
                  (td.innerText || '').replace(/\s+/g, ' ').trim()
                ).filter(Boolean);
                if (cells.length > 0) {
                  items.push({
                    title: cells[0],
                    subtitle: document.title || 'Live Table',
                    summary: cells.slice(1, 3).join(' • ') || cells[0],
                    details: cells.join(' | ')
                  });
                }
              }
            } else {
              const lines = rawText.split(/\n+/).map(s => s.trim()).filter(Boolean).slice(0, 8);
              items.push({
                title: document.title || 'Connected Page',
                subtitle: location.hostname,
                summary: lines.slice(0, 2).join(' • '),
                details: lines.join('\n')
              });
            }
            return JSON.stringify({ ready: true, customItems: items });
          }
        })();
    """.trimIndent()

    private fun formatUsd(num: Double): String {
        return when {
            num >= 1000.0 -> String.format(Locale.US, "$%,.0f", num)
            num >= 1.0 -> String.format(Locale.US, "$%,.2f", num)
            num >= 0.01 -> String.format(Locale.US, "$%.4f", num)
            else -> String.format(Locale.US, "$%.6f", num)
        }
    }

    private fun fetchMarketTickers(onDone: (JSONArray?) -> Unit) {
        Thread {
            try {
                val conn = (URL(MARKETS_URL).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 8000
                    readTimeout = 8000
                    setRequestProperty("User-Agent", "Mozilla/5.0")
                }
                if (conn.responseCode !in 200..299) {
                    onDone(null)
                    return@Thread
                }
                val raw = conn.inputStream.bufferedReader().readText()
                val arr = JSONArray(raw)
                val priority = mapOf("ZEC" to 0, "BTC" to 1, "ETH" to 2, "XMR" to 3, "DOGE" to 4, "LTC" to 5, "SOL" to 6)

                data class CoinRow(val sym: String, val absChg: Double, val json: JSONObject)
                val list = mutableListOf<CoinRow>()
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val sym = o.optString("symbol").uppercase(Locale.US)
                    val price = o.optDouble("current_price", 0.0)
                    val pct = o.optDouble("price_change_percentage_24h", 0.0)
                    val low = o.optDouble("low_24h", 0.0)
                    val high = o.optDouble("high_24h", 0.0)
                    val isVol = abs(pct) >= 3.0
                    val tag = if (isVol) "🔥 Volatile" else if (sym in POW_SET) "⛏️ PoW" else "★ Popular"
                    val obj = JSONObject().apply {
                        put("symbol", sym)
                        put("price", formatUsd(price))
                        put("change", String.format(Locale.US, "%+.2f%%", pct))
                        put("tag", tag)
                        put("range24h", "${formatUsd(low)} – ${formatUsd(high)}")
                    }
                    list.add(CoinRow(sym, abs(pct), obj))
                }
                list.sortWith(compareBy({ priority[it.sym] ?: 50 }, { -it.absChg }))
                val out = JSONArray()
                list.forEach { out.put(it.json) }
                onDone(out)
            } catch (_: Exception) {
                onDone(null)
            }
        }.start()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun scrapePage(
        context: Context,
        url: String,
        script: String,
        onResult: (JSONObject?, String?) -> Unit,
    ) {
        val mainHandler = Handler(Looper.getMainLooper())
        mainHandler.post {
            val webView = WebView(context.applicationContext)
            var finished = false

            fun finish(obj: JSONObject?, err: String?) {
                if (finished) return
                finished = true
                mainHandler.removeCallbacksAndMessages(webView)
                try {
                    webView.stopLoading()
                    webView.destroy()
                } catch (_: Exception) {
                }
                onResult(obj, err)
            }

            fun pollDom(attempt: Int) {
                if (finished) return
                webView.evaluateJavascript(script) { raw ->
                    if (finished) return@evaluateJavascript
                    try {
                        val decoded = JSONObject("{\"v\":$raw}").optString("v")
                        val obj = JSONObject(decoded)
                        if (obj.optBoolean("ready", false)) {
                            finish(obj, null)
                            return@evaluateJavascript
                        }
                    } catch (_: Exception) {
                    }
                    if (attempt < 12) {
                        mainHandler.postDelayed({ pollDom(attempt + 1) }, webView, 650)
                    } else {
                        finish(null, "Timed out waiting for page content")
                    }
                }
            }

            webView.settings.javaScriptEnabled = true
            webView.settings.domStorageEnabled = true
            webView.settings.allowFileAccess = false
            webView.settings.allowContentAccess = false
            webView.settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            webView.settings.userAgentString = USER_AGENT
            webView.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val scheme = request?.url?.scheme?.lowercase()
                    return scheme != "https" && scheme != "http"
                }

                override fun onPageFinished(view: WebView?, loadedUrl: String?) {
                    mainHandler.postDelayed({ pollDom(0) }, webView, 700)
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?,
                ) {
                    if (request?.isForMainFrame == true) {
                        finish(null, "Network error: ${error?.description ?: "Failed to load"}")
                    }
                }
            }

            mainHandler.postDelayed({
                finish(null, "Request timeout (18s)")
            }, webView, 18_000)

            webView.loadUrl(url)
        }
    }

    fun fetchOnce(context: Context, onComplete: (TelemetrySnapshot) -> Unit) {
        val appCtx = context.applicationContext
        val customUrl = TelemetryStore.getCustomRepoUrl(appCtx).trim()
        val hasCustom = customUrl.startsWith("http://") || customUrl.startsWith("https://")
        val remaining = AtomicInteger(if (hasCustom) 5 else 4)
        var marketTickersArr: JSONArray? = null
        var fallbackTickersArr: JSONArray? = null
        var minersArr: JSONArray? = null
        var gpusArr: JSONArray? = null
        var customArr: JSONArray? = null
        var mineriotArr: JSONArray? = null
        val errors = mutableListOf<String>()

        // Poll configured real LAN miner IPs concurrently on a background thread
        Thread {
            val polledMiners = MinerIpPoller.pollAll(appCtx)
            TelemetryStore.saveLiveMiners(appCtx, polledMiners)
        }.start()

        fun maybeComplete() {
            if (remaining.decrementAndGet() != 0) return
            val now = System.currentTimeMillis()
            val errMsg = if (minersArr == null && gpusArr == null) errors.firstOrNull() else null
            val chosenTickers = marketTickersArr ?: fallbackTickersArr ?: JSONArray()

            // Preserve locally loaded ZIP items if no live remote URL replaced customItems
            val savedZip = TelemetryStore.loadZipItems(appCtx)
            val finalCustomArr = if (hasCustom && customArr != null) {
                customArr!!
            } else {
                JSONArray().apply {
                    savedZip.forEach { c ->
                        put(JSONObject().apply {
                            put("title", c.title)
                            put("subtitle", c.subtitle)
                            put("summary", c.summary)
                            put("details", c.details)
                        })
                    }
                }
            }

            val snapshot = TelemetryStore.parseFromJson(
                JSONObject().apply {
                    put("updatedAtMs", now)
                    put("updatedLabel", TelemetryStore.formatTime(now))
                    put("error", errMsg ?: JSONObject.NULL)
                    put("tickers", chosenTickers)
                    put("miners", minersArr ?: JSONArray())
                    put("gpus", gpusArr ?: JSONArray())
                    put("customItems", finalCustomArr)
                    put("mineriotItems", mineriotArr ?: JSONArray())
                }.toString()
            ) ?: TelemetrySnapshot(now, TelemetryStore.formatTime(now), emptyList(), emptyList(), emptyList(), savedZip, emptyList(), errMsg)

            TelemetryStore.saveSnapshot(appCtx, snapshot)
            TelemetryWidgetProvider.updateAllWidgets(appCtx)
            Handler(Looper.getMainLooper()).post { onComplete(snapshot) }
        }

        fetchMarketTickers { arr ->
            synchronized(errors) { marketTickersArr = arr }
            maybeComplete()
        }

        scrapePage(appCtx, ASICS_URL, EXTRACT_ASICS_JS) { obj, err ->
            synchronized(errors) {
                obj?.optJSONArray("tickers")?.let { fallbackTickersArr = it }
                obj?.optJSONArray("items")?.let { minersArr = it }
                if (err != null) errors.add(err)
            }
            maybeComplete()
        }

        scrapePage(appCtx, GPUS_URL, EXTRACT_GPUS_JS) { obj, err ->
            synchronized(errors) {
                obj?.optJSONArray("items")?.let { gpusArr = it }
                if (err != null) errors.add(err)
            }
            maybeComplete()
        }

        scrapePage(appCtx, MINERIOT_URL, EXTRACT_MINERIOT_JS) { obj, _ ->
            synchronized(errors) {
                obj?.optJSONArray("mineriotItems")?.let { mineriotArr = it }
            }
            maybeComplete()
        }

        if (hasCustom) {
            scrapePage(appCtx, customUrl, EXTRACT_CUSTOM_JS) { obj, err ->
                synchronized(errors) {
                    val items = obj?.optJSONArray("customItems")
                    if (items != null) {
                        customArr = items
                    } else if (err != null) {
                        customArr = JSONArray().put(
                            JSONObject().apply {
                                put("title", "Repository Fetch Error")
                                put("subtitle", customUrl)
                                put("summary", err)
                                put("details", err)
                            }
                        )
                    }
                }
                maybeComplete()
            }
        }
    }
}
