package com.grihakosh.app.data.util

import androidx.compose.ui.graphics.Color
import com.grihakosh.app.data.model.AccountTypeIconKey
import com.grihakosh.app.data.model.AccountTypeItem
import com.grihakosh.app.data.model.BudgetItem
import com.grihakosh.app.data.model.CategoryLimits
import com.grihakosh.app.data.model.CategoryMeta
import com.grihakosh.app.data.model.CurrencyCode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Calendar
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

object Formatters {
    const val ACCOUNT_TYPES_SENTINEL_MONTH = "1970-01"
    const val ACCOUNT_TYPES_CATEGORY_KEY = "account_types"
    const val ACCOUNT_TYPE_MAP_SENTINEL_MONTH = "1970-02"
    const val ACCOUNT_TYPE_MAP_CATEGORY_KEY = "account_type_map"

    val CATEGORIES: List<CategoryMeta> = listOf(
        CategoryMeta(
            key = "food",
            label = "খাবার ও বাজার",
            shortLabel = "বাজার",
            color = Color(0xFF0F766E),
            bgSoft = Color(0xFFCCFBF1),
            textColor = Color(0xFF115E59)
        ),
        CategoryMeta(
            key = "housing",
            label = "বাসা ভাড়া ও রক্ষণাবেক্ষণ",
            shortLabel = "বাসা",
            color = Color(0xFF1D4ED8),
            bgSoft = Color(0xFFDBEAFE),
            textColor = Color(0xFF1E40AF)
        ),
        CategoryMeta(
            key = "utilities",
            label = "বিদ্যুৎ, গ্যাস ও ইন্টারনেট",
            shortLabel = "বিল",
            color = Color(0xFF0369A1),
            bgSoft = Color(0xFFE0F2FE),
            textColor = Color(0xFF075985)
        ),
        CategoryMeta(
            key = "education",
            label = "শিক্ষা ও পড়াশোনা",
            shortLabel = "শিক্ষা",
            color = Color(0xFF4338CA),
            bgSoft = Color(0xFFE0E7FF),
            textColor = Color(0xFF3730A3)
        ),
        CategoryMeta(
            key = "health",
            label = "চিকিৎসা ও ওষুধ",
            shortLabel = "চিকিৎসা",
            color = Color(0xFFBE123C),
            bgSoft = Color(0xFFFFE4E6),
            textColor = Color(0xFF9F1239)
        ),
        CategoryMeta(
            key = "transport",
            label = "যাতায়াত ও জ্বালানি",
            shortLabel = "যাতায়াত",
            color = Color(0xFFB45309),
            bgSoft = Color(0xFFFEF3C7),
            textColor = Color(0xFF92400E)
        ),
        CategoryMeta(
            key = "shopping",
            label = "পোশাক ও কেনাকাটা",
            shortLabel = "কেনাকাটা",
            color = Color(0xFF6D28D9),
            bgSoft = Color(0xFFEDE9FE),
            textColor = Color(0xFF5B21B6)
        ),
        CategoryMeta(
            key = "others",
            label = "অতিথি ও অন্যান্য",
            shortLabel = "অন্যান্য",
            color = Color(0xFF475569),
            bgSoft = Color(0xFFF1F5F9),
            textColor = Color(0xFF334155)
        )
    )

    val CATEGORY_MAP: Map<String, CategoryMeta> = CATEGORIES.associateBy { it.key }

    private val CUSTOM_CATEGORY_COLORS = listOf(
        Color(0xFF0F766E),
        Color(0xFF0369A1),
        Color(0xFF4338CA),
        Color(0xFFB45309),
        Color(0xFFBE123C),
        Color(0xFF6D28D9)
    )

    fun getCategoryMeta(key: String, customName: String? = null): CategoryMeta {
        val builtIn = CATEGORY_MAP[key]
        if (builtIn != null) {
            val trimmed = customName?.trim()
            if (!trimmed.isNullOrEmpty() && trimmed != builtIn.label) {
                return builtIn.copy(label = trimmed, shortLabel = trimmed)
            }
            return builtIn
        }
        var hash = 0
        for (ch in key) {
            hash = (hash * 31 + ch.code) % CUSTOM_CATEGORY_COLORS.size
        }
        val color = CUSTOM_CATEGORY_COLORS[abs(hash) % CUSTOM_CATEGORY_COLORS.size]
        val label = customName?.trim()?.takeIf { it.isNotEmpty() } ?: "কাস্টম খাত"
        return CategoryMeta(
            key = key,
            label = label,
            shortLabel = label,
            color = color,
            bgSoft = Color(0xFFF1F5F9),
            textColor = Color(0xFF334155)
        )
    }

    val DEFAULT_CATEGORY_LIMITS = CategoryLimits(
        food = 15000.0,
        housing = 18000.0,
        utilities = 4500.0,
        education = 6000.0,
        health = 3000.0,
        transport = 3500.0,
        shopping = 3000.0,
        others = 2000.0
    )

    val EMPTY_CATEGORY_LIMITS = CategoryLimits()

    data class DefaultAccountTypeDef(
        val key: String,
        val name: String,
        val iconKey: AccountTypeIconKey
    )

    val DEFAULT_ACCOUNT_TYPES = listOf(
        DefaultAccountTypeDef("bank", "ব্যাংক অ্যাকাউন্ট", AccountTypeIconKey.BANK),
        DefaultAccountTypeDef("cash", "নগদ / ক্যাশ", AccountTypeIconKey.CASH),
        DefaultAccountTypeDef("mobile", "মোবাইল ওয়ালেট (বিকাশ/নগদ)", AccountTypeIconKey.MOBILE),
        DefaultAccountTypeDef("card", "ডেবিট / ক্রেডিট কার্ড", AccountTypeIconKey.CARD)
    )

    data class AccountTypeOption(
        val key: String,
        val name: String,
        val iconKey: AccountTypeIconKey,
        val isCustom: Boolean,
        val savedItemId: String? = null
    )

    data class AccountTypeListResult(
        val activeTypes: List<AccountTypeOption>,
        val hasHiddenDefaults: Boolean
    )

    fun buildAccountTypeList(accountTypes: List<AccountTypeItem>): AccountTypeListResult {
        val byKey = accountTypes.associateBy { it.typeKey.ifEmpty { it.id } }
        var hasHiddenDefaults = false
        val activeDefaults = mutableListOf<AccountTypeOption>()
        for (def in DEFAULT_ACCOUNT_TYPES) {
            val saved = byKey[def.key]
            if (saved?.hidden == true) {
                hasHiddenDefaults = true
                continue
            }
            activeDefaults.add(
                AccountTypeOption(
                    key = def.key,
                    name = saved?.name?.trim()?.takeIf { it.isNotEmpty() } ?: def.name,
                    iconKey = saved?.iconKey ?: def.iconKey,
                    isCustom = false,
                    savedItemId = saved?.id
                )
            )
        }
        val defaultKeys = DEFAULT_ACCOUNT_TYPES.map { it.key }.toSet()
        val customTypes = accountTypes
            .filter { !it.hidden && !defaultKeys.contains(it.typeKey.ifEmpty { it.id }) }
            .map {
                AccountTypeOption(
                    key = it.typeKey.ifEmpty { it.id },
                    name = it.name,
                    iconKey = it.iconKey,
                    isCustom = true,
                    savedItemId = it.id
                )
            }
        return AccountTypeListResult(
            activeTypes = activeDefaults + customTypes,
            hasHiddenDefaults = hasHiddenDefaults
        )
    }

    fun toBaseAccountType(iconKey: AccountTypeIconKey): String = when (iconKey) {
        AccountTypeIconKey.BANK -> "bank"
        AccountTypeIconKey.CASH -> "cash"
        AccountTypeIconKey.MOBILE -> "mobile"
        AccountTypeIconKey.CARD -> "card"
        AccountTypeIconKey.WALLET -> "cash"
    }

    fun extractAccountTypesFromBudgetItems(items: List<BudgetItem>): List<AccountTypeItem> =
        items
            .filter {
                it.monthKey == ACCOUNT_TYPES_SENTINEL_MONTH &&
                    it.categoryKey == ACCOUNT_TYPES_CATEGORY_KEY
            }
            .map {
                AccountTypeItem(
                    id = it.id,
                    ownerId = it.ownerId,
                    typeKey = it.nodeId,
                    name = it.name,
                    iconKey = AccountTypeIconKey.fromKey(it.parentId),
                    hidden = it.hidden
                )
            }

    data class AccountTypeBinding(val typeKey: String, val name: String)

    fun extractAccountTypeBindings(items: List<BudgetItem>): Map<String, AccountTypeBinding> {
        val map = mutableMapOf<String, AccountTypeBinding>()
        for (item in items) {
            if (
                item.monthKey == ACCOUNT_TYPE_MAP_SENTINEL_MONTH &&
                item.categoryKey == ACCOUNT_TYPE_MAP_CATEGORY_KEY &&
                !item.hidden
            ) {
                map[item.nodeId] = AccountTypeBinding(item.parentId, item.name)
            }
        }
        return map
    }

    fun resolveAccountTypeDisplay(
        accountType: String,
        accountTypes: List<AccountTypeItem>,
        fallbackName: String? = null
    ): Pair<String, AccountTypeIconKey> {
        val saved = accountTypes.firstOrNull { (it.typeKey.ifEmpty { it.id }) == accountType }
        if (saved != null && !saved.hidden) {
            return saved.name to saved.iconKey
        }
        val def = DEFAULT_ACCOUNT_TYPES.firstOrNull { it.key == accountType }
        if (def != null) {
            return (fallbackName?.trim()?.takeIf { it.isNotEmpty() } ?: def.name) to def.iconKey
        }
        return (fallbackName?.trim()?.takeIf { it.isNotEmpty() } ?: "কাস্টম ধরন") to
            (saved?.iconKey ?: AccountTypeIconKey.WALLET)
    }

    val FAMILY_MEMBERS = listOf("পরিবার (যৌথ)", "বাবা", "মা", "সন্তান", "অন্যান্য")

    private val BN_DIGITS = charArrayOf('০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯')

    fun toBnDigits(value: Any): String = buildString {
        val str = value.toString()
        for (ch in str) {
            if (ch in '0'..'9') append(BN_DIGITS[ch - '0']) else append(ch)
        }
    }

    fun toEnDigits(value: String): String = buildString {
        for (ch in value) {
            val idx = BN_DIGITS.indexOf(ch)
            if (idx >= 0) append(('0'.code + idx).toChar()) else append(ch)
        }
    }

    fun formatMoney(amount: Double, currencyCode: String = "BDT"): String {
        val symbol = CurrencyCode.fromCode(currencyCode).symbol
        val safe = if (amount.isFinite()) amount else 0.0
        val absVal = abs(safe)
        val hasFraction = (absVal * 100.0).roundToLong() % 100L != 0L
        val formatted = formatIndianNumber(absVal, hasFraction)
        val sign = if (safe < 0) "-" else ""
        return "$sign$symbol${toBnDigits(formatted)}"
    }

    private fun formatIndianNumber(value: Double, hasFraction: Boolean): String {
        val rounded = (value * 100.0).roundToLong()
        val intPart = rounded / 100L
        val fracPart = (rounded % 100L).toInt()
        val intStr = intPart.toString()
        val groupedInt = if (intStr.length <= 3) {
            intStr
        } else {
            val lastThree = intStr.takeLast(3)
            val rest = intStr.dropLast(3)
            val sb = StringBuilder()
            var i = rest.length
            while (i > 0) {
                val start = maxOf(0, i - 2)
                if (sb.isNotEmpty()) sb.insert(0, ',')
                sb.insert(0, rest.substring(start, i))
                i -= 2
            }
            "$sb,$lastThree"
        }
        return if (hasFraction) {
            "$groupedInt.${fracPart.toString().padStart(2, '0')}"
        } else {
            groupedInt
        }
    }

    private val BN_MONTHS = listOf(
        "জানুয়ারি",
        "ফেব্রুয়ারি",
        "মার্চ",
        "এপ্রিল",
        "মে",
        "জুন",
        "জুলাই",
        "আগস্ট",
        "সেপ্টেম্বর",
        "অক্টোবর",
        "নভেম্বর",
        "ডিসেম্বর"
    )

    val BN_WEEKDAYS_SHORT = listOf("রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি")
    val BN_WEEKDAYS_FULL = listOf(
        "রবিবার",
        "সোমবার",
        "মঙ্গলবার",
        "বুধবার",
        "বৃহস্পতিবার",
        "শুক্রবার",
        "শনিবার"
    )

    fun getCurrentMonthKey(): String {
        val cal = Calendar.getInstance()
        val y = cal.get(Calendar.YEAR)
        val m = cal.get(Calendar.MONTH) + 1
        return String.format(Locale.US, "%04d-%02d", y, m)
    }

    fun getTodayDateStr(): String {
        val cal = Calendar.getInstance()
        val y = cal.get(Calendar.YEAR)
        val m = cal.get(Calendar.MONTH) + 1
        val d = cal.get(Calendar.DAY_OF_MONTH)
        return String.format(Locale.US, "%04d-%02d-%02d", y, m, d)
    }

    fun shiftMonthKey(monthKey: String, delta: Int): String {
        val parts = monthKey.split("-")
        val y = parts.getOrNull(0)?.toIntOrNull() ?: return getCurrentMonthKey()
        val m = parts.getOrNull(1)?.toIntOrNull() ?: return getCurrentMonthKey()
        val cal = Calendar.getInstance()
        cal.set(y, m - 1 + delta, 1)
        return String.format(Locale.US, "%04d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1)
    }

    fun formatMonthLabelBn(monthKey: String): String {
        val parts = monthKey.split("-")
        val yStr = parts.getOrNull(0) ?: return monthKey
        val mIdx = (parts.getOrNull(1)?.toIntOrNull() ?: 1) - 1
        val mName = BN_MONTHS.getOrNull(mIdx) ?: parts.getOrNull(1).orEmpty()
        return "$mName ${toBnDigits(yStr)}"
    }

    fun formatDateBn(dateStr: String): String {
        val parts = dateStr.split("-")
        if (parts.size != 3) return dateStr
        val y = parts[0]
        val m = parts[1].toIntOrNull() ?: return dateStr
        val d = parts[2].toIntOrNull() ?: return dateStr
        val mName = BN_MONTHS.getOrNull(m - 1) ?: parts[1]
        return "${toBnDigits(d)} $mName, ${toBnDigits(y)}"
    }

    fun getWeekdayLabelBn(dateStr: String): String {
        val parts = dateStr.split("-")
        if (parts.size != 3) return ""
        val y = parts[0].toIntOrNull() ?: return ""
        val m = parts[1].toIntOrNull() ?: return ""
        val d = parts[2].toIntOrNull() ?: return ""
        val cal = Calendar.getInstance()
        cal.set(y, m - 1, d)
        return BN_WEEKDAYS_FULL.getOrNull(cal.get(Calendar.DAY_OF_WEEK) - 1).orEmpty()
    }

    data class CalendarCell(val dateStr: String?, val dayNum: Int?)

    fun getDaysInMonthGrid(monthKey: String): List<CalendarCell> {
        val parts = monthKey.split("-")
        val year = parts.getOrNull(0)?.toIntOrNull() ?: return emptyList()
        val monthIdx = (parts.getOrNull(1)?.toIntOrNull() ?: 1) - 1
        val cal = Calendar.getInstance()
        cal.set(year, monthIdx, 1)
        val firstDay = cal.get(Calendar.DAY_OF_WEEK) - 1 // 0 = Sun
        val totalDays = cal.getActualMaximum(Calendar.DAY_OF_MONTH)

        val cells = mutableListOf<CalendarCell>()
        repeat(firstDay) {
            cells.add(CalendarCell(null, null))
        }
        for (d in 1..totalDays) {
            val dayStr = String.format(Locale.US, "%02d", d)
            cells.add(CalendarCell("$monthKey-$dayStr", d))
        }
        while (cells.size % 7 != 0) {
            cells.add(CalendarCell(null, null))
        }
        return cells
    }

    fun getMonthOptions(centerMonthKey: String): List<String> =
        (-6..6).map { shiftMonthKey(centerMonthKey, it) }

    fun clampString(value: String, max: Int): String = value.trim().take(max)

    fun roundMoney(value: Double): Double = (value * 100.0).roundToLong() / 100.0
}
