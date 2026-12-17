package com.grihakosh.app.data.model

import androidx.compose.ui.graphics.Color

enum class CurrencyCode(val code: String, val symbol: String, val labelBn: String) {
    BDT("BDT", "৳", "বাংলাদেশি টাকা (৳)"),
    USD("USD", "$", "মার্কিন ডলার ($)"),
    EUR("EUR", "€", "ইউরো (€)"),
    GBP("GBP", "£", "ব্রিটিশ পাউন্ড (£)"),
    INR("INR", "₹", "ভারতীয় রুপি (₹)");

    companion object {
        fun fromCode(code: String?): CurrencyCode =
            entries.firstOrNull { it.code == code } ?: BDT
    }
}

enum class DefaultAccountType(val key: String) {
    BANK("bank"),
    CASH("cash"),
    MOBILE("mobile"),
    CARD("card");

    companion object {
        fun fromKey(key: String?): DefaultAccountType =
            entries.firstOrNull { it.key == key } ?: CASH
    }
}

enum class AccountTypeIconKey(val key: String, val labelBn: String) {
    BANK("bank", "ব্যাংক"),
    CASH("cash", "ক্যাশ"),
    MOBILE("mobile", "মোবাইল"),
    CARD("card", "কার্ড"),
    WALLET("wallet", "ওয়ালেট / অন্যান্য");

    companion object {
        fun fromKey(key: String?): AccountTypeIconKey =
            entries.firstOrNull { it.key == key } ?: WALLET
    }
}

data class CategoryLimits(
    val food: Double = 0.0,
    val housing: Double = 0.0,
    val utilities: Double = 0.0,
    val education: Double = 0.0,
    val health: Double = 0.0,
    val transport: Double = 0.0,
    val shopping: Double = 0.0,
    val others: Double = 0.0
) {
    fun get(key: String): Double = when (key) {
        "food" -> food
        "housing" -> housing
        "utilities" -> utilities
        "education" -> education
        "health" -> health
        "transport" -> transport
        "shopping" -> shopping
        "others" -> others
        else -> 0.0
    }

    fun withUpdated(key: String, value: Double): CategoryLimits = when (key) {
        "food" -> copy(food = value)
        "housing" -> copy(housing = value)
        "utilities" -> copy(utilities = value)
        "education" -> copy(education = value)
        "health" -> copy(health = value)
        "transport" -> copy(transport = value)
        "shopping" -> copy(shopping = value)
        "others" -> copy(others = value)
        else -> this
    }

    fun toMap(): Map<String, Double> = mapOf(
        "food" to food,
        "housing" to housing,
        "utilities" to utilities,
        "education" to education,
        "health" to health,
        "transport" to transport,
        "shopping" to shopping,
        "others" to others
    )

    companion object {
        fun fromMap(map: Map<String, Any?>?): CategoryLimits {
            if (map == null) return CategoryLimits()
            fun num(k: String): Double = (map[k] as? Number)?.toDouble()?.coerceAtLeast(0.0) ?: 0.0
            return CategoryLimits(
                food = num("food"),
                housing = num("housing"),
                utilities = num("utilities"),
                education = num("education"),
                health = num("health"),
                transport = num("transport"),
                shopping = num("shopping"),
                others = num("others")
            )
        }
    }
}

data class UserWorkspace(
    val ownerId: String = "",
    val familyName: String = "আমার পরিবার",
    val currency: String = "BDT",
    val seeded: Boolean = false,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class AccountTypeItem(
    val id: String = "",
    val ownerId: String = "",
    val typeKey: String = "",
    val name: String = "",
    val iconKey: AccountTypeIconKey = AccountTypeIconKey.WALLET,
    val hidden: Boolean = false
)

data class Account(
    val id: String = "",
    val ownerId: String = "",
    val name: String = "",
    val accountType: String = "cash",
    val balance: Double = 0.0,
    val initialBalance: Double = 0.0,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class MonthlyBudget(
    val id: String = "",
    val ownerId: String = "",
    val monthKey: String = "",
    val totalLimit: Double = 0.0,
    val categoryLimits: CategoryLimits = CategoryLimits(),
    val notes: String = "",
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class BudgetItem(
    val id: String = "",
    val ownerId: String = "",
    val monthKey: String = "",
    val categoryKey: String = "",
    val nodeId: String = "",
    val parentId: String = "",
    val level: Int = 1,
    val name: String = "",
    val limit: Double = 0.0,
    val hidden: Boolean = false,
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class Expense(
    val id: String = "",
    val ownerId: String = "",
    val accountId: String = "",
    val accountName: String = "",
    val category: String = "others",
    val categoryName: String? = null,
    val subCategoryId: String? = null,
    val subCategoryName: String? = null,
    val subSubCategoryId: String? = null,
    val subSubCategoryName: String? = null,
    val amount: Double = 0.0,
    val date: String = "",
    val monthKey: String = "",
    val title: String = "",
    val location: String = "",
    val member: String = "পরিবার (যৌথ)",
    val createdAt: String? = null,
    val updatedAt: String? = null
)

data class Deposit(
    val id: String = "",
    val ownerId: String = "",
    val accountId: String = "",
    val accountName: String = "",
    val amount: Double = 0.0,
    val source: String = "",
    val date: String = "",
    val monthKey: String = "",
    val createdAt: String? = null
)

data class ExpenseInput(
    val accountId: String,
    val category: String,
    val categoryName: String? = null,
    val subCategoryId: String? = null,
    val subCategoryName: String? = null,
    val subSubCategoryId: String? = null,
    val subSubCategoryName: String? = null,
    val amount: Double,
    val date: String,
    val title: String,
    val location: String,
    val member: String
)

data class CategoryMeta(
    val key: String,
    val label: String,
    val shortLabel: String,
    val color: Color,
    val bgSoft: Color,
    val textColor: Color
)

data class BackupWorkspacePayload(
    val familyName: String = "আমার পরিবার",
    val currency: String = "BDT"
)

data class FamilyBudgetBackupPayload(
    val app: String = "grihakosh-family-budget",
    val version: Int = 1,
    val syncedAt: String = "",
    val workspace: BackupWorkspacePayload = BackupWorkspacePayload(),
    val accounts: List<Account> = emptyList(),
    val budgets: List<MonthlyBudget> = emptyList(),
    val budgetItems: List<BudgetItem> = emptyList(),
    val expenses: List<Expense> = emptyList(),
    val deposits: List<Deposit> = emptyList()
)

object ValidationLimits {
    const val MAX_FAMILY_NAME_LENGTH = 80
    const val MAX_ACCOUNT_NAME_LENGTH = 60
    const val MAX_ACCOUNT_TYPE_NAME_LENGTH = 50
    const val MAX_BUDGET_NOTES_LENGTH = 200
    const val MAX_NODE_NAME_LENGTH = 60
    const val MAX_EXPENSE_TITLE_LENGTH = 100
    const val MAX_LOCATION_LENGTH = 80
    const val MAX_MEMBER_LENGTH = 50
    const val MAX_DEPOSIT_SOURCE_LENGTH = 80
    const val MAX_MONETARY_AMOUNT = 10_000_000.0
    const val MAX_BALANCE_AMOUNT = 100_000_000.0
}
