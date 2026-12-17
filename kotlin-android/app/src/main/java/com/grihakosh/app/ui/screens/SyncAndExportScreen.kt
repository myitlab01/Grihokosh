package com.grihakosh.app.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.FileUpload
import androidx.compose.material.icons.outlined.Login
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.WifiOff
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.google.firebase.auth.FirebaseUser
import com.grihakosh.app.data.model.Account
import com.grihakosh.app.data.model.CurrencyCode
import com.grihakosh.app.data.model.Deposit
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.model.FamilyBudgetBackupPayload
import com.grihakosh.app.data.model.MonthlyBudget
import com.grihakosh.app.data.model.UserWorkspace
import com.grihakosh.app.data.model.ValidationLimits
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.ui.components.GkAlertBanner
import com.grihakosh.app.ui.components.GkPrimaryButton
import com.grihakosh.app.ui.components.GkSelectField
import com.grihakosh.app.ui.components.GkSoftButton
import com.grihakosh.app.ui.components.GkTextField
import com.grihakosh.app.ui.components.SelectOption
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors
import com.grihakosh.app.ui.viewmodel.BudgetViewModel
import kotlinx.coroutines.launch

@Composable
fun SyncAndExportScreen(
    viewModel: BudgetViewModel,
    authUser: FirebaseUser?,
    isOnline: Boolean,
    workspace: UserWorkspace?,
    accounts: List<Account>,
    budgets: List<MonthlyBudget>,
    expenses: List<Expense>,
    deposits: List<Deposit>,
    onOpenLogin: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var familyName by remember { mutableStateOf(workspace?.familyName ?: "আমার পরিবার") }
    var currency by remember { mutableStateOf(CurrencyCode.fromCode(workspace?.currency)) }
    var savingProfile by remember { mutableStateOf(false) }

    var statusMsg by remember { mutableStateOf<String?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var restoring by remember { mutableStateOf(false) }
    var pendingRestore by remember { mutableStateOf<FamilyBudgetBackupPayload?>(null) }

    LaunchedEffect(workspace) {
        if (workspace != null) {
            familyName = workspace.familyName
            currency = CurrencyCode.fromCode(workspace.currency)
        }
    }

    val createJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        try {
            val json = viewModel.exportBackupJson()
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(json.toByteArray(Charsets.UTF_8))
            }
            statusMsg = "JSON ব্যাকআপ ফাইল সফলভাবে সংরক্ষিত হয়েছে।"
            errorMsg = null
        } catch (err: Exception) {
            errorMsg = err.message ?: "JSON ফাইল সংরক্ষণ করা যায়নি।"
        }
    }

    val openJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        try {
            val text = context.contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use {
                it.readText()
            } ?: throw IllegalStateException("ফাইল পড়া যায়নি।")
            val parsed = viewModel.parseBackupJson(text)
            pendingRestore = parsed
            errorMsg = null
        } catch (err: Exception) {
            errorMsg = err.message ?: "JSON ফাইল পড়া যায়নি।"
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        statusMsg?.let { GkAlertBanner(text = it, isError = false) }
        errorMsg?.let { GkAlertBanner(text = it, isError = true) }

        // Main Sync & Summary Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 0.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(GkColors.TealSoft70),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Outlined.Cloud, contentDescription = null, tint = GkColors.Teal700, modifier = Modifier.size(20.dp))
                }
                Spacer(modifier = Modifier.width(10.dp))
                Column {
                    Text(
                        text = "ডাটা সিঙ্ক ও অফলাইন ব্যাকআপ",
                        fontSize = 15.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    Text(
                        text = "আপনার বাজেট, অ্যাকাউন্ট ও খরচের সম্পূর্ণ ডাটাবেজ নিরাপদে সংরক্ষণ ও রিস্টোর করুন",
                        fontSize = 11.5.sp,
                        color = GkColors.Slate500
                    )
                }
            }
            HorizontalDivider(color = GkColors.Slate200)

            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                // Local Data Summary Grid (2x2 or 4 columns)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(GkColors.Slate50)
                        .border(1.dp, GkColors.Slate200, RoundedCornerShape(12.dp))
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    SummaryStat("অ্যাকাউন্ট", accounts.size, Modifier.weight(1f))
                    SummaryStat("মাসিক বাজেট", budgets.size, Modifier.weight(1f))
                    SummaryStat("দৈনিক খরচ", expenses.size, Modifier.weight(1f))
                    SummaryStat("আয় / জমা", deposits.size, Modifier.weight(1f))
                }

                if (!isOnline) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(GkColors.Amber50)
                            .border(1.dp, GkColors.Amber200, RoundedCornerShape(12.dp))
                            .padding(12.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Icon(Icons.Outlined.WifiOff, contentDescription = null, tint = GkColors.Amber700, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "অফলাইন মোড চালু আছে — আপনার সব হিসাব ডিভাইসে নিরাপদে সংরক্ষিত আছে এবং নিচে অফলাইন JSON ব্যাকআপ নিতে পারবেন।",
                            fontSize = 12.sp,
                            color = GkColors.Amber800,
                            lineHeight = 17.sp
                        )
                    }
                }

                // Cloud Login Status Box
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(GkColors.Slate50)
                        .border(1.dp, GkColors.Slate200, RoundedCornerShape(12.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (authUser != null) {
                        Text(
                            text = "Google ক্লাউড সিঙ্ক সক্রিয় আছে",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Emerald700
                        )
                        Text(
                            text = "ইমেইল: ${authUser.email ?: authUser.displayName ?: authUser.uid}",
                            fontSize = 12.sp,
                            color = GkColors.Slate600
                        )
                        GkSoftButton(
                            text = "লগ-আউট করুন",
                            leadingIcon = Icons.Outlined.Logout,
                            onClick = { viewModel.signOut() },
                            modifier = Modifier.fillMaxWidth()
                        )
                    } else {
                        Text(
                            text = "লোকাল মোড চালু আছে (লগইন ঐচ্ছিক)",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate800
                        )
                        Text(
                            text = "একাধিক ডিভাইসে ক্লাউড সিঙ্ক করতে চাইলে Google অ্যাকাউন্ট দিয়ে লগইন করতে পারেন।",
                            fontSize = 12.sp,
                            color = GkColors.Slate600,
                            lineHeight = 17.sp
                        )
                        GkSoftButton(
                            text = "Google লগইন করুন",
                            backgroundColor = GkColors.TealSoft70,
                            contentColor = GkColors.Teal700,
                            leadingIcon = Icons.Outlined.Login,
                            onClick = onOpenLogin,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                HorizontalDivider(color = GkColors.Slate200)

                // Offline JSON Backup Buttons
                Text(
                    text = "চাইলে ফোনে অফলাইন JSON ব্যাকআপ ফাইলও সংরক্ষণ বা রিস্টোর করতে পারেন:",
                    fontSize = 12.sp,
                    color = GkColors.Slate500
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    GkSoftButton(
                        text = "JSON ডাউনলোড",
                        leadingIcon = Icons.Outlined.Description,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            val fileName = "grihakosh-backup-${Formatters.getTodayDateStr()}.json"
                            createJsonLauncher.launch(fileName)
                        }
                    )
                    GkSoftButton(
                        text = "JSON থেকে রিস্টোর",
                        leadingIcon = Icons.Outlined.FileUpload,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            openJsonLauncher.launch(arrayOf("application/json", "*/*"))
                        }
                    )
                }
            }
        }

        // Family Profile & Currency Settings Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 16.dp) {
            Text(
                text = "পরিবার প্রোফাইল ও মুদ্রা",
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = GkColors.Slate900
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(text = "পরিবারের নাম", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = GkColors.Slate700)
            Spacer(modifier = Modifier.height(5.dp))
            GkTextField(
                value = familyName,
                onValueChange = { familyName = it },
                placeholder = "আমার পরিবার",
                maxLength = ValidationLimits.MAX_FAMILY_NAME_LENGTH
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(text = "মুদ্রা", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = GkColors.Slate700)
            Spacer(modifier = Modifier.height(5.dp))
            GkSelectField(
                selectedValue = currency,
                options = CurrencyCode.entries.map { SelectOption(it, it.labelBn) },
                onSelect = { currency = it }
            )
            Spacer(modifier = Modifier.height(12.dp))
            GkPrimaryButton(
                text = if (savingProfile) "সংরক্ষণ হচ্ছে..." else "প্রোফাইল সংরক্ষণ করুন",
                enabled = !savingProfile,
                leadingIcon = Icons.Outlined.Save,
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    scope.launch {
                        savingProfile = true
                        errorMsg = null
                        try {
                            viewModel.updateWorkspaceProfile(familyName, currency)
                            statusMsg = "পরিবার প্রোফাইল সফলভাবে সংরক্ষিত হয়েছে।"
                        } catch (err: Exception) {
                            errorMsg = err.message ?: "প্রোফাইল আপডেট করা যায়নি।"
                        } finally {
                            savingProfile = false
                        }
                    }
                }
            )
        }
    }

    pendingRestore?.let { backup ->
        Dialog(
            onDismissRequest = { if (!restoring) pendingRestore = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp),
                shape = RoundedCornerShape(16.dp),
                color = GkColors.White,
                border = BorderStroke(1.dp, GkColors.Slate200)
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "লোকাল JSON ফাইল থেকে ডাটা রিস্টোর নিশ্চিত করুন",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    Text(
                        text = "লোকাল JSON ফাইল-এর ব্যাকআপ আপনার অ্যাকাউন্টে যুক্ত ও আপডেট করা হবে।",
                        fontSize = 13.sp,
                        color = GkColors.Slate600
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(GkColors.Slate50)
                            .border(1.dp, GkColors.Slate200, RoundedCornerShape(8.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = "পরিবার: ${backup.workspace.familyName.ifBlank { "—" }}",
                            fontSize = 12.sp,
                            color = GkColors.Slate700
                        )
                        Text(
                            text = "অ্যাকাউন্ট: ${Formatters.toBnDigits(backup.accounts.size)}টি · বাজেট: ${Formatters.toBnDigits(backup.budgets.size)}টি · খরচ: ${Formatters.toBnDigits(backup.expenses.size)}টি",
                            fontSize = 12.sp,
                            color = GkColors.Slate700
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        GkSoftButton(
                            text = "বাতিল",
                            enabled = !restoring,
                            onClick = { pendingRestore = null }
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        GkPrimaryButton(
                            text = if (restoring) "সম্পন্ন হচ্ছে..." else "রিস্টোর নিশ্চিত করুন",
                            enabled = !restoring,
                            onClick = {
                                scope.launch {
                                    restoring = true
                                    try {
                                        val res = viewModel.restoreBackup(backup)
                                        statusMsg = "লোকাল JSON ফাইল থেকে সিঙ্ক সম্পন্ন: ${Formatters.toBnDigits(res.importedBudgets)}টি বাজেট, ${Formatters.toBnDigits(res.importedExpenses)}টি নতুন খরচ ও ${Formatters.toBnDigits(res.importedDeposits)}টি জমা যুক্ত হয়েছে।"
                                        pendingRestore = null
                                    } catch (err: Exception) {
                                        errorMsg = err.message ?: "অপারেশনটি সম্পন্ন করা যায়নি।"
                                        pendingRestore = null
                                    } finally {
                                        restoring = false
                                    }
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SummaryStat(label: String, count: Int, modifier: Modifier = Modifier) {
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(text = label, fontSize = 11.sp, color = GkColors.Slate500, textAlign = TextAlign.Center)
        Text(
            text = Formatters.toBnDigits(count),
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            color = GkColors.Slate900
        )
    }
}
