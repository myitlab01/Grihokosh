import type { BudgetItem, CategoryKey, DefaultCategoryKey, Expense, MonthlyBudget } from '../types/budget';
import { CATEGORIES, getCategoryMeta, type CategoryMeta } from './formatters';

export interface SubSubCategoryDef {
  id: string;
  name: string;
  defaultLimit: number;
}

export interface SubCategoryDef {
  id: string;
  name: string;
  defaultLimit: number;
  children: SubSubCategoryDef[];
}

export const DEFAULT_3LEVEL_TREE: Record<DefaultCategoryKey, SubCategoryDef[]> = {
  food: [
    {
      id: 'food_raw',
      name: 'কাঁচাবাজার',
      defaultLimit: 7500,
      children: [
        { id: 'food_raw_meat', name: 'মাছ ও মাংস', defaultLimit: 4000 },
        { id: 'food_raw_veg', name: 'শাকসবজি', defaultLimit: 2000 },
        { id: 'food_raw_egg', name: 'ডিম ও পোল্ট্রি', defaultLimit: 1500 },
      ],
    },
    {
      id: 'food_grocery',
      name: 'মুদি ও শুকনো বাজার',
      defaultLimit: 5000,
      children: [
        { id: 'food_grocery_rice', name: 'চাল, ডাল ও তেল', defaultLimit: 3200 },
        { id: 'food_grocery_spice', name: 'মসলা, চিনি ও লবণ', defaultLimit: 1000 },
        { id: 'food_grocery_tea', name: 'চা, দুধ ও বেকারি', defaultLimit: 800 },
      ],
    },
    {
      id: 'food_outside',
      name: 'ফলমূল ও বাইরের খাবার',
      defaultLimit: 2500,
      children: [
        { id: 'food_outside_fruits', name: 'মৌসুমি ফলমূল', defaultLimit: 1300 },
        { id: 'food_outside_snacks', name: 'টিফিন ও রেস্তোরাঁ', defaultLimit: 1200 },
      ],
    },
  ],
  housing: [
    {
      id: 'housing_rent',
      name: 'বাসা ভাড়া ও সার্ভিস চার্জ',
      defaultLimit: 16000,
      children: [
        { id: 'housing_rent_main', name: 'মূল বাসা ভাড়া', defaultLimit: 14000 },
        { id: 'housing_rent_service', name: 'সার্ভিস চার্জ ও গ্যারেজ', defaultLimit: 2000 },
      ],
    },
    {
      id: 'housing_maint',
      name: 'মেরামত ও গৃহসামগ্রী',
      defaultLimit: 2000,
      children: [
        { id: 'housing_maint_repair', name: 'ইলেকট্রিক ও প্লাম্বিং', defaultLimit: 1000 },
        { id: 'housing_maint_decor', name: 'আসবাব ও পরিষ্কার-পরিচ্ছন্নতা', defaultLimit: 1000 },
      ],
    },
  ],
  utilities: [
    {
      id: 'util_home',
      name: 'বাসাবাড়ির মূল বিল',
      defaultLimit: 3000,
      children: [
        { id: 'util_home_elec', name: 'বিদ্যুৎ বিল', defaultLimit: 1800 },
        { id: 'util_home_gas', name: 'গ্যাস ও পানি বিল', defaultLimit: 1200 },
      ],
    },
    {
      id: 'util_digital',
      name: 'ডিজিটাল ও যোগাযোগ',
      defaultLimit: 1500,
      children: [
        { id: 'util_digital_wifi', name: 'ব্রডব্যান্ড ওয়াইফাই', defaultLimit: 1000 },
        { id: 'util_digital_mobile', name: 'মোবাইল রিচার্জ ও ডাটা', defaultLimit: 500 },
      ],
    },
  ],
  education: [
    {
      id: 'edu_tuition',
      name: 'প্রাতিষ্ঠানিক খরচ',
      defaultLimit: 4500,
      children: [
        { id: 'edu_tuition_school', name: 'স্কুল / কলেজ বেতন', defaultLimit: 3000 },
        { id: 'edu_tuition_coaching', name: 'প্রাইভেট ও কোচিং', defaultLimit: 1500 },
      ],
    },
    {
      id: 'edu_supplies',
      name: 'শিক্ষা উপকরণ',
      defaultLimit: 1500,
      children: [
        { id: 'edu_supplies_books', name: 'বই, খাতা ও স্টেশনারি', defaultLimit: 1000 },
        { id: 'edu_supplies_uniform', name: 'ইউনিফর্ম ও স্কুল ব্যাগ', defaultLimit: 500 },
      ],
    },
  ],
  health: [
    {
      id: 'health_clinic',
      name: 'ডাক্তার ও পরীক্ষা-নিরীক্ষা',
      defaultLimit: 1500,
      children: [
        { id: 'health_clinic_doc', name: 'ডাক্তার কনসালটেশন', defaultLimit: 800 },
        { id: 'health_clinic_test', name: 'ডায়াগনস্টিক ও টেস্ট', defaultLimit: 700 },
      ],
    },
    {
      id: 'health_med',
      name: 'ওষুধ ও স্বাস্থ্যসেবা',
      defaultLimit: 1500,
      children: [
        { id: 'health_med_regular', name: 'নিয়মিত ওষুধ', defaultLimit: 1000 },
        { id: 'health_med_firstaid', name: 'ভিটামিন ও প্রাথমিক চিকিৎসা', defaultLimit: 500 },
      ],
    },
  ],
  transport: [
    {
      id: 'trans_daily',
      name: 'দৈনন্দিন যাতায়াত',
      defaultLimit: 2200,
      children: [
        { id: 'trans_daily_public', name: 'বাস, রিকশা ও মেট্রোরেল', defaultLimit: 1400 },
        { id: 'trans_daily_ride', name: 'সিএনজি ও রাইড শেয়ার', defaultLimit: 800 },
      ],
    },
    {
      id: 'trans_vehicle',
      name: 'যানবাহন ও জ্বালানি',
      defaultLimit: 1300,
      children: [
        { id: 'trans_vehicle_fuel', name: 'জ্বালানি (তেল / অকটেন)', defaultLimit: 900 },
        { id: 'trans_vehicle_service', name: 'সার্ভিসিং ও পার্কিং', defaultLimit: 400 },
      ],
    },
  ],
  shopping: [
    {
      id: 'shop_apparel',
      name: 'পোশাক ও জুতা',
      defaultLimit: 2000,
      children: [
        { id: 'shop_apparel_cloth', name: 'পরিবারের জামাকাপড়', defaultLimit: 1400 },
        { id: 'shop_apparel_shoes', name: 'জুতা ও ব্যাগ', defaultLimit: 600 },
      ],
    },
    {
      id: 'shop_personal',
      name: 'ব্যক্তিগত ও প্রসাধনী',
      defaultLimit: 1000,
      children: [
        { id: 'shop_personal_toiletries', name: 'সাবান, শ্যাম্পু ও টয়লেট্রিজ', defaultLimit: 600 },
        { id: 'shop_personal_cosmetic', name: 'কসমেটিক্স ও আনুষঙ্গিক', defaultLimit: 400 },
      ],
    },
  ],
  others: [
    {
      id: 'other_social',
      name: 'সামাজিকতা ও আপ্যায়ন',
      defaultLimit: 1200,
      children: [
        { id: 'other_social_guest', name: 'অতিথি আপ্যায়ন', defaultLimit: 700 },
        { id: 'other_social_gift', name: 'উপহার ও দান-অনুদান', defaultLimit: 500 },
      ],
    },
    {
      id: 'other_misc',
      name: 'বিনোদন ও বিবিধ',
      defaultLimit: 800,
      children: [
        { id: 'other_misc_outing', name: 'পারিবারিক ভ্রমণ ও বিনোদন', defaultLimit: 500 },
        { id: 'other_misc_extra', name: 'জরুরি বিবিধ খরচ', defaultLimit: 300 },
      ],
    },
  ],
};

export interface SubSubCategoryNode {
  id: string;
  parentId: string;
  categoryKey: CategoryKey;
  name: string;
  limit: number;
  spent: number;
  count: number;
  isCustom: boolean;
  savedItemId?: string;
}

export interface SubCategoryNode {
  id: string;
  categoryKey: CategoryKey;
  name: string;
  limit: number;
  spent: number;
  count: number;
  isCustom: boolean;
  savedItemId?: string;
  children: SubSubCategoryNode[];
}

export interface CategoryTreeNode extends CategoryMeta {
  limit: number;
  spent: number;
  count: number;
  isCustom: boolean;
  savedItemId?: string;
  subCategories: SubCategoryNode[];
}

export function buildMergedBudgetTree(
  monthKey: string,
  budget: MonthlyBudget | undefined,
  budgetItems: BudgetItem[],
  expenses: Expense[],
): CategoryTreeNode[] {
  const monthItems = budgetItems.filter((item) => item.monthKey === monthKey);
  const monthExpenses = expenses.filter((ex) => ex.monthKey === monthKey);

  const itemByNodeId = new Map<string, BudgetItem>();
  for (const item of monthItems) {
    itemByNodeId.set(item.nodeId, item);
  }

  const builtInCats = CATEGORIES.filter((cat) => {
    const saved = itemByNodeId.get(cat.key);
    return !saved?.hidden;
  }).map((cat) => {
    const saved = itemByNodeId.get(cat.key);
    const customLabel = saved?.name?.trim();
    return {
      meta: customLabel
        ? { ...cat, label: customLabel, shortLabel: customLabel }
        : cat,
      isCustom: false,
      saved,
      defaultSubs: DEFAULT_3LEVEL_TREE[cat.key as DefaultCategoryKey] || [],
    };
  });

  const customLevel1Cats = monthItems
    .filter(
      (item) =>
        item.level === 1 &&
        !item.hidden &&
        !CATEGORIES.some((c) => c.key === item.nodeId),
    )
    .map((item) => ({
      meta: getCategoryMeta(item.nodeId, item.name),
      isCustom: true,
      saved: item,
      defaultSubs: [] as SubCategoryDef[],
    }));

  const allCategories = [...builtInCats, ...customLevel1Cats];

  return allCategories.map(({ meta: cat, isCustom, saved: catSaved, defaultSubs }) => {
    const customSubs = monthItems.filter(
      (i) =>
        i.categoryKey === cat.key &&
        i.level === 2 &&
        !i.hidden &&
        !defaultSubs.some((d) => d.id === i.nodeId),
    );

    const visibleDefaultSubs = defaultSubs.filter((sub) => {
      const saved = itemByNodeId.get(sub.id);
      return !saved?.hidden;
    });

    const catLimitFromBudget =
      !isCustom && budget?.categoryLimits
        ? budget.categoryLimits[cat.key as DefaultCategoryKey]
        : undefined;

    const hasSavedSubNodes = monthItems.some(
      (i) =>
        i.categoryKey === cat.key &&
        (i.level === 2 || i.level === 3) &&
        !i.hidden,
    );

    const savedSubOnlySum =
      visibleDefaultSubs.reduce((sum, sub) => {
        const savedSub = itemByNodeId.get(sub.id);
        if (savedSub) return sum + savedSub.limit;
        const savedChildSum = sub.children.reduce((cs, ssc) => {
          const savedSsc = itemByNodeId.get(ssc.id);
          return cs + (savedSsc ? savedSsc.limit : 0);
        }, 0);
        return sum + savedChildSum;
      }, 0) + customSubs.reduce((sum, c) => sum + c.limit, 0);

    const allowDefaultSubLimits =
      Boolean(budget) &&
      !isCustom &&
      typeof catLimitFromBudget === 'number' &&
      catLimitFromBudget > 0 &&
      !(hasSavedSubNodes && Math.abs(savedSubOnlySum - catLimitFromBudget) < 0.01);

    const allSubDefs = [
      ...visibleDefaultSubs.map((sub) => {
        const saved = itemByNodeId.get(sub.id);
        return {
          id: sub.id,
          name: saved?.name || sub.name,
          defaultLimit: saved
            ? saved.limit
            : allowDefaultSubLimits
            ? sub.defaultLimit
            : 0,
          isCustom: false,
          saved,
          defaultChildren: sub.children,
        };
      }),
      ...customSubs.map((c) => ({
        id: c.nodeId,
        name: c.name,
        defaultLimit: c.limit,
        isCustom: true,
        saved: c,
        defaultChildren: [] as SubSubCategoryDef[],
      })),
    ];

    const subCategories: SubCategoryNode[] = allSubDefs.map((sub) => {
      const visibleDefaultChildren = sub.defaultChildren.filter((ssc) => {
        const saved = itemByNodeId.get(ssc.id);
        return !saved?.hidden;
      });

      const customSubSubs = monthItems.filter(
        (i) =>
          i.categoryKey === cat.key &&
          i.level === 3 &&
          i.parentId === sub.id &&
          !i.hidden &&
          !sub.defaultChildren.some((d) => d.id === i.nodeId),
      );

      const children: SubSubCategoryNode[] = [
        ...visibleDefaultChildren.map((ssc) => {
          const saved = itemByNodeId.get(ssc.id);
          const matchedExpenses = monthExpenses.filter(
            (ex) => ex.category === cat.key && ex.subSubCategoryId === ssc.id,
          );
          const spent = matchedExpenses.reduce((s, e) => s + e.amount, 0);
          const limitVal = saved
            ? saved.limit
            : allowDefaultSubLimits
            ? ssc.defaultLimit
            : 0;

          return {
            id: ssc.id,
            parentId: sub.id,
            categoryKey: cat.key,
            name: saved?.name || ssc.name,
            limit: limitVal,
            spent,
            count: matchedExpenses.length,
            isCustom: false,
            savedItemId: saved?.id,
          };
        }),
        ...customSubSubs.map((c) => {
          const matchedExpenses = monthExpenses.filter(
            (ex) => ex.category === cat.key && ex.subSubCategoryId === c.nodeId,
          );
          return {
            id: c.nodeId,
            parentId: sub.id,
            categoryKey: cat.key,
            name: c.name,
            limit: c.limit,
            spent: matchedExpenses.reduce((s, e) => s + e.amount, 0),
            count: matchedExpenses.length,
            isCustom: true,
            savedItemId: c.id,
          };
        }),
      ];

      const directSubExpenses = monthExpenses.filter(
        (ex) =>
          ex.category === cat.key &&
          ex.subCategoryId === sub.id &&
          !children.some((c) => c.id === ex.subSubCategoryId),
      );
      const childrenSpent = children.reduce((s, c) => s + c.spent, 0);
      const childrenCount = children.reduce((s, c) => s + c.count, 0);
      const childrenLimitSum = children.reduce((s, c) => s + c.limit, 0);
      const hasSavedChildren = children.some((c) => c.savedItemId !== undefined);

      const subLimit = sub.saved
        ? sub.saved.limit === 0 && hasSavedChildren && childrenLimitSum > 0
          ? childrenLimitSum
          : sub.saved.limit
        : children.length > 0
        ? childrenLimitSum
        : sub.defaultLimit;

      return {
        id: sub.id,
        categoryKey: cat.key,
        name: sub.name,
        limit: subLimit,
        spent: childrenSpent + directSubExpenses.reduce((s, e) => s + e.amount, 0),
        count: childrenCount + directSubExpenses.length,
        isCustom: sub.isCustom,
        savedItemId: sub.saved?.id,
        children,
      };
    });

    const catExpenses = monthExpenses.filter((ex) => ex.category === cat.key);
    const catSpent = catExpenses.reduce((s, e) => s + e.amount, 0);
    const subLimitSum = subCategories.reduce((s, sub) => s + sub.limit, 0);
    const finalCatLimit = !isCustom
      ? typeof catLimitFromBudget === 'number'
        ? catLimitFromBudget === 0 && hasSavedSubNodes && subLimitSum > 0
          ? subLimitSum
          : catLimitFromBudget
        : catSaved
        ? catSaved.limit === 0 && hasSavedSubNodes && subLimitSum > 0
          ? subLimitSum
          : catSaved.limit
        : subLimitSum
      : catSaved
      ? catSaved.limit === 0 && hasSavedSubNodes && subLimitSum > 0
        ? subLimitSum
        : catSaved.limit
      : subLimitSum;

    return {
      ...cat,
      limit: finalCatLimit,
      spent: catSpent,
      count: catExpenses.length,
      isCustom,
      savedItemId: catSaved?.id,
      subCategories,
    };
  });
}

export function createSafeNodeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}${rand}`;
}
