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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.PieChart
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.grihakosh.app.data.model.Account
import com.grihakosh.app.data.model.BudgetItem
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.model.MonthlyBudget
import com.grihakosh.app.data.model.UserWorkspace
import com.grihakosh.app.data.util.BudgetHierarchy
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.ui.components.BudgetHalfDonutChart
import com.grihakosh.app.ui.components.GkPrimaryButton
import com.grihakosh.app.ui.components.GkSoftButton
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors
import com.grihakosh.app.ui.viewmodel.NavTab
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

@Composable
fun HomeScreen(
    workspace: UserWorkspace?,
    selectedMonthKey: String,
    accounts: List<Account>,
    budgets: List<MonthlyBudget>,
    budgetItems: List<BudgetItem>,
    expenses: List<Expense>,
    currency: String,
    onSeedSample: suspend () -> Unit,
    onAddAccount: () -> Unit,
    onNavigate: (NavTab, String) -> Unit
) {
    val scope = rememberCoroutineScope()
    var seeding by remember { mutableStateOf(false) }

    val activeBudget = remember(budgets, selectedMonthKey) {
        budgets.firstOrNull { it.monthKey == selectedMonthKey }
    }
    val monthExpenses = remember(expenses, selectedMonthKey) {
        expenses.filter { it.monthKey == selectedMonthKey }
    }
    val budgetTree = remember(selectedMonthKey, activeBudget, budgetItems, expenses) {
        BudgetHierarchy.buildMergedBudgetTree(selectedMonthKey, activeBudget, budgetItems, expenses)
    }

    val totalBalance = remember(accounts) { accounts.sumOf { it.balance } }
    val totalSpent = remember(monthExpenses) { monthExpenses.sumOf { it.amount } }
    val budgetLimit = remember(budgetTree) {
        budgetTree.sumOf { it.limit }
    }
    val hasBudget = activeBudget != null || budgetLimit > 0.0
    val usedPct = if (budgetLimit > 0.0) ((totalSpent / budgetLimit) * 100.0).roundToInt() else 0
    val showOnboarding = accounts.isEmpty() && workspace?.seeded != true

    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        if (showOnboarding) {
            CardContainer(
                modifier = Modifier.fillMaxWidth(),
                cornerRadius = 12.dp,
                contentPadding = 16.dp
            ) {
                Text(
                    text = "আপনার পারিবারিক বাজেট ড্যাশবোর্ড প্রস্তুত",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = GkColors.Slate900
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "নতুন অ্যাকাউন্ট তৈরি করে শুরু করতে পারেন, অথবা অ্যাপটি দ্রুত পরখ করতে নমুনা পারিবারিক ডাটা লোড করতে পারেন।",
                    fontSize = 12.sp,
                    color = GkColors.Slate600,
                    lineHeight = 18.sp
                )
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    GkSoftButton(
                        text = if (seeding) "নমুনা ডাটা তৈরি হচ্ছে..." else "নমুনা ডাটা দিয়ে শুরু করুন",
                        enabled = !seeding,
                        backgroundColor = GkColors.TealSoft70,
                        contentColor = GkColors.Teal700,
                        leadingIcon = Icons.Outlined.AutoAwesome,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            scope.launch {
                                seeding = true
                                try {
                                    onSeedSample()
                                } finally {
                                    seeding = false
                                }
                            }
                        }
                    )
                    GkPrimaryButton(
                        text = "প্রথম অ্যাকাউন্ট তৈরি করুন",
                        leadingIcon = Icons.Rounded.Add,
                        modifier = Modifier.weight(1f),
                        onClick = onAddAccount
                    )
                }
            }
        }

        // 3 Slim Stacked Row KPI Items (no background/shadow, no separation)
        Column(
            modifier = Modifier.fillMaxWidth()
        ) {
            KpiCard(
                modifier = Modifier.fillMaxWidth(),
                title = "সর্বমোট ব্যালেন্স",
                valueText = Formatters.formatMoney(totalBalance, currency),
                valueColor = if (totalBalance < 0.0) GkColors.Red700 else GkColors.Slate900,
                subtitle = "· ${Formatters.toBnDigits(accounts.size)}টি অ্যাকাউন্ট",
                icon = Icons.Outlined.AccountBalanceWallet,
                iconBg = GkColors.TealSoft70,
                iconTint = GkColors.Teal700,
                onSubtitleClick = { onNavigate(NavTab.ACCOUNTS, "all") }
            )

            KpiCard(
                modifier = Modifier.fillMaxWidth(),
                title = "${Formatters.formatMonthLabelBn(selectedMonthKey)} — বাজেট",
                valueText = if (hasBudget) Formatters.formatMoney(budgetLimit, currency) else "সেট নেই",
                valueColor = GkColors.Slate900,
                subtitle = if (hasBudget) {
                    "· ${Formatters.toBnDigits(budgetTree.count { it.limit > 0.0 })}টি খাত"
                } else {
                    "· সেট নেই"
                },
                icon = Icons.Outlined.PieChart,
                iconBg = GkColors.Sky50,
                iconTint = GkColors.Sky700
            )

            KpiCard(
                modifier = Modifier.fillMaxWidth(),
                title = "মোট খরচ",
                valueText = Formatters.formatMoney(totalSpent, currency),
                valueColor = GkColors.Red700,
                subtitle = "· ${Formatters.toBnDigits(monthExpenses.size)}টি · " +
                    if (budgetLimit > 0.0) "${Formatters.toBnDigits(usedPct)}%" else "বাজেট নেই",
                icon = Icons.Outlined.ReceiptLong,
                iconBg = GkColors.Red50,
                iconTint = GkColors.Red700
            )
        }

        // Dashboard Half Donut Chart
        BudgetHalfDonutChart(
            totalBudget = budgetLimit,
            totalSpent = totalSpent,
            tree = budgetTree,
            currency = currency,
            onManageBudget = { onNavigate(NavTab.BUDGETS, "all") },
            onSelectCategory = { cat -> onNavigate(NavTab.EXPENSES, cat) }
        )
    }
}

@Composable
private fun KpiCard(
    modifier: Modifier = Modifier,
    title: String,
    valueText: String,
    valueColor: Color,
    subtitle: String,
    icon: ImageVector,
    iconBg: Color,
    iconTint: Color,
    onSubtitleClick: (() -> Unit)? = null
) {
    Row(
        modifier = modifier.padding(horizontal = 4.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(
            modifier = Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(iconBg),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(16.dp)
                )
            }
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    text = title,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = GkColors.Slate800,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = subtitle,
                    fontSize = 11.sp,
                    fontWeight = if (onSubtitleClick != null) FontWeight.Medium else FontWeight.Normal,
                    color = GkColors.Slate500,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = if (onSubtitleClick != null) {
                        Modifier.clickable { onSubtitleClick() }
                    } else {
                        Modifier
                    }
                )
            }
        }
        Text(
            text = valueText,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            color = valueColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
