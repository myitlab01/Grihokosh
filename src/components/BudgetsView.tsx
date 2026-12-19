import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  VALIDATION_LIMITS,
  type BudgetItem,
  type CategoryKey,
  type CategoryLimits,
  type CurrencyCode,
  type DefaultCategoryKey,
  type Expense,
  type MonthlyBudget,
} from '../types/budget';
import {
  CATEGORIES,
  CATEGORY_MAP,
  DEFAULT_CATEGORY_LIMITS,
  EMPTY_CATEGORY_LIMITS,
  formatMoney,
  formatMonthLabelBn,
  toBnDigits,
} from '../utils/formatters';
import {
  buildMergedBudgetTree,
  createSafeNodeId,
  DEFAULT_3LEVEL_TREE,
  type CategoryTreeNode,
  type SubCategoryNode,
  type SubSubCategoryNode,
} from '../utils/budgetHierarchy';
import {
  deleteOrHideBudgetNode,
  saveBudgetItem,
  saveMonthlyBudget,
} from '../firebase/budgetService';
import { AmountCalculatorModal } from './AmountCalculatorModal';

interface BudgetsViewProps {
  uid: string;
  selectedMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
  budgets: MonthlyBudget[];
  budgetItems: BudgetItem[];
  expenses: Expense[];
  currency: CurrencyCode;
}

const DEFAULT_KEYS = new Set<string>(CATEGORIES.map((c) => c.key));

export function BudgetsView({
  uid,
  selectedMonthKey,
  onSelectMonth,
  budgets,
  budgetItems,
  expenses,
  currency,
}: BudgetsViewProps) {
  const existingBudget = useMemo(
    () => budgets.find((b) => b.monthKey === selectedMonthKey),
    [budgets, selectedMonthKey],
  );

  const [limits, setLimits] = useState<CategoryLimits>({ ...DEFAULT_CATEGORY_LIMITS });
  const budgetNotes = existingBudget?.notes || '';
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Expanded states for 3-level hierarchy editor
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const [expandedSubs, setExpandedSubs] = useState<Record<string, boolean>>({});
  const [addingTarget, setAddingTarget] = useState<{
    level: 1 | 2 | 3;
    categoryKey: CategoryKey;
    parentId: string;
  } | null>(null);
  const [newNodeName, setNewNodeName] = useState('');
  const [newNodeLimit, setNewNodeLimit] = useState('');
  const [renamingTarget, setRenamingTarget] = useState<{
    level: 1 | 2 | 3;
    categoryKey: CategoryKey;
    nodeId: string;
    parentId: string;
    currentName: string;
    defaultName?: string;
    limit: number;
    existingItemId?: string;
  } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [nodeSaving, setNodeSaving] = useState<string | null>(null);
  const [liveSubFromChildren, setLiveSubFromChildren] = useState<Record<string, number>>({});
  const [liveCustomCatLimits, setLiveCustomCatLimits] = useState<Record<string, number>>({});
  const [calcTarget, setCalcTarget] = useState<
    | { kind: 'default_cat'; categoryKey: DefaultCategoryKey; currentValue: string }
    | {
        kind: 'node_limit';
        cat: CategoryTreeNode;
        level: 1 | 2 | 3;
        nodeId: string;
        parentId: string;
        name: string;
        previousLimit: number;
        existingItemId?: string;
        currentValue: string;
      }
    | { kind: 'new_node'; currentValue: string }
    | null
  >(null);

  const limitsRef = useRef<CategoryLimits>(limits);
  limitsRef.current = limits;
  const liveSubLimitsRef = useRef<Record<string, number>>({});
  const liveSubSubLimitsRef = useRef<Record<string, number>>({});
  const prevMonthKeyRef = useRef<string>(selectedMonthKey);

  const clearLiveDrafts = () => {
    liveSubLimitsRef.current = {};
    liveSubSubLimitsRef.current = {};
    setLiveSubFromChildren({});
    setLiveCustomCatLimits({});
  };

  useEffect(() => {
    setError(null);
    setSavedToast(false);
    if (prevMonthKeyRef.current !== selectedMonthKey) {
      prevMonthKeyRef.current = selectedMonthKey;
      clearLiveDrafts();
    }
    const treeForInit = buildMergedBudgetTree(
      selectedMonthKey,
      existingBudget,
      budgetItems,
      expenses,
    );
    const nextLimits: CategoryLimits = existingBudget
      ? { ...existingBudget.categoryLimits }
      : { ...EMPTY_CATEGORY_LIMITS };
    for (const node of treeForInit) {
      if (!node.isCustom && DEFAULT_KEYS.has(node.key)) {
        if (!existingBudget || nextLimits[node.key as DefaultCategoryKey] === 0) {
          if (node.limit > 0) {
            nextLimits[node.key as DefaultCategoryKey] = node.limit;
          }
        }
      }
    }
    limitsRef.current = nextLimits;
    setLimits(nextLimits);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingBudget, selectedMonthKey]);

  const monthExpenses = useMemo(
    () => expenses.filter((ex) => ex.monthKey === selectedMonthKey),
    [expenses, selectedMonthKey],
  );

  const budgetTree = useMemo(
    () => buildMergedBudgetTree(selectedMonthKey, existingBudget, budgetItems, expenses),
    [selectedMonthKey, existingBudget, budgetItems, expenses],
  );

  const totalBudgetSum = useMemo(() => {
    let total = 0;
    for (const cat of budgetTree) {
      if (cat.isCustom) {
        total += Number(liveCustomCatLimits[cat.key] ?? cat.limit) || 0;
      } else {
        total += Number(limits[cat.key as DefaultCategoryKey]) || 0;
      }
    }
    return total;
  }, [budgetTree, limits, liveCustomCatLimits]);

  const totalSpent = useMemo(
    () => monthExpenses.reduce((sum, ex) => sum + ex.amount, 0),
    [monthExpenses],
  );

  const handleLimitChange = (key: DefaultCategoryKey, raw: string) => {
    const num = Number(raw);
    setLimits((prev) => ({
      ...prev,
      [key]: Number.isFinite(num) && num >= 0 ? num : 0,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedToast(false);
    try {
      await saveMonthlyBudget(
        uid,
        selectedMonthKey,
        totalBudgetSum,
        limits,
        budgetNotes,
        Boolean(existingBudget),
      );
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বাজেট সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const syncParentCategoryLimit = async (
    targetCat: CategoryTreeNode,
    newCatLimit: number,
  ) => {
    if (!targetCat.isCustom && DEFAULT_KEYS.has(targetCat.key)) {
      const nextLimits: CategoryLimits = {
        ...limitsRef.current,
        [targetCat.key]: newCatLimit,
      };
      limitsRef.current = nextLimits;
      setLimits(nextLimits);

      if (existingBudget) {
        const updatedTotal = budgetTree.reduce((sum, cat) => {
          if (cat.key === targetCat.key) return sum + newCatLimit;
          return (
            sum +
            (cat.isCustom
              ? Number(liveCustomCatLimits[cat.key] ?? cat.limit) || 0
              : Number(nextLimits[cat.key as DefaultCategoryKey]) || 0)
          );
        }, 0);
        await saveMonthlyBudget(
          uid,
          selectedMonthKey,
          updatedTotal,
          nextLimits,
          budgetNotes,
          true,
        );
      }
    } else {
      setLiveCustomCatLimits((prev) => {
        const next = { ...prev };
        delete next[targetCat.key];
        return next;
      });
      await saveBudgetItem(uid, {
        monthKey: selectedMonthKey,
        categoryKey: targetCat.key,
        nodeId: targetCat.key,
        parentId: 'root',
        level: 1,
        name: targetCat.label,
        limit: newCatLimit,
        existingItemId: targetCat.savedItemId,
      });

      if (existingBudget) {
        const currentLimits = limitsRef.current;
        const updatedTotal = budgetTree.reduce((sum, cat) => {
          if (cat.key === targetCat.key) return sum + newCatLimit;
          return (
            sum +
            (cat.isCustom
              ? Number(liveCustomCatLimits[cat.key] ?? cat.limit) || 0
              : Number(currentLimits[cat.key as DefaultCategoryKey]) || 0)
          );
        }, 0);
        await saveMonthlyBudget(
          uid,
          selectedMonthKey,
          updatedTotal,
          currentLimits,
          budgetNotes,
          true,
        );
      }
    }
  };

  const handleLiveNodeLimitChange = (
    cat: CategoryTreeNode,
    level: 2 | 3,
    nodeId: string,
    parentId: string,
    rawValue: string,
  ) => {
    const parsed = Number(rawValue || 0);
    const cleanVal = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;

    if (level === 2) {
      liveSubLimitsRef.current = {
        ...liveSubLimitsRef.current,
        [nodeId]: cleanVal,
      };
      const newCatLimit = cat.subCategories.reduce(
        (sum, sub) => sum + (liveSubLimitsRef.current[sub.id] ?? sub.limit),
        0,
      );
      if (!cat.isCustom && DEFAULT_KEYS.has(cat.key)) {
        const nextLimits: CategoryLimits = {
          ...limitsRef.current,
          [cat.key]: newCatLimit,
        };
        limitsRef.current = nextLimits;
        setLimits(nextLimits);
      } else {
        setLiveCustomCatLimits((prev) => ({ ...prev, [cat.key]: newCatLimit }));
      }
      return;
    }

    const parentSub = cat.subCategories.find((s) => s.id === parentId);
    if (!parentSub) return;
    liveSubSubLimitsRef.current = {
      ...liveSubSubLimitsRef.current,
      [nodeId]: cleanVal,
    };
    const newSubLimit = parentSub.children.reduce(
      (sum, ssc) => sum + (liveSubSubLimitsRef.current[ssc.id] ?? ssc.limit),
      0,
    );
    liveSubLimitsRef.current = {
      ...liveSubLimitsRef.current,
      [parentSub.id]: newSubLimit,
    };
    setLiveSubFromChildren((prev) => ({ ...prev, [parentSub.id]: newSubLimit }));

    const newCatLimit = cat.subCategories.reduce(
      (sum, sub) => sum + (liveSubLimitsRef.current[sub.id] ?? sub.limit),
      0,
    );
    if (!cat.isCustom && DEFAULT_KEYS.has(cat.key)) {
      const nextLimits: CategoryLimits = {
        ...limitsRef.current,
        [cat.key]: newCatLimit,
      };
      limitsRef.current = nextLimits;
      setLimits(nextLimits);
    } else {
      setLiveCustomCatLimits((prev) => ({ ...prev, [cat.key]: newCatLimit }));
    }
  };

  const handleSaveNodeLimit = async (params: {
    categoryKey: CategoryKey;
    nodeId: string;
    parentId: string;
    level: 1 | 2 | 3;
    name: string;
    limit: number;
    existingItemId?: string;
  }) => {
    setNodeSaving(params.nodeId);
    setError(null);
    try {
      const targetCat = budgetTree.find((c) => c.key === params.categoryKey);

      if (params.level === 2 && targetCat) {
        liveSubLimitsRef.current = {
          ...liveSubLimitsRef.current,
          [params.nodeId]: params.limit,
        };
        const newCatLimit = targetCat.subCategories.reduce(
          (sum, sub) =>
            sum +
            (sub.id === params.nodeId
              ? params.limit
              : liveSubLimitsRef.current[sub.id] ?? sub.limit),
          0,
        );
        if (!targetCat.isCustom && DEFAULT_KEYS.has(targetCat.key)) {
          const nextLimits: CategoryLimits = {
            ...limitsRef.current,
            [targetCat.key]: newCatLimit,
          };
          limitsRef.current = nextLimits;
          setLimits(nextLimits);
        }
        await saveBudgetItem(uid, {
          monthKey: selectedMonthKey,
          ...params,
        });
        await syncParentCategoryLimit(targetCat, newCatLimit);
        return;
      }

      if (params.level === 3 && targetCat) {
        const parentSub = targetCat.subCategories.find((s) => s.id === params.parentId);
        if (parentSub) {
          liveSubSubLimitsRef.current = {
            ...liveSubSubLimitsRef.current,
            [params.nodeId]: params.limit,
          };
          const newSubLimit = parentSub.children.reduce(
            (sum, ssc) =>
              sum +
              (ssc.id === params.nodeId
                ? params.limit
                : liveSubSubLimitsRef.current[ssc.id] ?? ssc.limit),
            0,
          );
          liveSubLimitsRef.current = {
            ...liveSubLimitsRef.current,
            [parentSub.id]: newSubLimit,
          };
          const newCatLimit = targetCat.subCategories.reduce(
            (sum, sub) =>
              sum +
              (sub.id === parentSub.id
                ? newSubLimit
                : liveSubLimitsRef.current[sub.id] ?? sub.limit),
            0,
          );
          if (!targetCat.isCustom && DEFAULT_KEYS.has(targetCat.key)) {
            const nextLimits: CategoryLimits = {
              ...limitsRef.current,
              [targetCat.key]: newCatLimit,
            };
            limitsRef.current = nextLimits;
            setLimits(nextLimits);
          }

          await saveBudgetItem(uid, {
            monthKey: selectedMonthKey,
            ...params,
          });
          setLiveSubFromChildren((prev) => {
            const next = { ...prev };
            delete next[parentSub.id];
            return next;
          });
          await saveBudgetItem(uid, {
            monthKey: selectedMonthKey,
            categoryKey: targetCat.key,
            nodeId: parentSub.id,
            parentId: targetCat.key,
            level: 2,
            name: parentSub.name,
            limit: newSubLimit,
            existingItemId: parentSub.savedItemId,
          });
          await syncParentCategoryLimit(targetCat, newCatLimit);
          return;
        }
      }

      await saveBudgetItem(uid, {
        monthKey: selectedMonthKey,
        ...params,
      });

      if (params.level === 1 && existingBudget) {
        const updatedTotal = budgetTree.reduce((sum, cat) => {
          if (cat.key === params.nodeId) return sum + params.limit;
          return (
            sum +
            (cat.isCustom
              ? Number(cat.limit) || 0
              : Number(limitsRef.current[cat.key as DefaultCategoryKey]) || 0)
          );
        }, 0);
        await saveMonthlyBudget(
          uid,
          selectedMonthKey,
          updatedTotal,
          limitsRef.current,
          budgetNotes,
          true,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বাজেট সেভ করা যায়নি।');
    } finally {
      setNodeSaving(null);
    }
  };

  const handleCreateCustomNode = async (e: FormEvent) => {
    e.preventDefault();
    if (!addingTarget || !newNodeName.trim()) return;
    const prefix = addingTarget.level === 1 ? 'cat' : addingTarget.level === 2 ? 'sub' : 'ssc';
    const nodeId = createSafeNodeId(prefix);
    const parsedLimit = Number(newNodeLimit || 0);
    const cleanLimit = Number.isFinite(parsedLimit) && parsedLimit >= 0 ? parsedLimit : 0;
    const categoryKey = addingTarget.level === 1 ? nodeId : addingTarget.categoryKey;
    const parentId = addingTarget.level === 1 ? 'root' : addingTarget.parentId;

    setNodeSaving(nodeId);
    setError(null);
    try {
      await saveBudgetItem(uid, {
        monthKey: selectedMonthKey,
        categoryKey,
        nodeId,
        parentId,
        level: addingTarget.level,
        name: newNodeName.trim(),
        limit: cleanLimit,
      });

      if (addingTarget.level === 1) {
        setExpandedCats((p) => ({ ...p, [nodeId]: true }));
        if (existingBudget) {
          await saveMonthlyBudget(
            uid,
            selectedMonthKey,
            totalBudgetSum + cleanLimit,
            limitsRef.current,
            budgetNotes,
            true,
          );
        }
      } else if (addingTarget.level === 2) {
        setExpandedCats((p) => ({ ...p, [categoryKey]: true }));
        setExpandedSubs((p) => ({ ...p, [nodeId]: true }));

        const targetCat = budgetTree.find((c) => c.key === categoryKey);
        if (targetCat) {
          liveSubLimitsRef.current = {
            ...liveSubLimitsRef.current,
            [nodeId]: cleanLimit,
          };
          const currentSubSum = targetCat.subCategories.reduce(
            (sum, sub) => sum + (liveSubLimitsRef.current[sub.id] ?? sub.limit),
            0,
          );
          if (cleanLimit > 0 || currentSubSum > 0) {
            await syncParentCategoryLimit(targetCat, currentSubSum + cleanLimit);
          }
        }
      } else {
        setExpandedSubs((p) => ({ ...p, [parentId]: true }));

        const targetCat = budgetTree.find((c) => c.key === categoryKey);
        const parentSub = targetCat?.subCategories.find((s) => s.id === parentId);
        if (targetCat && parentSub) {
          liveSubSubLimitsRef.current = {
            ...liveSubSubLimitsRef.current,
            [nodeId]: cleanLimit,
          };
          const currentChildrenSum = parentSub.children.reduce(
            (sum, ssc) => sum + (liveSubSubLimitsRef.current[ssc.id] ?? ssc.limit),
            0,
          );
          if (cleanLimit > 0 || currentChildrenSum > 0) {
            const newSubLimit = currentChildrenSum + cleanLimit;
            liveSubLimitsRef.current = {
              ...liveSubLimitsRef.current,
              [parentSub.id]: newSubLimit,
            };
            await saveBudgetItem(uid, {
              monthKey: selectedMonthKey,
              categoryKey: targetCat.key,
              nodeId: parentSub.id,
              parentId: targetCat.key,
              level: 2,
              name: parentSub.name,
              limit: newSubLimit,
              existingItemId: parentSub.savedItemId,
            });
            const newCatLimit = targetCat.subCategories.reduce(
              (sum, sub) =>
                sum +
                (sub.id === parentSub.id
                  ? newSubLimit
                  : liveSubLimitsRef.current[sub.id] ?? sub.limit),
              0,
            );
            await syncParentCategoryLimit(targetCat, newCatLimit);
          }
        }
      }

      setAddingTarget(null);
      setNewNodeName('');
      setNewNodeLimit('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'নতুন খাত যোগ করা যায়নি।');
    } finally {
      setNodeSaving(null);
    }
  };

  const handleDeleteCategory = async (cat: CategoryTreeNode) => {
    setNodeSaving(cat.key);
    setError(null);
    try {
      const childSavedItemIds = budgetItems
        .filter(
          (i) =>
            i.monthKey === selectedMonthKey &&
            i.categoryKey === cat.key &&
            i.id !== cat.savedItemId,
        )
        .map((i) => i.id);

      await deleteOrHideBudgetNode(uid, {
        monthKey: selectedMonthKey,
        categoryKey: cat.key,
        nodeId: cat.key,
        parentId: 'root',
        level: 1,
        name: cat.label,
        isCustom: cat.isCustom,
        savedItemId: cat.savedItemId,
        childSavedItemIds,
      });

      const nextLimits: CategoryLimits = { ...limits };
      if (!cat.isCustom && DEFAULT_KEYS.has(cat.key)) {
        nextLimits[cat.key as DefaultCategoryKey] = 0;
        setLimits(nextLimits);
      }

      if (existingBudget) {
        const nextTotal = budgetTree
          .filter((c) => c.key !== cat.key)
          .reduce(
            (sum, c) =>
              sum +
              (c.isCustom ? Number(c.limit) || 0 : Number(nextLimits[c.key as DefaultCategoryKey]) || 0),
            0,
          );
        await saveMonthlyBudget(uid, selectedMonthKey, nextTotal, nextLimits, budgetNotes, true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ক্যাটাগরিটি মুছে ফেলা যায়নি।');
    } finally {
      setNodeSaving(null);
    }
  };

  const handleDeleteSubCategory = async (cat: CategoryTreeNode, sub: SubCategoryNode) => {
    setNodeSaving(sub.id);
    setError(null);
    try {
      const removedLimit = liveSubLimitsRef.current[sub.id] ?? sub.limit;
      const nextSubMap = { ...liveSubLimitsRef.current };
      delete nextSubMap[sub.id];
      liveSubLimitsRef.current = nextSubMap;

      const childSavedItemIds = budgetItems
        .filter(
          (i) =>
            i.monthKey === selectedMonthKey &&
            i.categoryKey === cat.key &&
            i.parentId === sub.id &&
            i.level === 3,
        )
        .map((i) => i.id);

      await deleteOrHideBudgetNode(uid, {
        monthKey: selectedMonthKey,
        categoryKey: cat.key,
        nodeId: sub.id,
        parentId: cat.key,
        level: 2,
        name: sub.name,
        isCustom: sub.isCustom,
        savedItemId: sub.savedItemId,
        childSavedItemIds,
      });

      const remainingSubs = cat.subCategories.filter((s) => s.id !== sub.id);
      const remainingSum = remainingSubs.reduce(
        (sum, s) => sum + (liveSubLimitsRef.current[s.id] ?? s.limit),
        0,
      );
      const hasAnySavedSubs = remainingSubs.some((s) => Boolean(s.savedItemId));
      if (removedLimit > 0 || remainingSum > 0 || hasAnySavedSubs) {
        await syncParentCategoryLimit(cat, remainingSum);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সাব-ক্যাটাগরিটি মুছে ফেলা যায়নি।');
    } finally {
      setNodeSaving(null);
    }
  };

  const handleDeleteSubSubCategory = async (
    cat: CategoryTreeNode,
    sub: SubCategoryNode,
    ssc: SubSubCategoryNode,
  ) => {
    setNodeSaving(ssc.id);
    setError(null);
    try {
      const removedLimit = liveSubSubLimitsRef.current[ssc.id] ?? ssc.limit;
      const nextSscMap = { ...liveSubSubLimitsRef.current };
      delete nextSscMap[ssc.id];
      liveSubSubLimitsRef.current = nextSscMap;

      await deleteOrHideBudgetNode(uid, {
        monthKey: selectedMonthKey,
        categoryKey: cat.key,
        nodeId: ssc.id,
        parentId: sub.id,
        level: 3,
        name: ssc.name,
        isCustom: ssc.isCustom,
        savedItemId: ssc.savedItemId,
        childSavedItemIds: [],
      });

      const remainingChildrenSum = sub.children
        .filter((c) => c.id !== ssc.id)
        .reduce((sum, c) => sum + (liveSubSubLimitsRef.current[c.id] ?? c.limit), 0);

      if (removedLimit > 0 || remainingChildrenSum > 0) {
        liveSubLimitsRef.current = {
          ...liveSubLimitsRef.current,
          [sub.id]: remainingChildrenSum,
        };
        setLiveSubFromChildren((prev) => {
          const next = { ...prev };
          delete next[sub.id];
          return next;
        });
        await saveBudgetItem(uid, {
          monthKey: selectedMonthKey,
          categoryKey: cat.key,
          nodeId: sub.id,
          parentId: cat.key,
          level: 2,
          name: sub.name,
          limit: remainingChildrenSum,
          existingItemId: sub.savedItemId,
        });
        const newCatLimit = cat.subCategories.reduce(
          (sum, s) =>
            sum +
            (s.id === sub.id
              ? remainingChildrenSum
              : liveSubLimitsRef.current[s.id] ?? s.limit),
          0,
        );
        await syncParentCategoryLimit(cat, newCatLimit);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'উপ-সাব-ক্যাটাগরিটি মুছে ফেলা যায়নি।');
    } finally {
      setNodeSaving(null);
    }
  };

  const getDefaultNodeName = (
    level: 1 | 2 | 3,
    categoryKey: CategoryKey,
    nodeId: string,
    parentId: string,
  ): string | undefined => {
    if (level === 1) {
      return CATEGORY_MAP[nodeId]?.label;
    }
    const defaultSubs = DEFAULT_3LEVEL_TREE[categoryKey as DefaultCategoryKey];
    if (!defaultSubs) return undefined;
    if (level === 2) {
      return defaultSubs.find((s) => s.id === nodeId)?.name;
    }
    const parentSub = defaultSubs.find((s) => s.id === parentId);
    return parentSub?.children.find((ssc) => ssc.id === nodeId)?.name;
  };

  const openRenameModal = (params: {
    level: 1 | 2 | 3;
    categoryKey: CategoryKey;
    nodeId: string;
    parentId: string;
    currentName: string;
    limit: number;
    existingItemId?: string;
  }) => {
    const defaultName = getDefaultNodeName(
      params.level,
      params.categoryKey,
      params.nodeId,
      params.parentId,
    );
    setRenamingTarget({ ...params, defaultName });
    setRenameValue(params.currentName);
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!renamingTarget) return;
    const trimmed = renameValue.trim().slice(0, VALIDATION_LIMITS.MAX_NODE_NAME_LENGTH);
    if (!trimmed) {
      setError('ক্যাটাগরির নাম খালি রাখা যাবে না।');
      return;
    }
    if (trimmed === renamingTarget.currentName) {
      setRenamingTarget(null);
      setRenameValue('');
      return;
    }

    setNodeSaving(renamingTarget.nodeId);
    setError(null);
    try {
      await saveBudgetItem(uid, {
        monthKey: selectedMonthKey,
        categoryKey: renamingTarget.categoryKey,
        nodeId: renamingTarget.nodeId,
        parentId: renamingTarget.parentId,
        level: renamingTarget.level,
        name: trimmed,
        limit: renamingTarget.limit,
        existingItemId: renamingTarget.existingItemId,
      });
      setRenamingTarget(null);
      setRenameValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ক্যাটাগরির নাম পরিবর্তন করা যায়নি।');
    } finally {
      setNodeSaving(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 3-Level Budget Editor */}
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl shadow-[0_14px_34px_-10px_rgba(15,23,42,0.14),0_6px_16px_-6px_rgba(15,118,110,0.1)] overflow-hidden">
          <form onSubmit={handleSubmit}>
            <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 via-white to-[#CCFBF1]/35 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.06)] space-y-3">
              <div className="flex justify-center">
                <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0F766E] bg-[#CCFBF1]/80 border border-[#0F766E]/20 rounded-xl px-5 py-1.5 text-center shadow-xs">
                  {`বাজেট-${formatMonthLabelBn(selectedMonthKey)}`}
                </h3>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setAddingTarget({
                      level: 1,
                      categoryKey: '',
                      parentId: 'root',
                    });
                    setNewNodeName('');
                    setNewNodeLimit('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  নতুন মূল ক্যাটাগরি
                </button>
                <div className="text-right ml-auto">
                  <span className="text-xs text-slate-500 mr-1.5">মোট:</span>
                  <span className="text-base font-mono font-bold tabular-nums text-slate-900">
                    {formatMoney(totalBudgetSum, currency)}
                  </span>
                </div>
              </div>
            </div>

            {error && (
              <div className="mx-5 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="divide-y divide-slate-200">
              {budgetTree.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-700">
                    এই মাসে কোনো সক্রিয় ক্যাটাগরি নেই।
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingTarget({
                        level: 1,
                        categoryKey: '',
                        parentId: 'root',
                      });
                      setNewNodeName('');
                      setNewNodeLimit('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    নতুন মূল ক্যাটাগরি যোগ করুন
                  </button>
                </div>
              ) : (
                budgetTree.map((cat) => {
                  const customDisplayLimit = liveCustomCatLimits[cat.key] ?? cat.limit;
                  const limitVal = cat.isCustom
                    ? customDisplayLimit
                    : limits[cat.key as DefaultCategoryKey] || 0;
                  const spentVal = cat.spent;
                  const pct =
                    limitVal > 0
                      ? Math.min(100, Math.round((spentVal / limitVal) * 100))
                      : spentVal > 0
                      ? 100
                      : 0;
                  const isOver = limitVal > 0 ? spentVal > limitVal : spentVal > 0;
                  const isWarn = !isOver && limitVal > 0 && spentVal >= limitVal * 0.8;
                  const catOpen = Boolean(expandedCats[cat.key]);

                  return (
                    <div key={cat.key}>
                      {/* Level 1 Category Row */}
                      <div className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center hover:bg-slate-50/70 transition-colors">
                        <div className="sm:col-span-5 space-y-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCats((p) => ({ ...p, [cat.key]: !p[cat.key] }))
                              }
                              className="inline-flex items-center gap-2 min-w-0 text-left group cursor-pointer"
                              aria-label={`${cat.label} সাব-ক্যাটাগরি`}
                              aria-expanded={catOpen}
                            >
                              <span className="p-1 text-slate-500 group-hover:text-slate-900 group-hover:bg-slate-100 rounded shrink-0">
                                {catOpen ? (
                                  <ChevronDown className="w-4 h-4" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </span>
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: cat.color }}
                              />
                              <span className="text-sm font-semibold text-slate-900 truncate">
                                {cat.label}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={nodeSaving === cat.key}
                              onClick={() =>
                                openRenameModal({
                                  level: 1,
                                  categoryKey: cat.key,
                                  nodeId: cat.key,
                                  parentId: 'root',
                                  currentName: cat.label,
                                  limit: limitVal,
                                  existingItemId: cat.savedItemId,
                                })
                              }
                              className="p-1 text-slate-400 hover:text-[#0F766E] hover:bg-slate-100 rounded transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                              aria-label={`${cat.label} নাম পরিবর্তন করুন`}
                              title={`${cat.label} রিনেম করুন`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="pl-7 flex items-center gap-2 text-xs text-slate-500">
                            <span>খরচ: {formatMoney(spentVal, currency)}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                isOver
                                  ? 'text-red-700 font-medium'
                                  : isWarn
                                  ? 'text-amber-700 font-medium'
                                  : 'text-emerald-700 font-medium'
                              }
                            >
                              {toBnDigits(pct)}%
                            </span>
                          </div>
                        </div>

                        <div className="sm:col-span-3">
                          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: isOver
                                  ? '#DC2626'
                                  : isWarn
                                  ? '#D97706'
                                  : cat.color,
                              }}
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-4 flex items-center gap-2">
                          <label className="sr-only" htmlFor={`limit-${cat.key}`}>
                            {cat.label} বাজেট
                          </label>
                          {cat.isCustom ? (
                            <input
                              key={`${selectedMonthKey}-${cat.key}-${customDisplayLimit}`}
                              id={`limit-${cat.key}`}
                              type="text"
                              inputMode="none"
                              readOnly
                              value={customDisplayLimit || ''}
                              onClick={() =>
                                setCalcTarget({
                                  kind: 'node_limit',
                                  cat,
                                  level: 1,
                                  nodeId: cat.key,
                                  parentId: 'root',
                                  name: cat.label,
                                  previousLimit: cat.limit,
                                  existingItemId: cat.savedItemId,
                                  currentValue: customDisplayLimit ? String(customDisplayLimit) : '',
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setCalcTarget({
                                    kind: 'node_limit',
                                    cat,
                                    level: 1,
                                    nodeId: cat.key,
                                    parentId: 'root',
                                    name: cat.label,
                                    previousLimit: cat.limit,
                                    existingItemId: cat.savedItemId,
                                    currentValue: customDisplayLimit
                                      ? String(customDisplayLimit)
                                      : '',
                                  });
                                }
                              }}
                              placeholder="০"
                              className="w-full px-3 py-2 text-sm text-right font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E] cursor-pointer"
                            />
                          ) : (
                            <input
                              id={`limit-${cat.key}`}
                              type="text"
                              inputMode="none"
                              readOnly
                              value={limitVal === 0 ? '' : limitVal}
                              onClick={() =>
                                setCalcTarget({
                                  kind: 'default_cat',
                                  categoryKey: cat.key as DefaultCategoryKey,
                                  currentValue: limitVal === 0 ? '' : String(limitVal),
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setCalcTarget({
                                    kind: 'default_cat',
                                    categoryKey: cat.key as DefaultCategoryKey,
                                    currentValue: limitVal === 0 ? '' : String(limitVal),
                                  });
                                }
                              }}
                              placeholder="০"
                              className="w-full px-3 py-2 text-sm text-right font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E] cursor-pointer"
                            />
                          )}
                          <button
                            type="button"
                            disabled={nodeSaving === cat.key}
                            onClick={() => void handleDeleteCategory(cat)}
                            className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                            aria-label={`${cat.label} ক্যাটাগরি মুছুন`}
                            title={`${cat.label} ক্যাটাগরি মুছুন`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Level 2 Sub-Categories */}
                      {catOpen && (
                        <div className="bg-slate-50/70 border-t border-slate-100 divide-y divide-slate-100">
                          {cat.subCategories.map((sub) => {
                            const subOpen = Boolean(expandedSubs[sub.id]);
                            return (
                              <div key={sub.id}>
                                <div className="pl-4 sm:pl-10 pr-4 sm:pr-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedSubs((p) => ({ ...p, [sub.id]: !p[sub.id] }))
                                      }
                                      className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white rounded cursor-pointer"
                                      aria-label={`${sub.name} উপ-খাত`}
                                    >
                                      {subOpen ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <span className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                                      {sub.name}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={nodeSaving === sub.id}
                                      onClick={() =>
                                        openRenameModal({
                                          level: 2,
                                          categoryKey: cat.key,
                                          nodeId: sub.id,
                                          parentId: cat.key,
                                          currentName: sub.name,
                                          limit: sub.limit,
                                          existingItemId: sub.savedItemId,
                                        })
                                      }
                                      className="p-1 text-slate-400 hover:text-[#0F766E] hover:bg-white rounded transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                                      aria-label={`${sub.name} নাম পরিবর্তন করুন`}
                                      title={`${sub.name} রিনেম করুন`}
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <span className="text-[11px] text-slate-500 shrink-0">
                                      (খরচ: {formatMoney(sub.spent, currency)})
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    {(() => {
                                      const subDisplayLimit =
                                        liveSubFromChildren[sub.id] ?? sub.limit;
                                      return (
                                        <input
                                          key={`${selectedMonthKey}-${sub.id}-${subDisplayLimit}`}
                                          type="text"
                                          inputMode="none"
                                          readOnly
                                          value={subDisplayLimit || ''}
                                          onClick={() =>
                                            setCalcTarget({
                                              kind: 'node_limit',
                                              cat,
                                              level: 2,
                                              nodeId: sub.id,
                                              parentId: cat.key,
                                              name: sub.name,
                                              previousLimit: sub.limit,
                                              existingItemId: sub.savedItemId,
                                              currentValue: subDisplayLimit
                                                ? String(subDisplayLimit)
                                                : '',
                                            })
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                              e.preventDefault();
                                              setCalcTarget({
                                                kind: 'node_limit',
                                                cat,
                                                level: 2,
                                                nodeId: sub.id,
                                                parentId: cat.key,
                                                name: sub.name,
                                                previousLimit: sub.limit,
                                                existingItemId: sub.savedItemId,
                                                currentValue: subDisplayLimit
                                                  ? String(subDisplayLimit)
                                                  : '',
                                              });
                                            }
                                          }}
                                          placeholder="বাজেট"
                                          className="w-20 sm:w-28 px-2 sm:px-2.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F766E] cursor-pointer"
                                        />
                                      );
                                    })()}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAddingTarget({
                                          level: 3,
                                          categoryKey: cat.key,
                                          parentId: sub.id,
                                        });
                                        setNewNodeName('');
                                        setNewNodeLimit('');
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F766E] bg-white border border-slate-200 hover:bg-[#CCFBF1]/50 rounded-md cursor-pointer whitespace-nowrap"
                                    >
                                      <Plus className="w-3 h-3" />
                                      উপ-খাত
                                    </button>
                                    <button
                                      type="button"
                                      disabled={nodeSaving === sub.id}
                                      onClick={() => void handleDeleteSubCategory(cat, sub)}
                                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                                      aria-label={`${sub.name} সাব-ক্যাটাগরি মুছুন`}
                                      title={`${sub.name} সাব-ক্যাটাগরি মুছুন`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {/* Level 3 Sub-Sub-Categories */}
                                {subOpen && (
                                  <div className="bg-white border-t border-slate-100 divide-y divide-slate-100">
                                    {sub.children.map((ssc) => (
                                      <div
                                        key={ssc.id}
                                        className="pl-6 sm:pl-20 pr-4 sm:pr-5 py-2 flex flex-wrap items-center justify-between gap-2"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className="text-slate-300 text-xs">└</span>
                                          <span className="text-xs font-medium text-slate-700 truncate">
                                            {ssc.name}
                                          </span>
                                          <button
                                            type="button"
                                            disabled={nodeSaving === ssc.id}
                                            onClick={() =>
                                              openRenameModal({
                                                level: 3,
                                                categoryKey: cat.key,
                                                nodeId: ssc.id,
                                                parentId: sub.id,
                                                currentName: ssc.name,
                                                limit: ssc.limit,
                                                existingItemId: ssc.savedItemId,
                                              })
                                            }
                                            className="p-1 text-slate-400 hover:text-[#0F766E] hover:bg-slate-100 rounded transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                                            aria-label={`${ssc.name} নাম পরিবর্তন করুন`}
                                            title={`${ssc.name} রিনেম করুন`}
                                          >
                                            <Pencil className="w-3 h-3" />
                                          </button>
                                          <span className="text-[11px] text-slate-400 shrink-0">
                                            (খরচ: {formatMoney(ssc.spent, currency)})
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-2">
                                          <input
                                            key={`${selectedMonthKey}-${ssc.id}-${ssc.limit}`}
                                            type="text"
                                            inputMode="none"
                                            readOnly
                                            value={ssc.limit || ''}
                                            onClick={() =>
                                              setCalcTarget({
                                                kind: 'node_limit',
                                                cat,
                                                level: 3,
                                                nodeId: ssc.id,
                                                parentId: sub.id,
                                                name: ssc.name,
                                                previousLimit: ssc.limit,
                                                existingItemId: ssc.savedItemId,
                                                currentValue: ssc.limit ? String(ssc.limit) : '',
                                              })
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                setCalcTarget({
                                                  kind: 'node_limit',
                                                  cat,
                                                  level: 3,
                                                  nodeId: ssc.id,
                                                  parentId: sub.id,
                                                  name: ssc.name,
                                                  previousLimit: ssc.limit,
                                                  existingItemId: ssc.savedItemId,
                                                  currentValue: ssc.limit ? String(ssc.limit) : '',
                                                });
                                              }
                                            }}
                                            placeholder="বাজেট"
                                            className="w-20 sm:w-24 px-2 py-1 text-xs text-right font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#0F766E] cursor-pointer"
                                          />
                                          {nodeSaving === ssc.id && (
                                            <span className="text-[10px] text-[#0F766E]">সেভ...</span>
                                          )}
                                          <button
                                            type="button"
                                            disabled={nodeSaving === ssc.id}
                                            onClick={() =>
                                              void handleDeleteSubSubCategory(cat, sub, ssc)
                                            }
                                            className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer disabled:opacity-50"
                                            aria-label={`${ssc.name} উপ-সাব-ক্যাটাগরি মুছুন`}
                                            title={`${ssc.name} উপ-সাব-ক্যাটাগরি মুছুন`}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          <div className="pl-10 pr-5 py-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAddingTarget({
                                  level: 2,
                                  categoryKey: cat.key,
                                  parentId: cat.key,
                                });
                                setNewNodeName('');
                                setNewNodeLimit('');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              {cat.label}-এ নতুন সাব-ক্যাটাগরি যোগ করুন
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-5 bg-slate-50 border-t border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  মোট বাজেট{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(totalBudgetSum, currency)}
                  </span>
                  <span className="mx-2 text-slate-400">·</span>
                  প্রকৃত খরচ{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(totalSpent, currency)}
                  </span>
                  <span className="mx-2 text-slate-400">·</span>
                  অবশিষ্ট{' '}
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      totalBudgetSum - totalSpent < 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(totalBudgetSum - totalSpent, currency)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {savedToast ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  <span>
                    {saving
                      ? 'সংরক্ষণ হচ্ছে...'
                      : savedToast
                      ? 'সংরক্ষিত হয়েছে'
                      : existingBudget
                      ? 'বাজেট সেভ করুন'
                      : 'মাসিক বাজেট সংরক্ষণ করুন'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* Custom Category / Sub-Category / Sub-Sub-Category Creator Modal */}
          {addingTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
              <form
                onSubmit={handleCreateCustomNode}
                className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
              >
                <h3 className="text-base font-bold text-slate-900">
                  {addingTarget.level === 1
                    ? 'নতুন মূল ক্যাটাগরি যোগ করুন'
                    : addingTarget.level === 2
                    ? 'নতুন সাব-ক্যাটাগরি যোগ করুন'
                    : 'নতুন উপ-সাব-ক্যাটাগরি যোগ করুন'}
                </h3>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    নাম
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={newNodeName}
                    onChange={(e) => setNewNodeName(e.target.value)}
                    placeholder={
                      addingTarget.level === 1
                        ? 'যেমন: পোষা প্রাণী / বিশেষ সঞ্চয়'
                        : addingTarget.level === 2
                        ? 'যেমন: ডেইরি ও বেকারি'
                        : 'যেমন: গরুর মাংস / ইলিশ মাছ'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    মাসিক বাজেট বরাদ্দ
                  </label>
                  <input
                    type="text"
                    inputMode="none"
                    readOnly
                    value={newNodeLimit}
                    onClick={() =>
                      setCalcTarget({ kind: 'new_node', currentValue: newNodeLimit })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setCalcTarget({ kind: 'new_node', currentValue: newNodeLimit });
                      }
                    }}
                    placeholder="যেমন: 2000"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E] cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddingTarget(null)}
                    className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer"
                  >
                    যোগ করুন
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Category / Sub-Category / Sub-Sub-Category Rename Modal */}
          {renamingTarget && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="rename-node-modal-title"
            >
              <form
                onSubmit={handleRenameSubmit}
                className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
              >
                <div className="space-y-1">
                  <h3 id="rename-node-modal-title" className="text-base font-bold text-slate-900">
                    {renamingTarget.level === 1
                      ? 'মূল ক্যাটাগরি রিনেম করুন'
                      : renamingTarget.level === 2
                      ? 'সাব-ক্যাটাগরি রিনেম করুন'
                      : 'উপ-সাব-ক্যাটাগরি রিনেম করুন'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {formatMonthLabelBn(selectedMonthKey)} মাসের বাজেট ও খরচের হিসাবে নতুন নামটি প্রদর্শিত হবে।
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="rename-node-input"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    নতুন নাম
                  </label>
                  <input
                    id="rename-node-input"
                    type="text"
                    required
                    autoFocus
                    maxLength={VALIDATION_LIMITS.MAX_NODE_NAME_LENGTH}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    placeholder="ক্যাটাগরির নতুন নাম লিখুন"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                  {renamingTarget.defaultName &&
                    renamingTarget.defaultName !== renameValue.trim() && (
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">
                          পূর্বনির্ধারিত নাম: {renamingTarget.defaultName}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRenameValue(renamingTarget.defaultName || '')}
                          className="inline-flex items-center gap-1 font-medium text-[#0F766E] hover:underline cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          আগের নামে ফিরুন
                        </button>
                      </div>
                    )}
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingTarget(null);
                      setRenameValue('');
                    }}
                    className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={nodeSaving === renamingTarget.nodeId || !renameValue.trim()}
                    className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {nodeSaving === renamingTarget.nodeId ? 'সংরক্ষণ হচ্ছে...' : 'নাম সংরক্ষণ করুন'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Saved Months Directory */}
        <aside className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl shadow-[0_10px_28px_-10px_rgba(15,23,42,0.1)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">সংরক্ষিত মাসিক বাজেটসমূহ</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              যেকোনো মাসে ক্লিক করে সেই মাসের বাজেট দেখুন বা সম্পাদনা করুন
            </p>
          </div>

          {budgets.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">কোনো বাজেট সংরক্ষিত নেই</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                বাম পাশের ফর্মে খাত অনুযায়ী টাকা বসিয়ে সংরক্ষণ করলে এখানে মাস অনুযায়ী তালিকা তৈরি হবে।
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {budgets.map((b) => {
                const isSelected = b.monthKey === selectedMonthKey;
                const mSpent = expenses
                  .filter((ex) => ex.monthKey === b.monthKey)
                  .reduce((s, ex) => s + ex.amount, 0);
                const pct = b.totalLimit > 0 ? Math.round((mSpent / b.totalLimit) * 100) : 0;

                return (
                  <button
                    key={b.monthKey}
                    type="button"
                    onClick={() => onSelectMonth(b.monthKey)}
                    className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#0F766E]/5' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-semibold ${
                          isSelected ? 'text-[#0F766E]' : 'text-slate-900'
                        }`}
                      >
                        {formatMonthLabelBn(b.monthKey)}
                      </span>
                      <span className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                        {formatMoney(b.totalLimit, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500 mt-1">
                      <span>খরচ: {formatMoney(mSpent, currency)}</span>
                      <span className="font-mono tabular-nums">{toBnDigits(pct)}% ব্যবহৃত</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      <AmountCalculatorModal
        isOpen={Boolean(calcTarget)}
        initialValue={calcTarget?.currentValue || ''}
        currency={currency}
        allowZero
        onApply={(value) => {
          const target = calcTarget;
          setCalcTarget(null);
          if (!target) return;

          if (target.kind === 'default_cat') {
            handleLimitChange(target.categoryKey, value === '0' ? '' : value);
            return;
          }

          if (target.kind === 'new_node') {
            setNewNodeLimit(value === '0' ? '' : value);
            return;
          }

          const val = Number(value || 0);
          if (!Number.isFinite(val) || val < 0) return;
          if (target.level === 2 || target.level === 3) {
            handleLiveNodeLimitChange(
              target.cat,
              target.level,
              target.nodeId,
              target.parentId,
              value,
            );
          }
          if (val !== target.previousLimit) {
            void handleSaveNodeLimit({
              categoryKey: target.cat.key,
              nodeId: target.nodeId,
              parentId: target.parentId,
              level: target.level,
              name: target.name,
              limit: val,
              existingItemId: target.existingItemId,
            });
          }
        }}
        onClose={() => setCalcTarget(null)}
      />
    </div>
  );
}
