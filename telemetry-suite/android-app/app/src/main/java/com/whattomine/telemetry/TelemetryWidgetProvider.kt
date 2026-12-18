package com.whattomine.telemetry

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.widget.RemoteViews

class TelemetryWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        updateWidgets(context, appWidgetManager, appWidgetIds)
        WhatToMineScraper.fetchOnce(context) {}
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) {
            val pendingResult = goAsync()
            setRefreshingBanner(context)
            WhatToMineScraper.fetchOnce(context) {
                pendingResult.finish()
            }
        }
    }

    companion object {
        const val ACTION_REFRESH = "com.whattomine.telemetry.ACTION_REFRESH"

        fun updateAllWidgets(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, TelemetryWidgetProvider::class.java))
            if (ids.isNotEmpty()) {
                updateWidgets(context, mgr, ids)
            }
        }

        private fun setRefreshingBanner(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, TelemetryWidgetProvider::class.java))
            for (id in ids) {
                val views = RemoteViews(context.packageName, R.layout.widget_telemetry)
                views.setTextViewText(R.id.widgetTimestamp, "Sync...")
                mgr.partiallyUpdateAppWidget(id, views)
            }
        }

        private fun shortenName(model: String): String {
            return model
                .replace("Bitmain Antminer ", "")
                .replace("GeForce ", "")
                .replace(" (*)", "")
                .replace(Regex("\\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+\\d{4}$"), "")
        }

        private fun updateWidgets(
            context: Context,
            mgr: AppWidgetManager,
            appWidgetIds: IntArray,
        ) {
            val snapshot = TelemetryStore.loadSnapshot(context)
            val openAppIntent = PendingIntent.getActivity(
                context,
                0,
                Intent(context, WebDashboardActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val refreshIntent = PendingIntent.getBroadcast(
                context,
                1,
                Intent(context, TelemetryWidgetProvider::class.java).apply { action = ACTION_REFRESH },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val mode = TelemetryStore.getThemeMode(context)
            val accent = TelemetryStore.getAccentPalette(context)
            val glassBg = when (accent) {
                AccentPalette.OCEAN -> R.drawable.widget_bg_glass_ocean
                AccentPalette.SUNSET -> R.drawable.widget_bg_glass_sunset
                AccentPalette.VIOLET -> R.drawable.widget_bg_glass_violet
                AccentPalette.EMERALD -> R.drawable.widget_bg_glass
            }
            val bgRes = when (mode) {
                ThemeMode.AMOLED -> R.drawable.widget_bg_amoled
                ThemeMode.LIGHT -> R.drawable.widget_bg_light
                ThemeMode.TRANSPARENT -> glassBg
                ThemeMode.DARK -> R.drawable.widget_bg_dark
            }
            val titleColor = when (mode) {
                ThemeMode.LIGHT -> Color.parseColor("#0F172A")
                ThemeMode.AMOLED -> Color.parseColor("#FFFFFF")
                else -> Color.parseColor("#F8FAFC")
            }
            val bodyColor = when (mode) {
                ThemeMode.LIGHT -> Color.parseColor("#334155")
                ThemeMode.AMOLED -> Color.parseColor("#E4E4E7")
                else -> Color.parseColor("#E2E8F0")
            }
            val tickerColor = when (mode) {
                ThemeMode.LIGHT -> Color.parseColor("#059669")
                ThemeMode.AMOLED -> Color.parseColor("#4ADE80")
                else -> Color.parseColor(accent.hex)
            }
            val tsColor = when (mode) {
                ThemeMode.LIGHT -> Color.parseColor("#475569")
                ThemeMode.AMOLED -> Color.parseColor("#A1A1AA")
                else -> Color.parseColor("#CBD5E1")
            }

            for (appWidgetId in appWidgetIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_telemetry)
                views.setInt(R.id.widgetRoot, "setBackgroundResource", bgRes)
                views.setTextColor(R.id.widgetHeader, titleColor)
                views.setTextColor(R.id.widgetRows, bodyColor)
                views.setTextColor(R.id.widgetTickers, tickerColor)
                views.setTextColor(R.id.widgetTimestamp, tsColor)
                views.setOnClickPendingIntent(R.id.widgetRoot, openAppIntent)
                views.setOnClickPendingIntent(R.id.widgetRefreshBtn, refreshIntent)
                views.setTextViewText(R.id.widgetHeader, "● ASIC & GPU Telemetry")

                if (snapshot == null) {
                    views.setTextViewText(R.id.widgetTimestamp, "--:--")
                    views.setTextViewText(R.id.widgetTickers, "Tap ↻ to load ZEC, BTC, ETH, XMR...")
                    views.setTextViewText(R.id.widgetRows, "Waiting for live Z15/X9/L9 & top GPUs...")
                } else {
                    views.setTextViewText(R.id.widgetTimestamp, snapshot.updatedLabel)
                    val tickerText = snapshot.tickers
                        .filter { it.symbol in setOf("ZEC", "BTC", "ETH", "XMR", "DOGE") }
                        .take(4)
                        .joinToString(" • ") { "${it.symbol} ${it.price}" }
                        .ifBlank { "Live ASIC & GPU Feed" }
                    views.setTextViewText(R.id.widgetTickers, tickerText)

                    val asicLines = snapshot.miners.take(4).map { m ->
                        "[ASIC] ${shortenName(m.model)}: ${m.profit}/d (${m.topCoinSummary})"
                    }
                    val gpuLines = snapshot.gpus.take(3).map { g ->
                        "[GPU] ${shortenName(g.model)}: ${g.profit}/d (${g.topCoinSummary})"
                    }
                    val combined = (asicLines + gpuLines).joinToString("\n")
                        .ifBlank { snapshot.error ?: "No telemetry loaded yet" }
                    views.setTextViewText(R.id.widgetRows, combined)
                }
                mgr.updateAppWidget(appWidgetId, views)
            }
        }
    }
}
