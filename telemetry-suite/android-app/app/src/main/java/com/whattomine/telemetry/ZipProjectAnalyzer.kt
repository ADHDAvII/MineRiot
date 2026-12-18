package com.whattomine.telemetry

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.zip.ZipInputStream

/**
 * Safely reads a local .zip project archive without executing code, skipping
 * .agents / .git / node_modules caches so real project configs and endpoints surface.
 */
object ZipProjectAnalyzer {
    private val URL_REGEX = Regex("https?://[^\\s\"'<>`]+")
    private val TEXT_EXTS = setOf("json", "md", "txt", "py", "js", "ts", "tsx", "mjs", "kt", "yaml", "yml", "env")
    private val IGNORED_PARTS = listOf("/.agents/", ".agents/", "/.git/", ".git/", "/node_modules/", "node_modules/", "/.vs/", "/.vscode/", "__MACOSX", "package-lock.json", "yarn.lock")
    private val IGNORED_URLS = listOf("localhost", "127.0.0.1", "yourdomain.com", "example.com", "w3.org", "openapis.org", "dequelabs", "docs.npmjs.com", "registry.npmjs.org", "pypa", "answer.ai", "llms-txt.cloud", "fonts.googleapis.com", "fonts.gstatic.com")

    private fun isIgnoredPath(name: String): Boolean {
        val norm = "/" + name.trimStart('/')
        return IGNORED_PARTS.any { norm.contains(it) }
    }

    private fun isUsefulUrl(url: String): Boolean {
        val lower = url.lowercase(Locale.ROOT)
        return IGNORED_URLS.none { lower.contains(it) }
    }

    private fun resolveDisplayName(context: Context, uri: Uri): String {
        context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && cursor.moveToFirst()) {
                val name = cursor.getString(idx)
                if (!name.isNullOrBlank()) return name
            }
        }
        return uri.lastPathSegment ?: "project.zip"
    }

    fun inspectUri(context: Context, uri: Uri): List<CustomRepoItem> {
        val archiveName = resolveDisplayName(context, uri)
        val extCounts = mutableMapOf<String, Int>()
        val detectedUrls = linkedSetOf<String>()
        val jsonCards = mutableListOf<CustomRepoItem>()
        var readmePreview = ""
        var totalFiles = 0

        val candidateEntries = mutableListOf<Pair<String, ByteArray>>()

        context.contentResolver.openInputStream(uri)?.use { rawStream ->
            ZipInputStream(rawStream).use { zis ->
                var entry = zis.nextEntry
                while (entry != null && candidateEntries.size < 250) {
                    val name = entry.name
                    if (!entry.isDirectory && !isIgnoredPath(name)) {
                        totalFiles++
                        val fileName = name.substringAfterLast('/')
                        val ext = name.substringAfterLast('.', fileName).lowercase(Locale.ROOT)
                        extCounts[ext] = (extCounts[ext] ?: 0) + 1

                        if (ext in TEXT_EXTS || fileName in setOf(".firebaserc", ".env.example")) {
                            val out = ByteArrayOutputStream()
                            val buf = ByteArray(4096)
                            var totalRead = 0
                            while (totalRead < 256 * 1024) {
                                val n = zis.read(buf)
                                if (n <= 0) break
                                out.write(buf, 0, n)
                                totalRead += n
                            }
                            candidateEntries.add(name to out.toByteArray())
                        }
                    }
                    zis.closeEntry()
                    entry = zis.nextEntry
                }
            }
        }

        candidateEntries.sortBy { it.first.count { c -> c == '/' } }
        for ((name, rawBytes) in candidateEntries) {
            val text = rawBytes.toString(Charsets.UTF_8)
            val baseLower = name.substringAfterLast('/').lowercase(Locale.ROOT)
            val ext = name.substringAfterLast('.', "").lowercase(Locale.ROOT)

            for (match in URL_REGEX.findAll(text)) {
                val cleaned = match.value.trimEnd('.', ',', ')', ';', ']', '}', '>')
                if (isUsefulUrl(cleaned) && detectedUrls.size < 8) detectedUrls.add(cleaned)
            }
            if (baseLower.startsWith("readme") && readmePreview.isBlank()) {
                readmePreview = text.lines().map { it.trim() }.filter { it.isNotBlank() }.take(6).joinToString(" ").take(240)
            }
            if ((ext == "json" || baseLower == ".firebaserc") && jsonCards.size < 6) {
                try {
                    val trimmed = text.trim()
                    val summary = if (trimmed.startsWith("[")) {
                        val arr = JSONArray(trimmed)
                        "JSON Array (${arr.length()} items)"
                    } else {
                        val obj = JSONObject(trimmed)
                        if (baseLower == ".firebaserc") {
                            val proj = obj.optJSONObject("projects")?.optString("default").orEmpty()
                            if (proj.isNotBlank()) detectedUrls.add("https://$proj.web.app")
                        }
                        val keys = obj.keys().asSequence().take(5).toList()
                        "${obj.length()} keys: ${keys.joinToString(", ")}"
                    }
                    jsonCards.add(
                        CustomRepoItem(
                            title = name,
                            subtitle = "ZIP Config",
                            summary = summary,
                            details = trimmed.take(650),
                        )
                    )
                } catch (_: Exception) {
                }
            }
        }

        val topExts = extCounts.entries
            .sortedByDescending { it.value }
            .take(5)
            .joinToString(" · ") { ".${it.key}: ${it.value}" }

        val overview = CustomRepoItem(
            title = "📦 $archiveName",
            subtitle = "Local ZIP Archive",
            summary = "$totalFiles project files ($topExts)",
            details = buildString {
                append("Archive: $archiveName\nProject files: $totalFiles\nTypes: $topExts")
                if (readmePreview.isNotBlank()) append("\n\nREADME: $readmePreview")
            },
        )

        val urlCards = detectedUrls.map { url ->
            CustomRepoItem(
                title = "🔗 $url",
                subtitle = "Detected Endpoint (Tap to Connect)",
                summary = "Tap to set as live monitored URL",
                details = url,
            )
        }

        return listOf(overview) + urlCards + jsonCards
    }
}
