package com.whattomine.telemetry

import android.app.AlertDialog
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.view.Gravity
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity

data class ThemePalette(
    val rootBg: Int,
    val cardBg: Int,
    val cardInnerBg: Int,
    val border: Int,
    val textPrimary: Int,
    val textSecondary: Int,
    val profitUp: Int,
    val profitDown: Int,
    val accentColor: Int,
    val accentInk: Int,
    val statusBarBg: Int,
)

class MainActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private val intervalChoices = listOf(15, 30, 60, 120, 300)
    private val expandedKeys = mutableSetOf<String>()

    private enum class ViewFilter { ALL, DEVICES, ASIC, GPU }
    private var currentFilter = ViewFilter.ALL
    private var currentTheme = ThemeMode.AMOLED
    private var currentAccent = AccentPalette.EMERALD
    private var glassAlphaPct = 40

    private lateinit var rootScroll: ScrollView
    private lateinit var topBar: LinearLayout
    private lateinit var titleText: TextView
    private lateinit var statusView: TextView
    private lateinit var refreshBtn: Button
    private lateinit var settingsBtn: Button
    private lateinit var accountBtn: Button
    private lateinit var tickersCard: LinearLayout
    private lateinit var tickersHeading: TextView
    private lateinit var tickersRow: LinearLayout
    private lateinit var sectionsRoot: LinearLayout
    private lateinit var tabAllBtn: Button
    private lateinit var tabDevicesBtn: Button
    private lateinit var tabAsicBtn: Button
    private lateinit var tabGpuBtn: Button

    private var isFetching = false
    private var nextRefreshEpochMs = 0L

    private fun resolveZipDisplayName(uri: Uri): String {
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) {
                        val name = c.getString(idx)
                        if (!name.isNullOrBlank()) return name
                    }
                }
            }
        } catch (_: Exception) {
        }
        return uri.lastPathSegment?.substringAfterLast('/')?.ifBlank { "project.zip" } ?: "project.zip"
    }

    private val zipPickerLauncher = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@registerForActivityResult
        statusView.text = "Inspecting .zip..."
        val zipName = resolveZipDisplayName(uri)
        Thread {
            try {
                val zipItems = ZipProjectAnalyzer.inspectUri(this, uri)
                TelemetryStore.saveZipFileName(this, zipName)
                TelemetryStore.saveZipItems(this, zipItems)
                val existing = TelemetryStore.loadSnapshot(this)
                val updated = if (existing != null) {
                    existing.copy(customItems = zipItems)
                } else {
                    val now = System.currentTimeMillis()
                    TelemetrySnapshot(now, TelemetryStore.formatTime(now), emptyList(), emptyList(), emptyList(), zipItems)
                }
                TelemetryStore.saveSnapshot(this, updated)
                runOnUiThread {
                    currentFilter = ViewFilter.DEVICES
                    styleFilterTabs()
                    renderSnapshot(updated)
                    updateStatusBanner()
                    Toast.makeText(this, "Loaded $zipName (${zipItems.size} entries)", Toast.LENGTH_SHORT).show()
                }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this, "ZIP read error: ${e.message}", Toast.LENGTH_LONG).show()
                    updateStatusBanner()
                }
            }
        }.start()
    }

    private val tickerRunnable = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            if (!isFetching && nextRefreshEpochMs > 0 && now >= nextRefreshEpochMs) {
                triggerRefresh()
            } else {
                updateStatusBanner()
            }
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        currentTheme = TelemetryStore.getThemeMode(this)
        currentAccent = TelemetryStore.getAccentPalette(this)
        glassAlphaPct = TelemetryStore.getGlassAlpha(this)
        setContentView(buildContentView())
        applyThemeUi()

        TelemetryStore.loadSnapshot(this)?.let { renderSnapshot(it) }
        triggerRefresh()
    }

    override fun onResume() {
        super.onResume()
        handler.removeCallbacks(tickerRunnable)
        handler.post(tickerRunnable)
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(tickerRunnable)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun compactText(raw: String): String {
        return raw
            .replace(Regex("^Bitmain\\s+", RegexOption.IGNORE_CASE), "")
            .replace(Regex("^GeForce\\s+", RegexOption.IGNORE_CASE), "")
            .replace(Regex("^Radeon\\s+", RegexOption.IGNORE_CASE), "")
            .replace(" (*)", "")
            .replace(Regex("\\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\s+\\d{4}$"), "")
            .trim()
    }

    private fun compactSpec(hashrate: String): String {
        return hashrate
            .replace(" @ ", " · ")
            .replace(Regex("\\s+(Equihash|RandomX|Scrypt|Pearl).*$", RegexOption.IGNORE_CASE), "")
            .trim()
    }

    private fun activePalette(): ThemePalette {
        val accentInt = Color.parseColor(currentAccent.hex)
        val tintRgb = when (currentAccent) {
            AccentPalette.EMERALD -> Triple(12, 26, 30)
            AccentPalette.OCEAN -> Triple(11, 25, 48)
            AccentPalette.SUNSET -> Triple(38, 20, 14)
            AccentPalette.VIOLET -> Triple(28, 16, 46)
        }
        return when (currentTheme) {
            ThemeMode.AMOLED -> ThemePalette(
                rootBg = Color.parseColor("#000000"),
                cardBg = Color.parseColor("#050505"),
                cardInnerBg = Color.parseColor("#0C0C0C"),
                border = Color.parseColor("#26FFFFFF"),
                textPrimary = Color.parseColor("#FFFFFF"),
                textSecondary = Color.parseColor("#A1A1AA"),
                profitUp = Color.parseColor("#4ADE80"),
                profitDown = Color.parseColor("#F87171"),
                accentColor = Color.parseColor("#FFFFFF"),
                accentInk = Color.parseColor("#000000"),
                statusBarBg = Color.parseColor("#000000"),
            )
            ThemeMode.LIGHT -> {
                val bg = when (currentAccent) {
                    AccentPalette.EMERALD -> "#ECFDF5"
                    AccentPalette.OCEAN -> "#EFF6FF"
                    AccentPalette.SUNSET -> "#FFFBEB"
                    AccentPalette.VIOLET -> "#F5F3FF"
                }
                ThemePalette(
                    rootBg = Color.parseColor(bg),
                    cardBg = Color.parseColor("#FFFFFF"),
                    cardInnerBg = Color.parseColor("#F8FAFC"),
                    border = Color.argb(38, Color.red(accentInt), Color.green(accentInt), Color.blue(accentInt)),
                    textPrimary = Color.parseColor("#0F172A"),
                    textSecondary = Color.parseColor("#475569"),
                    profitUp = Color.parseColor("#059669"),
                    profitDown = Color.parseColor("#DC2626"),
                    accentColor = accentInt,
                    accentInk = Color.WHITE,
                    statusBarBg = Color.parseColor(bg),
                )
            }
            ThemeMode.TRANSPARENT -> {
                val outerA = (glassAlphaPct * 255 / 100).coerceIn(30, 220)
                val innerA = ((glassAlphaPct + 10) * 255 / 100).coerceIn(45, 235)
                ThemePalette(
                    rootBg = Color.argb(35, tintRgb.first, tintRgb.second, tintRgb.third),
                    cardBg = Color.argb(outerA, tintRgb.first, tintRgb.second, tintRgb.third),
                    cardInnerBg = Color.argb(innerA, tintRgb.first + 10, tintRgb.second + 10, tintRgb.third + 14),
                    border = Color.argb(120, Color.red(accentInt), Color.green(accentInt), Color.blue(accentInt)),
                    textPrimary = Color.parseColor("#FFFFFF"),
                    textSecondary = Color.parseColor("#E2E8F0"),
                    profitUp = Color.parseColor("#6EE7B7"),
                    profitDown = Color.parseColor("#FCA5A5"),
                    accentColor = accentInt,
                    accentInk = Color.WHITE,
                    statusBarBg = Color.parseColor("#0B0F17"),
                )
            }
            ThemeMode.DARK -> {
                val darkRoot = when (currentAccent) {
                    AccentPalette.EMERALD -> "#0B0F17"
                    AccentPalette.OCEAN -> "#07101F"
                    AccentPalette.SUNSET -> "#130D0B"
                    AccentPalette.VIOLET -> "#0E0A19"
                }
                val darkCard = when (currentAccent) {
                    AccentPalette.EMERALD -> "#131B29"
                    AccentPalette.OCEAN -> "#0F1D33"
                    AccentPalette.SUNSET -> "#1E1512"
                    AccentPalette.VIOLET -> "#19122B"
                }
                val darkInner = when (currentAccent) {
                    AccentPalette.EMERALD -> "#192438"
                    AccentPalette.OCEAN -> "#152745"
                    AccentPalette.SUNSET -> "#291D19"
                    AccentPalette.VIOLET -> "#23193D"
                }
                ThemePalette(
                    rootBg = Color.parseColor(darkRoot),
                    cardBg = Color.parseColor(darkCard),
                    cardInnerBg = Color.parseColor(darkInner),
                    border = Color.argb(48, Color.red(accentInt), Color.green(accentInt), Color.blue(accentInt)),
                    textPrimary = Color.parseColor("#F3F6FC"),
                    textSecondary = Color.parseColor("#93A1B8"),
                    profitUp = Color.parseColor("#34D399"),
                    profitDown = Color.parseColor("#F87171"),
                    accentColor = accentInt,
                    accentInk = Color.WHITE,
                    statusBarBg = Color.parseColor(darkRoot),
                )
            }
        }
    }

    private fun cardDrawable(fillColor: Int, borderColor: Int, radiusDp: Int = 13): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fillColor)
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(1), borderColor)
        }
    }

    private fun applyThemeUi() {
        val p = activePalette()
        rootScroll.setBackgroundColor(p.rootBg)
        topBar.background = cardDrawable(p.cardBg, p.border, 13)
        tickersCard.background = cardDrawable(p.cardBg, p.border, 13)
        titleText.setTextColor(p.textPrimary)
        statusView.setTextColor(p.textSecondary)
        tickersHeading.setTextColor(p.textSecondary)
        refreshBtn.background = cardDrawable(p.cardInnerBg, p.border, 9)
        refreshBtn.setTextColor(p.textPrimary)
        settingsBtn.background = cardDrawable(p.cardInnerBg, p.border, 9)
        settingsBtn.setTextColor(p.textPrimary)
        accountBtn.background = cardDrawable(p.cardInnerBg, p.accentColor, 9)
        accountBtn.setTextColor(p.textPrimary)

        window.statusBarColor = p.statusBarBg
        window.navigationBarColor = p.statusBarBg

        styleFilterTabs()
        TelemetryStore.loadSnapshot(this)?.let { renderSnapshot(it) }
    }

    private fun styleFilterTabs() {
        val p = activePalette()
        val pairs = listOf(
            tabAllBtn to ViewFilter.ALL,
            tabAsicBtn to ViewFilter.ASIC,
            tabGpuBtn to ViewFilter.GPU,
            tabDevicesBtn to ViewFilter.DEVICES,
        )
        for ((btn, tab) in pairs) {
            val active = tab == currentFilter
            btn.background = cardDrawable(if (active) p.accentColor else p.cardInnerBg, p.border, 16)
            btn.setTextColor(if (active) p.accentInk else p.textSecondary)
        }
    }

    private fun makeTabButton(label: String, target: ViewFilter): Button {
        return Button(this).apply {
            text = label
            textSize = 10.5f
            isAllCaps = false
            minHeight = 0
            minimumHeight = 0
            minWidth = 0
            minimumWidth = 0
            setPadding(dp(9), dp(3), dp(9), dp(3))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { marginEnd = dp(5) }
            setOnClickListener {
                currentFilter = target
                styleFilterTabs()
                TelemetryStore.loadSnapshot(this@MainActivity)?.let { renderSnapshot(it) }
            }
        }
    }

    private fun buildContentView(): View {
        rootScroll = ScrollView(this).apply {
            isFillViewport = true
        }
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), dp(12), dp(10), dp(16))
        }

        // Minimal TopBar: Titanium ASIC M Logo + Refresh/Settings/IAM
        topBar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(11), dp(9), dp(11), dp(9))
        }
        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        headerRow.addView(ImageView(this).apply {
            setImageResource(R.drawable.mineriot_brand_logo_v2)
            scaleType = ImageView.ScaleType.CENTER_CROP
            layoutParams = LinearLayout.LayoutParams(dp(30), dp(30)).apply { marginEnd = dp(8) }
            contentDescription = "MINERIOT Logo"
        })
        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        titleText = TextView(this).apply {
            text = "MINERIOT"
            textSize = 15.5f
            setTypeface(null, Typeface.BOLD)
        }
        titleCol.addView(titleText)
        statusView = TextView(this).apply {
            text = "Loading..."
            textSize = 10.5f
        }
        titleCol.addView(statusView)
        headerRow.addView(titleCol)

        refreshBtn = Button(this).apply {
            text = "↻"
            textSize = 14f
            isAllCaps = false
            minHeight = 0
            minimumHeight = 0
            minWidth = 0
            minimumWidth = 0
            setPadding(dp(9), dp(4), dp(9), dp(4))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { marginEnd = dp(5) }
            setOnClickListener { triggerRefresh() }
        }
        headerRow.addView(refreshBtn)

        settingsBtn = Button(this).apply {
            text = "⚙️"
            textSize = 13f
            isAllCaps = false
            minHeight = 0
            minimumHeight = 0
            minWidth = 0
            minimumWidth = 0
            setPadding(dp(9), dp(4), dp(9), dp(4))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { marginEnd = dp(5) }
            setOnClickListener { showSettingsDialog() }
        }
        headerRow.addView(settingsBtn)

        accountBtn = Button(this).apply {
            text = "IAM"
            textSize = 11.5f
            setTypeface(null, Typeface.BOLD)
            isAllCaps = false
            minHeight = 0
            minimumHeight = 0
            minWidth = 0
            minimumWidth = 0
            setPadding(dp(9), dp(5), dp(9), dp(5))
            setOnClickListener {
                AccountIamDialogs.show(this@MainActivity, activePalette()) { triggerRefresh() }
            }
        }
        headerRow.addView(accountBtn)
        topBar.addView(headerRow)

        val tabsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(7), 0, 0)
        }
        tabAllBtn = makeTabButton("All", ViewFilter.ALL)
        tabAsicBtn = makeTabButton("ASICs", ViewFilter.ASIC)
        tabGpuBtn = makeTabButton("GPUs", ViewFilter.GPU)
        tabDevicesBtn = makeTabButton("MINERIOT", ViewFilter.DEVICES)
        tabsRow.addView(tabAllBtn)
        tabsRow.addView(tabAsicBtn)
        tabsRow.addView(tabGpuBtn)
        tabsRow.addView(tabDevicesBtn)
        topBar.addView(tabsRow)
        container.addView(topBar)

        // Minimal Markets Strip
        tickersCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(11), dp(9), dp(11), dp(9))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { topMargin = dp(8) }
        }
        tickersHeading = TextView(this).apply {
            text = "MARKETS (ZEC & TOP COINS)"
            textSize = 10.5f
            setTypeface(null, Typeface.BOLD)
        }
        tickersCard.addView(tickersHeading)
        val tickerScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            setPadding(0, dp(6), 0, 0)
        }
        tickersRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        tickerScroll.addView(tickersRow)
        tickersCard.addView(tickerScroll)
        container.addView(tickersCard)

        sectionsRoot = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        container.addView(sectionsRoot)

        rootScroll.addView(container)
        return rootScroll
    }

    private fun showSettingsDialog() {
        var activeDialog: AlertDialog? = null
        val p = activePalette()
        val sheet = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(12), dp(16), dp(14))
        }

        fun addSectionLabel(text: String) {
            sheet.addView(TextView(this).apply {
                this.text = text
                textSize = 11f
                setTypeface(null, Typeface.BOLD)
                setPadding(0, dp(10), 0, dp(5))
            })
        }

        addSectionLabel("THEME MODE")
        val themeScroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false }
        val themeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val themeBtns = mutableMapOf<ThemeMode, Button>()
        val alphaBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val alphaLabel = TextView(this).apply { textSize = 11f; text = "Glass Opacity: ${glassAlphaPct}%" }

        fun refreshSheetStyles() {
            val cur = activePalette()
            themeBtns.forEach { (m, btn) ->
                val on = m == currentTheme
                btn.background = cardDrawable(if (on) cur.accentColor else cur.cardInnerBg, cur.border, 16)
                btn.setTextColor(if (on) cur.accentInk else cur.textSecondary)
            }
            alphaBox.visibility = if (currentTheme == ThemeMode.TRANSPARENT) View.VISIBLE else View.GONE
        }

        listOf(
            ThemeMode.AMOLED to "🖤 AMOLED",
            ThemeMode.DARK to "🌙 Dark",
            ThemeMode.LIGHT to "☀️ Light",
            ThemeMode.TRANSPARENT to "✨ Glass",
        ).forEach { (mode, label) ->
            val btn = Button(this).apply {
                text = label
                textSize = 11f
                isAllCaps = false
                minHeight = 0
                minimumHeight = 0
                setPadding(dp(10), dp(5), dp(10), dp(5))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { marginEnd = dp(5) }
                setOnClickListener {
                    currentTheme = mode
                    TelemetryStore.saveThemeMode(this@MainActivity, mode)
                    TelemetryWidgetProvider.updateAllWidgets(this@MainActivity)
                    applyThemeUi()
                    refreshSheetStyles()
                }
            }
            themeBtns[mode] = btn
            themeRow.addView(btn)
        }
        themeScroll.addView(themeRow)
        sheet.addView(themeScroll)

        alphaBox.addView(alphaLabel)
        alphaBox.addView(SeekBar(this).apply {
            max = 70
            progress = (glassAlphaPct - 15).coerceIn(0, 70)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (!fromUser) return
                    glassAlphaPct = progress + 15
                    alphaLabel.text = "Glass Opacity: ${glassAlphaPct}%"
                    TelemetryStore.saveGlassAlpha(this@MainActivity, glassAlphaPct)
                    applyThemeUi()
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                override fun onStopTrackingTouch(seekBar: SeekBar?) {}
            })
        })
        sheet.addView(alphaBox)
        refreshSheetStyles()

        addSectionLabel("ACCENT COLOR (DARK / LIGHT / GLASS)")
        val accentRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val accentBtns = mutableMapOf<AccentPalette, Button>()
        fun styleAccents() {
            val cur = activePalette()
            accentBtns.forEach { (pal, b) ->
                val on = pal == currentAccent
                b.background = cardDrawable(if (on) Color.parseColor(pal.hex) else cur.cardInnerBg, if (on) Color.WHITE else cur.border, 16)
                b.setTextColor(if (on) Color.WHITE else cur.textSecondary)
            }
        }
        AccentPalette.entries.forEach { pal ->
            val btn = Button(this).apply {
                text = "● ${pal.label}"
                textSize = 10.5f
                isAllCaps = false
                minHeight = 0
                minimumHeight = 0
                setPadding(dp(8), dp(4), dp(8), dp(4))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { marginEnd = dp(5) }
                setOnClickListener {
                    currentAccent = pal
                    TelemetryStore.saveAccentPalette(this@MainActivity, pal)
                    TelemetryWidgetProvider.updateAllWidgets(this@MainActivity)
                    applyThemeUi()
                    styleAccents()
                }
            }
            accentBtns[pal] = btn
            accentRow.addView(btn)
        }
        styleAccents()
        sheet.addView(accentRow)

        addSectionLabel("AUTO-REFRESH INTERVAL")
        sheet.addView(Spinner(this).apply {
            val labels = listOf("Every 15s", "Every 30s", "Every 1m", "Every 2m", "Every 5m")
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, labels)
            setSelection(intervalChoices.indexOf(TelemetryStore.getIntervalSeconds(this@MainActivity)).coerceAtLeast(2))
            onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                override fun onItemSelected(parent: AdapterView<*>?, view: View?, pos: Int, id: Long) {
                    val sec = intervalChoices[pos]
                    TelemetryStore.saveIntervalSeconds(this@MainActivity, sec)
                    nextRefreshEpochMs = System.currentTimeMillis() + sec * 1000L
                    updateStatusBanner()
                }
                override fun onNothingSelected(parent: AdapterView<*>?) {}
            }
        })

        addSectionLabel("REPO, .ZIP & WIDGET")
        val actionScroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false }
        val actionRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        fun addAction(label: String, onClick: () -> Unit) {
            actionRow.addView(Button(this).apply {
                text = label
                textSize = 11f
                isAllCaps = false
                minHeight = 0
                minimumHeight = 0
                background = cardDrawable(p.cardInnerBg, p.border, 10)
                setTextColor(p.textPrimary)
                setPadding(dp(10), dp(6), dp(10), dp(6))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { marginEnd = dp(6) }
                setOnClickListener {
                    activeDialog?.dismiss()
                    onClick()
                }
            })
        }
        addAction("👤 Account / IAM") {
            AccountIamDialogs.show(this, activePalette()) { triggerRefresh() }
        }
        addAction("+ Miner IP") { showAddMinerIpDialog() }
        addAction("📦 Upload .zip") { zipPickerLauncher.launch(arrayOf("application/zip", "application/x-zip-compressed", "*/*")) }
        addAction("+ Add URL") { showRepoDialog() }
        addAction("+ Widget") { requestPinWidget() }
        addAction("ℹ️ Versions") { showVersionsDialog() }
        actionScroll.addView(actionRow)
        sheet.addView(actionScroll)

        activeDialog = AlertDialog.Builder(this)
            .setTitle("⚙️ Settings")
            .setView(sheet)
            .setPositiveButton("Done", null)
            .show()
    }

    private fun triggerRefresh() {
        if (isFetching) return
        isFetching = true
        refreshBtn.isEnabled = false
        statusView.text = "Syncing..."

        WhatToMineScraper.fetchOnce(this) { snapshot ->
            isFetching = false
            refreshBtn.isEnabled = true
            val interval = TelemetryStore.getIntervalSeconds(this)
            nextRefreshEpochMs = System.currentTimeMillis() + interval * 1000L
            renderSnapshot(snapshot)
            updateStatusBanner()
        }
    }

    private fun updateStatusBanner() {
        if (isFetching) return
        val snap = TelemetryStore.loadSnapshot(this)
        val remSec = ((nextRefreshEpochMs - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
        val prefix = if (snap?.error != null) "Error: ${snap.error}" else "Updated ${snap?.updatedLabel ?: "--:--"}"
        statusView.text = "$prefix • ${remSec}s"
    }

    private fun addDetailRow(parent: LinearLayout, label: String, value: String, p: ThemePalette) {
        if (value.isBlank() || value == "—") return
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(3), 0, dp(3))
        }
        row.addView(TextView(this).apply {
            text = label
            setTextColor(p.textSecondary)
            textSize = 11f
            layoutParams = LinearLayout.LayoutParams(dp(96), LinearLayout.LayoutParams.WRAP_CONTENT)
        })
        row.addView(TextView(this).apply {
            text = value
            setTextColor(p.textPrimary)
            textSize = 11f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        parent.addView(row)
    }

    private fun renderSection(title: String, items: List<HardwareTelemetryItem>, p: ThemePalette) {
        if (items.isEmpty()) return
        val section = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable(p.cardBg, p.border, 13)
            setPadding(dp(11), dp(9), dp(11), dp(9))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { topMargin = dp(8) }
        }
        section.addView(TextView(this).apply {
            text = "$title (${items.size})"
            setTextColor(p.textSecondary)
            textSize = 10.5f
            setTypeface(null, Typeface.BOLD)
            setPadding(0, 0, 0, dp(5))
        })

        for (item in items) {
            val key = "${item.category}:${item.model}"
            val isExpanded = expandedKeys.contains(key)

            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = cardDrawable(p.cardInnerBg, p.border, 11)
                setPadding(dp(10), dp(8), dp(10), dp(8))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(5) }
            }

            // Minimal row 1: Clean Name + 24h Profit
            val topLine = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            topLine.addView(TextView(this).apply {
                text = compactText(item.model)
                setTextColor(p.textPrimary)
                textSize = 13.5f
                setTypeface(null, Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            val isLoss = item.profit.startsWith("-")
            topLine.addView(TextView(this).apply {
                text = "${item.profit}/d"
                setTextColor(if (isLoss) p.profitDown else p.profitUp)
                textSize = 14.5f
                setTypeface(null, Typeface.BOLD)
            })
            card.addView(topLine)

            // Minimal row 2: Essential spec + top coin + chevron
            val subLine = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(2), 0, 0)
            }
            val topShort = item.topCoinSummary.substringBefore(" · ").ifBlank { item.topCoinSummary }
            subLine.addView(TextView(this).apply {
                text = "${compactSpec(item.hashrate)}${if (topShort.isNotBlank()) " • $topShort" else ""}"
                setTextColor(p.textSecondary)
                textSize = 11f
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            val expandHint = TextView(this).apply {
                text = if (isExpanded) "▴" else "▾"
                setTextColor(p.textSecondary)
                textSize = 11f
            }
            subLine.addView(expandHint)
            card.addView(subLine)

            val detailsBox = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                visibility = if (isExpanded) View.VISIBLE else View.GONE
                setPadding(0, dp(6), 0, 0)
            }
            detailsBox.addView(View(this).apply {
                setBackgroundColor(p.border)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)).apply {
                    bottomMargin = dp(5)
                }
            })
            addDetailRow(detailsBox, "Full Model", item.model, p)
            addDetailRow(detailsBox, "Hashrate", item.hashrate, p)
            addDetailRow(detailsBox, "Price / ROI", item.priceBreakEven, p)
            addDetailRow(detailsBox, "Efficiency", item.efficiency, p)
            addDetailRow(detailsBox, "Revenue 24h", item.revenue, p)
            addDetailRow(detailsBox, "Top Rev", item.topCoinsRevenue, p)
            addDetailRow(detailsBox, "Top Profit", item.topCoinsProfit, p)
            card.addView(detailsBox)

            card.setOnClickListener {
                if (expandedKeys.contains(key)) {
                    expandedKeys.remove(key)
                    detailsBox.visibility = View.GONE
                    expandHint.text = "▾"
                } else {
                    expandedKeys.add(key)
                    detailsBox.visibility = View.VISIBLE
                    expandHint.text = "▴"
                }
            }
            section.addView(card)
        }
        sectionsRoot.addView(section)
    }

    private fun renderSnapshot(snapshot: TelemetrySnapshot) {
        val p = activePalette()
        tickersRow.removeAllViews()
        for (t in snapshot.tickers) {
            val pill = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = cardDrawable(p.cardInnerBg, p.border, 10)
                setPadding(dp(9), dp(6), dp(9), dp(6))
                layoutParams = LinearLayout.LayoutParams(dp(96), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    marginEnd = dp(6)
                }
            }
            val top = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            top.addView(TextView(this).apply {
                text = t.symbol
                setTextColor(p.textSecondary)
                textSize = 10.5f
                setTypeface(null, Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            val isDown = t.change.startsWith("-")
            top.addView(TextView(this).apply {
                text = t.change
                setTextColor(if (isDown) p.profitDown else p.profitUp)
                textSize = 10f
                setTypeface(null, Typeface.BOLD)
            })
            pill.addView(top)
            pill.addView(TextView(this).apply {
                text = t.price
                setTextColor(p.textPrimary)
                textSize = 13.5f
                setTypeface(null, Typeface.BOLD)
                setPadding(0, dp(2), 0, 0)
            })
            pill.setOnClickListener {
                val info = listOfNotNull(
                    t.tag.takeIf { it.isNotBlank() },
                    t.range24h.takeIf { it.isNotBlank() }?.let { "24h: $it" },
                ).joinToString(" • ").ifBlank { "${t.symbol} ${t.price}" }
                Toast.makeText(this, info, Toast.LENGTH_SHORT).show()
            }
            tickersRow.addView(pill)
        }

        sectionsRoot.removeAllViews()
        if (currentFilter == ViewFilter.ALL || currentFilter == ViewFilter.DEVICES) {
            renderLiveMinersSection(p)
        }
        if (currentFilter == ViewFilter.ALL || currentFilter == ViewFilter.ASIC) {
            renderSection("ASIC MINERS (Z15 PRO / X9 / Z15 / L9)", snapshot.miners, p)
        }
        if (currentFilter == ViewFilter.ALL || currentFilter == ViewFilter.GPU) {
            renderSection("TOP PROFITABLE GPUS", snapshot.gpus, p)
        }
        if (currentFilter == ViewFilter.DEVICES) {
            renderMineriotTab(snapshot.mineriotItems, snapshot.customItems, p)
        }
        if (sectionsRoot.childCount == 0) {
            sectionsRoot.addView(TextView(this).apply {
                text = snapshot.error ?: "Fetching WhatToMine telemetry..."
                setTextColor(p.textSecondary)
                textSize = 13f
                setPadding(dp(4), dp(12), dp(4), dp(4))
            })
        }
    }

    private fun renderLiveMinersSection(p: ThemePalette) {
        val readings = TelemetryStore.loadLiveMiners(this)
        val targets = TelemetryStore.loadMinerTargets(this)
        val section = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable(p.cardBg, p.border, 13)
            setPadding(dp(11), dp(9), dp(11), dp(9))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { topMargin = dp(8) }
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, dp(4))
        }
        header.addView(TextView(this).apply {
            text = "LIVE LAN MINERS (${targets.size})"
            setTextColor(p.textSecondary)
            textSize = 10.5f
            setTypeface(null, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        header.addView(Button(this).apply {
            text = "+ Add IP"
            textSize = 10.5f
            isAllCaps = false
            minHeight = 0
            minimumHeight = 0
            setPadding(dp(9), dp(3), dp(9), dp(3))
            background = cardDrawable(p.accentColor, p.border, 14)
            setTextColor(p.accentInk)
            setOnClickListener { showAddMinerIpDialog() }
        })
        section.addView(header)

        if (targets.isEmpty()) {
            section.addView(TextView(this).apply {
                text = "No miner IP added yet. Tap '+ Add IP' to poll CGMiner (:4028) or HTTP JSON — zero simulated data."
                setTextColor(p.textSecondary)
                textSize = 11.5f
                setPadding(0, dp(3), 0, dp(2))
            })
            sectionsRoot.addView(section)
            return
        }

        val readingMap = readings.associateBy { it.id }
        for (target in targets) {
            val r = readingMap[target.id]
            val key = "LANMINER:${target.id}"
            val isOpen = expandedKeys.contains(key)
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = cardDrawable(p.cardInnerBg, p.border, 11)
                setPadding(dp(10), dp(8), dp(10), dp(8))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(5) }
            }
            val top = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            top.addView(TextView(this).apply {
                text = target.name
                setTextColor(p.textPrimary)
                textSize = 13f
                setTypeface(null, Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            top.addView(TextView(this).apply {
                text = r?.status ?: "PENDING"
                setTextColor(if (r?.online == true) p.profitUp else p.profitDown)
                textSize = 10.5f
                setTypeface(null, Typeface.BOLD)
            })
            card.addView(top)

            val subRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, dp(2), 0, 0)
            }
            subRow.addView(TextView(this).apply {
                text = "${target.host}:${target.port} · ${r?.model ?: target.model}"
                setTextColor(p.textSecondary)
                textSize = 10.5f
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
            subRow.addView(TextView(this).apply {
                text = if (r?.online == true) r.hashrateDisplay else "OFFLINE"
                setTextColor(if (r?.online == true) p.profitUp else p.textSecondary)
                textSize = 12f
                setTypeface(null, Typeface.BOLD)
            })
            card.addView(subRow)

            val detailsBox = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                visibility = if (isOpen) View.VISIBLE else View.GONE
                setPadding(0, dp(6), 0, 0)
            }
            if (r != null) {
                r.tempMaxC?.let { addDetailRow(detailsBox, "Max Temp", "${it}°C", p) }
                r.fanAvgRpm?.let { addDetailRow(detailsBox, "Fans", "$it RPM", p) }
                r.powerW?.let { addDetailRow(detailsBox, "Power", "${it.toInt()} W", p) }
                r.poolUrl?.let { addDetailRow(detailsBox, "Pool", it, p) }
                r.error?.let { addDetailRow(detailsBox, "Status", it, p) }
            }
            detailsBox.addView(Button(this).apply {
                text = "Remove ${target.name}"
                textSize = 10.5f
                isAllCaps = false
                minHeight = 0
                minimumHeight = 0
                setPadding(dp(8), dp(4), dp(8), dp(4))
                background = cardDrawable(p.cardBg, p.border, 8)
                setTextColor(p.profitDown)
                setOnClickListener {
                    TelemetryStore.removeMinerTarget(this@MainActivity, target.id)
                    TelemetryStore.loadSnapshot(this@MainActivity)?.let { renderSnapshot(it) }
                }
            })
            card.addView(detailsBox)
            card.setOnClickListener {
                if (expandedKeys.contains(key)) {
                    expandedKeys.remove(key)
                    detailsBox.visibility = View.GONE
                } else {
                    expandedKeys.add(key)
                    detailsBox.visibility = View.VISIBLE
                }
            }
            section.addView(card)
        }
        sectionsRoot.addView(section)
    }

    private fun showAddMinerIpDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(10), dp(18), dp(4))
        }
        val ipInput = EditText(this).apply {
            hint = "Miner IP / host:port / http://... (e.g. 192.168.1.50)"
        }
        val nameInput = EditText(this).apply {
            hint = "Label (e.g. Z15-Pro-1)"
        }
        val modelInput = EditText(this).apply {
            hint = "Model (e.g. Bitmain Antminer Z15 Pro)"
            setText("Bitmain Antminer Z15 Pro")
        }
        box.addView(ipInput)
        box.addView(nameInput)
        box.addView(modelInput)

        AlertDialog.Builder(this)
            .setTitle("Add Real LAN Miner IP")
            .setView(box)
            .setPositiveButton("Connect & Poll") { _, _ ->
                try {
                    val target = MinerIpPoller.parseTarget(
                        ipInput.text.toString(),
                        nameInput.text.toString(),
                        modelInput.text.toString(),
                    )
                    TelemetryStore.addMinerTarget(this, target)
                    statusView.text = "Polling ${target.host}:${target.port}..."
                    Thread {
                        val polled = MinerIpPoller.pollAll(this)
                        TelemetryStore.saveLiveMiners(this, polled)
                        runOnUiThread {
                            TelemetryStore.loadSnapshot(this)?.let { renderSnapshot(it) }
                            updateStatusBanner()
                        }
                    }.start()
                } catch (e: Exception) {
                    Toast.makeText(this, "Invalid IP: ${e.message}", Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun renderAccordionSection(
        accKey: String,
        title: String,
        meta: String,
        p: ThemePalette,
        buildBody: (LinearLayout) -> Unit,
    ) {
        val isOpen = expandedKeys.contains(accKey)
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable(p.cardBg, p.border, 13)
            setPadding(dp(11), dp(9), dp(11), dp(9))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { topMargin = dp(8) }
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val titleTv = TextView(this).apply {
            text = "${if (isOpen) "▾" else "▸"} $title"
            setTextColor(p.textPrimary)
            textSize = 12.5f
            setTypeface(null, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val metaTv = TextView(this).apply {
            text = meta
            setTextColor(p.textSecondary)
            textSize = 10.5f
        }
        header.addView(titleTv)
        header.addView(metaTv)
        card.addView(header)

        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = if (isOpen) View.VISIBLE else View.GONE
            setPadding(0, dp(7), 0, 0)
        }
        body.addView(View(this).apply {
            setBackgroundColor(p.border)
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)).apply {
                bottomMargin = dp(6)
            }
        })
        buildBody(body)
        card.addView(body)

        header.setOnClickListener {
            if (expandedKeys.contains(accKey)) {
                expandedKeys.remove(accKey)
                body.visibility = View.GONE
                titleTv.text = "▸ $title"
            } else {
                expandedKeys.add(accKey)
                body.visibility = View.VISIBLE
                titleTv.text = "▾ $title"
            }
        }
        sectionsRoot.addView(card)
    }

    private fun renderMineriotTab(
        mineriotItems: List<CustomRepoItem>,
        customItems: List<CustomRepoItem>,
        p: ThemePalette,
    ) {
        // Top Section: Tiwaripur, Prayagraj Node live card (kept directly visible)
        val liveSection = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardDrawable(p.cardBg, p.border, 13)
            setPadding(dp(11), dp(9), dp(11), dp(9))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { topMargin = dp(8) }
        }
        liveSection.addView(TextView(this).apply {
            text = "TIWARIPUR, PRAYAGRAJ NODE (LIVE)"
            setTextColor(p.textSecondary)
            textSize = 10.5f
            setTypeface(null, Typeface.BOLD)
            setPadding(0, 0, 0, dp(4))
        })

        if (mineriotItems.isEmpty()) {
            liveSection.addView(TextView(this).apply {
                text = "Loading Tiwaripur node..."
                setTextColor(p.textSecondary)
                textSize = 12f
            })
        } else {
            for (item in mineriotItems) {
                val key = "MINERIOT:${item.title}"
                val isExpanded = expandedKeys.contains(key)
                val rowCard = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    background = cardDrawable(p.cardInnerBg, p.border, 11)
                    setPadding(dp(10), dp(8), dp(10), dp(8))
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                    ).apply { topMargin = dp(5) }
                }
                val topRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                }
                topRow.addView(TextView(this).apply {
                    text = item.title
                    setTextColor(p.textPrimary)
                    textSize = 13f
                    setTypeface(null, Typeface.BOLD)
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                })
                val chevron = TextView(this).apply {
                    text = if (isExpanded) "▴" else "▾"
                    setTextColor(p.textSecondary)
                    textSize = 11f
                }
                topRow.addView(chevron)
                rowCard.addView(topRow)
                rowCard.addView(TextView(this).apply {
                    text = item.summary
                    setTextColor(p.profitUp)
                    textSize = 11.5f
                    setPadding(0, dp(2), 0, 0)
                })
                val detailsView = TextView(this).apply {
                    text = item.details
                    setTextColor(p.textSecondary)
                    textSize = 11f
                    visibility = if (isExpanded) View.VISIBLE else View.GONE
                    setPadding(0, dp(6), 0, 0)
                }
                rowCard.addView(detailsView)
                rowCard.setOnClickListener {
                    if (expandedKeys.contains(key)) {
                        expandedKeys.remove(key)
                        detailsView.visibility = View.GONE
                        chevron.text = "▾"
                    } else {
                        expandedKeys.add(key)
                        detailsView.visibility = View.VISIBLE
                        chevron.text = "▴"
                    }
                }
                liveSection.addView(rowCard)
            }
        }
        sectionsRoot.addView(liveSection)

        // Accordion 1 (Collapsed by default): Git Repository — aviiiiiiiiii/MINERIOT
        renderAccordionSection(
            accKey = "ACC:GIT_REPO",
            title = "Git Repository — aviiiiiiiiii/MINERIOT",
            meta = "Z15 Pro",
            p = p,
        ) { body ->
            body.addView(TextView(this).apply {
                text = "Repo: https://github.com/aviiiiiiiiii/MINERIOT.git\nHosted SPA: https://mineriotadhd.web.app\nUpgraded Local Fleet: 2x Bitmain Antminer Z15 Pro (1,680 kSol/s · 5,120W)"
                setTextColor(p.textPrimary)
                textSize = 11.5f
            })
        }

        // Accordion 2 (Collapsed by default): Local Project .zip (e.g. MINERIOT-main.zip)
        val zipName = TelemetryStore.getZipFileName(this).ifBlank { "MINERIOT-main.zip" }
        val customUrl = TelemetryStore.getCustomRepoUrl(this)
        val accTitle = if (customItems.isEmpty() && customUrl.isBlank()) "Local Project .zip" else zipName
        val accMeta = if (customItems.isEmpty()) "None" else "${customItems.size} items"

        renderAccordionSection(
            accKey = "ACC:ZIP_INSPECTOR",
            title = accTitle,
            meta = accMeta,
            p = p,
        ) { body ->
            if (customUrl.isNotBlank()) {
                body.addView(TextView(this).apply {
                    text = "Custom Endpoint: $customUrl"
                    setTextColor(p.textSecondary)
                    textSize = 11f
                    setPadding(0, 0, 0, dp(4))
                })
            }
            if (customItems.isEmpty()) {
                body.addView(TextView(this).apply {
                    text = "Use ⚙️ Settings → Upload .zip to inspect private repos offline."
                    setTextColor(p.textSecondary)
                    textSize = 11.5f
                })
            } else {
                for (item in customItems) {
                    val key = "CUSTOM:${item.title}"
                    val itemOpen = expandedKeys.contains(key)
                    val card = LinearLayout(this).apply {
                        orientation = LinearLayout.VERTICAL
                        background = cardDrawable(p.cardInnerBg, p.border, 10)
                        setPadding(dp(9), dp(7), dp(9), dp(7))
                        layoutParams = LinearLayout.LayoutParams(
                            LinearLayout.LayoutParams.MATCH_PARENT,
                            LinearLayout.LayoutParams.WRAP_CONTENT,
                        ).apply { topMargin = dp(5) }
                    }
                    card.addView(TextView(this).apply {
                        text = item.title
                        setTextColor(p.textPrimary)
                        textSize = 12.5f
                        setTypeface(null, Typeface.BOLD)
                    })
                    card.addView(TextView(this).apply {
                        text = item.summary
                        setTextColor(p.textSecondary)
                        textSize = 11f
                    })
                    val detailsView = TextView(this).apply {
                        text = item.details
                        setTextColor(p.textPrimary)
                        textSize = 10.5f
                        visibility = if (itemOpen) View.VISIBLE else View.GONE
                        setPadding(0, dp(5), 0, 0)
                    }
                    card.addView(detailsView)
                    card.setOnClickListener {
                        if (item.subtitle.contains("Tap to Connect") && item.details.startsWith("http")) {
                            AlertDialog.Builder(this)
                                .setTitle("Monitor Detected URL?")
                                .setMessage(item.details)
                                .setPositiveButton("Connect & Fetch") { _, _ ->
                                    TelemetryStore.saveCustomRepo(this, "ZIP Endpoint", item.details)
                                    triggerRefresh()
                                }
                                .setNegativeButton("Cancel", null)
                                .show()
                        } else if (expandedKeys.contains(key)) {
                            expandedKeys.remove(key)
                            detailsView.visibility = View.GONE
                        } else {
                            expandedKeys.add(key)
                            detailsView.visibility = View.VISIBLE
                        }
                    }
                    body.addView(card)
                }
            }
        }
    }

    private fun showVersionsDialog() {
        val log = """
            v2.1.2 — Brand upgrade: Titanium ASIC M Logo + Glassy Copper-Amber PCB MINERIOT Banner across Web, iOS & Android
            v2.1.1 — Top-right IAM button beside Settings, Email/Phone/Username & Demo auth, Profile/Password editor & Admin Tenant Users control
            v1.7 — Unified MINERIOT app, centralized Kung Fu sword logo, real LAN Miner IP TCP/HTTP polling
            v1.6 — iPhone Safari PWA + Releases Switcher
            v1.5 — ⚙️ Settings icon, AMOLED Black mode, minimal cards, compact tabs, collapsed accordions
            v1.4 — Separate MINERIOT tab + mineriotadhd.web.app + Z15 Pro Git upgrade
            v1.3 — Zcash (ZEC) & 14 coins, 4 colors, .zip private repo inspector
            v1.2 — Dark / Light / Transparent Glass modes & README download
            v1.1 — Top 8 GPUs (cost=0.0 USD) & mobile tabs
            v1.0 — WhatToMine Z15 Pro / Z15 / X9 / L9 (no SHA-256) + Home Widget
        """.trimIndent()
        AlertDialog.Builder(this)
            .setTitle("Release History (v1.0 – v2.1.2)")
            .setMessage(log)
            .setPositiveButton("Close", null)
            .show()
    }

    private fun showRepoDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(10), dp(18), dp(4))
        }
        val nameInput = EditText(this).apply {
            hint = "Section Name (e.g. My Node)"
            setText(TelemetryStore.getCustomRepoName(this@MainActivity))
        }
        val urlInput = EditText(this).apply {
            hint = "https://... (Repo, JSON API, or Web URL)"
            setText(TelemetryStore.getCustomRepoUrl(this@MainActivity))
        }
        box.addView(nameInput)
        box.addView(urlInput)

        AlertDialog.Builder(this)
            .setTitle("Connect Repository / URL")
            .setView(box)
            .setPositiveButton("Save & Fetch") { _, _ ->
                TelemetryStore.saveCustomRepo(
                    this,
                    nameInput.text.toString(),
                    urlInput.text.toString(),
                )
                triggerRefresh()
            }
            .setNeutralButton("Clear All") { _, _ ->
                TelemetryStore.saveCustomRepo(this, "My Devices / Repo", "")
                TelemetryStore.saveZipFileName(this, "")
                TelemetryStore.saveZipItems(this, emptyList())
                triggerRefresh()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun requestPinWidget() {
        val mgr = AppWidgetManager.getInstance(this)
        val provider = ComponentName(this, TelemetryWidgetProvider::class.java)
        if (mgr.isRequestPinAppWidgetSupported) {
            val callback = PendingIntent.getBroadcast(
                this,
                2,
                Intent(this, TelemetryWidgetProvider::class.java).apply { action = TelemetryWidgetProvider.ACTION_REFRESH },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            mgr.requestPinAppWidget(provider, null, callback)
        } else {
            Toast.makeText(this, "Long-press Home Screen → Widgets → WhatToMine Telemetry", Toast.LENGTH_LONG).show()
        }
    }
}
