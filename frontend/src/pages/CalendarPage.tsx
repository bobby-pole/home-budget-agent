import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { getIntlLocale } from "@/lib/dates";
import {
  formatDecimalLocale,
  parseMoneyInput,
  toCents,
} from "@/lib/money";
import { useActiveBudget } from "@/hooks/use-active-budget";
import { BudgetIcon } from "@/components/BudgetIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  BillCadence,
  CalendarObligationItem,
  LoanObligationRead,
} from "@/client";

const WEEKDAY_I18N_KEYS = [
  "calendar.wd_mon",
  "calendar.wd_tue",
  "calendar.wd_wed",
  "calendar.wd_thu",
  "calendar.wd_fri",
  "calendar.wd_sat",
  "calendar.wd_sun",
] as const;

function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function formatRelativeDue(dueIso: string, todayIso: string, locale: string): string {
  const due = new Date(`${dueIso}T12:00:00`);
  const today = new Date(`${todayIso}T12:00:00`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  if (diffDays === 0) return t("calendar.due_today");
  if (diffDays === 1) return t("calendar.due_tomorrow");
  return due.toLocaleDateString(locale, { day: "numeric", month: "short" });
}

export function CalendarPage() {
  const queryClient = useQueryClient();
  const locale = getIntlLocale();
  const { budgets, activeBudget, isBillsOnly } = useActiveBudget();

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth() + 1);
  const [budgetFilter, setBudgetFilter] = useState<number | "all">("all");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // Pay confirmation dialog (supports 1-click planned amount OR custom overpayment/variable amount)
  const [payTarget, setPayTarget] = useState<CalendarObligationItem | null>(null);
  const [payAmountInput, setPayAmountInput] = useState("");

  // Add Bill modal
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billName, setBillName] = useState("");
  const [billPayee, setBillPayee] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billDueDay, setBillDueDay] = useState("10");
  const [billCadence, setBillCadence] = useState<BillCadence>("monthly");
  const [billEstimated, setBillEstimated] = useState(false);
  const [billBudgetId, setBillBudgetId] = useState<string>("");
  const [billIban, setBillIban] = useState("");
  const [billTransferTitle, setBillTransferTitle] = useState("");
  const [billBankUrl, setBillBankUrl] = useState("");

  // Add Loan modal
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [loanName, setLoanName] = useState("");
  const [loanCreditor, setLoanCreditor] = useState("");
  const [loanInstallment, setLoanInstallment] = useState("");
  const [loanDueDay, setLoanDueDay] = useState("10");
  const [loanInitial, setLoanInitial] = useState("");
  const [loanRemaining, setLoanRemaining] = useState("");
  const [loanTotalInst, setLoanTotalInst] = useState("");
  const [loanRemInst, setLoanRemInst] = useState("");
  const [loanIban, setLoanIban] = useState("");
  const [loanTransferTitle, setLoanTransferTitle] = useState("");
  const [loanBankUrl, setLoanBankUrl] = useState("");

  // Update Loan Balance modal
  const [balanceTarget, setBalanceTarget] = useState<LoanObligationRead | null>(null);
  const [balanceInput, setBalanceInput] = useState("");

  const effectiveBudgetFilter =
    isBillsOnly && activeBudget?.id
      ? activeBudget.id
      : budgetFilter === "all"
      ? undefined
      : budgetFilter;

  const { data: calendarData, isLoading: isCalendarLoading } = useQuery({
    queryKey: ["calendar-obligations", viewYear, viewMonth, effectiveBudgetFilter ?? "all"],
    queryFn: () =>
      api.getCalendarObligations(viewYear, viewMonth, effectiveBudgetFilter),
  });

  const { data: loans = [] } = useQuery({
    queryKey: ["loans", activeBudget?.id],
    queryFn: api.getLoans,
    enabled: !isBillsOnly,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["calendar-obligations"] });
    queryClient.invalidateQueries({ queryKey: ["bills"] });
    queryClient.invalidateQueries({ queryKey: ["loans"] });
    queryClient.invalidateQueries({ queryKey: ["transactions"] });
    queryClient.invalidateQueries({ queryKey: ["accounts"] });
    queryClient.invalidateQueries({ queryKey: ["budget-summary"] });
    queryClient.invalidateQueries({ queryKey: ["reconciliation"] });
  };

  const undoPayMutation = useMutation({
    mutationFn: (paymentId: number) => api.undoObligationPayment(paymentId),
    onSuccess: () => {
      invalidateAll();
      toast.success(t("calendar.toast_undone"));
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const payMutation = useMutation({
    mutationFn: (payload: {
      kind: "bill" | "loan";
      source_id: number;
      paid_amount?: string;
    }) =>
      api.payObligation({
        kind: payload.kind,
        source_id: payload.source_id,
        year: viewYear,
        month: viewMonth,
        paid_amount: payload.paid_amount,
      }),
    onSuccess: (payment) => {
      setPayTarget(null);
      invalidateAll();
      toast.success(t("calendar.toast_paid"), {
        action: {
          label: t("calendar.undo"),
          onClick: () => undoPayMutation.mutate(payment.id),
        },
      });
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const createBillMutation = useMutation({
    mutationFn: api.createBill,
    onSuccess: () => {
      setBillModalOpen(false);
      setBillName("");
      setBillPayee("");
      setBillAmount("");
      setBillDueDay("10");
      setBillCadence("monthly");
      setBillEstimated(false);
      setBillIban("");
      setBillTransferTitle("");
      setBillBankUrl("");
      invalidateAll();
      toast.success(t("calendar.toast_bill_created"));
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const createLoanMutation = useMutation({
    mutationFn: api.createLoan,
    onSuccess: () => {
      setLoanModalOpen(false);
      setLoanName("");
      setLoanCreditor("");
      setLoanInstallment("");
      setLoanDueDay("10");
      setLoanInitial("");
      setLoanRemaining("");
      setLoanTotalInst("");
      setLoanRemInst("");
      setLoanIban("");
      setLoanTransferTitle("");
      setLoanBankUrl("");
      invalidateAll();
      toast.success(t("calendar.toast_loan_created"));
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const updateLoanBalanceMutation = useMutation({
    mutationFn: ({ id, remaining_balance }: { id: number; remaining_balance: string }) =>
      api.updateLoan(id, { remaining_balance }),
    onSuccess: () => {
      setBalanceTarget(null);
      invalidateAll();
      toast.success(t("calendar.toast_balance_updated"));
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const deleteBillMutation = useMutation({
    mutationFn: (id: number) => api.deleteBill(id),
    onSuccess: () => {
      invalidateAll();
      toast.success(t("calendar.toast_deleted"));
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const deleteLoanMutation = useMutation({
    mutationFn: (id: number) => api.deleteLoan(id),
    onSuccess: () => {
      invalidateAll();
      toast.success(t("calendar.toast_deleted"));
    },
    onError: () => toast.error(t("calendar.toast_error")),
  });

  const items = useMemo(() => calendarData?.items ?? [], [calendarData?.items]);
  const unpaidItems = useMemo(
    () => items.filter((i) => i.status !== "paid"),
    [items]
  );
  const paidItems = useMemo(
    () => items.filter((i) => i.status === "paid"),
    [items]
  );

  const dayFilteredItems = useMemo(
    () => (selectedDay ? items.filter((i) => i.due_date === selectedDay) : null),
    [items, selectedDay]
  );

  const itemsByDay = useMemo(() => {
    const map = new Map<string, CalendarObligationItem[]>();
    for (const item of items) {
      const existing = map.get(item.due_date) ?? [];
      existing.push(item);
      map.set(item.due_date, existing);
    }
    return map;
  }, [items]);

  const monthLabel = useMemo(() => {
    const label = new Date(viewYear, viewMonth - 1, 1).toLocaleDateString(
      locale,
      { month: "long", year: "numeric" }
    );
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [viewYear, viewMonth, locale]);

  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
  const leadingEmptyDays = (new Date(viewYear, viewMonth - 1, 1).getDay() + 6) % 7;

  const handlePrevMonth = () => {
    setSelectedDay(null);
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSelectedDay(null);
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("calendar.toast_copied"));
    } catch {
      toast.error(t("calendar.toast_error"));
    }
  };

  const openPayDialog = (item: CalendarObligationItem) => {
    setPayTarget(item);
    setPayAmountInput(item.planned_amount);
  };

  const handleConfirmPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const parsed = parseMoneyInput(payAmountInput);
    if (!parsed || toCents(parsed) <= 0n) {
      toast.error(t("budget.allocation_drawer.amount_error"));
      return;
    }
    payMutation.mutate({
      kind: payTarget.kind,
      source_id: payTarget.source_id,
      paid_amount: parsed,
    });
  };

  const handleCreateBillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseMoneyInput(billAmount);
    const dueDayNum = parseInt(billDueDay, 10);
    if (!billName.trim() || !parsedAmount || toCents(parsedAmount) <= 0n || Number.isNaN(dueDayNum)) {
      toast.error(t("budget.allocation_drawer.amount_error"));
      return;
    }
    createBillMutation.mutate({
      budget_id: billBudgetId ? parseInt(billBudgetId, 10) : activeBudget?.id,
      name: billName.trim(),
      payee: billPayee.trim() || undefined,
      amount: parsedAmount,
      is_estimated: billEstimated,
      cadence: billCadence,
      due_day: Math.min(31, Math.max(1, dueDayNum)),
      iban: billIban.trim() || undefined,
      transfer_title: billTransferTitle.trim() || undefined,
      bank_url: billBankUrl.trim() || undefined,
    });
  };

  const handleCreateLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedInst = parseMoneyInput(loanInstallment);
    const parsedInitial = parseMoneyInput(loanInitial || loanRemaining);
    const parsedRem = parseMoneyInput(loanRemaining || loanInitial);
    const dueDayNum = parseInt(loanDueDay, 10);
    if (
      !loanName.trim() ||
      !loanCreditor.trim() ||
      !parsedInst ||
      !parsedInitial ||
      !parsedRem ||
      Number.isNaN(dueDayNum)
    ) {
      toast.error(t("budget.allocation_drawer.amount_error"));
      return;
    }
    createLoanMutation.mutate({
      budget_id: activeBudget?.id,
      name: loanName.trim(),
      creditor: loanCreditor.trim(),
      monthly_installment: parsedInst,
      due_day: Math.min(31, Math.max(1, dueDayNum)),
      initial_principal: parsedInitial,
      remaining_balance: parsedRem,
      total_installments: loanTotalInst ? parseInt(loanTotalInst, 10) : undefined,
      remaining_installments: loanRemInst ? parseInt(loanRemInst, 10) : undefined,
      iban: loanIban.trim() || undefined,
      transfer_title: loanTransferTitle.trim() || undefined,
      bank_url: loanBankUrl.trim() || undefined,
    });
  };

  const renderObligationRow = (item: CalendarObligationItem) => {
    const rowKey = `${item.kind}-${item.source_id}`;
    const isPaid = item.status === "paid";
    const isOverdue = item.status === "overdue";
    const isExpanded = expandedKey === rowKey;
    const isBillsModeBudget = item.budget_mode === "bills_only";
    const displayedAmount = isPaid && item.paid_amount ? item.paid_amount : item.planned_amount;

    return (
      <div key={rowKey} className="py-3 first:pt-1 last:pb-1">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setExpandedKey(isExpanded ? null : rowKey)}
            className="relative size-10 rounded-full grid place-items-center shrink-0 cursor-pointer"
            style={{
              backgroundColor:
                item.kind === "loan"
                  ? "color-mix(in srgb, var(--cat-car) 14%, transparent)"
                  : "color-mix(in srgb, var(--cat-bills) 14%, transparent)",
              color: item.kind === "loan" ? "var(--cat-car)" : "var(--cat-bills)",
            }}
            aria-label={item.name}
          >
            {item.kind === "loan" ? (
              <Landmark className="size-[19px]" strokeWidth={1.75} />
            ) : (
              <Receipt className="size-[19px]" strokeWidth={1.75} />
            )}
            {budgets.length > 1 && (
              <span
                className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-card"
                style={{
                  backgroundColor: isBillsModeBudget
                    ? "var(--budget-secondary)"
                    : "var(--budget-home)",
                }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setExpandedKey(isExpanded ? null : rowKey)}
            className="flex-1 min-w-0 text-left cursor-pointer"
          >
            <div className="text-sm font-semibold text-foreground truncate">
              {item.name}
            </div>
            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5">
              <span className={cn(isOverdue && "text-destructive font-semibold")}>
                {formatRelativeDue(item.due_date, todayIso, locale)}
              </span>
              {budgetFilter === "all" && !isBillsOnly && budgets.length > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.budget_name}</span>
                </>
              )}
              {item.is_estimated && !isPaid && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{t("calendar.estimated_badge")}</span>
                </>
              )}
            </div>
          </button>

          <div className="text-right shrink-0">
            <div
              className={cn(
                "text-[15px] font-bold font-money",
                isPaid ? "text-muted-foreground" : "text-foreground"
              )}
            >
              {formatDecimalLocale(displayedAmount, locale, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
                currency: "PLN",
              })}
            </div>
          </div>

          {isPaid ? (
            <button
              type="button"
              onClick={() =>
                item.payment_id && undoPayMutation.mutate(item.payment_id)
              }
              title={t("calendar.undo")}
              aria-label={t("calendar.paid_badge")}
              className="min-w-[72px] h-9 rounded-full grid place-items-center text-[var(--positive)] hover:bg-muted/60 transition-colors cursor-pointer shrink-0"
            >
              <Check className="size-5" strokeWidth={2} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openPayDialog(item)}
              className="min-w-[72px] h-9 px-3.5 rounded-full bg-accent text-primary hover:bg-primary hover:text-primary-foreground text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              {t("calendar.pay_button")}
            </button>
          )}
        </div>

        {/* Expanded 1-tap transfer helpers (IBAN / Title / Amount / Bank URL) + delete for bills */}
        {isExpanded && (
          <div className="mt-2.5 ml-[52px] flex flex-wrap items-center gap-1.5">
            {item.iban && (
              <button
                type="button"
                onClick={() => handleCopy(item.iban!)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-xs font-medium text-foreground hover:bg-muted/80 cursor-pointer"
              >
                <Copy className="size-3" strokeWidth={1.75} />
                {t("calendar.copy_iban")}
              </button>
            )}
            {item.transfer_title && (
              <button
                type="button"
                onClick={() => handleCopy(item.transfer_title!)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-xs font-medium text-foreground hover:bg-muted/80 cursor-pointer"
              >
                <Copy className="size-3" strokeWidth={1.75} />
                {t("calendar.copy_title")}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCopy(displayedAmount)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-xs font-medium text-foreground hover:bg-muted/80 cursor-pointer"
            >
              <Copy className="size-3" strokeWidth={1.75} />
              {t("calendar.copy_amount")}
            </button>
            {isSafeHttpUrl(item.bank_url) && (
              <a
                href={item.bank_url!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent text-primary text-xs font-semibold hover:opacity-90"
              >
                <ExternalLink className="size-3" strokeWidth={1.75} />
                {t("calendar.open_bank")}
              </a>
            )}
            {item.kind === "bill" && (
              <button
                type="button"
                onClick={() => deleteBillMutation.mutate(item.source_id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 cursor-pointer"
              >
                <Trash2 className="size-3" strokeWidth={1.75} />
                {t("profile.delete")}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  if (isCalendarLoading && !calendarData) {
    return (
      <div className="flex h-[calc(100vh-10rem)] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const totalUnpaid = calendarData?.total_unpaid ?? "0.00";
  const formattedUnpaid = formatDecimalLocale(totalUnpaid, locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <div className="px-4 pt-1 pb-8 md:px-7 max-w-6xl mx-auto space-y-5">
      {/* Filter pills + Add actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!isBillsOnly && budgets.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={budgetFilter === "all"}
              onClick={() => setBudgetFilter("all")}
              className={cn(
                "px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                budgetFilter === "all"
                  ? "bg-foreground text-background border-foreground"
                  : "bg-card text-muted-foreground border-border hover:text-foreground"
              )}
            >
              {t("calendar.filter_all")}
            </button>
            {budgets.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={budgetFilter === b.id}
                onClick={() => setBudgetFilter(b.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                  budgetFilter === b.id
                    ? "bg-foreground text-background border-foreground"
                    : "bg-card text-muted-foreground border-border hover:text-foreground"
                )}
              >
                <BudgetIcon name={b.icon} className="size-3.5" />
                {b.name}
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              setBillBudgetId(String(activeBudget?.id ?? ""));
              setBillModalOpen(true);
            }}
            className="rounded-full bg-brand-grad font-semibold h-9 px-4"
          >
            <Plus className="size-4 mr-1" strokeWidth={2} />
            {t("calendar.add_bill")}
          </Button>
          {!isBillsOnly && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setLoanModalOpen(true)}
              className="rounded-full font-semibold h-9 px-4"
            >
              <CreditCard className="size-4 mr-1.5" strokeWidth={1.75} />
              {t("calendar.add_loan")}
            </Button>
          )}
        </div>
      </div>

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-6 items-start">
        {/* Left: Hero amount + Calendar grid */}
        <div className="space-y-5">
          <section className="text-center lg:text-left pt-1">
            <p className="text-[13.5px] font-medium text-muted-foreground">
              {t("calendar.due_this_month")}
            </p>
            <div className="font-money text-[40px] sm:text-[46px] font-extrabold tracking-[-0.035em] leading-[1.1] text-foreground mt-1 mb-1.5">
              <span>{formattedUnpaid}</span>
              <span className="text-[20px] font-semibold text-muted-foreground ml-1.5">
                {t("common.currency")}
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-medium">
              {unpaidItems.length > 0
                ? t("calendar.unpaid_summary", { count: unpaidItems.length })
                : t("calendar.all_paid_subtitle")}
            </p>
          </section>

          {/* Compact Mon–Sun Calendar Card */}
          <div className="glass-card p-4">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label={t("calendar.prev_month")}
                className="size-8 rounded-full bg-muted grid place-items-center text-foreground hover:opacity-80 cursor-pointer"
              >
                <ChevronLeft className="size-4" strokeWidth={1.75} />
              </button>
              <strong className="font-display text-base font-bold text-foreground">
                {monthLabel}
              </strong>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label={t("calendar.next_month")}
                className="size-8 rounded-full bg-muted grid place-items-center text-foreground hover:opacity-80 cursor-pointer"
              >
                <ChevronRight className="size-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="grid grid-cols-7 text-center gap-y-1">
              {WEEKDAY_I18N_KEYS.map((wdKey) => (
                <div
                  key={wdKey}
                  className="text-[11px] font-semibold text-muted-foreground pb-1.5"
                >
                  {t(wdKey)}
                </div>
              ))}
              {Array.from({ length: leadingEmptyDays }).map((_, idx) => (
                <div key={`empty-${idx}`} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const iso = `${viewYear}-${String(viewMonth).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                const dayItems = itemsByDay.get(iso) ?? [];
                const hasUnpaid = dayItems.some((d) => d.status !== "paid");
                const isToday = iso === todayIso;
                const isPast = iso < todayIso;
                const isSelected = selectedDay === iso;

                return (
                  <button
                    key={iso}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedDay(isSelected ? null : iso)}
                    className={cn(
                      "h-11 rounded-[14px] flex flex-col items-center justify-center gap-0.5 text-sm font-medium font-money transition-colors cursor-pointer",
                      isPast && !isSelected && "text-muted-foreground",
                      hasUnpaid && !isSelected && "bg-accent font-bold text-foreground",
                      isToday && !isSelected && "ring-2 ring-inset ring-primary",
                      isSelected && "bg-foreground text-background font-bold"
                    )}
                  >
                    <span>{dayNum}</span>
                    <span className="flex items-center gap-0.5 h-1.5">
                      {dayItems.slice(0, 3).map((d) => {
                        const isPaid = d.status === "paid";
                        const isSec = d.budget_mode === "bills_only";
                        return (
                          <i
                            key={`${d.kind}-${d.source_id}`}
                            className="size-1.5 rounded-full block"
                            style={
                              isPaid
                                ? {
                                    boxShadow:
                                      "inset 0 0 0 1.5px var(--muted-foreground)",
                                  }
                                : {
                                    backgroundColor: isSec
                                      ? "var(--budget-secondary)"
                                      : "var(--budget-home)",
                                  }
                            }
                          />
                        );
                      })}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-4 text-[11.5px] text-muted-foreground pt-3 mt-2 border-t border-border/50">
              {!isBillsOnly && (
                <span className="inline-flex items-center gap-1.5">
                  <i
                    className="size-2 rounded-full inline-block"
                    style={{ backgroundColor: "var(--budget-home)" }}
                  />
                  {t("calendar.legend_primary")}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <i
                  className="size-2 rounded-full inline-block"
                  style={{ backgroundColor: "var(--budget-secondary)" }}
                />
                {t("calendar.legend_bills_only")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i
                  className="size-2 rounded-full inline-block"
                  style={{
                    boxShadow: "inset 0 0 0 1.5px var(--muted-foreground)",
                  }}
                />
                {t("calendar.legend_paid")}
              </span>
            </div>
          </div>
        </div>

        {/* Right: To Pay / Paid Lists + Loans & Installments */}
        <div className="space-y-6">
          {selectedDay ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-lg font-bold tracking-tight">
                  {new Date(`${selectedDay}T12:00:00`).toLocaleDateString(locale, {
                    day: "numeric",
                    month: "long",
                  })}
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-xs font-semibold text-primary cursor-pointer"
                >
                  {t("calendar.show_full_month")}
                </button>
              </div>
              <div className="glass-card px-4 py-2 divide-y divide-border/60">
                {dayFilteredItems && dayFilteredItems.length > 0 ? (
                  dayFilteredItems.map(renderObligationRow)
                ) : (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    {t("calendar.empty_day")}
                  </p>
                )}
              </div>
            </section>
          ) : (
            <>
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-lg font-bold tracking-tight">
                    {t("calendar.section_to_pay")}
                  </h2>
                  <span className="text-xs font-semibold text-muted-foreground font-money">
                    {formatDecimalLocale(totalUnpaid, locale, {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 2,
                      currency: "PLN",
                    })}
                  </span>
                </div>
                <div className="glass-card px-4 py-2 divide-y divide-border/60">
                  {unpaidItems.length > 0 ? (
                    unpaidItems.map(renderObligationRow)
                  ) : (
                    <div className="py-6 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                      <CalendarIcon className="size-6 opacity-40" strokeWidth={1.75} />
                      <p>
                        {items.length === 0
                          ? t("calendar.empty_all")
                          : t("calendar.empty_to_pay")}
                      </p>
                    </div>
                  )}
                </div>
              </section>

              {paidItems.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="font-display text-lg font-bold tracking-tight">
                      {t("calendar.section_paid")}
                    </h2>
                    <span className="text-xs font-semibold text-muted-foreground font-money">
                      {formatDecimalLocale(calendarData?.total_paid ?? "0.00", locale, {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 2,
                        currency: "PLN",
                      })}
                    </span>
                  </div>
                  <div className="glass-card px-4 py-2 divide-y divide-border/60">
                    {paidItems.map(renderObligationRow)}
                  </div>
                </section>
              )}
            </>
          )}

          {/* Loans & Installments Section */}
          {!isBillsOnly && loans.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-lg font-bold tracking-tight">
                  {t("calendar.section_loans")}
                </h2>
                <span className="text-xs font-medium text-muted-foreground">
                  {loans.length}
                </span>
              </div>
              <div className="space-y-3">
                {loans.map((loan) => {
                  const initCents = toCents(loan.initial_principal);
                  const remCents = toCents(loan.remaining_balance);
                  const paidPct =
                    initCents > 0n
                      ? Math.max(
                          0,
                          Math.min(
                            100,
                            Math.round((Number(initCents - remCents) / Number(initCents)) * 100)
                          )
                        )
                      : 0;

                  return (
                    <div key={loan.id} className="glass-card p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-foreground truncate">
                            {loan.name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {loan.creditor} · {loan.due_day}.
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[15px] font-bold font-money text-foreground">
                            {formatDecimalLocale(loan.monthly_installment, locale, {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 2,
                              currency: "PLN",
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="h-[7px] rounded-full bg-[var(--track)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${paidPct}%`,
                            backgroundColor: "var(--cat-car)",
                          }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground font-money">
                        <span>
                          {loan.remaining_installments != null && loan.total_installments != null
                            ? t("calendar.loan_installments_left", {
                                left: loan.remaining_installments,
                                total: loan.total_installments,
                              })
                            : t("calendar.loan_paid_progress", { pct: paidPct })}
                        </span>
                        <span>
                          {t("calendar.loan_remaining_label", {
                            amount: formatDecimalLocale(loan.remaining_balance, locale, {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 2,
                              currency: "PLN",
                            }),
                          })}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-full h-8 text-xs"
                          onClick={() => {
                            setBalanceTarget(loan);
                            setBalanceInput(loan.remaining_balance);
                          }}
                        >
                          <Pencil className="size-3.5 mr-1.5" strokeWidth={1.75} />
                          {t("calendar.loan_update_balance")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-full text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => deleteLoanMutation.mutate(loan.id)}
                          aria-label={t("profile.delete")}
                        >
                          <Trash2 className="size-4" strokeWidth={1.75} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Pay Confirmation Dialog (1-click planned OR custom overpayment/variable amount) */}
      <Dialog
        open={payTarget !== null}
        onOpenChange={(open) => !open && setPayTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("calendar.pay_modal_title")}</DialogTitle>
            <DialogDescription>{t("calendar.pay_modal_desc")}</DialogDescription>
          </DialogHeader>
          {payTarget && (
            <form onSubmit={handleConfirmPay} className="space-y-4">
              <div className="rounded-2xl bg-muted/50 p-3 flex items-center justify-between text-sm">
                <span className="font-semibold text-foreground">
                  {payTarget.name}
                </span>
                <span className="text-xs text-muted-foreground font-money">
                  {t("calendar.pay_modal_planned")}:{" "}
                  {formatDecimalLocale(payTarget.planned_amount, locale, {
                    currency: "PLN",
                  })}
                </span>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-actual-amount">
                  {t("calendar.pay_modal_actual")}
                </Label>
                <Input
                  id="pay-actual-amount"
                  inputMode="decimal"
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="font-money text-base"
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPayTarget(null)}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  type="submit"
                  className="bg-brand-grad rounded-full"
                  disabled={payMutation.isPending}
                >
                  {t("calendar.pay_modal_confirm")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Recurring Bill Modal */}
      <Dialog open={billModalOpen} onOpenChange={setBillModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("calendar.bill_modal_title")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateBillSubmit} className="space-y-3.5">
            {budgets.length > 1 && (
              <div className="space-y-1.5">
                <Label>{t("calendar.bill_budget")}</Label>
                <Select value={billBudgetId} onValueChange={setBillBudgetId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {budgets.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>{t("calendar.bill_name")}</Label>
              <Input
                required
                placeholder={t("calendar.bill_name_placeholder")}
                value={billName}
                onChange={(e) => setBillName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t("calendar.bill_payee")}</Label>
              <Input
                placeholder={t("calendar.bill_payee_placeholder")}
                value={billPayee}
                onChange={(e) => setBillPayee(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t("calendar.bill_amount")}</Label>
                <Input
                  required
                  inputMode="decimal"
                  placeholder="185,00"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                  className="font-money"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("calendar.bill_due_day")}</Label>
                <Input
                  required
                  type="number"
                  min={1}
                  max={31}
                  value={billDueDay}
                  onChange={(e) => setBillDueDay(e.target.value)}
                  className="font-money"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t("calendar.bill_cadence")}</Label>
              <Select
                value={billCadence}
                onValueChange={(v) => setBillCadence(v as BillCadence)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">{t("calendar.cadence_monthly")}</SelectItem>
                  <SelectItem value="quarterly">{t("calendar.cadence_quarterly")}</SelectItem>
                  <SelectItem value="yearly">{t("calendar.cadence_yearly")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={billEstimated}
                onChange={(e) => setBillEstimated(e.target.checked)}
                className="rounded border-border"
              />
              {t("calendar.bill_estimated")}
            </label>

            <div className="pt-2 border-t border-border/60 space-y-2.5">
              <p className="text-xs font-semibold text-muted-foreground">
                {t("calendar.transfer_details")}
              </p>
              <Input
                placeholder={t("calendar.iban")}
                value={billIban}
                onChange={(e) => setBillIban(e.target.value)}
              />
              <Input
                placeholder={t("calendar.transfer_title")}
                value={billTransferTitle}
                onChange={(e) => setBillTransferTitle(e.target.value)}
              />
              <Input
                type="url"
                placeholder={t("calendar.bank_url")}
                value={billBankUrl}
                onChange={(e) => setBillBankUrl(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBillModalOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                className="bg-brand-grad rounded-full"
                disabled={createBillMutation.isPending}
              >
                {t("calendar.add_bill")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Loan Modal */}
      <Dialog open={loanModalOpen} onOpenChange={setLoanModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("calendar.loan_modal_title")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateLoanSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>{t("calendar.loan_name")}</Label>
              <Input
                required
                placeholder={t("calendar.loan_name_placeholder")}
                value={loanName}
                onChange={(e) => setLoanName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("calendar.loan_creditor")}</Label>
              <Input
                required
                placeholder={t("calendar.loan_creditor_placeholder")}
                value={loanCreditor}
                onChange={(e) => setLoanCreditor(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t("calendar.loan_installment")}</Label>
                <Input
                  required
                  inputMode="decimal"
                  placeholder="850,00"
                  value={loanInstallment}
                  onChange={(e) => setLoanInstallment(e.target.value)}
                  className="font-money"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("calendar.bill_due_day")}</Label>
                <Input
                  required
                  type="number"
                  min={1}
                  max={31}
                  value={loanDueDay}
                  onChange={(e) => setLoanDueDay(e.target.value)}
                  className="font-money"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t("calendar.loan_initial_principal")}</Label>
                <Input
                  required
                  inputMode="decimal"
                  placeholder="250000"
                  value={loanInitial}
                  onChange={(e) => setLoanInitial(e.target.value)}
                  className="font-money"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("calendar.loan_remaining_balance")}</Label>
                <Input
                  required
                  inputMode="decimal"
                  placeholder="212400"
                  value={loanRemaining}
                  onChange={(e) => setLoanRemaining(e.target.value)}
                  className="font-money"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t("calendar.loan_total_installments")}</Label>
                <Input
                  type="number"
                  min={1}
                  value={loanTotalInst}
                  onChange={(e) => setLoanTotalInst(e.target.value)}
                  className="font-money"
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("calendar.loan_remaining_installments")}</Label>
                <Input
                  type="number"
                  min={0}
                  value={loanRemInst}
                  onChange={(e) => setLoanRemInst(e.target.value)}
                  className="font-money"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border/60 space-y-2.5">
              <p className="text-xs font-semibold text-muted-foreground">
                {t("calendar.transfer_details")}
              </p>
              <Input
                placeholder={t("calendar.iban")}
                value={loanIban}
                onChange={(e) => setLoanIban(e.target.value)}
              />
              <Input
                placeholder={t("calendar.transfer_title")}
                value={loanTransferTitle}
                onChange={(e) => setLoanTransferTitle(e.target.value)}
              />
              <Input
                type="url"
                placeholder={t("calendar.bank_url")}
                value={loanBankUrl}
                onChange={(e) => setLoanBankUrl(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLoanModalOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                className="bg-brand-grad rounded-full"
                disabled={createLoanMutation.isPending}
              >
                {t("calendar.add_loan")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Loan Remaining Balance Modal */}
      <Dialog
        open={balanceTarget !== null}
        onOpenChange={(open) => !open && setBalanceTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("calendar.loan_balance_modal_title")}</DialogTitle>
            <DialogDescription>
              {t("calendar.loan_balance_modal_desc")}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!balanceTarget) return;
              const parsed = parseMoneyInput(balanceInput);
              if (!parsed || toCents(parsed) < 0n) {
                toast.error(t("budget.allocation_drawer.amount_error"));
                return;
              }
              updateLoanBalanceMutation.mutate({
                id: balanceTarget.id,
                remaining_balance: parsed,
              });
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label>{t("calendar.loan_remaining_balance")}</Label>
              <Input
                inputMode="decimal"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                className="font-money text-base"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBalanceTarget(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                className="bg-brand-grad rounded-full"
                disabled={updateLoanBalanceMutation.isPending}
              >
                {t("profile.save_budget")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
