import { render, screen } from "../../__tests__/test-utils";
import { describe, it, expect } from "vitest";
import { BottomNav } from "../BottomNav";
import { MemoryRouter } from "react-router-dom";

describe("BottomNav", () => {
  it("should render localized v5 mobile navigation items and smart FAB", () => {
    render(
      <MemoryRouter>
        <BottomNav />
      </MemoryRouter>
    );

    expect(screen.getByText("Pulpit")).toBeInTheDocument();
    expect(screen.getByText("Opłaty")).toBeInTheDocument();
    expect(screen.getByText("Budżet")).toBeInTheDocument();
    expect(screen.getByText("Historia")).toBeInTheDocument();
    expect(screen.getByText("Inbox")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Dodaj wydatek" })
    ).toBeInTheDocument();
  });
});
