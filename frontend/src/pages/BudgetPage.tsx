import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ReadyToAssignBanner } from "@/components/budget/ReadyToAssignBanner";
import { EnvelopeGroupList, type EnvelopeItem } from "@/components/budget/EnvelopeGroupList";
import { AddIncomeModal } from "@/components/budget/AddIncomeModal";
import { AllocationDrawer } from "@/components/budget/AllocationDrawer";
import { getCategoryDisplayName } from "@/lib/constants";
import { t } from "@/lib/i18n";
import { getIntlLocale } from "@/lib/dates";
import { compareMoney } from "@/lib/money";

export function BudgetPage() {
  const [isAddIncomeOpen, setIsAddIncomeOpen] = useState(false);
  const [selectedEnvelope, setSelectedEnvelope] = useState<EnvelopeItem | null>(null);

  const now = new Date();
  const curMonth = now.getMonth();
  const curYear = now.getFullYear();
  const monthName = now.toLocaleString(getIntlLocale(), { month: "long" });
  const capitalizedMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);

  const { data: categories = [], isLoading: isCategoriesLoading } = useQuery({
    queryKey: ["categories"],
    queryFn: api.getCategories,
  });

  const { data: budgetSummary, isLoading: isBudgetLoading } = useQuery({
    queryKey: ["budget-summary", curYear, curMonth + 1],
    queryFn: () => api.getBudgetSummary(curYear, curMonth + 1),
  });

  const isLoading = isCategoriesLoading || isBudgetLoading;

  const totalIncome = budgetSummary?.total_income ?? "0.00";
  const totalPlanned = budgetSummary?.total_planned ?? "0.00";

  const envelopes: EnvelopeItem[] = categories.map(cat => {
    const summaryItem = (budgetSummary?.categories ?? []).find(c => c.category_id === cat.id);
    const displayName = getCategoryDisplayName(cat);
    return {
      categoryId: cat.id,
      categoryName: displayName,
      planned: summaryItem?.planned ?? "0.00",
      spent: summaryItem?.spent ?? "0.00",
      remaining: summaryItem?.remaining ?? "0.00",
      icon: cat.icon ?? "coins",
      color: cat.color ?? "#3b82f6",
    };
  }).sort((a, b) => {
    const cmp = compareMoney(b.planned, a.planned);
    if (cmp !== 0) {
      return cmp;
    }
    return a.categoryName.localeCompare(b.categoryName);
  });

  return (
    <div className="px-4 pt-1 pb-6 md:px-7 max-w-6xl mx-auto space-y-6">
      {/* Month subtitle (H1 is rendered in DashboardHeader) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <p className="font-display text-lg font-semibold text-foreground">
            {t("budget.page.title_prefix")} {capitalizedMonth} {curYear}
          </p>
          <p className="text-sm text-muted-foreground">{t("budget.page.subtitle")}</p>
        </div>
      </div>

      <ReadyToAssignBanner 
        totalIncome={totalIncome} 
        totalPlanned={totalPlanned} 
        onAddIncome={() => setIsAddIncomeOpen(true)} 
      />

      <EnvelopeGroupList 
        items={envelopes} 
        isLoading={isLoading} 
        onEnvelopeClick={setSelectedEnvelope}
        year={curYear}
        month={curMonth + 1}
      />

      <AddIncomeModal 
        open={isAddIncomeOpen} 
        onOpenChange={setIsAddIncomeOpen} 
      />

      <AllocationDrawer 
        open={!!selectedEnvelope} 
        onOpenChange={(open) => !open && setSelectedEnvelope(null)}
        categoryId={selectedEnvelope?.categoryId ?? null}
        categoryName={selectedEnvelope?.categoryName ?? ""}
        categoryIcon={selectedEnvelope?.icon ?? "coins"}
        currentPlanned={selectedEnvelope?.planned ?? "0.00"}
        year={curYear}
        month={curMonth + 1}
      />
    </div>
  );
}
