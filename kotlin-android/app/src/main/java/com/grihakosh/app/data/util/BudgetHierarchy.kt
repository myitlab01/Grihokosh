package com.grihakosh.app.data.util

import androidx.compose.ui.graphics.Color
import com.grihakosh.app.data.model.BudgetItem
import com.grihakosh.app.data.model.Expense
import com.grihakosh.app.data.model.MonthlyBudget
import java.util.UUID

data class SubSubCategoryDef(
    val id: String,
    val name: String,
    val defaultLimit: Double
)

data class SubCategoryDef(
    val id: String,
    val name: String,
    val defaultLimit: Double,
    val children: List<SubSubCategoryDef>
)

data class SubSubCategoryNode(
    val id: String,
    val parentId: String,
    val categoryKey: String,
    val name: String,
    val limit: Double,
    val spent: Double,
    val count: Int,
    val isCustom: Boolean,
    val savedItemId: String? = null
)

data class SubCategoryNode(
    val id: String,
    val categoryKey: String,
    val name: String,
    val limit: Double,
    val spent: Double,
    val count: Int,
    val isCustom: Boolean,
    val savedItemId: String? = null,
    val children: List<SubSubCategoryNode>
)

data class CategoryTreeNode(
    val key: String,
    val label: String,
    val shortLabel: String,
    val color: Color,
    val bgSoft: Color,
    val textColor: Color,
    val limit: Double,
    val spent: Double,
    val count: Int,
    val isCustom: Boolean,
    val savedItemId: String? = null,
    val subCategories: List<SubCategoryNode>
)

object BudgetHierarchy {
    val DEFAULT_3LEVEL_TREE: Map<String, List<SubCategoryDef>> = mapOf(
        "food" to listOf(
            SubCategoryDef(
                id = "food_raw",
                name = "কাঁচাবাজার",
                defaultLimit = 7500.0,
                children = listOf(
                    SubSubCategoryDef("food_raw_meat", "মাছ ও মাংস", 4000.0),
                    SubSubCategoryDef("food_raw_veg", "শাকসবজি", 2000.0),
                    SubSubCategoryDef("food_raw_egg", "ডিম ও পোল্ট্রি", 1500.0)
                )
            ),
            SubCategoryDef(
                id = "food_grocery",
                name = "মুদি ও শুকনো বাজার",
                defaultLimit = 5000.0,
                children = listOf(
                    SubSubCategoryDef("food_grocery_rice", "চাল, ডাল ও তেল", 3200.0),
                    SubSubCategoryDef("food_grocery_spice", "মসলা, চিনি ও লবণ", 1000.0),
                    SubSubCategoryDef("food_grocery_tea", "চা, দুধ ও বেকারি", 800.0)
                )
            ),
            SubCategoryDef(
                id = "food_outside",
                name = "ফলমূল ও বাইরের খাবার",
                defaultLimit = 2500.0,
                children = listOf(
                    SubSubCategoryDef("food_outside_fruits", "মৌসুমি ফলমূল", 1300.0),
                    SubSubCategoryDef("food_outside_snacks", "টিফিন ও রেস্তোরাঁ", 1200.0)
                )
            )
        ),
        "housing" to listOf(
            SubCategoryDef(
                id = "housing_rent",
                name = "বাসা ভাড়া ও সার্ভিস চার্জ",
                defaultLimit = 16000.0,
                children = listOf(
                    SubSubCategoryDef("housing_rent_main", "মূল বাসা ভাড়া", 14000.0),
                    SubSubCategoryDef("housing_rent_service", "সার্ভিস চার্জ ও গ্যারেজ", 2000.0)
                )
            ),
            SubCategoryDef(
                id = "housing_maint",
                name = "মেরামত ও গৃহসামগ্রী",
                defaultLimit = 2000.0,
                children = listOf(
                    SubSubCategoryDef("housing_maint_repair", "ইলেকট্রিক ও প্লাম্বিং", 1000.0),
                    SubSubCategoryDef("housing_maint_decor", "আসবাব ও পরিষ্কার-পরিচ্ছন্নতা", 1000.0)
                )
            )
        ),
        "utilities" to listOf(
            SubCategoryDef(
                id = "util_home",
                name = "বাসাবাড়ির মূল বিল",
                defaultLimit = 3000.0,
                children = listOf(
                    SubSubCategoryDef("util_home_elec", "বিদ্যুৎ বিল", 1800.0),
                    SubSubCategoryDef("util_home_gas", "গ্যাস ও পানি বিল", 1200.0)
                )
            ),
            SubCategoryDef(
                id = "util_digital",
                name = "ডিজিটাল ও যোগাযোগ",
                defaultLimit = 1500.0,
                children = listOf(
                    SubSubCategoryDef("util_digital_wifi", "ব্রডব্যান্ড ওয়াইফাই", 1000.0),
                    SubSubCategoryDef("util_digital_mobile", "মোবাইল রিচার্জ ও ডাটা", 500.0)
                )
            )
        ),
        "education" to listOf(
            SubCategoryDef(
                id = "edu_tuition",
                name = "প্রাতিষ্ঠানিক খরচ",
                defaultLimit = 4500.0,
                children = listOf(
                    SubSubCategoryDef("edu_tuition_school", "স্কুল / কলেজ বেতন", 3000.0),
                    SubSubCategoryDef("edu_tuition_coaching", "প্রাইভেট ও কোচিং", 1500.0)
                )
            ),
            SubCategoryDef(
                id = "edu_supplies",
                name = "শিক্ষা উপকরণ",
                defaultLimit = 1500.0,
                children = listOf(
                    SubSubCategoryDef("edu_supplies_books", "বই, খাতা ও স্টেশনারি", 1000.0),
                    SubSubCategoryDef("edu_supplies_uniform", "ইউনিফর্ম ও স্কুল ব্যাগ", 500.0)
                )
            )
        ),
        "health" to listOf(
            SubCategoryDef(
                id = "health_clinic",
                name = "ডাক্তার ও পরীক্ষা-নিরীক্ষা",
                defaultLimit = 1500.0,
                children = listOf(
                    SubSubCategoryDef("health_clinic_doc", "ডাক্তার কনসালটেশন", 800.0),
                    SubSubCategoryDef("health_clinic_test", "ডায়াগনস্টিক ও টেস্ট", 700.0)
                )
            ),
            SubCategoryDef(
                id = "health_med",
                name = "ওষুধ ও স্বাস্থ্যসেবা",
                defaultLimit = 1500.0,
                children = listOf(
                    SubSubCategoryDef("health_med_regular", "নিয়মিত ওষুধ", 1000.0),
                    SubSubCategoryDef("health_med_firstaid", "ভিটামিন ও প্রাথমিক চিকিৎসা", 500.0)
                )
            )
        ),
        "transport" to listOf(
            SubCategoryDef(
                id = "trans_daily",
                name = "দৈনন্দিন যাতায়াত",
                defaultLimit = 2200.0,
                children = listOf(
                    SubSubCategoryDef("trans_daily_public", "বাস, রিকশা ও মেট্রোরেল", 1400.0),
                    SubSubCategoryDef("trans_daily_ride", "সিএনজি ও রাইড শেয়ার", 800.0)
                )
            ),
            SubCategoryDef(
                id = "trans_vehicle",
                name = "যানবাহন ও জ্বালানি",
                defaultLimit = 1300.0,
                children = listOf(
                    SubSubCategoryDef("trans_vehicle_fuel", "জ্বালানি (তেল / অকটেন)", 900.0),
                    SubSubCategoryDef("trans_vehicle_service", "সার্ভিসিং ও পার্কিং", 400.0)
                )
            )
        ),
        "shopping" to listOf(
            SubCategoryDef(
                id = "shop_apparel",
                name = "পোশাক ও জুতা",
                defaultLimit = 2000.0,
                children = listOf(
                    SubSubCategoryDef("shop_apparel_cloth", "পরিবারের জামাকাপড়", 1400.0),
                    SubSubCategoryDef("shop_apparel_shoes", "জুতা ও ব্যাগ", 600.0)
                )
            ),
            SubCategoryDef(
                id = "shop_personal",
                name = "ব্যক্তিগত ও প্রসাধনী",
                defaultLimit = 1000.0,
                children = listOf(
                    SubSubCategoryDef("shop_personal_toiletries", "সাবান, শ্যাম্পু ও টয়লেট্রিজ", 600.0),
                    SubSubCategoryDef("shop_personal_cosmetic", "কসমেটিক্স ও আনুষঙ্গিক", 400.0)
                )
            )
        ),
        "others" to listOf(
            SubCategoryDef(
                id = "other_social",
                name = "সামাজিকতা ও আপ্যায়ন",
                defaultLimit = 1200.0,
                children = listOf(
                    SubSubCategoryDef("other_social_guest", "অতিথি আপ্যায়ন", 700.0),
                    SubSubCategoryDef("other_social_gift", "উপহার ও দান-অনুদান", 500.0)
                )
            ),
            SubCategoryDef(
                id = "other_misc",
                name = "বিনোদন ও বিবিধ",
                defaultLimit = 800.0,
                children = listOf(
                    SubSubCategoryDef("other_misc_outing", "পারিবারিক ভ্রমণ ও বিনোদন", 500.0),
                    SubSubCategoryDef("other_misc_extra", "জরুরি বিবিধ খরচ", 300.0)
                )
            )
        )
    )

    private data class CatSeed(
        val meta: com.grihakosh.app.data.model.CategoryMeta,
        val isCustom: Boolean,
        val saved: BudgetItem?,
        val defaultSubs: List<SubCategoryDef>
    )

    private data class SubSeed(
        val id: String,
        val name: String,
        val defaultLimit: Double,
        val isCustom: Boolean,
        val saved: BudgetItem?,
        val defaultChildren: List<SubSubCategoryDef>
    )

    fun buildMergedBudgetTree(
        monthKey: String,
        budget: MonthlyBudget?,
        budgetItems: List<BudgetItem>,
        expenses: List<Expense>
    ): List<CategoryTreeNode> {
        val monthItems = budgetItems.filter { it.monthKey == monthKey }
        val monthExpenses = expenses.filter { it.monthKey == monthKey }

        val itemByNodeId = monthItems.associateBy { it.nodeId }

        val builtInCats = Formatters.CATEGORIES.filter { cat ->
            itemByNodeId[cat.key]?.hidden != true
        }.map { cat ->
            val saved = itemByNodeId[cat.key]
            val customLabel = saved?.name?.trim()?.takeIf { it.isNotEmpty() }
            CatSeed(
                meta = if (customLabel != null) cat.copy(label = customLabel, shortLabel = customLabel) else cat,
                isCustom = false,
                saved = saved,
                defaultSubs = DEFAULT_3LEVEL_TREE[cat.key].orEmpty()
            )
        }

        val customLevel1Cats = monthItems
            .filter { item ->
                item.level == 1 &&
                    !item.hidden &&
                    Formatters.CATEGORIES.none { it.key == item.nodeId }
            }
            .map { item ->
                CatSeed(
                    meta = Formatters.getCategoryMeta(item.nodeId, item.name),
                    isCustom = true,
                    saved = item,
                    defaultSubs = emptyList()
                )
            }

        val allCategories = builtInCats + customLevel1Cats

        return allCategories.map { (cat, isCustom, catSaved, defaultSubs) ->
            val customSubs = monthItems.filter { i ->
                i.categoryKey == cat.key &&
                    i.level == 2 &&
                    !i.hidden &&
                    defaultSubs.none { d -> d.id == i.nodeId }
            }

            val visibleDefaultSubs = defaultSubs.filter { sub ->
                itemByNodeId[sub.id]?.hidden != true
            }

            val catLimitFromBudget = if (!isCustom && budget != null) {
                budget.categoryLimits.get(cat.key)
            } else {
                null
            }

            val hasSavedSubNodes = monthItems.any { i ->
                i.categoryKey == cat.key && (i.level == 2 || i.level == 3) && !i.hidden
            }

            val savedSubOnlySum = visibleDefaultSubs.sumOf { sub ->
                val savedSub = itemByNodeId[sub.id]
                if (savedSub != null) {
                    savedSub.limit
                } else {
                    sub.children.sumOf { ssc -> itemByNodeId[ssc.id]?.limit ?: 0.0 }
                }
            } + customSubs.sumOf { it.limit }

            val allowDefaultSubLimits = budget != null &&
                !isCustom &&
                catLimitFromBudget != null &&
                catLimitFromBudget > 0.0 &&
                !(hasSavedSubNodes && kotlin.math.abs(savedSubOnlySum - catLimitFromBudget) < 0.01)

            val allSubDefs = visibleDefaultSubs.map { sub ->
                val saved = itemByNodeId[sub.id]
                SubSeed(
                    id = sub.id,
                    name = saved?.name?.takeIf { it.isNotEmpty() } ?: sub.name,
                    defaultLimit = when {
                        saved != null -> saved.limit
                        allowDefaultSubLimits -> sub.defaultLimit
                        else -> 0.0
                    },
                    isCustom = false,
                    saved = saved,
                    defaultChildren = sub.children
                )
            } + customSubs.map { c ->
                SubSeed(
                    id = c.nodeId,
                    name = c.name,
                    defaultLimit = c.limit,
                    isCustom = true,
                    saved = c,
                    defaultChildren = emptyList()
                )
            }

            val subCategories = allSubDefs.map { sub ->
                val visibleDefaultChildren = sub.defaultChildren.filter { ssc ->
                    itemByNodeId[ssc.id]?.hidden != true
                }

                val customSubSubs = monthItems.filter { i ->
                    i.categoryKey == cat.key &&
                        i.level == 3 &&
                        i.parentId == sub.id &&
                        !i.hidden &&
                        sub.defaultChildren.none { d -> d.id == i.nodeId }
                }

                val children = visibleDefaultChildren.map { ssc ->
                    val saved = itemByNodeId[ssc.id]
                    val matched = monthExpenses.filter { ex ->
                        ex.category == cat.key && ex.subSubCategoryId == ssc.id
                    }
                    val spent = matched.sumOf { it.amount }
                    val limitVal = when {
                        saved != null -> saved.limit
                        allowDefaultSubLimits -> ssc.defaultLimit
                        else -> 0.0
                    }
                    SubSubCategoryNode(
                        id = ssc.id,
                        parentId = sub.id,
                        categoryKey = cat.key,
                        name = saved?.name?.takeIf { it.isNotEmpty() } ?: ssc.name,
                        limit = limitVal,
                        spent = spent,
                        count = matched.size,
                        isCustom = false,
                        savedItemId = saved?.id
                    )
                } + customSubSubs.map { c ->
                    val matched = monthExpenses.filter { ex ->
                        ex.category == cat.key && ex.subSubCategoryId == c.nodeId
                    }
                    SubSubCategoryNode(
                        id = c.nodeId,
                        parentId = sub.id,
                        categoryKey = cat.key,
                        name = c.name,
                        limit = c.limit,
                        spent = matched.sumOf { it.amount },
                        count = matched.size,
                        isCustom = true,
                        savedItemId = c.id
                    )
                }

                val childIds = children.map { it.id }.toSet()
                val directSubExpenses = monthExpenses.filter { ex ->
                    ex.category == cat.key &&
                        ex.subCategoryId == sub.id &&
                        !childIds.contains(ex.subSubCategoryId)
                }
                val childrenSpent = children.sumOf { it.spent }
                val childrenCount = children.sumOf { it.count }
                val childrenLimitSum = children.sumOf { it.limit }
                val hasSavedChildren = children.any { it.savedItemId != null }
                val subLimit = when {
                    sub.saved != null -> {
                        if (sub.saved.limit == 0.0 && hasSavedChildren && childrenLimitSum > 0.0) {
                            childrenLimitSum
                        } else {
                            sub.saved.limit
                        }
                    }
                    children.isNotEmpty() -> childrenLimitSum
                    else -> sub.defaultLimit
                }

                SubCategoryNode(
                    id = sub.id,
                    categoryKey = cat.key,
                    name = sub.name,
                    limit = subLimit,
                    spent = childrenSpent + directSubExpenses.sumOf { it.amount },
                    count = childrenCount + directSubExpenses.size,
                    isCustom = sub.isCustom,
                    savedItemId = sub.saved?.id,
                    children = children
                )
            }

            val catExpenses = monthExpenses.filter { it.category == cat.key }
            val catSpent = catExpenses.sumOf { it.amount }
            val subLimitSum = subCategories.sumOf { it.limit }
            val finalCatLimit = when {
                !isCustom && catLimitFromBudget != null -> {
                    if (catLimitFromBudget == 0.0 && hasSavedSubNodes && subLimitSum > 0.0) {
                        subLimitSum
                    } else {
                        catLimitFromBudget
                    }
                }
                catSaved != null -> {
                    if (catSaved.limit == 0.0 && hasSavedSubNodes && subLimitSum > 0.0) {
                        subLimitSum
                    } else {
                        catSaved.limit
                    }
                }
                else -> subLimitSum
            }

            CategoryTreeNode(
                key = cat.key,
                label = cat.label,
                shortLabel = cat.shortLabel,
                color = cat.color,
                bgSoft = cat.bgSoft,
                textColor = cat.textColor,
                limit = finalCatLimit,
                spent = catSpent,
                count = catExpenses.size,
                isCustom = isCustom,
                savedItemId = catSaved?.id,
                subCategories = subCategories
            )
        }
    }

    fun getDefaultNodeName(
        level: Int,
        categoryKey: String,
        nodeId: String,
        parentId: String
    ): String? {
        if (level == 1) return Formatters.CATEGORY_MAP[nodeId]?.label
        val defaultSubs = DEFAULT_3LEVEL_TREE[categoryKey] ?: return null
        if (level == 2) return defaultSubs.firstOrNull { it.id == nodeId }?.name
        val parentSub = defaultSubs.firstOrNull { it.id == parentId }
        return parentSub?.children?.firstOrNull { it.id == nodeId }?.name
    }

    fun createSafeNodeId(prefix: String): String =
        "${prefix}_${UUID.randomUUID().toString().replace("-", "").take(10)}"
}
