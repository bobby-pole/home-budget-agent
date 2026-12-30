import { useEffect, useRef, useState } from "react";
import { Home, Calendar, Wallet, History, Inbox, Plus } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { api } from "@/lib/api";
import { QuickEntryDrawer } from "./QuickEntryDrawer";
import { useActiveBudget } from "@/hooks/use-active-budget";
import { useScanReceipt } from "@/hooks/use-scan-receipt";
import { useAddTransaction } from "@/hooks/use-add-transaction";
import { AddTransactionModal } from "@/components/dashboard/AddTransactionModal";
import { ScanReceiptModal } from "@/components/modals/ScanReceiptModal";

const mobileNavItems = [
  {
    key: "dashboard",
    labelKey: "nav.items.dashboard",
    icon: Home,
    href: "/dashboard",
  },
  {
    key: "calendar",
    labelKey: "nav.items.calendar",
    icon: Calendar,
    href: "/calendar",
  },
  {
    key: "budget",
    labelKey: "nav.items.budget",
    icon: Wallet,
    href: "/budget",
  },
  {
    key: "transactions",
    labelKey: "nav.items.transactions",
    icon: History,
    href: "/transactions",
  },
  {
    key: "inbox",
    labelKey: "nav.items.inbox",
    icon: Inbox,
    href: "/inbox",
  },
] as const;

export function BottomNav() {
  const location = useLocation();
  const pathname = location.pathname;
  const [isQuickEntryOpen, setIsQuickEntryOpen] = useState(false);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [isFabAway, setIsFabAway] = useState(false);
  const lastScrollY = useRef(0);

  const { isBillsOnly } = useActiveBudget();
  const { scanReceipt, isScanning } = useScanReceipt();
  const { isAddTxOpen, setIsAddTxOpen, openAddTransaction } =
    useAddTransaction();

  const visibleMobileItems = isBillsOnly
    ? mobileNavItems.filter(
        (item) => item.key === "calendar" || item.key === "transactions"
      )
    : mobileNavItems;

  const { data: statusData } = useQuery({
    queryKey: ["status"],
    queryFn: api.getAppStatus,
    refetchInterval: 5000,
    enabled: false,
  });

  const pendingInboxCount = statusData?.inbox_items?.length ?? 0;

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY;
      if (currentY > lastScrollY.current + 12 && currentY > 60) {
        setIsFabAway(true);
      } else if (currentY < lastScrollY.current - 8 || currentY <= 40) {
        setIsFabAway(false);
      }
      lastScrollY.current = currentY;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const fabLabel = t("nav.fab.add_expense");

  return (
    <>
      {/* Floating smart FAB (mobile + desktop, full budgets only): expands on hover/focus, tucks aside on scroll down */}
      {!isBillsOnly && (
        <button
          type="button"
          onClick={() => setIsQuickEntryOpen(true)}
          aria-label={fabLabel}
          className={cn(
            "group fixed right-4 bottom-[92px] md:right-7 md:bottom-7 z-40",
            "flex items-center justify-center h-12 min-w-12 rounded-full px-3",
            "bg-brand-grad shadow-[0_12px_26px_-12px_rgb(0_0_0/0.55)]",
            "transition-all duration-250 ease-out cursor-pointer",
            "hover:px-4 focus-visible:px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            isFabAway && "translate-x-9 opacity-60 hover:translate-x-0 hover:opacity-100 focus-visible:translate-x-0 focus-visible:opacity-100"
          )}
        >
          <Plus className="size-5 shrink-0" strokeWidth={2} />
          <span className="max-w-0 overflow-hidden whitespace-nowrap text-sm font-semibold transition-all duration-300 group-hover:max-w-[160px] group-hover:pl-2 group-focus-visible:max-w-[160px] group-focus-visible:pl-2">
            {fabLabel}
          </span>
        </button>
      )}

      {/* Floating smoked-glass bottom navigation bar (mobile only) */}
      <nav
        aria-label={t("nav.more_sheet.title")}
        className="md:hidden fixed bottom-3.5 left-3 right-3 z-40 glass-surface rounded-[28px] px-1.5 py-2"
      >
        <div className="flex items-center justify-around">
          {visibleMobileItems.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            const label = t(item.labelKey);
            return (
              <Link
                key={item.key}
                to={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex flex-1 flex-col items-center justify-center gap-0.5 py-0.5 text-[11px] font-medium transition-colors min-h-[44px]",
                  isActive
                    ? "text-primary font-semibold"
                    : "text-foreground/70 hover:text-foreground"
                )}
              >
                <span
                  className={cn(
                    "grid place-items-center w-[52px] h-7 rounded-full transition-colors",
                    isActive && "bg-accent text-primary"
                  )}
                >
                  <item.icon className="size-[20px]" strokeWidth={1.75} />
                </span>
                <span className="leading-tight">{label}</span>
                {item.key === "inbox" && pendingInboxCount > 0 && (
                  <span className="absolute top-0 left-[calc(50%+10px)] min-w-[17px] h-[17px] px-1 rounded-full bg-brand-grad text-[10px] font-bold grid place-items-center font-money">
                    {pendingInboxCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      <QuickEntryDrawer
        open={isQuickEntryOpen}
        onOpenChange={setIsQuickEntryOpen}
        onScanReceipt={scanReceipt}
        onOpenScanModal={() => setIsScanModalOpen(true)}
        onManualEntry={openAddTransaction}
        scanPending={isScanning}
      />
      <ScanReceiptModal
        open={isScanModalOpen}
        onOpenChange={setIsScanModalOpen}
      />
      <AddTransactionModal open={isAddTxOpen} onOpenChange={setIsAddTxOpen} />
    </>
  );
}
