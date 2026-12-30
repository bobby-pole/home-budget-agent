import { useState } from "react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  MoreHorizontal,
  Landmark,
  ScanLine,
  Upload,
  User,
  SlidersHorizontal,
  LogOut,
  ChevronRight,
} from "lucide-react";
import { ThemeToggle } from "@/components/dashboard/ThemeToggle";
import { BudgetIcon } from "@/components/BudgetIcon";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { useActiveBudget } from "@/hooks/use-active-budget";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ScanReceiptModal } from "@/components/modals/ScanReceiptModal";

const routeTitleKeys: Record<string, string> = {
  "/dashboard": "nav.route_titles.dashboard",
  "/calendar": "nav.route_titles.calendar",
  "/budget": "nav.route_titles.budget",
  "/transactions": "nav.route_titles.transactions",
  "/inbox": "nav.route_titles.inbox",
  "/accounts": "nav.route_titles.accounts",
  "/settings": "nav.route_titles.settings",
  "/profile": "nav.user_menu.profile",
  "/more": "nav.route_titles.more",
};

function getPageTitle(pathname: string): string {
  for (const [route, key] of Object.entries(routeTitleKeys)) {
    if (pathname === route || pathname.startsWith(`${route}/`)) {
      return t(key);
    }
  }
  return t("sidebar.smart_budget");
}

export function DashboardHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { budgets, resolvedActiveBudgetId, isBillsOnly, switchBudget } =
    useActiveBudget();
  const [moreOpen, setMoreOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  const pageTitle = getPageTitle(location.pathname);

  const handleNavigate = (path: string) => {
    setMoreOpen(false);
    navigate(path);
  };

  const handleLogout = () => {
    setMoreOpen(false);
    logout();
  };

  const handleSelectBudget = (budgetId: number, mode?: string) => {
    if (budgetId === resolvedActiveBudgetId) return;
    const wasBillsOnly = isBillsOnly;
    switchBudget(budgetId);
    if (mode === "bills_only") {
      navigate("/calendar");
    } else if (wasBillsOnly && (location.pathname === "/calendar" || location.pathname === "/transactions")) {
      navigate("/dashboard");
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 bg-gradient-to-b from-background/90 via-background/60 to-transparent md:bg-none px-4 pt-4 pb-2 md:px-7 md:pt-5 md:pb-2">
        <div className="flex items-center justify-between gap-3">
          {/* Left: Desktop sidebar trigger + smoked-glass budget switcher */}
          <div className="flex items-center gap-2.5 min-w-0">
            <SidebarTrigger className="hidden md:flex -ml-1" />

            <div
              role="group"
              aria-label={t("nav.budget_switcher.aria_label")}
              className="glass-surface inline-flex items-center gap-0.5 rounded-full p-1 max-w-full overflow-x-auto"
            >
              {budgets.length > 0 ? (
                budgets.map((budget) => {
                  const isActive = budget.id === resolvedActiveBudgetId;
                  return (
                    <button
                      key={budget.id}
                      type="button"
                      onClick={() =>
                        handleSelectBudget(budget.id, budget.budget_mode)
                      }
                      aria-pressed={isActive}
                      aria-label={budget.name}
                      className={cn(
                        "flex items-center h-9 min-w-9 rounded-full px-2.5 text-[13px] transition-all duration-200 cursor-pointer shrink-0",
                        isActive
                          ? "bg-card text-foreground font-semibold shadow-sm px-3.5"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <BudgetIcon
                        name={budget.icon}
                        className={cn(
                          "size-[17px] shrink-0",
                          isActive && "text-primary"
                        )}
                      />
                      <span
                        className={cn(
                          "overflow-hidden whitespace-nowrap transition-all duration-250",
                          isActive
                            ? "max-w-[140px] ml-2"
                            : "max-w-0 md:max-w-[110px] md:ml-1.5"
                        )}
                      >
                        {budget.name}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="flex items-center h-9 rounded-full bg-card text-foreground font-semibold shadow-sm px-3.5 text-[13px]">
                  <BudgetIcon
                    name="home"
                    className="size-[17px] text-primary shrink-0"
                  />
                  <span className="ml-2 truncate max-w-[140px]">
                    {t("nav.budget_switcher.default_name")}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Theme toggle + "..." More sheet trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />

            {user && (
              <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    aria-label={t("nav.more_sheet.aria_label")}
                    className="glass-surface size-10 rounded-full grid place-items-center text-foreground hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <MoreHorizontal className="size-5" strokeWidth={1.75} />
                  </button>
                </SheetTrigger>
                <SheetContent
                  side="right"
                  className="glass-sheet border-l border-[var(--material-edge)] w-[320px] sm:w-[360px] p-5"
                >
                  <SheetHeader className="text-left pb-4">
                    <SheetTitle className="font-display text-xl font-bold">
                      {t("nav.more_sheet.title")}
                    </SheetTitle>
                  </SheetHeader>

                  <div className="flex flex-col gap-1.5">
                    {!isBillsOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleNavigate("/accounts")}
                          className="flex items-center gap-3 rounded-2xl p-3 text-left hover:bg-muted/70 transition-colors cursor-pointer"
                        >
                          <span className="size-10 rounded-full grid place-items-center bg-accent text-primary shrink-0">
                            <Landmark className="size-[19px]" strokeWidth={1.75} />
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-semibold text-foreground">
                              {t("nav.more_sheet.accounts")}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {t("nav.more_sheet.accounts_desc")}
                            </div>
                          </div>
                          <ChevronRight
                            className="size-4 text-muted-foreground shrink-0"
                            strokeWidth={1.75}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setMoreOpen(false);
                            setScanOpen(true);
                          }}
                          className="flex items-center gap-3 rounded-2xl p-3 text-left hover:bg-muted/70 transition-colors cursor-pointer"
                        >
                          <span className="size-10 rounded-full grid place-items-center bg-accent text-primary shrink-0">
                            <ScanLine className="size-[19px]" strokeWidth={1.75} />
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-semibold text-foreground">
                              {t("nav.more_sheet.scan")}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {t("nav.more_sheet.scan_desc")}
                            </div>
                          </div>
                          <ChevronRight
                            className="size-4 text-muted-foreground shrink-0"
                            strokeWidth={1.75}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleNavigate("/transactions")}
                          className="flex items-center gap-3 rounded-2xl p-3 text-left hover:bg-muted/70 transition-colors cursor-pointer"
                        >
                          <span className="size-10 rounded-full grid place-items-center bg-accent text-primary shrink-0">
                            <Upload className="size-[19px]" strokeWidth={1.75} />
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-semibold text-foreground">
                              {t("nav.more_sheet.import")}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {t("nav.more_sheet.import_desc")}
                            </div>
                          </div>
                          <ChevronRight
                            className="size-4 text-muted-foreground shrink-0"
                            strokeWidth={1.75}
                          />
                        </button>

                        <div className="my-2 h-px bg-border" />
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => handleNavigate("/profile")}
                      className="flex items-center gap-3 rounded-2xl p-3 text-left hover:bg-muted/70 transition-colors cursor-pointer"
                    >
                      <span className="size-10 rounded-full grid place-items-center bg-muted text-foreground shrink-0">
                        <User className="size-[19px]" strokeWidth={1.75} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-foreground">
                          {t("nav.more_sheet.profile")}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {user.email}
                        </div>
                      </div>
                      <ChevronRight
                        className="size-4 text-muted-foreground shrink-0"
                        strokeWidth={1.75}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleNavigate("/settings")}
                      className="flex items-center gap-3 rounded-2xl p-3 text-left hover:bg-muted/70 transition-colors cursor-pointer"
                    >
                      <span className="size-10 rounded-full grid place-items-center bg-muted text-foreground shrink-0">
                        <SlidersHorizontal
                          className="size-[19px]"
                          strokeWidth={1.75}
                        />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-foreground">
                          {t("nav.more_sheet.settings")}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {t("nav.more_sheet.settings_desc")}
                        </div>
                      </div>
                      <ChevronRight
                        className="size-4 text-muted-foreground shrink-0"
                        strokeWidth={1.75}
                      />
                    </button>

                    <div className="my-2 h-px bg-border" />

                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex items-center gap-3 rounded-2xl p-3 text-left text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                    >
                      <span className="size-10 rounded-full grid place-items-center bg-destructive/10 text-destructive shrink-0">
                        <LogOut className="size-[19px]" strokeWidth={1.75} />
                      </span>
                      <span className="text-sm font-semibold">
                        {t("nav.more_sheet.logout")}
                      </span>
                    </button>
                  </div>
                </SheetContent>
              </Sheet>
            )}
          </div>
        </div>

        {/* Screen H1 title (30px / 700 Space Grotesk per HANDOFF.md) */}
        <h1 className="font-display text-[28px] md:text-[30px] font-bold tracking-[-0.025em] text-foreground mt-3 leading-tight">
          {pageTitle}
        </h1>
      </header>

      <ScanReceiptModal open={scanOpen} onOpenChange={setScanOpen} />
    </>
  );
}
