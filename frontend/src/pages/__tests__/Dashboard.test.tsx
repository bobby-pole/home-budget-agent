import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { render } from "@/__tests__/test-utils";
import { Dashboard } from "@/pages/Dashboard";

vi.mock("@/components/dashboard/SpendingPieChart", () => ({
  SpendingPieChart: () => <div data-testid="mock-pie-chart">SpendingPieChart</div>,
}));

vi.mock("@/components/dashboard/TopEnvelopesCard", () => ({
  TopEnvelopesCard: () => <div data-testid="mock-top-envelopes">TopEnvelopesCard</div>,
}));

vi.mock("@/components/dashboard/RecentTransactionsList", () => ({
  RecentTransactionsList: () => <div data-testid="mock-recent-transactions">RecentTransactionsList</div>,
}));

vi.mock("@/components/dashboard/AccountsWidget", () => ({
  AccountsWidget: () => <div data-testid="mock-accounts-widget">AccountsWidget</div>,
}));

vi.mock("@/components/dashboard/AddTransactionModal", () => ({
  AddTransactionModal: ({ open }: { open: boolean }) =>
    open ? <div data-testid="mock-add-transaction-modal">AddTransactionModal</div> : null,
}));

vi.mock("@/components/QuickEntryDrawer", () => ({
  QuickEntryDrawer: ({ open }: { open: boolean }) =>
    open ? <div data-testid="mock-quick-entry-drawer">QuickEntryDrawer</div> : null,
}));

const mockGetTransactions = vi.fn();
const mockGetBudgetSummary = vi.fn();

vi.mock("@/lib/api", () => ({
  api: {
    getTransactions: () => mockGetTransactions(),
    getBudgetSummary: () => mockGetBudgetSummary(),
    getCategories: vi.fn().mockResolvedValue([]),
    getAccounts: vi.fn().mockResolvedValue([]),
    getAppStatus: vi.fn().mockResolvedValue({ inbox_items: [], unread_alerts: [] }),
    scanTransaction: vi.fn(),
  },
}));

describe("Dashboard", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01"));
    mockGetTransactions.mockResolvedValue([]);
    mockGetBudgetSummary.mockResolvedValue({
      year: 2026,
      month: 3,
      total_planned: "0.00",
      total_spent: "0.00",
      net_cash_flow: "0.00",
      total_income: "0.00",
      categories: [],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderDashboard = () =>
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

  it("shows loading state before data resolves", () => {
    mockGetTransactions.mockReturnValue(new Promise(() => {}));
    renderDashboard();
    expect(screen.getByText(/Przygotowujemy Twój pulpit/i)).toBeInTheDocument();
  });

  it("renders v5 hero, quick actions, pacing bar, and dashboard cards after data loads", async () => {
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText("Bezpiecznie do wydania")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Skanuj" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Import" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Wydatek" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Konta" })).toBeInTheDocument();
      expect(screen.getByTestId("mock-pie-chart")).toBeInTheDocument();
      expect(screen.getByTestId("mock-top-envelopes")).toBeInTheDocument();
      expect(screen.getByTestId("mock-recent-transactions")).toBeInTheDocument();
      expect(screen.getByTestId("mock-accounts-widget")).toBeInTheDocument();
    });
  });

  it("pressing N key opens QuickEntryDrawer", async () => {
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText("Bezpiecznie do wydania")).toBeInTheDocument();
    });

    expect(screen.queryByTestId("mock-quick-entry-drawer")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "n" });
    expect(screen.getByTestId("mock-quick-entry-drawer")).toBeInTheDocument();
  });

  it("snapshot — loaded state", async () => {
    const { container } = renderDashboard();
    await waitFor(() => {
      expect(screen.getByText("Bezpiecznie do wydania")).toBeInTheDocument();
    });
    expect(container).toMatchSnapshot();
  });
});
