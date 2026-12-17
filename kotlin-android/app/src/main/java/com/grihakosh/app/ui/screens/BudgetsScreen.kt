package com.grihakosh.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.grihakosh.app.data.model.BudgetItem
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.model.MonthlyBudget
import com.grihakosh.app.data.model.ValidationLimits
import com.grihakosh.app.data.util.BudgetHierarchy
import com.grihakosh.app.data.util.CategoryTreeNode
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.data.util.SubCategoryNode
import com.grihakosh.app.data.util.SubSubCategoryNode
import com.grihakosh.app.ui.components.GkAlertBanner
import com.grihakosh.app.ui.components.GkPrimaryButton
import com.grihakosh.app.ui.components.GkProgressBar
import com.grihakosh.app.ui.components.GkSoftButton
import com.grihakosh.app.ui.components.GkTextField
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors
import com.grihakosh.app.ui.viewmodel.BudgetViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.min
import kotlin.math.roundToInt

private data class AddingTarget(
    val level: Int,
    val categoryKey: String,
    val parentId: String
)

private data class RenamingTarget(
    val level: Int,
    val categoryKey: String,
    val nodeId: String,
    val parentId: String,
    val currentName: String,
    val defaultName: String?,
    val limit: Double,
    val existingItemId: String?
)

@Composable
fun BudgetsScreen(
    viewModel: BudgetViewModel,
    selectedMonthKey: String,
    onSelectMonth: (String) -> Unit,
    budgets: List<MonthlyBudget>,
    budgetItems: List<BudgetItem>,
    expenses: List<Expense>,
    currency: String
) {
    val scope = rememberCoroutineScope()
    val defaultKeys = remember { Formatters.CATEGORIES.map { it.key }.toSet() }

    val existingBudget = remember(budgets, selectedMonthKey) {
        budgets.firstOrNull { it.monthKey == selectedMonthKey }
    }

    var limits by remember { mutableStateOf(Formatters.DEFAULT_CATEGORY_LIMITS) }
    val budgetNotes = existingBudget?.notes ?: ""
    var saving by remember { mutableStateOf(false) }
    var savedToast by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val expandedCats = remember { mutableStateMapOf<String, Boolean>() }
    val expandedSubs = remember { mutableStateMapOf<String, Boolean>() }

    var addingTarget by remember { mutableStateOf<AddingTarget?>(null) }
    var newNodeName by remember { mutableStateOf("") }
    var newNodeLimit by remember { mutableStateOf("") }

    var renamingTarget by remember { mutableStateOf<RenamingTarget?>(null) }
    var renameValue by remember { mutableStateOf("") }
    var nodeSaving by remember { mutableStateOf<String?>(null) }

    val liveSubLimits = remember { mutableStateMapOf<String, Double>() }
    val liveSubSubLimits = remember { mutableStateMapOf<String, Double>() }
    val liveSubFromChildren = remember { mutableStateMapOf<String, Double>() }
    val liveCustomCatLimits = remember { mutableStateMapOf<String, Double>() }
    var prevMonthKeyTracked by remember { mutableStateOf(selectedMonthKey) }

    fun clearLiveDrafts() {
        liveSubLimits.clear()
        liveSubSubLimits.clear()
        liveSubFromChildren.clear()
        liveCustomCatLimits.clear()
    }

    LaunchedEffect(existingBudget, selectedMonthKey) {
        error = null
        savedToast = false
        if (prevMonthKeyTracked != selectedMonthKey) {
            prevMonthKeyTracked = selectedMonthKey
            clearLiveDrafts()
        }
        val treeForInit = BudgetHierarchy.buildMergedBudgetTree(
            selectedMonthKey,
            existingBudget,
            budgetItems,
            expenses
        )
        var nextLimits = existingBudget?.categoryLimits ?: Formatters.EMPTY_CATEGORY_LIMITS
        for (node in treeForInit) {
            if (!node.isCustom && defaultKeys.contains(node.key)) {
                if ((existingBudget == null || nextLimits.get(node.key) == 0.0) && node.limit > 0.0) {
                    nextLimits = nextLimits.withUpdated(node.key, node.limit)
                }
            }
        }
        limits = nextLimits
    }

    val monthExpenses = remember(expenses, selectedMonthKey) {
        expenses.filter { it.monthKey == selectedMonthKey }
    }
    val budgetTree = remember(selectedMonthKey, existingBudget, budgetItems, expenses) {
        BudgetHierarchy.buildMergedBudgetTree(selectedMonthKey, existingBudget, budgetItems, expenses)
    }

    val totalBudgetSum = remember(budgetTree, limits, liveCustomCatLimits.toMap()) {
        budgetTree.sumOf { cat ->
            if (cat.isCustom) (liveCustomCatLimits[cat.key] ?: cat.limit) else limits.get(cat.key)
        }
    }
    val totalSpent = remember(monthExpenses) { monthExpenses.sumOf { it.amount } }

    suspend fun syncParentCategoryLimit(targetCat: CategoryTreeNode, newCatLimit: Double) {
        if (!targetCat.isCustom && defaultKeys.contains(targetCat.key)) {
            val nextLimits = limits.withUpdated(targetCat.key, newCatLimit)
            limits = nextLimits
            if (existingBudget != null) {
                val updatedTotal = budgetTree.sumOf { cat ->
                    when {
                        cat.key == targetCat.key -> newCatLimit
                        cat.isCustom -> liveCustomCatLimits[cat.key] ?: cat.limit
                        else -> nextLimits.get(cat.key)
                    }
                }
                viewModel.saveMonthlyBudget(selectedMonthKey, updatedTotal, nextLimits, budgetNotes, true)
            }
        } else {
            liveCustomCatLimits.remove(targetCat.key)
            viewModel.saveBudgetItem(
                monthKey = selectedMonthKey,
                categoryKey = targetCat.key,
                nodeId = targetCat.key,
                parentId = "root",
                level = 1,
                name = targetCat.label,
                limit = newCatLimit,
                existingItemId = targetCat.savedItemId
            )
            if (existingBudget != null) {
                val updatedTotal = budgetTree.sumOf { cat ->
                    when {
                        cat.key == targetCat.key -> newCatLimit
                        cat.isCustom -> liveCustomCatLimits[cat.key] ?: cat.limit
                        else -> limits.get(cat.key)
                    }
                }
                viewModel.saveMonthlyBudget(selectedMonthKey, updatedTotal, limits, budgetNotes, true)
            }
        }
    }

    fun handleLiveNodeLimitChange(
        cat: CategoryTreeNode,
        level: Int,
        nodeId: String,
        parentId: String,
        cleanVal: Double
    ) {
        if (level == 2) {
            liveSubLimits[nodeId] = cleanVal
            val newCatLimit = cat.subCategories.sumOf { sub -> liveSubLimits[sub.id] ?: sub.limit }
            if (!cat.isCustom && defaultKeys.contains(cat.key)) {
                limits = limits.withUpdated(cat.key, newCatLimit)
            } else {
                liveCustomCatLimits[cat.key] = newCatLimit
            }
            return
        }

        val parentSub = cat.subCategories.firstOrNull { it.id == parentId } ?: return
        liveSubSubLimits[nodeId] = cleanVal
        val newSubLimit = parentSub.children.sumOf { ssc -> liveSubSubLimits[ssc.id] ?: ssc.limit }
        liveSubLimits[parentSub.id] = newSubLimit
        liveSubFromChildren[parentSub.id] = newSubLimit

        val newCatLimit = cat.subCategories.sumOf { sub -> liveSubLimits[sub.id] ?: sub.limit }
        if (!cat.isCustom && defaultKeys.contains(cat.key)) {
            limits = limits.withUpdated(cat.key, newCatLimit)
        } else {
            liveCustomCatLimits[cat.key] = newCatLimit
        }
    }

    fun saveNodeLimit(
        categoryKey: String,
        nodeId: String,
        parentId: String,
        level: Int,
        name: String,
        limit: Double,
        existingItemId: String?
    ) {
        scope.launch {
            nodeSaving = nodeId
            error = null
            try {
                val targetCat = budgetTree.firstOrNull { it.key == categoryKey }

                if (level == 2 && targetCat != null) {
                    liveSubLimits[nodeId] = limit
                    val newCatLimit = targetCat.subCategories.sumOf { sub ->
                        if (sub.id == nodeId) limit else (liveSubLimits[sub.id] ?: sub.limit)
                    }
                    if (!targetCat.isCustom && defaultKeys.contains(targetCat.key)) {
                        limits = limits.withUpdated(targetCat.key, newCatLimit)
                    }
                    viewModel.saveBudgetItem(
                        monthKey = selectedMonthKey,
                        categoryKey = categoryKey,
                        nodeId = nodeId,
                        parentId = parentId,
                        level = level,
                        name = name,
                        limit = limit,
                        existingItemId = existingItemId
                    )
                    syncParentCategoryLimit(targetCat, newCatLimit)
                    return@launch
                }

                if (level == 3 && targetCat != null) {
                    val parentSub = targetCat.subCategories.firstOrNull { it.id == parentId }
                    if (parentSub != null) {
                        liveSubSubLimits[nodeId] = limit
                        val newSubLimit = parentSub.children.sumOf { ssc ->
                            if (ssc.id == nodeId) limit else (liveSubSubLimits[ssc.id] ?: ssc.limit)
                        }
                        liveSubLimits[parentSub.id] = newSubLimit
                        val newCatLimit = targetCat.subCategories.sumOf { sub ->
                            if (sub.id == parentSub.id) newSubLimit else (liveSubLimits[sub.id] ?: sub.limit)
                        }
                        if (!targetCat.isCustom && defaultKeys.contains(targetCat.key)) {
                            limits = limits.withUpdated(targetCat.key, newCatLimit)
                        }
                        viewModel.saveBudgetItem(
                            monthKey = selectedMonthKey,
                            categoryKey = categoryKey,
                            nodeId = nodeId,
                            parentId = parentId,
                            level = level,
                            name = name,
                            limit = limit,
                            existingItemId = existingItemId
                        )
                        liveSubFromChildren.remove(parentSub.id)
                        viewModel.saveBudgetItem(
                            monthKey = selectedMonthKey,
                            categoryKey = targetCat.key,
                            nodeId = parentSub.id,
                            parentId = targetCat.key,
                            level = 2,
                            name = parentSub.name,
                            limit = newSubLimit,
                            existingItemId = parentSub.savedItemId
                        )
                        syncParentCategoryLimit(targetCat, newCatLimit)
                        return@launch
                    }
                }

                viewModel.saveBudgetItem(
                    monthKey = selectedMonthKey,
                    categoryKey = categoryKey,
                    nodeId = nodeId,
                    parentId = parentId,
                    level = level,
                    name = name,
                    limit = limit,
                    existingItemId = existingItemId
                )
                if (level == 1 && existingBudget != null) {
                    val updatedTotal = budgetTree.sumOf { cat ->
                        if (cat.key == nodeId) limit
                        else if (cat.isCustom) cat.limit
                        else limits.get(cat.key)
                    }
                    viewModel.saveMonthlyBudget(selectedMonthKey, updatedTotal, limits, budgetNotes, true)
                }
            } catch (err: Exception) {
                error = err.message ?: "বাজেট সেভ করা যায়নি।"
            } finally {
                nodeSaving = null
            }
        }
    }

    fun deleteCategory(cat: CategoryTreeNode) {
        scope.launch {
            nodeSaving = cat.key
            error = null
            try {
                val childIds = budgetItems
                    .filter { it.monthKey == selectedMonthKey && it.categoryKey == cat.key && it.id != cat.savedItemId }
                    .map { it.id }
                viewModel.deleteOrHideBudgetNode(
                    monthKey = selectedMonthKey,
                    categoryKey = cat.key,
                    nodeId = cat.key,
                    parentId = "root",
                    level = 1,
                    name = cat.label,
                    isCustom = cat.isCustom,
                    savedItemId = cat.savedItemId,
                    childSavedItemIds = childIds
                )
                var nextLimits = limits
                if (!cat.isCustom && defaultKeys.contains(cat.key)) {
                    nextLimits = nextLimits.withUpdated(cat.key, 0.0)
                    limits = nextLimits
                }
                if (existingBudget != null) {
                    val nextTotal = budgetTree.filter { it.key != cat.key }.sumOf { c ->
                        if (c.isCustom) c.limit else nextLimits.get(c.key)
                    }
                    viewModel.saveMonthlyBudget(selectedMonthKey, nextTotal, nextLimits, budgetNotes, true)
                }
            } catch (err: Exception) {
                error = err.message ?: "ক্যাটাগরিটি মুছে ফেলা যায়নি।"
            } finally {
                nodeSaving = null
            }
        }
    }

    fun deleteSubCategory(cat: CategoryTreeNode, sub: SubCategoryNode) {
        scope.launch {
            nodeSaving = sub.id
            error = null
            try {
                val removedLimit = liveSubLimits[sub.id] ?: sub.limit
                liveSubLimits.remove(sub.id)
                val childIds = budgetItems
                    .filter {
                        it.monthKey == selectedMonthKey &&
                            it.categoryKey == cat.key &&
                            it.parentId == sub.id &&
                            it.level == 3
                    }
                    .map { it.id }
                viewModel.deleteOrHideBudgetNode(
                    monthKey = selectedMonthKey,
                    categoryKey = cat.key,
                    nodeId = sub.id,
                    parentId = cat.key,
                    level = 2,
                    name = sub.name,
                    isCustom = sub.isCustom,
                    savedItemId = sub.savedItemId,
                    childSavedItemIds = childIds
                )
                val remainingSubs = cat.subCategories.filter { it.id != sub.id }
                val remainingSum = remainingSubs.sumOf { s -> liveSubLimits[s.id] ?: s.limit }
                val hasAnySavedSubs = remainingSubs.any { it.savedItemId != null }
                if (removedLimit > 0.0 || remainingSum > 0.0 || hasAnySavedSubs) {
                    syncParentCategoryLimit(cat, remainingSum)
                }
            } catch (err: Exception) {
                error = err.message ?: "সাব-ক্যাটাগরিটি মুছে ফেলা যায়নি।"
            } finally {
                nodeSaving = null
            }
        }
    }

    fun deleteSubSubCategory(cat: CategoryTreeNode, sub: SubCategoryNode, ssc: SubSubCategoryNode) {
        scope.launch {
            nodeSaving = ssc.id
            error = null
            try {
                val removedLimit = liveSubSubLimits[ssc.id] ?: ssc.limit
                liveSubSubLimits.remove(ssc.id)
                viewModel.deleteOrHideBudgetNode(
                    monthKey = selectedMonthKey,
                    categoryKey = cat.key,
                    nodeId = ssc.id,
                    parentId = sub.id,
                    level = 3,
                    name = ssc.name,
                    isCustom = ssc.isCustom,
                    savedItemId = ssc.savedItemId,
                    childSavedItemIds = emptyList()
                )
                val remainingChildrenSum = sub.children
                    .filter { it.id != ssc.id }
                    .sumOf { c -> liveSubSubLimits[c.id] ?: c.limit }
                if (removedLimit > 0.0 || remainingChildrenSum > 0.0) {
                    liveSubLimits[sub.id] = remainingChildrenSum
                    liveSubFromChildren.remove(sub.id)
                    viewModel.saveBudgetItem(
                        monthKey = selectedMonthKey,
                        categoryKey = cat.key,
                        nodeId = sub.id,
                        parentId = cat.key,
                        level = 2,
                        name = sub.name,
                        limit = remainingChildrenSum,
                        existingItemId = sub.savedItemId
                    )
                    val newCatLimit = cat.subCategories.sumOf { s ->
                        if (s.id == sub.id) remainingChildrenSum else (liveSubLimits[s.id] ?: s.limit)
                    }
                    syncParentCategoryLimit(cat, newCatLimit)
                }
            } catch (err: Exception) {
                error = err.message ?: "উপ-সাব-ক্যাটাগরিটি মুছে ফেলা যায়নি।"
            } finally {
                nodeSaving = null
            }
        }
    }

    fun openRename(
        level: Int,
        categoryKey: String,
        nodeId: String,
        parentId: String,
        currentName: String,
        limit: Double,
        existingItemId: String?
    ) {
        val defName = BudgetHierarchy.getDefaultNodeName(level, categoryKey, nodeId, parentId)
        renamingTarget = RenamingTarget(
            level = level,
            categoryKey = categoryKey,
            nodeId = nodeId,
            parentId = parentId,
            currentName = currentName,
            defaultName = defName,
            limit = limit,
            existingItemId = existingItemId
        )
        renameValue = currentName
    }

    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        // 3-Level Budget Hierarchy Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 0.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "বাজেট-${Formatters.formatMonthLabelBn(selectedMonthKey)}",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = GkColors.Slate900
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    GkSoftButton(
                        text = "+ নতুন মূল ক্যাটাগরি",
                        backgroundColor = GkColors.TealSoft70,
                        contentColor = GkColors.Teal700,
                        onClick = {
                            addingTarget = AddingTarget(1, "", "root")
                            newNodeName = ""
                            newNodeLimit = ""
                        }
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(text = "মোট:", fontSize = 11.5.sp, color = GkColors.Slate500)
                    Text(
                        text = Formatters.formatMoney(totalBudgetSum, currency),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        color = GkColors.Slate900
                    )
                }
            }

            error?.let {
                Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                    GkAlertBanner(text = it, isError = true)
                }
            }

            HorizontalDivider(color = GkColors.Slate200)

            if (budgetTree.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "এই মাসে কোনো সক্রিয় ক্যাটাগরি নেই।",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        color = GkColors.Slate700
                    )
                    GkPrimaryButton(
                        text = "নতুন মূল ক্যাটাগরি যোগ করুন",
                        leadingIcon = Icons.Rounded.Add,
                        onClick = {
                            addingTarget = AddingTarget(1, "", "root")
                            newNodeName = ""
                            newNodeLimit = ""
                        }
                    )
                }
            } else {
                budgetTree.forEachIndexed { catIdx, cat ->
                    val customDisplayLimit = liveCustomCatLimits[cat.key] ?: cat.limit
                    val limitVal = if (cat.isCustom) customDisplayLimit else limits.get(cat.key)
                    val spentVal = cat.spent
                    val pct = when {
                        limitVal > 0.0 -> min(100, ((spentVal / limitVal) * 100.0).roundToInt())
                        spentVal > 0.0 -> 100
                        else -> 0
                    }
                    val isOver = if (limitVal > 0.0) spentVal > limitVal else spentVal > 0.0
                    val isWarn = !isOver && limitVal > 0.0 && spentVal >= limitVal * 0.8
                    val catOpen = expandedCats[cat.key] == true

                    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f)
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .weight(1f, fill = false)
                                        .clip(RoundedCornerShape(6.dp))
                                        .clickable { expandedCats[cat.key] = !catOpen }
                                        .padding(vertical = 4.dp, horizontal = 4.dp)
                                ) {
                                    Icon(
                                        imageVector = if (catOpen) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowRight,
                                        contentDescription = null,
                                        tint = GkColors.Slate500,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(modifier = Modifier.width(6.dp))
                                    Box(
                                        modifier = Modifier
                                            .size(10.dp)
                                            .clip(RoundedCornerShape(3.dp))
                                            .background(cat.color)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = cat.label,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = GkColors.Slate900,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        openRename(1, cat.key, cat.key, "root", cat.label, limitVal, cat.savedItemId)
                                    },
                                    enabled = nodeSaving != cat.key,
                                    modifier = Modifier.size(28.dp)
                                ) {
                                    Icon(
                                        Icons.Outlined.Edit,
                                        contentDescription = "রিনেম",
                                        tint = GkColors.Slate400,
                                        modifier = Modifier.size(14.dp)
                                    )
                                }
                            }

                            IconButton(
                                onClick = { deleteCategory(cat) },
                                enabled = nodeSaving != cat.key,
                                modifier = Modifier.size(30.dp)
                            ) {
                                Icon(
                                    Icons.Outlined.Delete,
                                    contentDescription = "মুছুন",
                                    tint = GkColors.Slate400,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 28.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = "খরচ: ${Formatters.formatMoney(spentVal, currency)} · ${Formatters.toBnDigits(pct)}%",
                                fontSize = 11.5.sp,
                                fontWeight = if (isOver || isWarn) FontWeight.Medium else FontWeight.Normal,
                                color = when {
                                    isOver -> GkColors.Red700
                                    isWarn -> GkColors.Amber700
                                    else -> GkColors.Emerald700
                                },
                                modifier = Modifier.weight(1f)
                            )

                            if (cat.isCustom) {
                                BlurSaveLimitField(
                                    initialLimit = customDisplayLimit,
                                    placeholder = "০",
                                    modifier = Modifier.width(108.dp),
                                    onCommit = { valNum ->
                                        if (valNum != cat.limit) {
                                            saveNodeLimit(cat.key, cat.key, "root", 1, cat.label, valNum, cat.savedItemId)
                                        }
                                    }
                                )
                            } else {
                                GkTextField(
                                    value = if (limitVal == 0.0) "" else formatEditableAmount(limitVal),
                                    onValueChange = { raw ->
                                        val parsed = Formatters.toEnDigits(raw).toDoubleOrNull()
                                        limits = limits.withUpdated(
                                            cat.key,
                                            if (parsed != null && parsed >= 0.0) parsed else 0.0
                                        )
                                    },
                                    placeholder = "০",
                                    isNumeric = true,
                                    textAlign = TextAlign.End,
                                    padding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                                    modifier = Modifier.width(108.dp)
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        GkProgressBar(
                            fraction = pct / 100f,
                            fillColor = when {
                                isOver -> GkColors.Red600
                                isWarn -> GkColors.Amber700
                                else -> cat.color
                            },
                            modifier = Modifier.padding(start = 28.dp)
                        )
                    }

                    // Level 2 Sub-Categories
                    if (catOpen) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(GkColors.Slate50)
                        ) {
                            HorizontalDivider(color = GkColors.Slate100)
                            cat.subCategories.forEach { sub ->
                                val subOpen = expandedSubs[sub.id] == true
                                Column(modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(4.dp))
                                                    .clickable { expandedSubs[sub.id] = !subOpen }
                                                    .padding(4.dp)
                                            ) {
                                                Icon(
                                                    imageVector = if (subOpen) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowRight,
                                                    contentDescription = null,
                                                    tint = GkColors.Slate500,
                                                    modifier = Modifier.size(16.dp)
                                                )
                                            }
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Column(modifier = Modifier.weight(1f)) {
                                                Row(verticalAlignment = Alignment.CenterVertically) {
                                                    Text(
                                                        text = sub.name,
                                                        fontSize = 13.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        color = GkColors.Slate800,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                        modifier = Modifier.weight(1f, fill = false)
                                                    )
                                                    IconButton(
                                                        onClick = {
                                                            openRename(2, cat.key, sub.id, cat.key, sub.name, sub.limit, sub.savedItemId)
                                                        },
                                                        enabled = nodeSaving != sub.id,
                                                        modifier = Modifier.size(24.dp)
                                                    ) {
                                                        Icon(
                                                            Icons.Outlined.Edit,
                                                            contentDescription = "রিনেম",
                                                            tint = GkColors.Slate400,
                                                            modifier = Modifier.size(13.dp)
                                                        )
                                                    }
                                                }
                                                Text(
                                                    text = "খরচ: ${Formatters.formatMoney(sub.spent, currency)}",
                                                    fontSize = 11.sp,
                                                    color = GkColors.Slate500
                                                )
                                            }
                                        }

                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            BlurSaveLimitField(
                                                initialLimit = liveSubFromChildren[sub.id] ?: sub.limit,
                                                placeholder = "বাজেট",
                                                modifier = Modifier.width(78.dp),
                                                onValueLiveChange = { liveVal ->
                                                    handleLiveNodeLimitChange(cat, 2, sub.id, cat.key, liveVal)
                                                },
                                                onCommit = { valNum ->
                                                    if (valNum != sub.limit) {
                                                        saveNodeLimit(cat.key, sub.id, cat.key, 2, sub.name, valNum, sub.savedItemId)
                                                    }
                                                }
                                            )
                                            GkSoftButton(
                                                text = "+ উপ-খাত",
                                                backgroundColor = GkColors.White,
                                                contentColor = GkColors.Teal700,
                                                borderColor = GkColors.Slate200,
                                                onClick = {
                                                    addingTarget = AddingTarget(3, cat.key, sub.id)
                                                    newNodeName = ""
                                                    newNodeLimit = ""
                                                }
                                            )
                                            IconButton(
                                                onClick = { deleteSubCategory(cat, sub) },
                                                enabled = nodeSaving != sub.id,
                                                modifier = Modifier.size(28.dp)
                                            ) {
                                                Icon(
                                                    Icons.Outlined.Delete,
                                                    contentDescription = "মুছুন",
                                                    tint = GkColors.Slate400,
                                                    modifier = Modifier.size(15.dp)
                                                )
                                            }
                                        }
                                    }

                                    // Level 3 Sub-Sub-Categories
                                    if (subOpen && sub.children.isNotEmpty()) {
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .background(GkColors.White)
                                        ) {
                                            HorizontalDivider(color = GkColors.Slate100)
                                            sub.children.forEachIndexed { sscIdx, ssc ->
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .padding(start = 28.dp, end = 12.dp, top = 7.dp, bottom = 7.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.SpaceBetween
                                                ) {
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                                            Text("└ ", fontSize = 12.sp, color = GkColors.Slate300)
                                                            Text(
                                                                text = ssc.name,
                                                                fontSize = 12.sp,
                                                                fontWeight = FontWeight.Medium,
                                                                color = GkColors.Slate700,
                                                                maxLines = 1,
                                                                overflow = TextOverflow.Ellipsis,
                                                                modifier = Modifier.weight(1f, fill = false)
                                                            )
                                                            IconButton(
                                                                onClick = {
                                                                    openRename(3, cat.key, ssc.id, sub.id, ssc.name, ssc.limit, ssc.savedItemId)
                                                                },
                                                                enabled = nodeSaving != ssc.id,
                                                                modifier = Modifier.size(22.dp)
                                                            ) {
                                                                Icon(
                                                                    Icons.Outlined.Edit,
                                                                    contentDescription = "রিনেম",
                                                                    tint = GkColors.Slate400,
                                                                    modifier = Modifier.size(12.dp)
                                                                )
                                                            }
                                                        }
                                                        Text(
                                                            text = "খরচ: ${Formatters.formatMoney(ssc.spent, currency)}",
                                                            fontSize = 10.5.sp,
                                                            color = GkColors.Slate400,
                                                            modifier = Modifier.padding(start = 12.dp)
                                                        )
                                                    }

                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                                    ) {
                                                        BlurSaveLimitField(
                                                            initialLimit = ssc.limit,
                                                            placeholder = "বাজেট",
                                                            modifier = Modifier.width(76.dp),
                                                            backgroundColor = GkColors.Slate50,
                                                            onValueLiveChange = { liveVal ->
                                                                handleLiveNodeLimitChange(cat, 3, ssc.id, sub.id, liveVal)
                                                            },
                                                            onCommit = { valNum ->
                                                                if (valNum != ssc.limit) {
                                                                    saveNodeLimit(cat.key, ssc.id, sub.id, 3, ssc.name, valNum, ssc.savedItemId)
                                                                }
                                                            }
                                                        )
                                                        IconButton(
                                                            onClick = { deleteSubSubCategory(cat, sub, ssc) },
                                                            enabled = nodeSaving != ssc.id,
                                                            modifier = Modifier.size(26.dp)
                                                        ) {
                                                            Icon(
                                                                Icons.Outlined.Delete,
                                                                contentDescription = "মুছুন",
                                                                tint = GkColors.Slate400,
                                                                modifier = Modifier.size(14.dp)
                                                            )
                                                        }
                                                    }
                                                }
                                                if (sscIdx < sub.children.lastIndex) {
                                                    HorizontalDivider(color = GkColors.Slate100)
                                                }
                                            }
                                        }
                                    }
                                    HorizontalDivider(color = GkColors.Slate100)
                                }
                            }

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        addingTarget = AddingTarget(2, cat.key, cat.key)
                                        newNodeName = ""
                                        newNodeLimit = ""
                                    }
                                    .padding(start = 32.dp, end = 16.dp, top = 9.dp, bottom = 9.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Rounded.Add, contentDescription = null, tint = GkColors.Teal700, modifier = Modifier.size(15.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = "${cat.label}-এ নতুন সাব-ক্যাটাগরি যোগ করুন",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = GkColors.Teal700
                                )
                            }
                        }
                    }

                    if (catIdx < budgetTree.lastIndex) {
                        HorizontalDivider(color = GkColors.Slate200)
                    }
                }
            }

            // Bottom Notes & Save Bar
            HorizontalDivider(color = GkColors.Slate200)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(GkColors.Slate50)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = "মোট বাজেট ${Formatters.formatMoney(totalBudgetSum, currency)} · প্রকৃত খরচ ${Formatters.formatMoney(totalSpent, currency)} · অবশিষ্ট ${Formatters.formatMoney(totalBudgetSum - totalSpent, currency)}",
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace,
                    color = if (totalBudgetSum - totalSpent < 0.0) GkColors.Red700 else GkColors.Slate600
                )

                GkPrimaryButton(
                    text = when {
                        saving -> "সংরক্ষণ হচ্ছে..."
                        savedToast -> "সংরক্ষিত হয়েছে"
                        existingBudget != null -> "বাজেট সেভ করুন"
                        else -> "মাসিক বাজেট সংরক্ষণ করুন"
                    },
                    enabled = !saving,
                    leadingIcon = if (savedToast) Icons.Outlined.Check else Icons.Outlined.Save,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        scope.launch {
                            saving = true
                            error = null
                            savedToast = false
                            try {
                                viewModel.saveMonthlyBudget(
                                    selectedMonthKey,
                                    totalBudgetSum,
                                    limits,
                                    budgetNotes,
                                    existingBudget != null
                                )
                                savedToast = true
                                delay(3000)
                                savedToast = false
                            } catch (err: Exception) {
                                error = err.message ?: "বাজেট সংরক্ষণ করা যায়নি।"
                            } finally {
                                saving = false
                            }
                        }
                    }
                )
            }
        }

        // Saved Months Directory Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 0.dp) {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp)) {
                Text(
                    text = "সংরক্ষিত মাসিক বাজেটসমূহ",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = GkColors.Slate900
                )
                Text(
                    text = "যেকোনো মাসে ক্লিক করে সেই মাসের বাজেট দেখুন বা সম্পাদনা করুন",
                    fontSize = 12.sp,
                    color = GkColors.Slate500
                )
            }
            HorizontalDivider(color = GkColors.Slate200)

            if (budgets.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = "কোনো বাজেট সংরক্ষিত নেই",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        color = GkColors.Slate700
                    )
                    Text(
                        text = "উপরের ফর্মে খাত অনুযায়ী টাকা বসিয়ে সংরক্ষণ করলে এখানে মাস অনুযায়ী তালিকা তৈরি হবে।",
                        fontSize = 12.sp,
                        color = GkColors.Slate500,
                        textAlign = TextAlign.Center
                    )
                }
            } else {
                budgets.forEachIndexed { idx, b ->
                    val isSelected = b.monthKey == selectedMonthKey
                    val mSpent = expenses.filter { it.monthKey == b.monthKey }.sumOf { it.amount }
                    val pct = if (b.totalLimit > 0.0) ((mSpent / b.totalLimit) * 100.0).roundToInt() else 0
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(if (isSelected) GkColors.TealSoft70.copy(alpha = 0.25f) else GkColors.White)
                            .clickable { onSelectMonth(b.monthKey) }
                            .padding(horizontal = 16.dp, vertical = 12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = Formatters.formatMonthLabelBn(b.monthKey),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (isSelected) GkColors.Teal700 else GkColors.Slate900
                            )
                            Text(
                                text = Formatters.formatMoney(b.totalLimit, currency),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                fontFamily = FontFamily.Monospace,
                                color = GkColors.Slate900
                            )
                        }
                        Spacer(modifier = Modifier.height(3.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = "খরচ: ${Formatters.formatMoney(mSpent, currency)}",
                                fontSize = 12.sp,
                                color = GkColors.Slate500
                            )
                            Text(
                                text = "${Formatters.toBnDigits(pct)}% ব্যবহৃত",
                                fontSize = 12.sp,
                                fontFamily = FontFamily.Monospace,
                                color = GkColors.Slate500
                            )
                        }
                    }
                    if (idx < budgets.lastIndex) {
                        HorizontalDivider(color = GkColors.Slate100)
                    }
                }
            }
        }
    }

    // Add Custom Node Dialog
    addingTarget?.let { target ->
        Dialog(
            onDismissRequest = { addingTarget = null },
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
                        text = when (target.level) {
                            1 -> "নতুন মূল ক্যাটাগরি যোগ করুন"
                            2 -> "নতুন সাব-ক্যাটাগরি যোগ করুন"
                            else -> "নতুন উপ-সাব-ক্যাটাগরি যোগ করুন"
                        },
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    Text("নাম", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = GkColors.Slate700)
                    GkTextField(
                        value = newNodeName,
                        onValueChange = { newNodeName = it },
                        placeholder = when (target.level) {
                            1 -> "যেমন: পোষা প্রাণী / বিশেষ সঞ্চয়"
                            2 -> "যেমন: ডেইরি ও বেকারি"
                            else -> "যেমন: গরুর মাংস / ইলিশ মাছ"
                        },
                        maxLength = ValidationLimits.MAX_NODE_NAME_LENGTH
                    )
                    Text("মাসিক বাজেট বরাদ্দ", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = GkColors.Slate700)
                    GkTextField(
                        value = newNodeLimit,
                        onValueChange = { newNodeLimit = it },
                        placeholder = "যেমন: 2000",
                        isNumeric = true
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        GkSoftButton(text = "বাতিল", onClick = { addingTarget = null })
                        Spacer(modifier = Modifier.width(8.dp))
                        GkPrimaryButton(
                            text = "যোগ করুন",
                            enabled = newNodeName.isNotBlank(),
                            onClick = {
                                val cleanName = newNodeName.trim()
                                if (cleanName.isEmpty()) return@GkPrimaryButton
                                val prefix = when (target.level) {
                                    1 -> "cat"
                                    2 -> "sub"
                                    else -> "ssc"
                                }
                                val nodeId = BudgetHierarchy.createSafeNodeId(prefix)
                                val parsed = Formatters.toEnDigits(newNodeLimit).toDoubleOrNull() ?: 0.0
                                val cleanLimit = if (parsed.isFinite() && parsed >= 0.0) parsed else 0.0
                                val catKey = if (target.level == 1) nodeId else target.categoryKey
                                val parentId = if (target.level == 1) "root" else target.parentId

                                scope.launch {
                                    nodeSaving = nodeId
                                    error = null
                                    try {
                                        viewModel.saveBudgetItem(
                                            monthKey = selectedMonthKey,
                                            categoryKey = catKey,
                                            nodeId = nodeId,
                                            parentId = parentId,
                                            level = target.level,
                                            name = cleanName,
                                            limit = cleanLimit
                                        )
                                        when (target.level) {
                                            1 -> {
                                                expandedCats[nodeId] = true
                                                if (existingBudget != null) {
                                                    viewModel.saveMonthlyBudget(
                                                        selectedMonthKey,
                                                        totalBudgetSum + cleanLimit,
                                                        limits,
                                                        budgetNotes,
                                                        true
                                                    )
                                                }
                                            }
                                            2 -> {
                                                expandedCats[catKey] = true
                                                expandedSubs[nodeId] = true
                                                val targetCat = budgetTree.firstOrNull { it.key == catKey }
                                                if (targetCat != null) {
                                                    liveSubLimits[nodeId] = cleanLimit
                                                    val currentSubSum = targetCat.subCategories.sumOf { s ->
                                                        liveSubLimits[s.id] ?: s.limit
                                                    }
                                                    if (cleanLimit > 0.0 || currentSubSum > 0.0) {
                                                        syncParentCategoryLimit(targetCat, currentSubSum + cleanLimit)
                                                    }
                                                }
                                            }
                                            else -> {
                                                expandedSubs[parentId] = true
                                                val targetCat = budgetTree.firstOrNull { it.key == catKey }
                                                val parentSub = targetCat?.subCategories?.firstOrNull { it.id == parentId }
                                                if (targetCat != null && parentSub != null) {
                                                    liveSubSubLimits[nodeId] = cleanLimit
                                                    val currentChildrenSum = parentSub.children.sumOf { c ->
                                                        liveSubSubLimits[c.id] ?: c.limit
                                                    }
                                                    if (cleanLimit > 0.0 || currentChildrenSum > 0.0) {
                                                        val newSubLimit = currentChildrenSum + cleanLimit
                                                        liveSubLimits[parentSub.id] = newSubLimit
                                                        viewModel.saveBudgetItem(
                                                            monthKey = selectedMonthKey,
                                                            categoryKey = targetCat.key,
                                                            nodeId = parentSub.id,
                                                            parentId = targetCat.key,
                                                            level = 2,
                                                            name = parentSub.name,
                                                            limit = newSubLimit,
                                                            existingItemId = parentSub.savedItemId
                                                        )
                                                        val newCatLimit = targetCat.subCategories.sumOf { s ->
                                                            if (s.id == parentSub.id) newSubLimit else (liveSubLimits[s.id] ?: s.limit)
                                                        }
                                                        syncParentCategoryLimit(targetCat, newCatLimit)
                                                    }
                                                }
                                            }
                                        }
                                        addingTarget = null
                                        newNodeName = ""
                                        newNodeLimit = ""
                                    } catch (err: Exception) {
                                        error = err.message ?: "নতুন খাত যোগ করা যায়নি।"
                                    } finally {
                                        nodeSaving = null
                                    }
                                }
                            }
                        )
                    }
                }
            }
        }
    }

    // Rename Node Dialog
    renamingTarget?.let { target ->
        Dialog(
            onDismissRequest = {
                renamingTarget = null
                renameValue = ""
            },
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
                        text = when (target.level) {
                            1 -> "মূল ক্যাটাগরি রিনেম করুন"
                            2 -> "সাব-ক্যাটাগরি রিনেম করুন"
                            else -> "উপ-সাব-ক্যাটাগরি রিনেম করুন"
                        },
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    Text(
                        text = "${Formatters.formatMonthLabelBn(selectedMonthKey)} মাসের বাজেট ও খরচের হিসাবে নতুন নামটি প্রদর্শিত হবে।",
                        fontSize = 12.sp,
                        color = GkColors.Slate500
                    )
                    Text("নতুন নাম", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = GkColors.Slate700)
                    GkTextField(
                        value = renameValue,
                        onValueChange = { renameValue = it },
                        placeholder = "ক্যাটাগরির নতুন নাম লিখুন",
                        maxLength = ValidationLimits.MAX_NODE_NAME_LENGTH
                    )
                    if (target.defaultName != null && target.defaultName != renameValue.trim()) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "পূর্বনির্ধারিত নাম: ${target.defaultName}",
                                fontSize = 11.5.sp,
                                color = GkColors.Slate500,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            Row(
                                modifier = Modifier
                                    .clickable { renameValue = target.defaultName }
                                    .padding(4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Outlined.Refresh, contentDescription = null, tint = GkColors.Teal700, modifier = Modifier.size(13.dp))
                                Spacer(modifier = Modifier.width(3.dp))
                                Text("আগের নামে ফিরুন", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = GkColors.Teal700)
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        GkSoftButton(
                            text = "বাতিল",
                            onClick = {
                                renamingTarget = null
                                renameValue = ""
                            }
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        GkPrimaryButton(
                            text = if (nodeSaving == target.nodeId) "সংরক্ষণ হচ্ছে..." else "নাম সংরক্ষণ করুন",
                            enabled = nodeSaving != target.nodeId && renameValue.isNotBlank(),
                            onClick = {
                                val trimmed = renameValue.trim().take(ValidationLimits.MAX_NODE_NAME_LENGTH)
                                if (trimmed.isEmpty()) {
                                    error = "ক্যাটাগরির নাম খালি রাখা যাবে না।"
                                    return@GkPrimaryButton
                                }
                                if (trimmed == target.currentName) {
                                    renamingTarget = null
                                    renameValue = ""
                                    return@GkPrimaryButton
                                }
                                scope.launch {
                                    nodeSaving = target.nodeId
                                    error = null
                                    try {
                                        viewModel.saveBudgetItem(
                                            monthKey = selectedMonthKey,
                                            categoryKey = target.categoryKey,
                                            nodeId = target.nodeId,
                                            parentId = target.parentId,
                                            level = target.level,
                                            name = trimmed,
                                            limit = target.limit,
                                            existingItemId = target.existingItemId
                                        )
                                        renamingTarget = null
                                        renameValue = ""
                                    } catch (err: Exception) {
                                        error = err.message ?: "ক্যাটাগরির নাম পরিবর্তন করা যায়নি।"
                                    } finally {
                                        nodeSaving = null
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
private fun BlurSaveLimitField(
    initialLimit: Double,
    placeholder: String,
    modifier: Modifier = Modifier,
    backgroundColor: androidx.compose.ui.graphics.Color = GkColors.White,
    onValueLiveChange: ((Double) -> Unit)? = null,
    onCommit: (Double) -> Unit
) {
    var text by remember(initialLimit) {
        mutableStateOf(if (initialLimit == 0.0) "" else formatEditableAmount(initialLimit))
    }
    var hadFocus by remember { mutableStateOf(false) }

    GkTextField(
        value = text,
        onValueChange = { next ->
            text = next
            val parsed = Formatters.toEnDigits(next).toDoubleOrNull() ?: 0.0
            if (parsed.isFinite() && parsed >= 0.0) {
                onValueLiveChange?.invoke(parsed)
            }
        },
        placeholder = placeholder,
        isNumeric = true,
        textAlign = TextAlign.End,
        backgroundColor = backgroundColor,
        padding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
        modifier = modifier.onFocusChanged { state ->
            if (state.isFocused) {
                hadFocus = true
            } else if (hadFocus) {
                hadFocus = false
                val parsed = Formatters.toEnDigits(text).toDoubleOrNull() ?: 0.0
                if (parsed.isFinite() && parsed >= 0.0) {
                    onCommit(parsed)
                }
            }
        }
    )
}

private fun formatEditableAmount(v: Double): String =
    if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
