import { render, screen } from "../../__tests__/test-utils";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { DashboardHeader } from "../DashboardHeader";
import { SidebarProvider } from "../ui/sidebar";
import { AuthProvider } from "../../context/AuthContext";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/api", () => ({
  api: {
    getMyBudgets: vi.fn().mockResolvedValue([
      { id: 1, name: "Nasz dom", role: "owner", member_count: 2 },
    ]),
  },
}));

describe("DashboardHeader", () => {
  beforeEach(() => {
    localStorage.setItem(
      "budget_user",
      JSON.stringify({ email: "test@example.com", default_budget_id: 1 })
    );
  });

  afterEach(() => {
    localStorage.removeItem("budget_user");
  });

  it("should show localized H1 page title", () => {
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1024,
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AuthProvider>
          <SidebarProvider>
            <DashboardHeader />
          </SidebarProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Pulpit" })
    ).toBeInTheDocument();
  });

  it("should show budget switcher and More sheet trigger", async () => {
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1024,
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <SidebarProvider>
            <DashboardHeader />
          </SidebarProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("group", { name: "Przełącz budżet" })
    ).toBeInTheDocument();
    expect(await screen.findByText("Nasz dom")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Więcej opcji" })
    ).toBeInTheDocument();
  });

  it("should show sidebar trigger", () => {
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 500,
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <SidebarProvider>
            <DashboardHeader />
          </SidebarProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    const trigger = screen.getByRole("button", { name: /toggle sidebar/i });
    expect(trigger).toBeInTheDocument();
  });
});
