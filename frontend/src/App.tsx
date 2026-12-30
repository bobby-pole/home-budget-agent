import type { CSSProperties } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/lib/ThemeProvider";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { useActiveBudget } from "@/hooks/use-active-budget";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { BottomNav } from "@/components/BottomNav";
import { DashboardHeader } from "@/components/DashboardHeader";
import { DemoBanner } from "@/components/DemoBanner";
import { Dashboard } from "@/pages/Dashboard";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { BudgetPage } from "@/pages/BudgetPage";
import { TransactionsPage } from "@/pages/TransactionsPage";
import { InboxPage } from "@/pages/InboxPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { MorePage } from "@/pages/MorePage";
import { AccountsPage } from "@/pages/AccountsPage";
import { CalendarPage } from "@/pages/CalendarPage";
import type { ReactNode } from "react";

const BILLS_ONLY_HIDDEN_PREFIXES = ["/dashboard", "/budget", "/inbox", "/accounts"];

function ProtectedLayout({ children }: { children: ReactNode }) {
  const { token, isDemo } = useAuth();
  const { isBillsOnly } = useActiveBudget();
  const location = useLocation();

  if (!token) return <Navigate to="/login" replace />;

  if (
    isBillsOnly &&
    BILLS_ONLY_HIDDEN_PREFIXES.some(
      (prefix) =>
        location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
    )
  ) {
    return <Navigate to="/calendar" replace />;
  }

  return (
    <SidebarProvider style={{ "--sidebar-width-icon": "4.25rem" } as CSSProperties}>
      <div
        data-budget-mode={isBillsOnly ? "bills_only" : "full"}
        className="app-ambient-bg flex min-h-screen w-full"
      >
        <AppSidebar />
        <SidebarInset className="bg-transparent">
          <div className="flex flex-col flex-1 min-h-screen relative">
            {isDemo && <DemoBanner />}
            <DashboardHeader />
            <main className="flex-1 pb-32 md:pb-10 overflow-y-auto">
              {children}
            </main>
            <BottomNav />
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/demo" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      
      <Route
        path="/dashboard"
        element={
          <ProtectedLayout>
            <Dashboard />
          </ProtectedLayout>
        }
      />
      <Route
        path="/calendar"
        element={
          <ProtectedLayout>
            <CalendarPage />
          </ProtectedLayout>
        }
      />
      <Route
        path="/budget"
        element={
          <ProtectedLayout>
            <BudgetPage />
          </ProtectedLayout>
        }
      />
      <Route
        path="/transactions"
        element={
          <ProtectedLayout>
            <TransactionsPage />
          </ProtectedLayout>
        }
      />
      <Route
        path="/inbox"
        element={
          <ProtectedLayout>
            <InboxPage />
          </ProtectedLayout>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedLayout>
            <ProfilePage />
          </ProtectedLayout>
        }
      />
      <Route
        path="/more"
        element={
          <ProtectedLayout>
            <MorePage />
          </ProtectedLayout>
        }
      />
      <Route
        path="/accounts"
        element={
          <ProtectedLayout>
            <AccountsPage />
          </ProtectedLayout>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedLayout>
            <SettingsPage />
          </ProtectedLayout>
        }
      />
      
      {/* Backward compatibility and redirects */}
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/settings/categories" element={<Navigate to="/settings" replace />} />
      
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ThemeProvider defaultTheme="system" storageKey="budget-ai-theme">
        <AuthProvider>
          <div className="min-h-screen bg-background font-sans antialiased">
            <AppRoutes />
            <Toaster
              position="top-right"
              richColors
              toastOptions={{
                className: "glass-toast text-foreground",
              }}
            />
          </div>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
