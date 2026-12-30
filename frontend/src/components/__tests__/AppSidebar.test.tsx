import { render, screen } from "../../__tests__/test-utils";
import { describe, it, expect, vi } from "vitest";
import { AppSidebar } from "../AppSidebar";
import { MemoryRouter } from "react-router-dom";
import { SidebarProvider } from "../ui/sidebar";

vi.mock("@/lib/api", () => ({
  api: {
    getTransactions: vi.fn().mockResolvedValue([]),
    getAppStatus: vi.fn().mockResolvedValue({
      inbox_items: [
        { id: 1, total_amount: 100 },
        { id: 3, total_amount: 300 },
      ],
      unread_alerts: [],
    }),
    markAlertRead: vi.fn().mockResolvedValue({ status: "ok" }),
  },
}));

vi.mock("@/context/AuthContext", () => {
  const value = {
    user: { email: "test@example.com" },
    activeBudgetId: null,
    switchBudget: vi.fn(),
    logout: vi.fn(),
  };
  return {
    useAuth: () => value,
    useOptionalAuth: () => value,
  };
});

describe("AppSidebar", () => {
  const renderSidebar = () => {
    return render(
      <MemoryRouter>
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>
      </MemoryRouter>
    );
  };

  it("should render localized v5 navigation items", () => {
    renderSidebar();

    expect(screen.getByText("Pulpit")).toBeInTheDocument();
    expect(screen.getByText("Budżet")).toBeInTheDocument();
    expect(screen.getByText("Historia")).toBeInTheDocument();
    expect(screen.getByText("Inbox")).toBeInTheDocument();
    expect(screen.getByText("Konta")).toBeInTheDocument();
  });

  it("should show pending inbox count badge", async () => {
    renderSidebar();

    const badge = await screen.findByText("2");
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveClass("bg-brand-grad");
  });

  it("should show Rachownik brand name when expanded", () => {
    renderSidebar();
    expect(screen.getByText("Rachownik")).toBeInTheDocument();
  });
});
