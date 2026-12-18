package com.whattomine.telemetry

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class TelemetryStoreTest {
    @Test
    fun parseFromJsonRestoresTickersAsicsAndGpus() {
        val sample = """
            {
              "updatedAtMs": 1765134000000,
              "updatedLabel": "01:00:00",
              "error": null,
              "tickers": [
                {"symbol": "BTC", "price": "${'$'}47,564", "change": "0.6%"}
              ],
              "miners": [
                {
                  "category": "ASIC",
                  "model": "Bitmain Antminer Z15 Pro Jun 2023",
                  "hashrate": "840.00 kh/s @ 2560W Equihash",
                  "priceBreakEven": "",
                  "efficiency": "${'$'}0.42/kWh 3.05 W/kh",
                  "revenue": "${'$'}26.03",
                  "profit": "${'$'}26.03",
                  "topCoinSummary": "Nicehash Equihash ${'$'}26.03 · ZEC Equihash ${'$'}23.75",
                  "topCoinsRevenue": "Nicehash Equihash ${'$'}26.03",
                  "topCoinsProfit": "Nicehash Equihash ${'$'}26.03 ZEC Equihash ${'$'}23.75"
                }
              ],
              "gpus": [
                {
                  "category": "GPU",
                  "model": "GeForce RTX 5090 (*) Jan 2025",
                  "hashrate": "415.00 Th/s Pearl · 560W",
                  "priceBreakEven": "${'$'}1,999.95 483d",
                  "efficiency": "${'$'}0.41/kWh 1.35 W/Th",
                  "revenue": "${'$'}5.48",
                  "profit": "${'$'}4.14",
                  "topCoinSummary": "PRL Pearl ${'$'}4.14 · QUANTUS QPoW ${'$'}2.47",
                  "topCoinsRevenue": "PRL Pearl ${'$'}5.48",
                  "topCoinsProfit": "PRL Pearl ${'$'}4.14 QUANTUS QPoW ${'$'}2.47"
                }
              ],
              "customItems": [
                {
                  "title": "Rig-01",
                  "subtitle": "JSON Feed",
                  "summary": "status: online",
                  "details": "status: online\ntemp: 58C"
                }
              ]
            }
        """.trimIndent()

        val parsed = TelemetryStore.parseFromJson(sample)
        assertNotNull(parsed)
        assertNull(parsed!!.error)
        assertEquals("01:00:00", parsed.updatedLabel)
        assertEquals(1, parsed.tickers.size)
        assertEquals(1, parsed.miners.size)
        assertEquals("Bitmain Antminer Z15 Pro Jun 2023", parsed.miners[0].model)
        assertEquals(1, parsed.gpus.size)
        assertEquals("GeForce RTX 5090 (*) Jan 2025", parsed.gpus[0].model)
        assertEquals("${'$'}1,999.95 483d", parsed.gpus[0].priceBreakEven)
        assertEquals(1, parsed.customItems.size)
        assertEquals("Rig-01", parsed.customItems[0].title)
    }

    @Test
    fun themeAndAccentParseValidAndFallbackValues() {
        assertEquals(ThemeMode.AMOLED, ThemeMode.fromRaw("AMOLED"))
        assertEquals(ThemeMode.DARK, ThemeMode.fromRaw("DARK"))
        assertEquals(ThemeMode.LIGHT, ThemeMode.fromRaw("light"))
        assertEquals(ThemeMode.TRANSPARENT, ThemeMode.fromRaw("transparent"))
        assertEquals(ThemeMode.AMOLED, ThemeMode.fromRaw("unknown"))
        assertEquals(AccentPalette.OCEAN, AccentPalette.fromRaw("ocean"))
        assertEquals(AccentPalette.SUNSET, AccentPalette.fromRaw("SUNSET"))
        assertEquals(AccentPalette.VIOLET, AccentPalette.fromRaw("violet"))
        assertEquals(AccentPalette.EMERALD, AccentPalette.fromRaw("invalid"))
    }

    @Test
    fun minerIpPollerParsesCgminerAndReportsOfflineWithoutFakes() {
        val parsed = MinerIpPoller.parseTarget("192.168.1.50", "Rig-Alpha", "Bitmain Antminer Z15 Pro")
        assertEquals("192.168.1.50:4028", parsed.id)
        assertEquals("cgminer", parsed.protocol)

        val cgJson = """
            {
              "SUMMARY": [{"KHS 5s": 841.5, "Elapsed": 1200}],
              "STATS": [{"Type": "Bitmain Antminer Z15 Pro", "temp1": 65.5, "fan1": 5100, "chain_power": 2590}],
              "POOLS": [{"Status": "Alive", "URL": "stratum+tcp://zec.example:3333"}]
            }
        """.trimIndent()
        val live = MinerIpPoller.parseCgminerJson(parsed, cgJson, "11:10:00")
        assertEquals(true, live.online)
        assertEquals("841.50 kSol/s", live.hashrateDisplay)
        assertEquals(65.5, live.tempMaxC!!, 0.01)
        assertEquals(5100, live.fanAvgRpm)
        assertEquals(2590.0, live.powerW!!, 0.01)

        val unreachable = MinerIpPoller.pollOne(
            MinerIpPoller.parseTarget("127.0.0.1:49998", "Dead"),
            "11:10:00",
        )
        assertEquals(false, unreachable.online)
        assertEquals("OFFLINE", unreachable.status)
        assertNull(unreachable.tempMaxC)
        assertNotNull(unreachable.error)
    }

    @Test
    fun iamClientParsesSessionCookiesAndNormalizesUrls() {
        assertEquals("http://192.168.1.12:8787", IamClient.normalizeBaseUrl(" 192.168.1.12:8787/ "))
        assertEquals(IamClient.DEFAULT_SERVER_URL, IamClient.normalizeBaseUrl(""))
        assertEquals(
            "mineriot_session=tok123",
            IamClient.extractSessionCookie(listOf("other=1; Path=/", "mineriot_session=tok123; HttpOnly; Path=/")),
        )
        assertEquals(
            "",
            IamClient.extractSessionCookie(listOf("mineriot_session=; Max-Age=0")),
        )
    }
}
