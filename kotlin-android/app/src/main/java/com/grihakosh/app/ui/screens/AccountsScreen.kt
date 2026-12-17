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
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.Sell
import androidx.compose.material.icons.outlined.SouthWest
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.grihakosh.app.data.model.Account
import com.grihakosh.app.data.model.AccountTypeItem
import com.grihakosh.app.data.model.Deposit
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.ui.components.AccountTypeIconGlyph
import com.grihakosh.app.ui.components.GkPrimaryButton
import com.grihakosh.app.ui.components.GkSoftButton
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors
import kotlinx.coroutines.launch

@Composable
fun AccountsScreen(
    accounts: List<Account>,
    accountTypes: List<AccountTypeItem>,
    accountTypeBindings: Map<String, Formatters.AccountTypeBinding>,
    expenses: List<Expense>,
    deposits: List<Deposit>,
    selectedMonthKey: String,
    currency: String,
    onOpenNewAccount: () -> Unit,
    onEditAccount: (Account) -> Unit,
    onDeleteAccount: suspend (Account) -> Unit,
    onDeleteDeposit: suspend (Deposit) -> Unit,
    onOpenDeposit: (String?) -> Unit,
    onOpenManageTypes: () -> Unit
) {
    val scope = rememberCoroutineScope()
    val totalBalance = remember(accounts) { accounts.sumOf { it.balance } }
    val monthDeposits = remember(deposits, selectedMonthKey) {
        deposits.filter { it.monthKey == selectedMonthKey }
    }
    val accountMonthlyStats = remember(accounts, expenses, monthDeposits, selectedMonthKey) {
        val map = mutableMapOf<String, Pair<Double, Double>>()
        for (acc in accounts) map[acc.id] = 0.0 to 0.0
        for (ex in expenses) {
            if (ex.monthKey == selectedMonthKey) {
                val cur = map[ex.accountId] ?: (0.0 to 0.0)
                map[ex.accountId] = (cur.first + ex.amount) to cur.second
            }
        }
        for (dep in monthDeposits) {
            val cur = map[dep.accountId] ?: (0.0 to 0.0)
            map[dep.accountId] = cur.first to (cur.second + dep.amount)
        }
        map
    }

    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        // Header Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 16.dp) {
            Text(
                text = "পারিবারিক অ্যাকাউন্ট ও তহবিল",
                fontSize = 17.sp,
                fontWeight = FontWeight.Bold,
                color = GkColors.Slate900
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = buildAnnotatedString {
                    append("দৈনিক খরচ যোগ করলে নির্বাচিত অ্যাকাউন্ট থেকে স্বয়ংক্রিয়ভাবে টাকা কাটা হয় · মোট ব্যালেন্স: ")
                    withStyle(
                        SpanStyle(
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate900
                        )
                    ) {
                        append(Formatters.formatMoney(totalBalance, currency))
                    }
                },
                fontSize = 12.5.sp,
                color = GkColors.Slate500,
                lineHeight = 18.sp
            )
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                GkSoftButton(
                    text = "অ্যাকাউন্টের ধরন",
                    leadingIcon = Icons.Outlined.Sell,
                    onClick = onOpenManageTypes,
                    modifier = Modifier.weight(1f)
                )
                if (accounts.isNotEmpty()) {
                    GkSoftButton(
                        text = "টাকা জমা",
                        backgroundColor = GkColors.TealSoft70,
                        contentColor = GkColors.Teal700,
                        leadingIcon = Icons.Outlined.SouthWest,
                        onClick = { onOpenDeposit(null) },
                        modifier = Modifier.weight(1f)
                    )
                }
            }
            Spacer(modifier = Modifier.height(8.dp))
            GkPrimaryButton(
                text = "নতুন অ্যাকাউন্ট",
                leadingIcon = Icons.Rounded.Add,
                onClick = onOpenNewAccount,
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (accounts.isEmpty()) {
            CardContainer(
                modifier = Modifier.fillMaxWidth(),
                cornerRadius = 12.dp,
                contentPadding = 28.dp
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(GkColors.Slate100),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Payments,
                            contentDescription = null,
                            tint = GkColors.Slate600,
                            modifier = Modifier.size(24.dp)
                        )
                    }
                    Text(
                        text = "এখনো কোনো অ্যাকাউন্ট তৈরি হয়নি",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    Text(
                        text = "ব্যাংক অ্যাকাউন্ট, হাতের ক্যাশ বা বিকাশ/নগদ ওয়ালেট যুক্ত করুন যেন দৈনিক খরচের টাকা নির্দিষ্ট অ্যাকাউন্ট থেকে কাটা যায়।",
                        fontSize = 13.sp,
                        color = GkColors.Slate500,
                        textAlign = TextAlign.Center,
                        lineHeight = 19.sp
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    GkPrimaryButton(
                        text = "প্রথম অ্যাকাউন্ট তৈরি করুন",
                        leadingIcon = Icons.Rounded.Add,
                        onClick = onOpenNewAccount
                    )
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                accounts.forEach { acc ->
                    val stats = accountMonthlyStats[acc.id] ?: (0.0 to 0.0)
                    val binding = accountTypeBindings[acc.id]
                    val typeDisplay = Formatters.resolveAccountTypeDisplay(
                        binding?.typeKey ?: acc.accountType,
                        accountTypes,
                        binding?.name
                    )
                    CardContainer(
                        modifier = Modifier.fillMaxWidth(),
                        cornerRadius = 12.dp,
                        contentPadding = 16.dp
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Top
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(40.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(GkColors.TealSoft70),
                                    contentAlignment = Alignment.Center
                                ) {
                                    AccountTypeIconGlyph(typeDisplay.second, GkColors.Teal700, 20.dp)
                                }
                                Spacer(modifier = Modifier.width(12.dp))
                                Column {
                                    Text(
                                        text = acc.name,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = GkColors.Slate900,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = typeDisplay.first,
                                        fontSize = 12.sp,
                                        color = GkColors.Slate500,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            Row {
                                IconButton(onClick = { onEditAccount(acc) }) {
                                    Icon(
                                        Icons.Outlined.Edit,
                                        contentDescription = "${acc.name} সম্পাদনা",
                                        tint = GkColors.Slate400,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                                IconButton(onClick = { scope.launch { onDeleteAccount(acc) } }) {
                                    Icon(
                                        Icons.Outlined.Delete,
                                        contentDescription = "${acc.name} মুছুন",
                                        tint = GkColors.Slate400,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))
                        Text(text = "বর্তমান ব্যালেন্স", fontSize = 12.sp, color = GkColors.Slate500)
                        Text(
                            text = Formatters.formatMoney(acc.balance, currency),
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            color = if (acc.balance < 0.0) GkColors.Red700 else GkColors.Slate900
                        )

                        Spacer(modifier = Modifier.height(12.dp))
                        HorizontalDivider(color = GkColors.Slate100)
                        Spacer(modifier = Modifier.height(10.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = buildAnnotatedString {
                                        append("এই মাসে কাটা: ")
                                        withStyle(
                                            SpanStyle(
                                                fontFamily = FontFamily.Monospace,
                                                fontWeight = FontWeight.Medium,
                                                color = GkColors.Red700
                                            )
                                        ) {
                                            append("-${Formatters.formatMoney(stats.first, currency)}")
                                        }
                                    },
                                    fontSize = 12.sp,
                                    color = GkColors.Slate500
                                )
                                Text(
                                    text = buildAnnotatedString {
                                        append("এই মাসে জমা: ")
                                        withStyle(
                                            SpanStyle(
                                                fontFamily = FontFamily.Monospace,
                                                fontWeight = FontWeight.Medium,
                                                color = GkColors.Emerald700
                                            )
                                        ) {
                                            append("+${Formatters.formatMoney(stats.second, currency)}")
                                        }
                                    },
                                    fontSize = 12.sp,
                                    color = GkColors.Slate500
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(GkColors.Slate100)
                                    .clickable { onOpenDeposit(acc.id) }
                                    .padding(horizontal = 12.dp, vertical = 7.dp)
                            ) {
                                Text(
                                    text = "+ টাকা জমা",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = GkColors.Teal700
                                )
                            }
                        }
                    }
                }
            }
        }

        // Deposits History Card
        CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 0.dp) {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp)) {
                Text(
                    text = "${Formatters.formatMonthLabelBn(selectedMonthKey)} — আয় ও জমার বিবরণী",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = GkColors.Slate900
                )
                Text(
                    text = "অ্যাকাউন্টে যোগ হওয়া সকল জমার তালিকা",
                    fontSize = 12.sp,
                    color = GkColors.Slate500
                )
            }
            HorizontalDivider(color = GkColors.Slate200)

            if (monthDeposits.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(28.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "এই মাসে এখনো কোনো আয় বা জমা যোগ করা হয়নি।",
                        fontSize = 13.sp,
                        color = GkColors.Slate500
                    )
                }
            } else {
                monthDeposits.forEachIndexed { idx, dep ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = dep.source,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = GkColors.Slate900,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "${Formatters.formatDateBn(dep.date)} · ${dep.accountName}",
                                fontSize = 12.sp,
                                color = GkColors.Slate500
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = "+${Formatters.formatMoney(dep.amount, currency)}",
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                fontFamily = FontFamily.Monospace,
                                color = GkColors.Emerald700
                            )
                            IconButton(onClick = { scope.launch { onDeleteDeposit(dep) } }) {
                                Icon(
                                    Icons.Outlined.Delete,
                                    contentDescription = "জমা বাতিল করুন",
                                    tint = GkColors.Slate400,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                    if (idx < monthDeposits.lastIndex) {
                        HorizontalDivider(color = GkColors.Slate100)
                    }
                }
            }
        }
    }
}
