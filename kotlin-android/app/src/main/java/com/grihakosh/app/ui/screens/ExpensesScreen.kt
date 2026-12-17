package com.grihakosh.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.grihakosh.app.data.model.Account
import com.grihakosh.app.data.model.BudgetItem
import com.grihakosh.app.data.model.CategoryMeta
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.util.BudgetHierarchy
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.ui.components.GkPrimaryButton
import com.grihakosh.app.ui.components.GkSelectField
import com.grihakosh.app.ui.components.GkSoftButton
import com.grihakosh.app.ui.components.GkTextField
import com.grihakosh.app.ui.components.SelectOption
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors
import kotlinx.coroutines.launch
import java.util.Locale

private data class ResolvedLabels(
    val cat: CategoryMeta,
    val subLabel: String?,
    val subSubLabel: String?
)

private data class ExpenseDateGroup(
    val date: String,
    val weekday: String,
    val items: List<Expense>,
    val totalAmount: Double
)

@Composable
fun ExpensesScreen(
    selectedMonthKey: String,
    expenses: List<Expense>,
    accounts: List<Account>,
    budgetItems: List<BudgetItem>,
    currency: String,
    searchQuery: String,
    searchAllMonths: Boolean,
    categoryFilter: String,
    accountFilter: String,
    onSearchQueryChange: (String) -> Unit,
    onSearchAllMonthsChange: (Boolean) -> Unit,
    onCategoryFilterChange: (String) -> Unit,
    onAccountFilterChange: (String) -> Unit,
    onAddExpense: () -> Unit,
    onEditExpense: (Expense) -> Unit,
    onDeleteExpense: suspend (Expense) -> Unit
) {
    val scope = rememberCoroutineScope()
    val expandedDates = remember(selectedMonthKey, categoryFilter) { mutableStateMapOf<String, Boolean>() }

    val monthExpenses = remember(expenses, selectedMonthKey) {
        expenses.filter { it.monthKey == selectedMonthKey }
    }
    val scopedBase = if (searchAllMonths) expenses else monthExpenses

    val budgetItemNameMap = remember(budgetItems) {
        val map = mutableMapOf<String, String>()
        for (item in budgetItems) {
            if (!item.hidden && item.name.isNotBlank()) {
                map["${item.monthKey}_${item.nodeId}"] = item.name.trim()
            }
        }
        map
    }

    fun resolveLabels(ex: Expense): ResolvedLabels {
        val catOverride = budgetItemNameMap["${ex.monthKey}_${ex.category}"] ?: ex.categoryName
        val cat = Formatters.getCategoryMeta(ex.category, catOverride)
        val sub = ex.subCategoryId?.let { budgetItemNameMap["${ex.monthKey}_$it"] } ?: ex.subCategoryName
        val subSub = ex.subSubCategoryId?.let { budgetItemNameMap["${ex.monthKey}_$it"] } ?: ex.subSubCategoryName
        return ResolvedLabels(cat, sub, subSub)
    }

    val filterCategories = remember(selectedMonthKey, budgetItems, budgetItemNameMap, scopedBase) {
        val activeTree = BudgetHierarchy.buildMergedBudgetTree(selectedMonthKey, null, budgetItems, scopedBase)
        val list = activeTree.map { SelectOption(it.key, it.label) }.toMutableList()
        val seen = list.map { it.value }.toMutableSet()
        for (ex in scopedBase) {
            if (seen.add(ex.category)) {
                val override = budgetItemNameMap["${ex.monthKey}_${ex.category}"] ?: ex.categoryName
                val meta = Formatters.getCategoryMeta(ex.category, override)
                list.add(SelectOption(meta.key, meta.label))
            }
        }
        list
    }

    val normalizedQuery = remember(searchQuery) {
        Formatters.toEnDigits(searchQuery.trim().lowercase(Locale.US))
    }

    fun matchesQuery(ex: Expense): Boolean {
        if (normalizedQuery.isEmpty()) return true
        val tokens = normalizedQuery.split(Regex("\\s+")).filter { it.isNotBlank() }
        if (tokens.isEmpty()) return true
        val labels = resolveLabels(ex)
        val haystack = Formatters.toEnDigits(
            listOf(
                ex.title,
                ex.location,
                ex.member,
                ex.accountName,
                labels.cat.label,
                labels.cat.shortLabel,
                ex.categoryName.orEmpty(),
                labels.subLabel.orEmpty(),
                labels.subSubLabel.orEmpty(),
                ex.date,
                ex.monthKey,
                Formatters.formatDateBn(ex.date),
                Formatters.formatMonthLabelBn(ex.monthKey),
                ex.amount.toString()
            ).joinToString(" ").lowercase(Locale.US)
        )
        return tokens.all { haystack.contains(it) }
    }

    val filteredExpenses = remember(scopedBase, categoryFilter, accountFilter, normalizedQuery, budgetItemNameMap) {
        scopedBase.filter { ex ->
            (categoryFilter == "all" || ex.category == categoryFilter) &&
                (accountFilter == "all" || ex.accountId == accountFilter) &&
                matchesQuery(ex)
        }
    }

    val dateGroups = remember(filteredExpenses) {
        val grouped = filteredExpenses.groupBy { it.date }
        grouped.entries
            .sortedByDescending { it.key }
            .map { (date, items) ->
                ExpenseDateGroup(
                    date = date,
                    weekday = Formatters.getWeekdayLabelBn(date),
                    items = items,
                    totalAmount = items.sumOf { it.amount }
                )
            }
    }

    val allDbMatchCount = remember(expenses, categoryFilter, accountFilter, normalizedQuery, budgetItemNameMap) {
        if (normalizedQuery.isEmpty() && categoryFilter == "all" && accountFilter == "all") {
            expenses.size
        } else {
            expenses.count { ex ->
                (categoryFilter == "all" || ex.category == categoryFilter) &&
                    (accountFilter == "all" || ex.accountId == accountFilter) &&
                    matchesQuery(ex)
            }
        }
    }

    val filteredTotal = remember(filteredExpenses) { filteredExpenses.sumOf { it.amount } }
    val isSearching = normalizedQuery.isNotEmpty()

    fun isExpanded(date: String): Boolean = expandedDates[date] ?: isSearching

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        // Search & Filter Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 14.dp) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(Icons.Outlined.Search, contentDescription = null, tint = GkColors.Slate400, modifier = Modifier.size(18.dp))
                GkTextField(
                    value = searchQuery,
                    onValueChange = onSearchQueryChange,
                    placeholder = "বিবরণ, খাত, স্থান, সদস্য, অ্যাকাউন্ট, তারিখ বা টাকা খুঁজুন...",
                    backgroundColor = GkColors.Slate50,
                    modifier = Modifier.weight(1f)
                )
                if (searchQuery.isNotEmpty()) {
                    IconButton(onClick = { onSearchQueryChange("") }, modifier = Modifier.size(30.dp)) {
                        Icon(Icons.Outlined.Close, contentDescription = "খোঁজা মুছুন", tint = GkColors.Slate400, modifier = Modifier.size(16.dp))
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            // Scope Toggle
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(GkColors.Slate100)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                ScopeTab(
                    label = "এই মাস",
                    icon = Icons.Outlined.CalendarToday,
                    selected = !searchAllMonths,
                    onClick = { onSearchAllMonthsChange(false) },
                    modifier = Modifier.weight(1f)
                )
                ScopeTab(
                    label = "সম্পূর্ণ ডাটাবেজ (${Formatters.toBnDigits(expenses.size)})",
                    icon = Icons.Outlined.Storage,
                    selected = searchAllMonths,
                    selectedTextColor = GkColors.Teal700,
                    onClick = { onSearchAllMonthsChange(true) },
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                GkSelectField(
                    selectedValue = categoryFilter,
                    options = listOf(SelectOption("all", "সকল খাত")) + filterCategories,
                    onSelect = onCategoryFilterChange,
                    compact = true,
                    modifier = Modifier.weight(1f)
                )
                GkSelectField(
                    selectedValue = accountFilter,
                    options = listOf(SelectOption("all", "সকল অ্যাকাউন্ট")) +
                        accounts.map { SelectOption(it.id, it.name) },
                    onSelect = onAccountFilterChange,
                    compact = true,
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(8.dp))
            GkPrimaryButton(
                text = "নতুন খরচ",
                leadingIcon = Icons.Rounded.Add,
                onClick = onAddExpense,
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(modifier = Modifier.height(10.dp))
            HorizontalDivider(color = GkColors.Slate100)
            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "প্রদর্শিত ফলাফল: ${Formatters.toBnDigits(dateGroups.size)} দিন · ${Formatters.toBnDigits(filteredExpenses.size)}টি লেনদেন",
                    fontSize = 11.5.sp,
                    color = GkColors.Slate500,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    text = "মোট: ${Formatters.formatMoney(filteredTotal, currency)}",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFamily = FontFamily.Monospace,
                    color = GkColors.Slate900
                )
            }

            if (!searchAllMonths && normalizedQuery.isNotEmpty() && allDbMatchCount > filteredExpenses.size) {
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "সম্পূর্ণ ডাটাবেজে মোট ${Formatters.toBnDigits(allDbMatchCount)}টি পাওয়া গেছে — সব দেখুন",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = GkColors.Teal700,
                    modifier = Modifier.clickable { onSearchAllMonthsChange(true) }
                )
            }
        }

        // Expandable Date Groups Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 0.dp) {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp)) {
                Text(
                    text = if (searchAllMonths) {
                        "সম্পূর্ণ খরচের ডাটাবেজ (তারিখ অনুযায়ী)"
                    } else {
                        "${Formatters.formatMonthLabelBn(selectedMonthKey)} — তারিখ অনুযায়ী দৈনিক খরচ"
                    },
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = GkColors.Slate900
                )
                Text(
                    text = "যেকোনো তারিখের উপর ক্লিক করলে ওই দিনের সকল ব্যয় দেখতে পাবেন",
                    fontSize = 12.sp,
                    color = GkColors.Slate500
                )
                if (dateGroups.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GkSoftButton(
                            text = "সব খুলুন",
                            onClick = { dateGroups.forEach { expandedDates[it.date] = true } }
                        )
                        GkSoftButton(
                            text = "সব গুটিয়ে রাখুন",
                            onClick = { dateGroups.forEach { expandedDates[it.date] = false } }
                        )
                    }
                }
            }

            HorizontalDivider(color = GkColors.Slate200)

            if (dateGroups.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = when {
                            scopedBase.isEmpty() && searchAllMonths -> "খরচের ডাটাবেজে এখনো কোনো খরচ যুক্ত হয়নি।"
                            scopedBase.isEmpty() -> "${Formatters.formatMonthLabelBn(selectedMonthKey)} মাসে এখনো কোনো খরচ যুক্ত হয়নি।"
                            else -> "আপনার খোঁজা বা ফিল্টার অনুযায়ী কোনো খরচ পাওয়া যায়নি।"
                        },
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        color = GkColors.Slate700,
                        textAlign = TextAlign.Center
                    )
                    if (!searchAllMonths && expenses.size > monthExpenses.size) {
                        GkSoftButton(
                            text = "সম্পূর্ণ ডাটাবেজে (${Formatters.toBnDigits(allDbMatchCount)}টি) খুঁজুন",
                            backgroundColor = GkColors.TealSoft70,
                            contentColor = GkColors.Teal700,
                            leadingIcon = Icons.Outlined.Storage,
                            onClick = { onSearchAllMonthsChange(true) }
                        )
                    }
                    GkPrimaryButton(
                        text = "দৈনিক খরচ যোগ করুন",
                        leadingIcon = Icons.Rounded.Add,
                        onClick = onAddExpense
                    )
                }
            } else {
                dateGroups.forEachIndexed { gIdx, group ->
                    val expanded = isExpanded(group.date)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(if (expanded) GkColors.Slate50 else GkColors.White)
                            .clickable { expandedDates[group.date] = !expanded }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(GkColors.Slate100),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = if (expanded) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowRight,
                                    contentDescription = null,
                                    tint = GkColors.Slate600,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(10.dp))
                            Column {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = Formatters.formatDateBn(group.date),
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = GkColors.Slate900
                                    )
                                    if (group.weekday.isNotEmpty()) {
                                        Spacer(modifier = Modifier.width(5.dp))
                                        Text(
                                            text = "(${group.weekday})",
                                            fontSize = 12.sp,
                                            color = GkColors.Slate500
                                        )
                                    }
                                }
                                Text(
                                    text = "${Formatters.toBnDigits(group.items.size)}টি ব্যয় · বিস্তারিত দেখতে ক্লিক করুন",
                                    fontSize = 11.5.sp,
                                    color = GkColors.Slate500
                                )
                            }
                        }

                        Column(horizontalAlignment = Alignment.End) {
                            Text(
                                text = "-${Formatters.formatMoney(group.totalAmount, currency)}",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                color = GkColors.Red700
                            )
                            Text(text = "দৈনিক মোট", fontSize = 10.5.sp, color = GkColors.Slate400)
                        }
                    }

                    if (expanded) {
                        HorizontalDivider(color = GkColors.Slate100)
                        group.items.forEachIndexed { itemIdx, ex ->
                            val labels = resolveLabels(ex)
                            val displayTitle = ex.title.trim()
                                .ifEmpty { labels.subSubLabel ?: labels.subLabel ?: labels.cat.label }
                            val hierarchyText = listOfNotNull(
                                labels.cat.label,
                                labels.subLabel?.takeIf { it.isNotBlank() },
                                labels.subSubLabel?.takeIf { it.isNotBlank() }
                            ).joinToString(" › ")

                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(GkColors.Slate50.copy(alpha = 0.55f))
                                    .padding(start = 26.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.Top
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Box(
                                                modifier = Modifier
                                                    .size(8.dp)
                                                    .clip(RoundedCornerShape(2.dp))
                                                    .background(labels.cat.color)
                                            )
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text(
                                                text = displayTitle,
                                                fontSize = 14.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = GkColors.Slate900,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                        Text(
                                            text = hierarchyText,
                                            fontSize = 12.sp,
                                            color = GkColors.Slate500,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = "-${Formatters.formatMoney(ex.amount, currency)}",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        fontFamily = FontFamily.Monospace,
                                        color = GkColors.Red700
                                    )
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    val metaParts = buildList {
                                        add(ex.accountName)
                                        add(ex.member)
                                        if (ex.location.isNotBlank()) add(ex.location)
                                    }.joinToString(" · ")
                                    Text(
                                        text = metaParts,
                                        fontSize = 12.sp,
                                        color = GkColors.Slate500,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f)
                                    )
                                    Row {
                                        IconButton(
                                            onClick = { onEditExpense(ex) },
                                            modifier = Modifier.size(32.dp)
                                        ) {
                                            Icon(
                                                Icons.Outlined.Edit,
                                                contentDescription = "$displayTitle সম্পাদনা",
                                                tint = GkColors.Slate500,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        }
                                        IconButton(
                                            onClick = { scope.launch { onDeleteExpense(ex) } },
                                            modifier = Modifier.size(32.dp)
                                        ) {
                                            Icon(
                                                Icons.Outlined.Delete,
                                                contentDescription = "$displayTitle মুছুন",
                                                tint = GkColors.Slate500,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        }
                                    }
                                }
                            }
                            if (itemIdx < group.items.lastIndex) {
                                HorizontalDivider(color = GkColors.Slate100)
                            }
                        }
                    }

                    if (gIdx < dateGroups.lastIndex) {
                        HorizontalDivider(color = GkColors.Slate200)
                    }
                }
            }
        }
    }
}

@Composable
private fun ScopeTab(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    selected: Boolean,
    selectedTextColor: androidx.compose.ui.graphics.Color = GkColors.Slate900,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .background(if (selected) GkColors.White else GkColors.Slate100)
            .clickable { onClick() }
            .padding(horizontal = 8.dp, vertical = 7.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) selectedTextColor else GkColors.Slate600,
            modifier = Modifier.size(14.dp)
        )
        Spacer(modifier = Modifier.width(5.dp))
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = if (selected) selectedTextColor else GkColors.Slate600,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
