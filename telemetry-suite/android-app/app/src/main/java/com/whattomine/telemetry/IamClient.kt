package com.whattomine.telemetry

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

data class IamUserInfo(
    val id: String,
    val displayName: String,
    val email: String,
    val username: String?,
    val phone: String?,
    val role: String,
    val approved: Boolean,
    val lastLoginAt: String?,
) {
    fun primaryLabel(): String {
        val parts = listOfNotNull(
            username?.takeIf { it.isNotBlank() }?.let { "@$it" },
            email.takeIf { it.isNotBlank() },
            phone?.takeIf { it.isNotBlank() },
        )
        return if (parts.isNotEmpty()) parts.joinToString(" · ") else displayName
    }
}

data class IamStatusResult(
    val iamEnabled: Boolean,
    val hasAdmin: Boolean,
    val currentUser: IamUserInfo?,
)

data class IamMinerInfo(
    val id: String,
    val name: String,
    val ip: String,
    val port: Int,
    val status: String,
    val enabled: Boolean,
    val hashrateDisplay: String,
)

data class IamAdminOverview(
    val users: List<IamUserInfo>,
    val miners: List<IamMinerInfo>,
)

object IamClient {
    private const val PREFS = "mineriot_iam_prefs"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_COOKIE = "session_cookie"
    const val DEFAULT_SERVER_URL = "http://192.168.1.12:8787"

    fun getServerUrl(context: Context): String {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_SERVER_URL, DEFAULT_SERVER_URL) ?: DEFAULT_SERVER_URL
        return normalizeBaseUrl(raw)
    }

    fun saveServerUrl(context: Context, url: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SERVER_URL, normalizeBaseUrl(url))
            .apply()
    }

    fun getSessionCookie(context: Context): String {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_COOKIE, "") ?: ""
    }

    fun saveSessionCookie(context: Context, cookie: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_COOKIE, cookie)
            .apply()
    }

    internal fun normalizeBaseUrl(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) return DEFAULT_SERVER_URL
        return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) trimmed else "http://$trimmed"
    }

    internal fun extractSessionCookie(setCookieHeaders: List<String>?): String? {
        if (setCookieHeaders.isNullOrEmpty()) return null
        for (raw in setCookieHeaders) {
            val pair = raw.substringBefore(';').trim()
            if (pair.startsWith("mineriot_session=")) {
                val value = pair.substringAfter('=')
                return if (value.isBlank()) "" else pair
            }
        }
        return null
    }

    internal fun parseUser(obj: JSONObject?): IamUserInfo? {
        if (obj == null) return null
        return IamUserInfo(
            id = obj.optString("id"),
            displayName = obj.optString("displayName"),
            email = obj.optString("email"),
            username = obj.optString("username").takeIf { it.isNotBlank() && it != "null" },
            phone = obj.optString("phone").takeIf { it.isNotBlank() && it != "null" },
            role = obj.optString("role", "viewer"),
            approved = obj.optBoolean("approved", true),
            lastLoginAt = obj.optString("lastLoginAt").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    private fun requestJson(
        context: Context,
        method: String,
        path: String,
        body: JSONObject? = null,
    ): JSONObject {
        val baseUrl = getServerUrl(context)
        val conn = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 5000
            readTimeout = 7000
            setRequestProperty("Accept", "application/json")
            val cookie = getSessionCookie(context)
            if (cookie.isNotBlank()) {
                setRequestProperty("Cookie", cookie)
            }
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
        }
        try {
            if (body != null) {
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(body.toString())
                }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val raw = if (stream != null) {
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
            } else {
                "{}"
            }
            val setCookies = conn.headerFields["Set-Cookie"] ?: conn.headerFields["set-cookie"]
            extractSessionCookie(setCookies)?.let { nextCookie ->
                saveSessionCookie(context, nextCookie)
            }
            val json = if (raw.isNotBlank()) JSONObject(raw) else JSONObject()
            if (code !in 200..299) {
                throw IllegalStateException(json.optString("error").ifBlank { "HTTP $code" })
            }
            return json
        } finally {
            conn.disconnect()
        }
    }

    fun fetchStatus(context: Context): IamStatusResult {
        val res = requestJson(context, "GET", "/api/auth/status")
        return IamStatusResult(
            iamEnabled = res.optBoolean("iamEnabled", false),
            hasAdmin = res.optBoolean("hasAdmin", false),
            currentUser = if (res.isNull("currentUser")) null else parseUser(res.optJSONObject("currentUser")),
        )
    }

    fun login(context: Context, identifier: String, password: String): IamUserInfo {
        val payload = JSONObject()
            .put("identifier", identifier.trim())
            .put("password", password)
        val res = requestJson(context, "POST", "/api/auth/login", payload)
        return parseUser(res.optJSONObject("user")) ?: throw IllegalStateException("Missing user response")
    }

    fun registerUser(
        context: Context,
        displayName: String,
        email: String,
        username: String,
        phone: String,
        password: String,
    ): IamUserInfo {
        val payload = JSONObject()
            .put("displayName", displayName.trim())
            .put("email", email.trim())
            .put("username", username.trim())
            .put("phone", phone.trim())
            .put("password", password)
        val res = requestJson(context, "POST", "/api/auth/register", payload)
        return parseUser(res.optJSONObject("user")) ?: throw IllegalStateException("Missing user response")
    }

    fun registerAdmin(
        context: Context,
        displayName: String,
        email: String,
        username: String,
        phone: String,
        password: String,
        setupKey: String,
    ): IamUserInfo {
        val payload = JSONObject()
            .put("displayName", displayName.trim())
            .put("email", email.trim())
            .put("username", username.trim())
            .put("phone", phone.trim())
            .put("password", password)
            .put("setupKey", setupKey.trim())
        val res = requestJson(context, "POST", "/api/auth/register-admin", payload)
        return parseUser(res.optJSONObject("user")) ?: throw IllegalStateException("Missing user response")
    }

    fun updateProfile(
        context: Context,
        displayName: String,
        email: String,
        username: String,
        phone: String,
        currentPassword: String,
        newPassword: String,
    ): IamUserInfo {
        val payload = JSONObject()
            .put("displayName", displayName.trim())
            .put("email", email.trim())
            .put("username", username.trim())
            .put("phone", phone.trim())
        if (newPassword.isNotEmpty()) {
            payload.put("currentPassword", currentPassword)
            payload.put("newPassword", newPassword)
        }
        val res = requestJson(context, "POST", "/api/auth/profile", payload)
        return parseUser(res.optJSONObject("user")) ?: throw IllegalStateException("Missing user response")
    }

    fun logout(context: Context) {
        try {
            requestJson(context, "POST", "/api/auth/logout", JSONObject())
        } finally {
            saveSessionCookie(context, "")
        }
    }

    fun fetchAdminOverview(context: Context): IamAdminOverview {
        val res = requestJson(context, "GET", "/api/admin/overview")
        val usersArr = res.optJSONArray("users") ?: JSONArray()
        val minersArr = res.optJSONArray("miners") ?: JSONArray()
        val users = mutableListOf<IamUserInfo>()
        for (i in 0 until usersArr.length()) {
            parseUser(usersArr.optJSONObject(i))?.let { users.add(it) }
        }
        val miners = mutableListOf<IamMinerInfo>()
        for (i in 0 until minersArr.length()) {
            val m = minersArr.optJSONObject(i) ?: continue
            miners.add(
                IamMinerInfo(
                    id = m.optString("id"),
                    name = m.optString("name", m.optString("ip")),
                    ip = m.optString("ip"),
                    port = m.optInt("port", 4028),
                    status = m.optString("status", "UNKNOWN"),
                    enabled = m.optBoolean("enabled", true),
                    hashrateDisplay = m.optString("hashrate_display", "—"),
                ),
            )
        }
        return IamAdminOverview(users = users, miners = miners)
    }

    fun adminCreateUser(
        context: Context,
        displayName: String,
        email: String,
        username: String,
        phone: String,
        password: String,
        role: String,
    ): IamUserInfo {
        val payload = JSONObject()
            .put("displayName", displayName.trim())
            .put("email", email.trim())
            .put("username", username.trim())
            .put("phone", phone.trim())
            .put("password", password)
            .put("role", role)
            .put("approved", true)
        val res = requestJson(context, "POST", "/api/admin/users", payload)
        return parseUser(res.optJSONObject("user")) ?: throw IllegalStateException("Missing user response")
    }

    fun adminUpdateUser(
        context: Context,
        userId: String,
        role: String? = null,
        approved: Boolean? = null,
        newPassword: String? = null,
    ): IamUserInfo {
        val payload = JSONObject().put("userId", userId)
        if (role != null) payload.put("role", role)
        if (approved != null) payload.put("approved", approved)
        if (!newPassword.isNullOrBlank()) payload.put("newPassword", newPassword)
        val res = requestJson(context, "POST", "/api/admin/users/update", payload)
        return parseUser(res.optJSONObject("user")) ?: throw IllegalStateException("Missing user response")
    }

    fun adminDeleteUser(context: Context, userId: String) {
        requestJson(context, "POST", "/api/admin/users/delete", JSONObject().put("userId", userId))
    }

    fun toggleMiner(context: Context, minerId: String, enabled: Boolean) {
        requestJson(context, "POST", "/api/miners/toggle", JSONObject().put("id", minerId).put("enabled", enabled))
    }
}
