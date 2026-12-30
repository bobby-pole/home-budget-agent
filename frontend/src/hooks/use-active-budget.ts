import { useQuery } from "@tanstack/react-query";
import { useOptionalAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import type { UserBudgetRead } from "@/client";

export function useActiveBudget() {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const activeBudgetId = auth?.activeBudgetId ?? null;

  const { data: budgets = [], isLoading } = useQuery<UserBudgetRead[]>({
    queryKey: ["my-budgets"],
    queryFn: () =>
      typeof api.getMyBudgets === "function"
        ? api.getMyBudgets()
        : Promise.resolve([]),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const resolvedActiveBudgetId =
    activeBudgetId ?? user?.default_budget_id ?? budgets[0]?.id ?? null;

  const activeBudget =
    budgets.find((b) => b.id === resolvedActiveBudgetId) ?? budgets[0] ?? null;

  const secondaryBudgets = budgets.filter((b) => b.id !== activeBudget?.id);
  const isBillsOnly = activeBudget?.budget_mode === "bills_only";

  return {
    budgets,
    activeBudget,
    resolvedActiveBudgetId,
    secondaryBudgets,
    isBillsOnly,
    isLoading,
    switchBudget: auth?.switchBudget ?? (() => {}),
  };
}
