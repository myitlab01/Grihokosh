package com.grihakosh.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.grihakosh.app.data.model.Account
import com.grihakosh.app.data.model.AccountTypeIconKey
import com.grihakosh.app.data.model.AccountTypeItem
import com.grihakosh.app.data.model.BudgetItem
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.model.ExpenseInput
import com.grihakosh.app.data.model.ValidationLimits
import com.grihakosh.app.data.util.BudgetHierarchy
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.ui.theme.GkColors
import com.grihakosh.app.ui.viewmodel.BudgetViewModel
import com.grihakosh.app.ui.viewmodel.ExpensePresetTarget
import kotlinx.coroutines.launch

@Composable
fun AddExpenseDialog(
    viewModel: BudgetViewModel,
    accounts: List<Account>,
    budgetItems: List<BudgetItem>,
    currency: String,
    defaultMonthKey: String,
    editingExpense: Expense?,
    presetTarget: ExpensePresetTarget?,
    onDismiss: () -> Unit,
    onOpenAddAccount: () -> Unit
) {
    val isEditing = editingExpense != null
    val scope = rememberCoroutineScope()

    var accountId by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("food") }
    var subCategoryId by remember { mutableStateOf("") }
    var subSubCategoryId by remember { mutableStateOf("") }
    var amountStr by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(Formatters.getTodayDateStr()) }
    var title by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(editingExpense, presetTarget, accounts, defaultMonthKey, budgetItems) {
        error = null
        if (editingExpense != null) {
            accountId = editingExpense.accountId
            category = editingExpense.category
            subCategoryId = editingExpense.subCategoryId.orEmpty()
            subSubCategoryId = editingExpense.subSubCategoryId.orEmpty()
            amountStr = if (editingExpense.amount % 1.0 == 0.0) {
                editingExpense.amount.toLong().toString()
            } else {
                editingExpense.amount.toString()
            }
            date = editingExpense.date
            title = editingExpense.title
        } else {
            accountId = accounts.firstOrNull()?.id.orEmpty()
            val today = Formatters.getTodayDateStr()
            val targetDate = if (today.startsWith(defaultMonthKey)) today else "$defaultMonthKey-01"
            val targetMonth = targetDate.take(7).ifBlank { defaultMonthKey }
            val openTree = BudgetHierarchy.buildMergedBudgetTree(targetMonth, null, budgetItems, emptyList())
            val initCat = presetTarget?.category ?: openTree.firstOrNull()?.key ?: "others"
            category = initCat
            val initCatTree = openTree.firstOrNull { it.key == initCat }
            val initSub = presetTarget?.subCategoryId ?: initCatTree?.subCategories?.firstOrNull()?.id.orEmpty()
            subCategoryId = initSub
            val initSubNode = initCatTree?.subCategories?.firstOrNull { it.id == initSub }
            val initSubSub = presetTarget?.subSubCategoryId ?: initSubNode?.children?.firstOrNull()?.id.orEmpty()
            subSubCategoryId = initSubSub
            amountStr = ""
            date = targetDate
            title = ""
        }
    }

    val activeMonthKey = date.take(7).ifBlank { defaultMonthKey }
    val tree = remember(activeMonthKey, budgetItems) {
        BudgetHierarchy.buildMergedBudgetTree(activeMonthKey, null, budgetItems, emptyList())
    }
    val categoryOptions = remember(tree, editingExpense) {
        val base = tree.map { SelectOption(it.key, it.label) }.toMutableList()
        if (editingExpense != null && base.none { it.value == editingExpense.category }) {
            val fallback = Formatters.getCategoryMeta(editingExpense.category, editingExpense.categoryName)
            base.add(SelectOption(fallback.key, fallback.label))
        }
        if (base.isEmpty()) {
            val fallback = Formatters.getCategoryMeta("others")
            base.add(SelectOption(fallback.key, fallback.label))
        }
        base
    }
    val currentCatNode = tree.firstOrNull { it.key == category }
    val subCategories = currentCatNode?.subCategories.orEmpty()
    val currentSubNode = subCategories.firstOrNull { it.id == subCategoryId } ?: subCategories.firstOrNull()
    val subSubCategories = currentSubNode?.children.orEmpty()

    val selectedAccount = accounts.firstOrNull { it.id == accountId }
    val parsedAmount = Formatters.toEnDigits(amountStr).toDoubleOrNull()
    val validAmount = if (parsedAmount != null && parsedAmount.isFinite() && parsedAmount > 0.0) parsedAmount else 0.0
    val projectedBalance = (selectedAccount?.balance ?: 0.0) - validAmount

    val chosenCatName = categoryOptions.firstOrNull { it.value == category }?.label
        ?: Formatters.getCategoryMeta(category, editingExpense?.categoryName).label
    val chosenSub = subCategories.firstOrNull { it.id == subCategoryId }
    val chosenSubSub = subSubCategories.firstOrNull { it.id == subSubCategoryId }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        val maxH = (LocalConfiguration.current.screenHeightDp * 0.9f).dp
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .heightIn(max = maxH),
            shape = RoundedCornerShape(16.dp),
            color = GkColors.White,
            border = androidx.compose.foundation.BorderStroke(1.dp, GkColors.Slate200)
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = if (isEditing) "খরচের তথ্য সম্পাদনা করুন" else "নতুন দৈনিক খরচ যোগ করুন",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Outlined.Close, contentDescription = "বন্ধ করুন", tint = GkColors.Slate500)
                    }
                }
                HorizontalDivider(color = GkColors.Slate200)

                if (!isEditing && accounts.isEmpty()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Text(
                            text = "দৈনিক খরচ যোগ করলে টাকা অ্যাকাউন্ট থেকে কাটা হবে। শুরু করতে প্রথমে অন্তত একটি পারিবারিক অ্যাকাউন্ট তৈরি করুন।",
                            fontSize = 13.sp,
                            color = GkColors.Slate600,
                            textAlign = TextAlign.Center,
                            lineHeight = 19.sp
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            GkSoftButton(text = "বাতিল", onClick = onDismiss)
                            GkPrimaryButton(
                                text = "+ প্রথম অ্যাকাউন্ট তৈরি করুন",
                                onClick = {
                                    onDismiss()
                                    onOpenAddAccount()
                                }
                            )
                        }
                    }
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        error?.let { GkAlertBanner(text = it, isError = true) }

                        Text(
                            text = "কোন অ্যাকাউন্ট থেকে কাটবে",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        GkSelectField(
                            selectedValue = accountId,
                            options = accounts.map {
                                SelectOption(it.id, "${it.name} (${Formatters.formatMoney(it.balance, currency)})")
                            },
                            onSelect = { accountId = it },
                            enabled = !isEditing
                        )

                        Text(
                            text = "টাকার পরিমাণ",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        GkTextField(
                            value = amountStr,
                            onValueChange = { amountStr = it },
                            placeholder = "যেমন: 850",
                            enabled = !isEditing,
                            isNumeric = true
                        )

                        if (!isEditing && selectedAccount != null && validAmount > 0.0) {
                            val negative = projectedBalance < 0.0
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (negative) GkColors.Amber50 else GkColors.Slate50)
                                    .border(
                                        1.dp,
                                        if (negative) GkColors.Amber200 else GkColors.Slate200,
                                        RoundedCornerShape(8.dp)
                                    )
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = if (negative) "সতর্কতা: অ্যাকাউন্ট ব্যালেন্সের চেয়ে খরচ বেশি" else "খরচের পর অবশিষ্ট অ্যাকাউন্ট ব্যালেন্স:",
                                    fontSize = 11.5.sp,
                                    color = if (negative) GkColors.Amber900 else GkColors.Slate700,
                                    modifier = Modifier.weight(1f)
                                )
                                Text(
                                    text = Formatters.formatMoney(projectedBalance, currency),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    fontFamily = FontFamily.Monospace,
                                    color = if (negative) GkColors.Amber900 else GkColors.Slate900
                                )
                            }
                        }

                        Text(
                            text = "১. মূল ক্যাটাগরি",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        GkSelectField(
                            selectedValue = category,
                            options = categoryOptions,
                            onSelect = { nextCat ->
                                category = nextCat
                                val nextNode = tree.firstOrNull { it.key == nextCat }
                                val firstSub = nextNode?.subCategories?.firstOrNull()
                                subCategoryId = firstSub?.id.orEmpty()
                                subSubCategoryId = firstSub?.children?.firstOrNull()?.id.orEmpty()
                            }
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    text = "২. সাব-ক্যাটাগরি",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = GkColors.Slate700
                                )
                                GkSelectField(
                                    selectedValue = subCategoryId,
                                    options = subCategories.map { SelectOption(it.id, it.name) },
                                    onSelect = { nextSub ->
                                        subCategoryId = nextSub
                                        val node = subCategories.firstOrNull { it.id == nextSub }
                                        subSubCategoryId = node?.children?.firstOrNull()?.id.orEmpty()
                                    },
                                    compact = true
                                )
                            }

                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    text = "৩. উপ-সাব-ক্যাটাগরি",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = GkColors.Slate700
                                )
                                GkSelectField(
                                    selectedValue = subSubCategoryId,
                                    options = subSubCategories.map { SelectOption(it.id, it.name) },
                                    onSelect = { subSubCategoryId = it },
                                    compact = true
                                )
                            }
                        }

                        Text(
                            text = "খরচের বিবরণ (ঐচ্ছিক)",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        GkTextField(
                            value = title,
                            onValueChange = { title = it },
                            placeholder = "যেমন: রুই মাছ ও সবজি",
                            maxLength = ValidationLimits.MAX_EXPENSE_TITLE_LENGTH
                        )

                        Text(
                            text = "তারিখ (YYYY-MM-DD)",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        GkTextField(
                            value = date,
                            onValueChange = { date = it },
                            placeholder = "2026-01-15",
                            maxLength = 10
                        )

                        HorizontalDivider(color = GkColors.Slate200)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.End
                        ) {
                            GkSoftButton(text = "বাতিল", onClick = onDismiss)
                            Spacer(modifier = Modifier.width(10.dp))
                            GkPrimaryButton(
                                text = when {
                                    submitting -> "সংরক্ষণ হচ্ছে..."
                                    isEditing -> "পরিবর্তন সংরক্ষণ করুন"
                                    else -> "খরচ যোগ"
                                },
                                enabled = !submitting,
                                onClick = {
                                    error = null
                                    val cleanDate = date.trim()
                                    if (!Regex("""^\d{4}-(0[1-9]|1[0-2])-\d{2}$""").matches(cleanDate)) {
                                        error = "তারিখ YYYY-MM-DD ফরম্যাটে লিখুন।"
                                        return@GkPrimaryButton
                                    }
                                    scope.launch {
                                        submitting = true
                                        try {
                                            if (editingExpense != null) {
                                                viewModel.updateExpenseMetadata(
                                                    expenseId = editingExpense.id,
                                                    title = title.trim(),
                                                    category = category,
                                                    categoryName = chosenCatName,
                                                    subCategoryId = chosenSub?.id,
                                                    subCategoryName = chosenSub?.name,
                                                    subSubCategoryId = chosenSubSub?.id,
                                                    subSubCategoryName = chosenSubSub?.name,
                                                    location = editingExpense.location,
                                                    member = editingExpense.member.ifBlank { Formatters.FAMILY_MEMBERS.first() },
                                                    date = cleanDate
                                                )
                                                onDismiss()
                                            } else {
                                                val acc = selectedAccount
                                                if (acc == null) {
                                                    error = "টাকা কাটার জন্য একটি অ্যাকাউন্ট নির্বাচন করুন।"
                                                    return@launch
                                                }
                                                if (validAmount <= 0.0) {
                                                    error = "সঠিক টাকার পরিমাণ লিখুন।"
                                                    return@launch
                                                }
                                                viewModel.addExpense(
                                                    acc,
                                                    ExpenseInput(
                                                        accountId = acc.id,
                                                        category = category,
                                                        categoryName = chosenCatName,
                                                        subCategoryId = chosenSub?.id,
                                                        subCategoryName = chosenSub?.name,
                                                        subSubCategoryId = chosenSubSub?.id,
                                                        subSubCategoryName = chosenSubSub?.name,
                                                        amount = validAmount,
                                                        date = cleanDate,
                                                        title = title.trim(),
                                                        location = "",
                                                        member = Formatters.FAMILY_MEMBERS.first()
                                                    )
                                                )
                                                onDismiss()
                                            }
                                        } catch (err: Exception) {
                                            error = err.message ?: "খরচ সংরক্ষণ করা যায়নি।"
                                        } finally {
                                            submitting = false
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
}

@Composable
fun AccountDialog(
    viewModel: BudgetViewModel,
    accountTypes: List<AccountTypeItem>,
    accountTypeBindings: Map<String, Formatters.AccountTypeBinding>,
    editingAccount: Account?,
    lastAddedTypeKey: String?,
    onDismiss: () -> Unit,
    onOpenManageTypes: () -> Unit
) {
    val isEditing = editingAccount != null
    val scope = rememberCoroutineScope()

    val typeResult = remember(accountTypes) { Formatters.buildAccountTypeList(accountTypes) }
    val typeOptions = remember(typeResult, editingAccount, accountTypes, accountTypeBindings) {
        val list = typeResult.activeTypes.toMutableList()
        if (editingAccount != null) {
            val binding = accountTypeBindings[editingAccount.id]
            val effectiveKey = binding?.typeKey ?: editingAccount.accountType
            if (list.none { it.key == effectiveKey }) {
                val fallback = Formatters.resolveAccountTypeDisplay(effectiveKey, accountTypes, binding?.name)
                list.add(
                    Formatters.AccountTypeOption(
                        key = effectiveKey,
                        name = fallback.first,
                        iconKey = fallback.second,
                        isCustom = true
                    )
                )
            }
        }
        list
    }

    var name by remember { mutableStateOf("") }
    var accountType by remember { mutableStateOf("bank") }
    var initialBalance by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(editingAccount) {
        error = null
        if (editingAccount != null) {
            val binding = accountTypeBindings[editingAccount.id]
            name = editingAccount.name
            accountType = binding?.typeKey ?: editingAccount.accountType
            initialBalance = editingAccount.balance.toString()
        } else {
            name = ""
            accountType = typeResult.activeTypes.firstOrNull()?.key ?: "bank"
            initialBalance = ""
        }
    }

    LaunchedEffect(lastAddedTypeKey, typeOptions) {
        if (lastAddedTypeKey != null && typeOptions.any { it.key == lastAddedTypeKey }) {
            accountType = lastAddedTypeKey
            viewModel.setLastAddedTypeKey(null)
        } else if (typeOptions.isNotEmpty() && typeOptions.none { it.key == accountType }) {
            accountType = typeOptions.first().key
        }
    }

    val selectedTypeOpt = typeOptions.firstOrNull { it.key == accountType }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            shape = RoundedCornerShape(16.dp),
            color = GkColors.White,
            border = androidx.compose.foundation.BorderStroke(1.dp, GkColors.Slate200)
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = if (isEditing) "অ্যাকাউন্ট সম্পাদনা করুন" else "নতুন পারিবারিক অ্যাকাউন্ট",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Outlined.Close, contentDescription = "বন্ধ করুন", tint = GkColors.Slate500)
                    }
                }
                HorizontalDivider(color = GkColors.Slate200)

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    error?.let { GkAlertBanner(text = it, isError = true) }

                    Text(
                        text = "অ্যাকাউন্টের নাম",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = GkColors.Slate700
                    )
                    GkTextField(
                        value = name,
                        onValueChange = { name = it },
                        placeholder = "যেমন: পারিবারিক ব্যাংক, হাতের ক্যাশ, বিকাশ",
                        maxLength = ValidationLimits.MAX_ACCOUNT_NAME_LENGTH
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "অ্যাকাউন্টের ধরন",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        Row(
                            modifier = Modifier
                                .clickable { onOpenManageTypes() }
                                .padding(4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, tint = GkColors.Teal700, modifier = Modifier.size(14.dp))
                            Spacer(modifier = Modifier.width(3.dp))
                            Text(
                                text = "ধরন যোগ / মুছুন",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = GkColors.Teal700
                            )
                        }
                    }

                    if (typeOptions.isEmpty()) {
                        GkSoftButton(
                            text = "+ নতুন অ্যাকাউন্টের ধরন যোগ করুন",
                            onClick = onOpenManageTypes,
                            backgroundColor = GkColors.TealSoft70,
                            contentColor = GkColors.Teal700,
                            modifier = Modifier.fillMaxWidth()
                        )
                    } else {
                        GkSelectField(
                            selectedValue = accountType,
                            options = typeOptions.map { SelectOption(it.key, it.name) },
                            onSelect = { accountType = it }
                        )
                    }

                    if (!isEditing) {
                        Text(
                            text = "বর্তমান / প্রারম্ভিক ব্যালেন্স",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        GkTextField(
                            value = initialBalance,
                            onValueChange = { initialBalance = it },
                            placeholder = "যেমন: 50000",
                            isNumeric = true
                        )
                    }

                    HorizontalDivider(color = GkColors.Slate200)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        GkSoftButton(text = "বাতিল", onClick = onDismiss)
                        Spacer(modifier = Modifier.width(10.dp))
                        GkPrimaryButton(
                            text = when {
                                submitting -> "সংরক্ষণ হচ্ছে..."
                                isEditing -> "আপডেট করুন"
                                else -> "অ্যাকাউন্ট তৈরি করুন"
                            },
                            enabled = !submitting && typeOptions.isNotEmpty(),
                            onClick = {
                                error = null
                                if (name.isBlank()) {
                                    error = "অ্যাকাউন্টের নাম লিখুন।"
                                    return@GkPrimaryButton
                                }
                                val opt = selectedTypeOpt
                                if (opt == null) {
                                    error = "অনুগ্রহ করে প্রথমে একটি অ্যাকাউন্টের ধরন যোগ করুন।"
                                    return@GkPrimaryButton
                                }
                                val baseType = com.grihakosh.app.data.model.DefaultAccountType.fromKey(
                                    Formatters.toBaseAccountType(opt.iconKey)
                                )
                                val customBinding = if (opt.isCustom) {
                                    Formatters.AccountTypeBinding(opt.key, opt.name)
                                } else null

                                scope.launch {
                                    submitting = true
                                    try {
                                        if (editingAccount != null) {
                                            viewModel.updateAccountInfo(
                                                editingAccount.id,
                                                name.trim(),
                                                baseType,
                                                customBinding
                                            )
                                        } else {
                                            val bal = if (initialBalance.isBlank()) 0.0
                                            else Formatters.toEnDigits(initialBalance).toDoubleOrNull()
                                            if (bal == null || !bal.isFinite() || bal < 0.0) {
                                                error = "সঠিক প্রারম্ভিক ব্যালেন্স লিখুন।"
                                                return@launch
                                            }
                                            viewModel.createAccount(name.trim(), baseType, bal, customBinding)
                                        }
                                        onDismiss()
                                    } catch (err: Exception) {
                                        error = err.message ?: "অ্যাকাউন্ট সংরক্ষণ করা যায়নি।"
                                    } finally {
                                        submitting = false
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
fun AccountTypesDialog(
    viewModel: BudgetViewModel,
    accountTypes: List<AccountTypeItem>,
    accountTypeBindings: Map<String, Formatters.AccountTypeBinding>,
    accounts: List<Account>,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var iconKey by remember { mutableStateOf(AccountTypeIconKey.WALLET) }
    var saving by remember { mutableStateOf(false) }
    var busyKey by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    val typeList = remember(accountTypes) { Formatters.buildAccountTypeList(accountTypes) }
    val accountCountByType = remember(accounts, accountTypeBindings) {
        val map = mutableMapOf<String, Int>()
        for (acc in accounts) {
            val eff = accountTypeBindings[acc.id]?.typeKey ?: acc.accountType
            map[eff] = (map[eff] ?: 0) + 1
        }
        map
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        val maxH = (LocalConfiguration.current.screenHeightDp * 0.88f).dp
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .heightIn(max = maxH),
            shape = RoundedCornerShape(16.dp),
            color = GkColors.White,
            border = androidx.compose.foundation.BorderStroke(1.dp, GkColors.Slate200)
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "অ্যাকাউন্টের ধরন ব্যবস্থাপনা",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            color = GkColors.Slate900
                        )
                        Text(
                            text = "নতুন অ্যাকাউন্টের ধরন যোগ করুন অথবা অপ্রয়োজনীয় ধরন মুছে ফেলুন",
                            fontSize = 11.5.sp,
                            color = GkColors.Slate500
                        )
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Outlined.Close, contentDescription = "বন্ধ করুন", tint = GkColors.Slate500)
                    }
                }
                HorizontalDivider(color = GkColors.Slate200)

                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    error?.let { GkAlertBanner(text = it, isError = true) }

                    // Add New Form Box
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(GkColors.Slate50)
                            .border(1.dp, GkColors.Slate200, RoundedCornerShape(12.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text(
                            text = "নতুন অ্যাকাউন্টের ধরন যোগ করুন",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate800
                        )
                        GkTextField(
                            value = name,
                            onValueChange = { name = it },
                            placeholder = "যেমন: সঞ্চয়ী / ডিপিএস / পারিবারিক ফান্ড",
                            maxLength = ValidationLimits.MAX_ACCOUNT_TYPE_NAME_LENGTH
                        )
                        Text(
                            text = "আইকন:",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            color = GkColors.Slate500
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            AccountTypeIconKey.entries.forEach { opt ->
                                val selected = iconKey == opt
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (selected) GkColors.TealSoft70 else GkColors.White)
                                        .border(
                                            1.dp,
                                            if (selected) GkColors.Teal700 else GkColors.Slate200,
                                            RoundedCornerShape(8.dp)
                                        )
                                        .clickable { iconKey = opt }
                                        .padding(horizontal = 8.dp, vertical = 6.dp)
                                ) {
                                    AccountTypeIconGlyph(
                                        iconKey = opt,
                                        tint = if (selected) GkColors.Teal700 else GkColors.Slate500,
                                        size = 16.dp
                                    )
                                }
                            }
                        }
                        GkPrimaryButton(
                            text = if (saving) "যোগ হচ্ছে..." else "যোগ করুন",
                            enabled = !saving && name.isNotBlank(),
                            leadingIcon = Icons.Rounded.Add,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                val trimmed = name.trim().take(ValidationLimits.MAX_ACCOUNT_TYPE_NAME_LENGTH)
                                if (trimmed.isEmpty()) {
                                    error = "অ্যাকাউন্টের ধরনের নাম লিখুন।"
                                    return@GkPrimaryButton
                                }
                                if (typeList.activeTypes.any { it.name.trim().equals(trimmed, ignoreCase = true) }) {
                                    error = "এই নামে একটি অ্যাকাউন্টের ধরন ইতিমধ্যে রয়েছে।"
                                    return@GkPrimaryButton
                                }
                                scope.launch {
                                    saving = true
                                    error = null
                                    try {
                                        viewModel.addAccountType(trimmed, iconKey)
                                        name = ""
                                        iconKey = AccountTypeIconKey.WALLET
                                    } catch (err: Exception) {
                                        error = err.message ?: "নতুন ধরন যোগ করা যায়নি।"
                                    } finally {
                                        saving = false
                                    }
                                }
                            }
                        )
                    }

                    // Active Types List
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "সক্রিয় ধরনসমূহ (${Formatters.toBnDigits(typeList.activeTypes.size)}টি)",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate700
                        )
                        if (typeList.hasHiddenDefaults) {
                            Row(
                                modifier = Modifier
                                    .clickable(enabled = busyKey != "restore") {
                                        scope.launch {
                                            busyKey = "restore"
                                            error = null
                                            try {
                                                viewModel.restoreDefaultAccountTypes()
                                            } catch (err: Exception) {
                                                error = err.message ?: "পূর্বনির্ধারিত ধরন ফিরিয়ে আনা যায়নি।"
                                            } finally {
                                                busyKey = null
                                            }
                                        }
                                    }
                                    .padding(4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Outlined.Refresh, contentDescription = null, tint = GkColors.Teal700, modifier = Modifier.size(13.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = "পূর্বনির্ধারিত ধরন ফিরিয়ে আনুন",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = GkColors.Teal700
                                )
                            }
                        }
                    }

                    if (typeList.activeTypes.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(GkColors.Slate50)
                                .border(1.dp, GkColors.Slate200, RoundedCornerShape(12.dp))
                                .padding(18.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "কোনো সক্রিয় অ্যাকাউন্টের ধরন নেই। উপরের ফর্ম থেকে নতুন ধরন যোগ করুন।",
                                fontSize = 12.sp,
                                color = GkColors.Slate500,
                                textAlign = TextAlign.Center
                            )
                        }
                    } else {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .border(1.dp, GkColors.Slate200, RoundedCornerShape(12.dp))
                        ) {
                            typeList.activeTypes.forEachIndexed { idx, opt ->
                                val usedCount = accountCountByType[opt.key] ?: 0
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(GkColors.White)
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(32.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(GkColors.TealSoft70),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            AccountTypeIconGlyph(opt.iconKey, GkColors.Teal700, 16.dp)
                                        }
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Column {
                                            Text(
                                                text = opt.name,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = GkColors.Slate900,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = if (usedCount > 0) "${Formatters.toBnDigits(usedCount)}টি অ্যাকাউন্টে ব্যবহৃত" else "এখনো কোনো অ্যাকাউন্টে ব্যবহৃত হয়নি",
                                                fontSize = 11.sp,
                                                color = GkColors.Slate500
                                            )
                                        }
                                    }
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(6.dp))
                                            .clickable(enabled = busyKey != opt.key) {
                                                scope.launch {
                                                    busyKey = opt.key
                                                    error = null
                                                    try {
                                                        viewModel.deleteOrHideAccountType(
                                                            typeKey = opt.key,
                                                            name = opt.name,
                                                            iconKey = opt.iconKey,
                                                            isCustom = opt.isCustom,
                                                            savedItemId = opt.savedItemId
                                                        )
                                                    } catch (err: Exception) {
                                                        error = err.message ?: "অ্যাকাউন্টের ধরন মুছে ফেলা যায়নি।"
                                                    } finally {
                                                        busyKey = null
                                                    }
                                                }
                                            }
                                            .padding(horizontal = 8.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Outlined.Delete, contentDescription = "মুছুন", tint = GkColors.Slate500, modifier = Modifier.size(15.dp))
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("মুছুন", fontSize = 12.sp, color = GkColors.Slate600)
                                    }
                                }
                                if (idx < typeList.activeTypes.lastIndex) {
                                    HorizontalDivider(color = GkColors.Slate200)
                                }
                            }
                        }
                    }
                }

                HorizontalDivider(color = GkColors.Slate200)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(GkColors.Slate50)
                        .padding(horizontal = 20.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.End
                ) {
                    GkSoftButton(
                        text = "সম্পন্ন",
                        onClick = onDismiss,
                        backgroundColor = GkColors.White,
                        borderColor = GkColors.Slate300
                    )
                }
            }
        }
    }
}

@Composable
fun AddDepositDialog(
    viewModel: BudgetViewModel,
    accounts: List<Account>,
    currency: String,
    preselectedAccountId: String?,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var accountId by remember { mutableStateOf(preselectedAccountId ?: accounts.firstOrNull()?.id.orEmpty()) }
    var amountStr by remember { mutableStateOf("") }
    var source by remember { mutableStateOf("মাসিক বেতন / আয়") }
    var date by remember { mutableStateOf(Formatters.getTodayDateStr()) }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(preselectedAccountId, accounts) {
        accountId = preselectedAccountId ?: accounts.firstOrNull()?.id.orEmpty()
    }

    val selectedAccount = accounts.firstOrNull { it.id == accountId }
    val amountVal = Formatters.toEnDigits(amountStr).toDoubleOrNull()
    val validAmount = if (amountVal != null && amountVal.isFinite() && amountVal > 0.0) amountVal else 0.0

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            shape = RoundedCornerShape(16.dp),
            color = GkColors.White,
            border = androidx.compose.foundation.BorderStroke(1.dp, GkColors.Slate200)
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "অ্যাকাউন্টে টাকা জমা করুন",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Outlined.Close, contentDescription = "বন্ধ করুন", tint = GkColors.Slate500)
                    }
                }
                HorizontalDivider(color = GkColors.Slate200)

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    error?.let { GkAlertBanner(text = it, isError = true) }

                    Text(
                        text = "অ্যাকাউন্ট নির্বাচন করুন",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = GkColors.Slate700
                    )
                    GkSelectField(
                        selectedValue = accountId,
                        options = accounts.map {
                            SelectOption(it.id, "${it.name} (${Formatters.formatMoney(it.balance, currency)})")
                        },
                        onSelect = { accountId = it }
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "জমার পরিমাণ",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = GkColors.Slate700
                            )
                            GkTextField(
                                value = amountStr,
                                onValueChange = { amountStr = it },
                                placeholder = "যেমন: 25000",
                                isNumeric = true
                            )
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "তারিখ (YYYY-MM-DD)",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = GkColors.Slate700
                            )
                            GkTextField(
                                value = date,
                                onValueChange = { date = it },
                                placeholder = "2026-01-15",
                                maxLength = 10
                            )
                        }
                    }

                    Text(
                        text = "আয়ের উৎস / বিবরণ",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = GkColors.Slate700
                    )
                    GkTextField(
                        value = source,
                        onValueChange = { source = it },
                        placeholder = "যেমন: মাসিক বেতন, ব্যবসা, বোনাস",
                        maxLength = ValidationLimits.MAX_DEPOSIT_SOURCE_LENGTH
                    )

                    if (selectedAccount != null && validAmount > 0.0) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(GkColors.Emerald50)
                                .border(1.dp, GkColors.Emerald200, RoundedCornerShape(8.dp))
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "জমার পর নতুন অ্যাকাউন্ট ব্যালেন্স:",
                                fontSize = 11.5.sp,
                                color = GkColors.Emerald700
                            )
                            Text(
                                text = Formatters.formatMoney(selectedAccount.balance + validAmount, currency),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                fontFamily = FontFamily.Monospace,
                                color = GkColors.Emerald700
                            )
                        }
                    }

                    HorizontalDivider(color = GkColors.Slate200)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        GkSoftButton(text = "বাতিল", onClick = onDismiss)
                        Spacer(modifier = Modifier.width(10.dp))
                        GkPrimaryButton(
                            text = if (submitting) "জমা হচ্ছে..." else "টাকা জমা করুন",
                            enabled = !submitting,
                            onClick = {
                                error = null
                                val acc = selectedAccount
                                if (acc == null) {
                                    error = "একটি অ্যাকাউন্ট নির্বাচন করুন।"
                                    return@GkPrimaryButton
                                }
                                if (validAmount <= 0.0) {
                                    error = "সঠিক টাকার পরিমাণ লিখুন।"
                                    return@GkPrimaryButton
                                }
                                if (source.isBlank()) {
                                    error = "আয়ের উৎস লিখুন।"
                                    return@GkPrimaryButton
                                }
                                val cleanDate = date.trim()
                                if (!Regex("""^\d{4}-(0[1-9]|1[0-2])-\d{2}$""").matches(cleanDate)) {
                                    error = "তারিখ YYYY-MM-DD ফরম্যাটে লিখুন।"
                                    return@GkPrimaryButton
                                }
                                scope.launch {
                                    submitting = true
                                    try {
                                        viewModel.addDeposit(acc, validAmount, source.trim(), cleanDate)
                                        onDismiss()
                                    } catch (err: Exception) {
                                        error = err.message ?: "জমা যোগ করা যায়নি।"
                                    } finally {
                                        submitting = false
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
