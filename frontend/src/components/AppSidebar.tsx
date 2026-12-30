import { t } from "@/lib/i18n";
import { getCategoryDisplayName } from "@/lib/constants";
import { formatMoneyFixed } from "@/lib/money";
import {
  Home,
  Calendar,
  Wallet,
  History,
  Inbox,
  Landmark,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useActiveBudget } from "@/hooks/use-active-budget";
import { cn } from "@/lib/utils";
import { Link, useLocation } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarGroup,
  SidebarGroupContent,
  useSidebar,
} from "@/components/ui/sidebar";

const mainNavItems = [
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
  {
    key: "accounts",
    labelKey: "nav.items.accounts",
    icon: Landmark,
    href: "/accounts",
  },
] as const;

export function AppSidebar() {
  const location = useLocation();
  const pathname = location.pathname;
  const { state } = useSidebar();
  const isCollapsed = state === "collapsed";
  const { isBillsOnly } = useActiveBudget();
  const queryClient = useQueryClient();

  const visibleNavItems = isBillsOnly
    ? mainNavItems.filter(
        (item) => item.key === "calendar" || item.key === "transactions"
      )
    : mainNavItems;

  const { data: statusData } = useQuery({
    queryKey: ["status"],
    queryFn: api.getAppStatus,
    refetchInterval: 5000,
  });

  const { mutate: markRead } = useMutation({
    mutationFn: api.markAlertRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["status"] });
    },
  });

  useEffect(() => {
    if (statusData?.unread_alerts && statusData.unread_alerts.length > 0) {
      statusData.unread_alerts.forEach((alert) => {
        let title = t("alerts.default_title");
        let description = alert.message;

        try {
          const payload = JSON.parse(alert.message);
          if (payload.type === "zeroed_envelope") {
            title = t("alerts.zeroed_envelope_title");
            description = t("alerts.zeroed_envelope_desc", {
              category: getCategoryDisplayName(alert.category_name),
              remaining: formatMoneyFixed(payload.remaining),
            });
          }
        } catch {
          // Fallback to raw string if not JSON
        }

        toast.warning(title, {
          description,
          duration: 10000,
        });
        markRead(alert.id);
      });
    }
  }, [statusData?.unread_alerts, markRead]);

  const pendingScansCount = statusData?.inbox_items?.length || 0;

  return (
    <Sidebar
      collapsible="icon"
      variant="sidebar"
      className="border-r border-[var(--material-edge)] [&_[data-sidebar=sidebar]]:bg-transparent [&_[data-sidebar=sidebar]]:glass-surface"
    >
      <SidebarHeader className="px-3 pt-6 pb-4">
        <div
          className={cn(
            "flex items-center",
            isCollapsed ? "justify-center" : "px-2"
          )}
        >
          <Link to={isBillsOnly ? "/calendar" : "/dashboard"} className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center justify-center size-9 rounded-xl bg-brand-grad shrink-0 shadow-sm">
              <Wallet className="size-4.5" strokeWidth={1.75} />
            </div>
            {!isCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-display text-lg font-bold text-sidebar-foreground tracking-tight truncate leading-none">
                  {t("sidebar.smart_budget")}
                </span>
                <span className="text-[11px] text-muted-foreground truncate mt-1">
                  {t("sidebar.personal_finance")}
                </span>
              </div>
            )}
          </Link>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2.5">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {visibleNavItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                const label = t(item.labelKey);
                return (
                  <SidebarMenuItem key={item.key}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={label}
                      size="lg"
                      className={cn(
                        "rounded-[14px] transition-all duration-200 text-muted-foreground hover:text-foreground",
                        isActive &&
                          "bg-accent text-foreground font-semibold [&_svg]:text-primary",
                        isCollapsed && "justify-center"
                      )}
                    >
                      <Link
                        to={item.href}
                        aria-current={isActive ? "page" : undefined}
                      >
                        <item.icon
                          className={cn("shrink-0", isCollapsed ? "size-5" : "size-[19px]")}
                          strokeWidth={1.75}
                        />
                        {!isCollapsed && <span>{label}</span>}
                      </Link>
                    </SidebarMenuButton>
                    {item.key === "inbox" && pendingScansCount > 0 && (
                      <SidebarMenuBadge className="bg-brand-grad rounded-full px-1.5 min-w-[20px] h-5 text-[11px] font-bold">
                        {pendingScansCount}
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
