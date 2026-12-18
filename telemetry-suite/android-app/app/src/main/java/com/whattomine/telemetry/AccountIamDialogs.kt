package com.whattomine.telemetry

import android.app.AlertDialog
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.InputType
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

object AccountIamDialogs {

    private fun dp(activity: AppCompatActivity, value: Int): Int =
        (value * activity.resources.displayMetrics.density).toInt()

    private fun card(activity: AppCompatActivity, fill: Int, border: Int, radiusDp: Int = 10): GradientDrawable {
        return GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(activity, radiusDp).toFloat()
            setStroke(dp(activity, 1), border)
        }
    }

    private fun styledInput(
        activity: AppCompatActivity,
        palette: ThemePalette,
        hintText: String,
        initial: String = "",
        isPassword: Boolean = false,
    ): EditText {
        return EditText(activity).apply {
            hint = hintText
            setText(initial)
            setTextColor(palette.textPrimary)
            setHintTextColor(palette.textSecondary)
            textSize = 12f
            if (isPassword) {
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            }
            background = card(activity, palette.cardInnerBg, palette.border, 8)
            setPadding(dp(activity, 10), dp(activity, 8), dp(activity, 10), dp(activity, 8))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { bottomMargin = dp(activity, 6) }
        }
    }

    private fun pillButton(
        activity: AppCompatActivity,
        palette: ThemePalette,
        label: String,
        primary: Boolean = false,
        onClick: () -> Unit,
    ): Button {
        return Button(activity).apply {
            text = label
            textSize = 11.5f
            isAllCaps = false
            minHeight = 0
            minimumHeight = 0
            setPadding(dp(activity, 10), dp(activity, 7), dp(activity, 10), dp(activity, 7))
            background = card(activity, if (primary) palette.accentColor else palette.cardInnerBg, palette.border, 9)
            setTextColor(if (primary) palette.accentInk else palette.textPrimary)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                marginEnd = dp(activity, 6)
                bottomMargin = dp(activity, 6)
            }
            setOnClickListener { onClick() }
        }
    }

    fun show(activity: AppCompatActivity, palette: ThemePalette, onSynced: () -> Unit) {
        val scroll = ScrollView(activity).apply { setBackgroundColor(palette.rootBg) }
        val outer = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(activity, 16), dp(activity, 12), dp(activity, 16), dp(activity, 14))
        }
        val brandHeader = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(dp(activity, 12), dp(activity, 12), dp(activity, 12), dp(activity, 12))
            background = card(activity, palette.cardBg, palette.border, 14)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { bottomMargin = dp(activity, 10) }
        }
        brandHeader.addView(ImageView(activity).apply {
            setImageResource(R.drawable.mineriot_brand_logo_v2)
            layoutParams = LinearLayout.LayoutParams(dp(activity, 52), dp(activity, 52)).apply {
                marginEnd = dp(activity, 12)
            }
            contentDescription = "MINERIOT"
        })
        val brandCopy = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            addView(TextView(activity).apply {
                text = "MINERIOT"
                textSize = 19f
                setTypeface(null, Typeface.BOLD)
                setTextColor(palette.textPrimary)
            })
            addView(TextView(activity).apply {
                text = "CRYPTO · DATA · AUTOMATION · SOFTWARE"
                textSize = 9f
                setTextColor(palette.textSecondary)
            })
        }
        brandHeader.addView(brandCopy, LinearLayout.LayoutParams(
            0,
            LinearLayout.LayoutParams.WRAP_CONTENT,
            1f,
        ))
        outer.addView(brandHeader)
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
        }
        outer.addView(root)
        scroll.addView(outer)

        val dialog = AlertDialog.Builder(activity)
            .setTitle("MINERIOT · Account & IAM")
            .setView(scroll)
            .setPositiveButton("Close", null)
            .show()

        fun runAsync(task: () -> Unit) {
            Thread {
                try {
                    task()
                } catch (e: Exception) {
                    activity.runOnUiThread {
                        Toast.makeText(activity, e.message ?: "Request failed", Toast.LENGTH_LONG).show()
                    }
                }
            }.start()
        }

        fun reloadDialog() {
            runAsync {
                val status = IamClient.fetchStatus(activity)
                val overview = if (status.currentUser?.role == "admin") {
                    try {
                        IamClient.fetchAdminOverview(activity)
                    } catch (_: Exception) {
                        null
                    }
                } else {
                    null
                }
                activity.runOnUiThread {
                    if (dialog.isShowing) {
                        renderBody(activity, palette, root, status, overview, ::reloadDialog, onSynced)
                    }
                }
            }
        }

        root.addView(TextView(activity).apply {
            text = "Connecting to MINERIOT server (${IamClient.getServerUrl(activity)})..."
            setTextColor(palette.textSecondary)
            textSize = 12f
        })
        runAsync {
            try {
                val status = IamClient.fetchStatus(activity)
                val overview = if (status.currentUser?.role == "admin") {
                    try {
                        IamClient.fetchAdminOverview(activity)
                    } catch (_: Exception) {
                        null
                    }
                } else {
                    null
                }
                activity.runOnUiThread {
                    if (dialog.isShowing) {
                        renderBody(activity, palette, root, status, overview, ::reloadDialog, onSynced)
                    }
                }
            } catch (e: Exception) {
                activity.runOnUiThread {
                    if (dialog.isShowing) {
                        renderOfflineServerPrompt(activity, palette, root, e.message ?: "Unreachable", ::reloadDialog)
                    }
                }
            }
        }
    }

    private fun renderOfflineServerPrompt(
        activity: AppCompatActivity,
        palette: ThemePalette,
        root: LinearLayout,
        error: String,
        reload: () -> Unit,
    ) {
        root.removeAllViews()
        root.addView(TextView(activity).apply {
            text = "MINERIOT Server Connection ($error)"
            setTextColor(palette.profitDown)
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setPadding(0, 0, 0, dp(activity, 8))
        })
        val serverInput = styledInput(activity, palette, "http://192.168.1.12:8787", IamClient.getServerUrl(activity))
        root.addView(serverInput)
        root.addView(pillButton(activity, palette, "Connect Server", primary = true) {
            IamClient.saveServerUrl(activity, serverInput.text.toString())
            reload()
        })
    }

    private fun renderBody(
        activity: AppCompatActivity,
        palette: ThemePalette,
        root: LinearLayout,
        status: IamStatusResult,
        overview: IamAdminOverview?,
        reload: () -> Unit,
        onSynced: () -> Unit,
    ) {
        root.removeAllViews()

        fun sectionHeader(title: String) {
            root.addView(TextView(activity).apply {
                text = title
                textSize = 11f
                setTypeface(null, Typeface.BOLD)
                setTextColor(palette.accentColor)
                setPadding(0, dp(activity, 10), 0, dp(activity, 5))
            })
        }

        fun runAndReload(action: () -> Unit, toastMsg: String? = null) {
            Thread {
                try {
                    action()
                    activity.runOnUiThread {
                        if (toastMsg != null) {
                            Toast.makeText(activity, toastMsg, Toast.LENGTH_SHORT).show()
                        }
                        onSynced()
                        reload()
                    }
                } catch (e: Exception) {
                    activity.runOnUiThread {
                        Toast.makeText(activity, e.message ?: "Action failed", Toast.LENGTH_LONG).show()
                    }
                }
            }.start()
        }

        // Server Endpoint Bar
        sectionHeader("SERVER ENDPOINT")
        val urlInput = styledInput(activity, palette, "http://192.168.1.12:8787", IamClient.getServerUrl(activity))
        root.addView(urlInput)
        root.addView(pillButton(activity, palette, "Update Server URL") {
            IamClient.saveServerUrl(activity, urlInput.text.toString())
            reload()
        })

        val user = status.currentUser
        if (user == null) {
            var authMode = if (status.hasAdmin) "signin" else "admin"
            val tabRow = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
            val formContainer = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }

            fun renderAuthForm() {
                tabRow.removeAllViews()
                formContainer.removeAllViews()
                if (!status.hasAdmin) {
                    tabRow.addView(pillButton(activity, palette, "Admin Setup", primary = authMode == "admin") {
                        authMode = "admin"
                        renderAuthForm()
                    })
                }
                tabRow.addView(pillButton(activity, palette, "Sign In", primary = authMode == "signin") {
                    authMode = "signin"
                    renderAuthForm()
                })
                tabRow.addView(pillButton(activity, palette, "Sign Up", primary = authMode == "signup") {
                    authMode = "signup"
                    renderAuthForm()
                })

                if (authMode == "signin") {
                    val identInput = styledInput(activity, palette, "Email, Phone Number, or Username")
                    val passInput = styledInput(activity, palette, "Password (min 8 chars)", isPassword = true)
                    formContainer.addView(identInput)
                    formContainer.addView(passInput)
                    val btnRow = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
                    btnRow.addView(pillButton(activity, palette, "Sign In", primary = true) {
                        runAndReload({
                            IamClient.login(activity, identInput.text.toString(), passInput.text.toString())
                        }, "Signed in")
                    })
                    btnRow.addView(pillButton(activity, palette, "1-Click Demo Sign In") {
                        runAndReload({
                            IamClient.login(activity, "demo", "DemoUser123!")
                        }, "Signed in as Demo User")
                    })
                    formContainer.addView(btnRow)
                } else {
                    val nameInput = styledInput(activity, palette, "Full Name")
                    val emailInput = styledInput(activity, palette, "Email Address (or Phone/Username)")
                    val usernameInput = styledInput(activity, palette, "Username (optional)")
                    val phoneInput = styledInput(activity, palette, "Phone Number (optional)")
                    val passInput = styledInput(activity, palette, "Password (min 8 chars)", isPassword = true)
                    formContainer.addView(nameInput)
                    formContainer.addView(emailInput)
                    formContainer.addView(usernameInput)
                    formContainer.addView(phoneInput)
                    formContainer.addView(passInput)
                    val keyInput = if (authMode == "admin") {
                        styledInput(activity, palette, "Admin Setup Key", isPassword = true).also {
                            formContainer.addView(it)
                        }
                    } else {
                        null
                    }
                    val btnLabel = if (authMode == "admin") "Create Admin Account" else "Create Account (Viewer)"
                    formContainer.addView(pillButton(activity, palette, btnLabel, primary = true) {
                        runAndReload({
                            if (authMode == "admin") {
                                IamClient.registerAdmin(
                                    activity,
                                    nameInput.text.toString(),
                                    emailInput.text.toString(),
                                    usernameInput.text.toString(),
                                    phoneInput.text.toString(),
                                    passInput.text.toString(),
                                    keyInput?.text?.toString() ?: "",
                                )
                            } else {
                                IamClient.registerUser(
                                    activity,
                                    nameInput.text.toString(),
                                    emailInput.text.toString(),
                                    usernameInput.text.toString(),
                                    phoneInput.text.toString(),
                                    passInput.text.toString(),
                                )
                            }
                        }, "Account created")
                    })
                }
            }

            sectionHeader("AUTHENTICATION")
            root.addView(tabRow)
            root.addView(formContainer)
            renderAuthForm()
            return
        }

        // Signed-In View
        sectionHeader("SIGNED IN · ${user.role.uppercase()}")
        root.addView(TextView(activity).apply {
            text = "${user.displayName}\n${user.primaryLabel()}"
            setTextColor(palette.textPrimary)
            textSize = 12.5f
            setTypeface(null, Typeface.BOLD)
            setPadding(0, 0, 0, dp(activity, 6))
        })

        // Profile & Password Editor
        sectionHeader("EDIT PROFILE & PASSWORD")
        val nameEdit = styledInput(activity, palette, "Full Name", user.displayName)
        val emailEdit = styledInput(activity, palette, "Email Address", user.email)
        val userEdit = styledInput(activity, palette, "Username", user.username ?: "")
        val phoneEdit = styledInput(activity, palette, "Phone Number", user.phone ?: "")
        val currPassEdit = styledInput(activity, palette, "Current Password (if changing password)", isPassword = true)
        val newPassEdit = styledInput(activity, palette, "New Password (min 8 chars)", isPassword = true)
        root.addView(nameEdit)
        root.addView(emailEdit)
        root.addView(userEdit)
        root.addView(phoneEdit)
        root.addView(currPassEdit)
        root.addView(newPassEdit)

        val selfActions = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL }
        selfActions.addView(pillButton(activity, palette, "Save Profile & Password", primary = true) {
            runAndReload({
                IamClient.updateProfile(
                    activity,
                    nameEdit.text.toString(),
                    emailEdit.text.toString(),
                    userEdit.text.toString(),
                    phoneEdit.text.toString(),
                    currPassEdit.text.toString(),
                    newPassEdit.text.toString(),
                )
            }, "Profile updated")
        })
        selfActions.addView(pillButton(activity, palette, "Sign Out") {
            runAndReload({ IamClient.logout(activity) }, "Signed out")
        })
        root.addView(selfActions)

        if (user.role == "admin" && overview != null) {
            sectionHeader("TENANT & USERS (${overview.users.size})")
            root.addView(pillButton(activity, palette, "+ Add User", primary = true) {
                showAddUserDialog(activity, palette) { reload() }
            })
            for (u in overview.users) {
                val cardBox = LinearLayout(activity).apply {
                    orientation = LinearLayout.VERTICAL
                    background = card(activity, palette.cardBg, palette.border, 10)
                    setPadding(dp(activity, 10), dp(activity, 8), dp(activity, 10), dp(activity, 8))
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                    ).apply { bottomMargin = dp(activity, 6) }
                }
                val statusStr = if (u.approved) "ACTIVE" else "DISABLED"
                cardBox.addView(TextView(activity).apply {
                    text = "${u.displayName} [${u.role.uppercase()} · $statusStr]\n${u.primaryLabel()}"
                    setTextColor(palette.textPrimary)
                    textSize = 11.5f
                })
                if (u.id != user.id) {
                    val uRow = LinearLayout(activity).apply {
                        orientation = LinearLayout.HORIZONTAL
                        setPadding(0, dp(activity, 5), 0, 0)
                    }
                    uRow.addView(pillButton(activity, palette, if (u.approved) "Disable" else "Enable") {
                        runAndReload({ IamClient.adminUpdateUser(activity, u.id, approved = !u.approved) }, "Status updated")
                    })
                    uRow.addView(pillButton(activity, palette, "Reset Pass") {
                        showResetPasswordDialog(activity, palette, u) { reload() }
                    })
                    uRow.addView(pillButton(activity, palette, "Delete") {
                        runAndReload({ IamClient.adminDeleteUser(activity, u.id) }, "Deleted user")
                    })
                    cardBox.addView(uRow)
                }
                root.addView(cardBox)
            }

            if (overview.miners.isNotEmpty()) {
                sectionHeader("SERVER MINERS (${overview.miners.size})")
                for (m in overview.miners) {
                    val mRow = LinearLayout(activity).apply {
                        orientation = LinearLayout.HORIZONTAL
                        background = card(activity, palette.cardBg, palette.border, 10)
                        setPadding(dp(activity, 10), dp(activity, 8), dp(activity, 10), dp(activity, 8))
                        layoutParams = LinearLayout.LayoutParams(
                            LinearLayout.LayoutParams.MATCH_PARENT,
                            LinearLayout.LayoutParams.WRAP_CONTENT,
                        ).apply { bottomMargin = dp(activity, 6) }
                    }
                    mRow.addView(TextView(activity).apply {
                        text = "${m.name} (${m.ip}:${m.port})\n${m.status} · ${m.hashrateDisplay}"
                        setTextColor(palette.textPrimary)
                        textSize = 11f
                        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                    })
                    mRow.addView(pillButton(activity, palette, if (m.enabled) "Disconnect" else "Connect", primary = !m.enabled) {
                        runAndReload({ IamClient.toggleMiner(activity, m.id, !m.enabled) }, "Device updated")
                    })
                    root.addView(mRow)
                }
            }
        }
    }

    private fun showAddUserDialog(
        activity: AppCompatActivity,
        palette: ThemePalette,
        onCreated: () -> Unit,
    ) {
        val box = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(activity, 16), dp(activity, 10), dp(activity, 16), dp(activity, 6))
        }
        val nameIn = styledInput(activity, palette, "Full Name")
        val emailIn = styledInput(activity, palette, "Email (optional)")
        val userIn = styledInput(activity, palette, "Username (optional)")
        val phoneIn = styledInput(activity, palette, "Phone (+91...)")
        val passIn = styledInput(activity, palette, "Password (min 8 chars)", isPassword = true)
        val roles = arrayOf("viewer", "operator", "admin")
        val roleSpin = Spinner(activity).apply {
            adapter = ArrayAdapter(activity, android.R.layout.simple_spinner_dropdown_item, roles)
        }
        box.addView(nameIn)
        box.addView(emailIn)
        box.addView(userIn)
        box.addView(phoneIn)
        box.addView(passIn)
        box.addView(roleSpin)

        AlertDialog.Builder(activity)
            .setTitle("+ Add User")
            .setView(box)
            .setPositiveButton("Create User") { _, _ ->
                val role = roles[roleSpin.selectedItemPosition]
                Thread {
                    try {
                        IamClient.adminCreateUser(
                            activity,
                            nameIn.text.toString(),
                            emailIn.text.toString(),
                            userIn.text.toString(),
                            phoneIn.text.toString(),
                            passIn.text.toString(),
                            role,
                        )
                        activity.runOnUiThread {
                            Toast.makeText(activity, "User created ($role)", Toast.LENGTH_SHORT).show()
                            onCreated()
                        }
                    } catch (e: Exception) {
                        activity.runOnUiThread {
                            Toast.makeText(activity, e.message ?: "Create failed", Toast.LENGTH_LONG).show()
                        }
                    }
                }.start()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun showResetPasswordDialog(
        activity: AppCompatActivity,
        palette: ThemePalette,
        user: IamUserInfo,
        onUpdated: () -> Unit,
    ) {
        val box = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(activity, 16), dp(activity, 10), dp(activity, 16), dp(activity, 6))
        }
        val passIn = styledInput(activity, palette, "New Password (min 8 chars)", isPassword = true)
        box.addView(passIn)

        AlertDialog.Builder(activity)
            .setTitle("Reset Password · ${user.displayName}")
            .setView(box)
            .setPositiveButton("Save Password") { _, _ ->
                Thread {
                    try {
                        IamClient.adminUpdateUser(activity, user.id, newPassword = passIn.text.toString())
                        activity.runOnUiThread {
                            Toast.makeText(activity, "Password reset", Toast.LENGTH_SHORT).show()
                            onUpdated()
                        }
                    } catch (e: Exception) {
                        activity.runOnUiThread {
                            Toast.makeText(activity, e.message ?: "Reset failed", Toast.LENGTH_LONG).show()
                        }
                    }
                }.start()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }
}
