import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  Loader2,
  ScanLine,
  Upload,
  Calendar,
  Landmark,
  Inbox,
  ChevronRight,
  Receipt,
} from "lucide-react";
import { SpendingPieChart } from "@/components/dashboard/SpendingPieChart";
import { TopEnvelopesCard } from "@/components/dashboard/TopEnvelopesCard";
import { RecentTransactionsList } from "@/components/dashboard/RecentTransactionsList";
import { AccountsWidget } from "@/components/dashboard/AccountsWidget";
import { BudgetIcon } from "@/components/BudgetIcon";
import { useActiveBudget } from "@/hooks/use-active-budget";
import { useTransactionActions } from "@/hooks/use-transaction-actions";
import { getCategoryDisplayName } from "@/lib/constants";
import { t } from "@/lib/i18n";
import { getIntlLocale } from "@/lib/dates";
import {
  addMoney,
  formatDecimalLocale,
  subtractMoney,
  toCents,
  toChartNumber,
} from "@/lib/money";

export function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeBudget, secondaryBudgets, switchBudget } = useActiveBudget();
  const { setQuickEntryOpen, renderModals } = useTransactionActions();

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(
    null
  );

  const now = new Date();
  const curMonth = now.getMonth();
  const curYear = now.getFullYear();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(curYear, curMonth + 1, 0).getDate();
  const dayProgressPct = Math.min(
    100,
    Math.round((dayOfMonth / daysInMonth) * 100)
  );
  const locale = getIntlLocale();

  const { data: transactions = [], isLoading: isTransactionsLoading } =
    useQuery({
      queryKey: ["transactions"],
      queryFn: () => api.getTransactions(),
    });

  const { data: accounts = [], isLoading: isAccountsLoading } = useQuery({
    queryKey: ["accounts"],
    queryFn: api.getAccounts,
  });

  const { data: categories = [], isLoading: isCategoriesLoading } = useQuery({
    queryKey: ["categories"],
    queryFn: api.getCategories,
  });

  const { data: budgetSummary, isLoading: isBudgetLoading } = useQuery({
    queryKey: ["budget-summary", curYear, curMonth + 1],
    queryFn: () => api.getBudgetSummary(curYear, curMonth + 1),
  });

  const { data: statusData } = useQuery({
    queryKey: ["status"],
    queryFn: api.getAppStatus,
    enabled: false,
  });

  const { data: calendarData } = useQuery({
    queryKey: ["calendar-obligations", curYear, curMonth + 1, "all"],
    queryFn: () =>
      typeof api.getCalendarObligations === "function"
        ? api.getCalendarObligations(curYear, curMonth + 1)
        : Promise.resolve(null),
  });

  const undoPayMutation = useMutation({
    mutationFn: (paymentId: number) => api.undoObligationPayment(paymentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["calendar-obligations"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["budget-summary"] });
      toast.success(t("calendar.toast_undone"));
    },
  });

  const payObligationMutation = useMutation({
    mutationFn: (item: { kind: "bill" | "loan"; source_id: number }) =>
      api.payObligation({
        kind: item.kind,
        source_id: item.source_id,
        year: curYear,
        month: curMonth + 1,
      }),
    onSuccess: (payment) => {
      queryClient.invalidateQueries({ queryKey: ["calendar-obligations"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["budget-summary"] });
      toast.success(t("calendar.toast_paid"), {
        action: {
          label: t("calendar.undo"),
          onClick: () => undoPayMutation.mutate(payment.id),
        },
      });
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const pendingInboxCount = statusData?.inbox_items?.length ?? 0;

  // --- DATA AGGREGATION (Decimal / BigInt cents only) ---

  const totalSpent = budgetSummary?.total_spent ?? "0.00";
  const totalPlanned = budgetSummary?.total_planned ?? "0.00";
  const netCashFlow = budgetSummary?.net_cash_flow ?? "0.00";

  const activeOnBudgetAccounts = accounts.filter(
    (a) => a.is_active !== false && a.is_on_budget !== false
  );
  const hasOnBudgetAccounts = activeOnBudgetAccounts.length > 0;
  const onBudgetBalance = hasOnBudgetAccounts
    ? addMoney(...activeOnBudgetAccounts.map((a) => a.current_balance ?? "0.00"))
    : netCashFlow;

  // Safe to Spend = on-budget balance − unpaid obligations of the active primary budget this month
  const primaryBudgetUnpaid =
    calendarData?.by_budget.find((b) => b.budget_id === activeBudget?.id)
      ?.unpaid_total ?? "0.00";
  const hasPrimaryUnpaid = toCents(primaryBudgetUnpaid) > 0n;
  const safeToSpend = hasOnBudgetAccounts
    ? subtractMoney(onBudgetBalance, primaryBudgetUnpaid)
    : onBudgetBalance;

  const upcomingObligations = (calendarData?.items ?? [])
    .filter((i) => i.status !== "paid")
    .slice(0, 4);

  // Split formatted hero figure into integer and decimal parts (e.g., "1 420" + ",50")
  const formattedHero = formatDecimalLocale(safeToSpend, locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const decimalSep = locale.startsWith("pl") ? "," : ".";
  const sepIdx = formattedHero.lastIndexOf(decimalSep);
  const heroWhole = sepIdx >= 0 ? formattedHero.slice(0, sepIdx) : formattedHero;
  const heroFrac = sepIdx >= 0 ? formattedHero.slice(sepIdx) : "";

  const plannedCents = toCents(totalPlanned);
  const spentCents = toCents(totalSpent);
  const spentPct =
    plannedCents > 0n
      ? Math.min(100, Math.round((Number(spentCents) / Number(plannedCents)) * 100))
      : 0;

  const formattedAccountsTotal = formatDecimalLocale(onBudgetBalance, locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    currency: "PLN",
  });
  const formattedPrimaryUnpaid = formatDecimalLocale(primaryBudgetUnpaid, locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    currency: "PLN",
  });
  const formattedSpent = formatDecimalLocale(totalSpent, locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    currency: "PLN",
  });

  // Pie Chart Data
  const pieData = (budgetSummary?.categories ?? [])
    .filter((c) => toCents(c.spent) > 0n)
    .map((c) => {
      const cat = categories.find((item) => item.id === c.category_id);
      const displayName = getCategoryDisplayName(cat ?? c.category_name);
      return {
        name: displayName,
        value: toChartNumber(c.spent),
        color: cat?.color ?? "#9ca3af",
      };
    })
    .sort((a, b) => b.value - a.value);

  // Top Envelopes Data
  const envelopes = (budgetSummary?.categories ?? [])
    .filter((c) => toCents(c.planned) > 0n)
    .map((c) => {
      const cat = categories.find((item) => item.id === c.category_id);
      const displayName = getCategoryDisplayName(cat ?? c.category_name);
      return {
        id: c.category_id,
        name: displayName,
        spent: c.spent,
        limit: c.planned,
        color: cat?.color ?? "#5548b8",
        icon: cat?.icon ?? "coins",
      };
    })
    .sort(
      (a, b) =>
        toChartNumber(b.spent) / toChartNumber(b.limit) -
        toChartNumber(a.spent) / toChartNumber(a.limit)
    )
    .slice(0, 4);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);
  const filteredTransactions = selectedAccountId
    ? transactions.filter(
        (tx) =>
          tx.account_id === selectedAccountId ||
          (tx.type === "transfer" && tx.transfer_id === selectedAccountId)
      )
    : transactions;

  const isInitialLoading =
    (isCategoriesLoading && categories.length === 0) ||
    (isBudgetLoading && !budgetSummary);

  if (isInitialLoading) {
    return (
      <div className="flex h-[calc(100vh-8rem)] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm font-medium text-muted-foreground animate-pulse">
            {t("dashboard.loading")}
          </p>
        </div>
      </div>
    );
  }

  const quickActions = [
    {
      key: "scan",
      label: t("dashboard.hero.action_scan"),
      icon: ScanLine,
      onClick: () => setQuickEntryOpen(true),
    },
    {
      key: "import",
      label: t("dashboard.hero.action_import"),
      icon: Upload,
      onClick: () => navigate("/transactions"),
    },
    {
      key: "bill",
      label: t("dashboard.hero.action_bill"),
      icon: Calendar,
      onClick: () => navigate("/calendar"),
    },
    {
      key: "accounts",
      label: t("dashboard.hero.action_accounts"),
      icon: Landmark,
      onClick: () => navigate("/accounts"),
    },
  ];

  return (
    <div className="px-4 pt-2 pb-6 md:px-7 max-w-6xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 lg:gap-7 items-start">
        {/* Left Column: Hero, Quick Actions, Pacing, Exceptions, Spending Pie, Recent Activity */}
        <div className="space-y-6">
          {/* Hero — Safe to Spend (frameless, centered on mobile, left-aligned on desktop) */}
          <section className="text-center lg:text-left pt-1">
            <p className="text-[13.5px] font-medium text-muted-foreground">
              {t("dashboard.hero.safe_to_spend")}
            </p>
            <div className="font-money text-[44px] sm:text-[52px] font-extrabold tracking-[-0.035em] leading-[1.08] text-foreground mt-1 mb-2.5">
              <span>{heroWhole}</span>
              {heroFrac && (
                <span className="text-[0.58em] font-bold tracking-[-0.02em]">
                  {heroFrac}
                </span>
              )}
              <span className="text-[20px] sm:text-[22px] font-semibold text-muted-foreground ml-1.5">
                {t("common.currency")}
              </span>
            </div>

            <span className="inline-flex items-center rounded-full border border-[var(--glass-edge)] bg-[var(--glass)] px-3 py-1 text-xs font-medium text-muted-foreground font-money">
              {hasOnBudgetAccounts && hasPrimaryUnpaid
                ? t("dashboard.hero.meta_accounts_bills", {
                    accounts: formattedAccountsTotal,
                    bills: formattedPrimaryUnpaid,
                  })
                : hasOnBudgetAccounts
                ? t("dashboard.hero.meta_accounts_spent", {
                    accounts: formattedAccountsTotal,
                    spent: formattedSpent,
                  })
                : t("dashboard.hero.meta_net_spent", {
                    net: formattedAccountsTotal,
                    spent: formattedSpent,
                  })}
            </span>

            {/* 4 Round Quick Actions */}
            <div className="grid grid-cols-4 gap-2 mt-5 mb-4 max-w-[380px] mx-auto lg:mx-0">
              {quickActions.map((action) => (
                <button
                  key={action.key}
                  type="button"
                  onClick={action.onClick}
                  className="flex flex-col items-center gap-1.5 text-xs font-semibold text-foreground cursor-pointer group"
                >
                  <span className="size-[52px] rounded-full grid place-items-center bg-[var(--glass)] border border-[var(--glass-edge)] shadow-[var(--shadow)] text-primary transition-transform duration-150 group-hover:scale-105 group-active:scale-95">
                    <action.icon className="size-5" strokeWidth={1.75} />
                  </span>
                  <span>{action.label}</span>
                </button>
              ))}
            </div>

            {/* Pacing Bar Card */}
            <div className="glass-card p-4 text-left">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-money mb-2.5">
                <span className="font-medium text-foreground">
                  {t("dashboard.hero.pace_spent", { pct: spentPct })}
                </span>
                <span>
                  {t("dashboard.hero.pace_day", {
                    day: dayOfMonth,
                    total: daysInMonth,
                  })}
                </span>
              </div>
              <div
                role="img"
                aria-label={t("dashboard.hero.pace_aria", {
                  pct: spentPct,
                  day: dayOfMonth,
                  total: daysInMonth,
                })}
                className="relative h-[7px] rounded-full bg-[var(--track)]"
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-brand-grad transition-all duration-300"
                  style={{ width: `${spentPct}%` }}
                />
                <span
                  aria-hidden="true"
                  className="absolute -top-[3px] w-[3px] h-[13px] rounded-full bg-foreground"
                  style={{ left: `calc(${dayProgressPct}% - 1.5px)` }}
                />
              </div>
            </div>

            {/* Inbox Exceptions Strip (only visible when > 0) */}
            {pendingInboxCount > 0 && (
              <button
                type="button"
                onClick={() => navigate("/inbox")}
                className="mt-3 w-full flex items-center gap-3 px-4 py-3 rounded-[18px] bg-accent border border-[var(--glass-edge)] text-left font-semibold text-sm text-foreground hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Inbox
                  className="size-[19px] text-primary shrink-0"
                  strokeWidth={1.75}
                />
                <span className="flex-1">
                  {pendingInboxCount === 1
                    ? t("dashboard.hero.exceptions_one")
                    : t("dashboard.hero.exceptions_many", {
                        count: pendingInboxCount,
                      })}
                </span>
                <ChevronRight
                  className="size-4 text-muted-foreground shrink-0"
                  strokeWidth={1.75}
                />
              </button>
            )}
          </section>

          {/* Upcoming Obligations ("Do zapłacenia") across all accessible budgets */}
          {upcomingObligations.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                  {t("dashboard.hero.due_title")}
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("/calendar")}
                  className="text-xs font-semibold text-primary cursor-pointer"
                >
                  {t("dashboard.hero.due_calendar")}
                </button>
              </div>
              <div className="glass-card px-4 py-2 divide-y divide-border/60">
                {upcomingObligations.map((item) => {
                  const isSec = item.budget_mode === "bills_only";
                  return (
                    <div
                      key={`${item.kind}-${item.source_id}`}
                      className="flex items-center gap-3 py-3 first:pt-1 last:pb-1"
                    >
                      <span
                        className="relative size-10 rounded-full grid place-items-center shrink-0"
                        style={{
                          backgroundColor:
                            item.kind === "loan"
                              ? "color-mix(in srgb, var(--cat-car) 14%, transparent)"
                              : "color-mix(in srgb, var(--cat-bills) 14%, transparent)",
                          color:
                            item.kind === "loan"
                              ? "var(--cat-car)"
                              : "var(--cat-bills)",
                        }}
                      >
                        {item.kind === "loan" ? (
                          <Landmark className="size-[19px]" strokeWidth={1.75} />
                        ) : (
                          <Receipt className="size-[19px]" strokeWidth={1.75} />
                        )}
                        <span
                          className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-card"
                          style={{
                            backgroundColor: isSec
                              ? "var(--budget-secondary)"
                              : "var(--budget-home)",
                          }}
                        />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-foreground truncate">
                          {item.name}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(`${item.due_date}T12:00:00`).toLocaleDateString(
                            locale,
                            { day: "numeric", month: "short" }
                          )}{" "}
                          · {item.budget_name}
                        </div>
                      </div>
                      <span className="text-[15px] font-bold font-money text-foreground shrink-0">
                        {formatDecimalLocale(item.planned_amount, locale, {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                          currency: "PLN",
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          payObligationMutation.mutate({
                            kind: item.kind,
                            source_id: item.source_id,
                          })
                        }
                        disabled={payObligationMutation.isPending}
                        className="min-w-[68px] h-8 px-3 rounded-full bg-accent text-primary hover:bg-primary hover:text-primary-foreground text-xs font-bold transition-colors cursor-pointer shrink-0"
                      >
                        {t("calendar.pay_button")}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Spending Pie Chart */}
          <SpendingPieChart data={pieData} isLoading={isBudgetLoading} />

          {/* Recent Transactions */}
          <RecentTransactionsList
            transactions={filteredTransactions}
            categories={categories}
            isLoading={isTransactionsLoading}
            selectedAccountId={selectedAccountId}
            selectedAccountName={selectedAccount?.name}
            onClearAccountFilter={() => setSelectedAccountId(null)}
          />
        </div>

        {/* Right Column: Secondary Budgets Overview (if any), Top Envelopes & Accounts */}
        <div className="space-y-6">
          {secondaryBudgets.length > 0 && (
            <section className="glass-card p-4">
              <h2 className="font-display text-base font-bold tracking-tight text-foreground mb-3">
                {t("dashboard.secondary_budgets.title")}
              </h2>
              <div className="space-y-2">
                {secondaryBudgets.map((b) => {
                  const isBills = b.budget_mode === "bills_only";
                  const summary = calendarData?.by_budget.find(
                    (entry) => entry.budget_id === b.id
                  );
                  const unpaidCount = summary?.unpaid_count ?? 0;
                  const unpaidTotal = summary?.unpaid_total ?? "0.00";
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        switchBudget(b.id);
                        if (isBills) {
                          navigate("/calendar");
                        }
                      }}
                      className="w-full flex items-center justify-between gap-3 rounded-2xl p-2.5 text-left hover:bg-muted/60 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={
                            isBills
                              ? "size-10 rounded-full grid place-items-center bg-[var(--budget-secondary)]/15 text-[var(--budget-secondary)] shrink-0"
                              : "size-10 rounded-full grid place-items-center bg-accent text-primary shrink-0"
                          }
                        >
                          <BudgetIcon name={b.icon} className="size-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-foreground truncate">
                            {b.name}
                          </div>
                          <div className="text-xs text-muted-foreground font-money">
                            {unpaidCount > 0
                              ? t("dashboard.secondary_budgets.unpaid", {
                                  count: unpaidCount,
                                  total: formatDecimalLocale(unpaidTotal, locale, {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 2,
                                    currency: "PLN",
                                  }),
                                })
                              : isBills
                              ? t("profile.mode_badge_bills_only")
                              : t("profile.mode_badge_full")}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary shrink-0">
                        {t("dashboard.secondary_budgets.switch_hint")}
                        <ChevronRight className="size-3.5" strokeWidth={1.75} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          <TopEnvelopesCard envelopes={envelopes} isLoading={isBudgetLoading} />
          <AccountsWidget
            accounts={accounts}
            selectedAccountId={selectedAccountId}
            onSelectAccount={(id) =>
              setSelectedAccountId((prev) => (prev === id ? null : id))
            }
            onClearFilter={() => setSelectedAccountId(null)}
            isLoading={isAccountsLoading}
          />
        </div>
      </div>

      {/* Modals & Drawers */}
      {renderModals()}
    </div>
  );
}
