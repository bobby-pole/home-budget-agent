// frontend/src/lib/api.ts
import type { 
  TransactionRead as Transaction, 
  Token as AuthResponse, 
  CategoryRead as Category, 
  TagRead as Tag, 
  MonthlyBudgetSummary, 
  BudgetMemberRead as BudgetMember, 
  BudgetMemberCreate,
  TransactionUpdate,
  TransactionLineUpdate,
  AppConfigRead,
  AppStatusRead,
  UserBudgetRead,
  ChangePasswordRequest,
  UserRead,
  AccountRead,
  AccountCreate,
  AccountUpdate,
  ExternalReceiptConnectionRead,
  ExternalReceiptConnectionCreate,
  ConnectionSettingsUpdate,
  ConnectionSyncNowResponse,
  ConnectionDisconnectResponse,
  ConnectionOAuthStartResponse,
  ConnectionOAuthCallbackRequest,
  ConnectionToggleRequest,
  ReconciliationActionResponse,
  ReconciliationListResponse,
  ReconciliationStatus,
  AutoMergePolicy,
  BankCsvPreviewResponse,
  DuplicateMergeRequest,
  InboxBulkActionResponse,
  InboxBulkApproveRequest,
  InboxRejectRequest,
  ImportJobRead,
  BatchDocumentUploadResponse,
  RecurringBillRead,
  RecurringBillCreate,
  RecurringBillUpdate,
  LoanObligationRead,
  LoanObligationCreate,
  LoanObligationUpdate,
  CalendarObligationsResponse,
  PayObligationRequest,
  ObligationPaymentRead
} from "@/client";
import { getToken, clearAuth, getActiveBudget } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import axios from "axios";

export const apiClient = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// Dołącz token do każdego żądania
apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const budgetId = getActiveBudget();
  if (budgetId) {
    config.headers["X-Budget-Id"] = budgetId.toString();
  }
  const locale = getLocale();
  if (locale) {
    config.headers["Accept-Language"] = locale;
  }
  return config;
});

// Obsługa wygasłego/nieprawidłowego tokenu
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthEndpoint = error.config?.url?.includes("/auth/");
    if (error.response?.status === 401 && !isAuthEndpoint) {
      clearAuth();
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export interface SampleQuota {
  daily_limit: number;
  used: number;
  remaining: number;
  can_scan: boolean;
}

export interface DemoQuotaResponse {
  is_demo: boolean;
  daily_limit: number;
  used: number;
  remaining: number;
  can_scan: boolean;
  samples?: {
    biedronka: SampleQuota;
    lidl: SampleQuota;
  };
}

export const api = {
  // --- AUTH ---

  login: async (email: string, password: string): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>("/auth/login", { email, password });
    return response.data;
  },

  loginDemo: async (sessionId?: string, locale?: string): Promise<AuthResponse> => {
    const activeLocale = locale || getLocale();
    const headers: Record<string, string> = {
      ...(sessionId ? { "X-Demo-Session-ID": sessionId } : {}),
      ...(activeLocale ? { "X-Demo-Locale": activeLocale, "Accept-Language": activeLocale } : {}),
    };
    const response = await apiClient.post<AuthResponse>("/auth/demo", null, { headers });
    return response.data;
  },

  getDemoQuota: async (): Promise<DemoQuotaResponse> => {
    const response = await apiClient.get<DemoQuotaResponse>("/demo/quota");
    return response.data;
  },

  scanSampleReceipt: async (sampleId: "biedronka" | "lidl"): Promise<Transaction> => {
    const response = await apiClient.post<Transaction>(`/transactions/scan-sample?sample_id=${sampleId}`);
    return response.data;
  },

  resetDemo: async (): Promise<{ status: string; message: string }> => {
    const response = await apiClient.post<{ status: string; message: string }>("/auth/demo/reset");
    return response.data;
  },

  register: async (email: string, password: string): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>("/auth/register", { email, password });
    return response.data;
  },

  // --- TRANSACTIONS ---

  scanTransaction: async (file: File, force: boolean = false, note?: string) => {
    const formData = new FormData();
    formData.append("file", file);
    if (note) formData.append("note", note);
    const response = await apiClient.post<Transaction>(`/transactions/scan?force=${force}`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
  },

  scanBatch: async (
    files: File[],
    options?: {
      force?: boolean;
      account_id?: number;
      auto_merge_policy?: AutoMergePolicy;
    }
  ): Promise<BatchDocumentUploadResponse> => {
    const formData = new FormData();
    files.forEach((file) => {
      formData.append("files", file);
    });
    formData.append("force", String(Boolean(options?.force)));
    if (options?.account_id !== undefined) {
      formData.append("account_id", String(options.account_id));
    }
    if (options?.auto_merge_policy) {
      formData.append("auto_merge_policy", options.auto_merge_policy);
    }
    const response = await apiClient.post<BatchDocumentUploadResponse>(
      "/transactions/scan-batch",
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      }
    );
    return response.data;
  },

  getImportJobs: async (params?: {
    import_batch_id?: string;
    job_type?: string;
    active_only?: boolean;
    limit?: number;
  }): Promise<ImportJobRead[]> => {
    const response = await apiClient.get<ImportJobRead[]>("/import-jobs", {
      params,
    });
    return response.data;
  },

  retryImportJob: async (jobId: number): Promise<ImportJobRead> => {
    const response = await apiClient.post<ImportJobRead>(`/import-jobs/${jobId}/retry`);
    return response.data;
  },

  getTransactions: async (params?: { type?: string; account_id?: number; status?: string }) => {
    const response = params
      ? await apiClient.get<Transaction[]>("/transactions", { params })
      : await apiClient.get<Transaction[]>("/transactions");
    return response.data;
  },

  getInbox: async (params?: {
    tab?: "exceptions" | "rejected" | "all";
    source_type?: string;
    needs_review?: boolean;
  }) => {
    const response = params
      ? await apiClient.get<Transaction[]>("/transactions/inbox", { params })
      : await apiClient.get<Transaction[]>("/transactions/inbox");
    return response.data;
  },

  bulkApproveInbox: async (data: InboxBulkApproveRequest): Promise<InboxBulkActionResponse> => {
    const response = await apiClient.post<InboxBulkActionResponse>("/inbox/bulk-approve", data);
    return response.data;
  },

  rejectInboxItem: async (id: number, data?: InboxRejectRequest): Promise<Transaction> => {
    const response = await apiClient.post<Transaction>(`/inbox/${id}/reject`, data ?? {});
    return response.data;
  },

  restoreInboxItem: async (id: number, accountId?: number): Promise<Transaction> => {
    const response = await apiClient.post<Transaction>(
      `/inbox/${id}/restore`,
      undefined,
      { params: accountId !== undefined ? { account_id: accountId } : undefined }
    );
    return response.data;
  },

  getAppStatus: async () => {
    const response = await apiClient.get<AppStatusRead>("/status");
    return response.data;
  },

  markAlertRead: async (id: number) => {
    const response = await apiClient.post(`/alerts/${id}/read`);
    return response.data;
  },

  verifyTransaction: async (
    id: number,
    transaction_update: TransactionUpdate,
    lines_update?: TransactionLineUpdate[],
    keep_image: boolean = false
  ) => {
    const response = await apiClient.post<Transaction>(`/transactions/${id}/verify`, {
      transaction_update,
      lines_update,
      keep_image,
    });
    return response.data;
  },

  retryTransaction: async (transactionId: number) => {
    const response = await apiClient.post<Transaction>(`/transactions/${transactionId}/retry`);
    return response.data;
  },

  updateTransaction: async (id: number, data: Partial<Transaction> & { tag_ids?: number[] }) => {
    const response = await apiClient.patch<Transaction>(`/transactions/${id}`, data);
    return response.data;
  },

  updateTransactionLine: async (
    transactionId: number,
    lineId: number,
    data: { name?: string; price?: string; quantity?: string; category_id?: number | null }
  ) => {
    const response = await apiClient.patch(`/transactions/${transactionId}/lines/${lineId}`, data);
    return response.data;
  },

  deleteTransaction: async (id: number, options?: { preserveSource?: boolean }) => {
    if (options?.preserveSource) {
      await apiClient.delete(`/transactions/${id}`, {
        params: { preserve_source: true },
      });
    } else {
      await apiClient.delete(`/transactions/${id}`);
    }
  },

  previewImportTransactions: async (file: File): Promise<BankCsvPreviewResponse> => {
    const formData = new FormData();
    formData.append("file", file);
    const response = await apiClient.post<BankCsvPreviewResponse>(
      "/transactions/import/preview",
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      }
    );
    return response.data;
  },

  importTransactions: async (
    file: File,
    options?: {
      account_id?: number;
      auto_merge_policy?: AutoMergePolicy;
      require_account?: boolean;
    }
  ) => {
    const formData = new FormData();
    formData.append("file", file);
    if (options?.account_id !== undefined) {
      formData.append("account_id", String(options.account_id));
    }
    if (options?.auto_merge_policy) {
      formData.append("auto_merge_policy", options.auto_merge_policy);
    }
    if (options?.require_account !== undefined) {
      formData.append("require_account", String(options.require_account));
    }
    const response = await apiClient.post<{
      created: number;
      skipped: number;
      failed: number;
      approved_count?: number;
      pending_count?: number;
      auto_merged_count?: number;
      summary:
        | string
        | {
            code: string;
            imported: number;
            skipped: number;
            approved?: number;
            pending?: number;
            auto_merged?: number;
            filename: string;
          };
    }>("/transactions/import", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
  },

  createManualTransaction: async (data: {
    merchant_name: string;
    total_amount: string;
    currency: string;
    date?: string;
    category_id?: number;
    account_id?: number;
    transfer_id?: number;
    note?: string;
    tag_ids?: number[];
    type?: string;
    lines?: Array<{ name: string; price: string; quantity: string; category_id?: number | null }>;
  }): Promise<Transaction> => {
    const response = await apiClient.post<Transaction>("/transactions/manual", data);
    return response.data;
  },

  createTransfer: async (data: {
    source_account_id: number;
    destination_account_id: number;
    amount: string;
    currency?: string;
    date?: string;
    note?: string;
    category_id?: number;
  }): Promise<Transaction> => {
    const response = await apiClient.post<Transaction>("/transfers", data);
    return response.data;
  },

  deleteTransfer: async (id: number): Promise<void> => {
    await apiClient.delete(`/transfers/${id}`);
  },

  // --- BUDGET ---

  getBudgetSummary: async (year: number, month: number): Promise<MonthlyBudgetSummary> => {
    const response = await apiClient.get(`/budget/${year}/${month}/summary`);
    return response.data;
  },

  getBudgetLimits: async (year: number, month: number) => {
    const response = await apiClient.get(`/budget/${year}/${month}/limits`);
    return response.data;
  },

  setBudgetLimit: async (year: number, month: number, category_id: number, amount: string) => {
    const response = await apiClient.put(`/budget/${year}/${month}/limits/${category_id}`, { amount });
    return response.data;
  },

  deleteBudgetLimit: async (year: number, month: number, category_id: number) => {
    await apiClient.delete(`/budget/${year}/${month}/limits/${category_id}`);
  },

  // --- CATEGORIES ---

  getCategories: async (): Promise<Category[]> => {
    const response = await apiClient.get<Category[]>("/categories");
    return response.data;
  },

  createCategory: async (data: Partial<Category>): Promise<Category> => {
    const response = await apiClient.post<Category>("/categories", data);
    return response.data;
  },

  updateCategory: async (id: number, data: Partial<Category>): Promise<Category> => {
    const response = await apiClient.patch<Category>(`/categories/${id}`, data);
    return response.data;
  },

  deleteCategory: async (id: number, reassignTo?: number) => {
    const url = reassignTo ? `/categories/${id}?reassign_to=${reassignTo}` : `/categories/${id}`;
    await apiClient.delete(url);
  },

  // --- TAGS ---

  getTags: async (): Promise<Tag[]> => {
    const response = await apiClient.get<Tag[]>("/tags");
    return response.data;
  },

  createTag: async (data: Partial<Tag>): Promise<Tag> => {
    const response = await apiClient.post<Tag>("/tags", data);
    return response.data;
  },

  updateTag: async (id: number, data: Partial<Tag>): Promise<Tag> => {
    const response = await apiClient.patch<Tag>(`/tags/${id}`, data);
    return response.data;
  },

  deleteTag: async (id: number) => {
    await apiClient.delete(`/tags/${id}`);
  },

  // --- MEMBERS ---

  inviteMember: async (data: BudgetMemberCreate): Promise<BudgetMember> => {
    const res = await apiClient.post<BudgetMember>("/budget/members", data);
    return res.data;
  },
  
  getMyBudgets: async (): Promise<UserBudgetRead[]> => {
    const res = await apiClient.get<UserBudgetRead[]>("/users/me/budgets");
    return res.data;
  },

  deleteBudget: async (id: number): Promise<void> => {
    await apiClient.delete(`/budgets/${id}`);
  },

  changePassword: async (data: ChangePasswordRequest): Promise<void> => {
    await apiClient.post("/auth/change-password", data);
  },

  updateMe: async (data: { default_budget_id: number | null }): Promise<UserRead> => {
    const res = await apiClient.patch<UserRead>("/users/me", data);
    return res.data;
  },
  createBudget: async (data: {
    name: string;
    budget_mode?: "full" | "bills_only";
    icon?: string | null;
  }): Promise<UserBudgetRead> => {
    const res = await apiClient.post("/budgets", data);
    return res.data;
  },
  updateBudget: async (
    id: number,
    data: {
      name?: string;
      budget_mode?: "full" | "bills_only";
      icon?: string | null;
    }
  ): Promise<UserBudgetRead> => {
    const res = await apiClient.patch(`/budgets/${id}`, data);
    return res.data;
  },

  // --- ACCOUNTS ---

  getAccounts: async () => {
    const response = await apiClient.get<AccountRead[]>("/accounts");
    return response.data;
  },

  createAccount: async (data: AccountCreate) => {
    const response = await apiClient.post<AccountRead>("/accounts", data);
    return response.data;
  },

  updateAccount: async (id: number, data: AccountUpdate) => {
    const response = await apiClient.patch<AccountRead>(`/accounts/${id}`, data);
    return response.data;
  },

  deleteAccount: async (id: number) => {
    const response = await apiClient.delete(`/accounts/${id}`);
    return response.data;
  },

  reconcileAccount: async (id: number, real_balance: string) => {
    const response = await apiClient.post<AccountRead>(`/accounts/${id}/reconcile`, { real_balance });
    return response.data;
  },

  // --- CONNECTIONS ---

  getAppConfig: async (): Promise<AppConfigRead> => {
    const response = await apiClient.get<AppConfigRead>("/config");
    return response.data;
  },

  getConnections: async (): Promise<ExternalReceiptConnectionRead[]> => {
    const response = await apiClient.get<ExternalReceiptConnectionRead[]>("/connections");
    return response.data;
  },

  getConnection: async (id: number): Promise<ExternalReceiptConnectionRead> => {
    const response = await apiClient.get<ExternalReceiptConnectionRead>(`/connections/${id}`);
    return response.data;
  },

  createConnection: async (data: ExternalReceiptConnectionCreate): Promise<ExternalReceiptConnectionRead> => {
    const response = await apiClient.post<ExternalReceiptConnectionRead>("/connections", data);
    return response.data;
  },

  startConnectionOAuth: async (id: number): Promise<ConnectionOAuthStartResponse> => {
    const response = await apiClient.post<ConnectionOAuthStartResponse>(`/connections/${id}/oauth/start`);
    return response.data;
  },

  completeConnectionOAuth: async (
    id: number,
    data: ConnectionOAuthCallbackRequest
  ): Promise<ExternalReceiptConnectionRead> => {
    const response = await apiClient.post<ExternalReceiptConnectionRead>(
      `/connections/${id}/oauth/callback`,
      data
    );
    return response.data;
  },

  desktopLoginConnectionOAuth: async (id: number): Promise<ExternalReceiptConnectionRead> => {
    const response = await apiClient.post<ExternalReceiptConnectionRead>(
      `/connections/${id}/oauth/desktop-login`
    );
    return response.data;
  },

  syncNowConnection: async (
    id: number,
    options:
      | boolean
      | { live?: boolean; sync_from_date?: string; auto_merge_policy?: AutoMergePolicy } = true
  ): Promise<ConnectionSyncNowResponse> => {
    const normalized = typeof options === "boolean" ? { live: options } : options;
    const response = await apiClient.post<ConnectionSyncNowResponse>(
      `/connections/${id}/sync-now`,
      undefined,
      {
        params: {
          live: normalized.live ?? true,
          ...(normalized.sync_from_date ? { sync_from_date: normalized.sync_from_date } : {}),
          ...(normalized.auto_merge_policy ? { auto_merge_policy: normalized.auto_merge_policy } : {}),
        },
      }
    );
    return response.data;
  },

  updateConnectionSettings: async (
    id: number,
    data: ConnectionSettingsUpdate
  ): Promise<ExternalReceiptConnectionRead> => {
    const response = await apiClient.patch<ExternalReceiptConnectionRead>(
      `/connections/${id}/settings`,
      data
    );
    return response.data;
  },

  reconnectConnection: async (id: number): Promise<ExternalReceiptConnectionRead> => {
    const response = await apiClient.post<ExternalReceiptConnectionRead>(`/connections/${id}/reconnect`);
    return response.data;
  },

  setConnectionEnabled: async (
    id: number,
    data: ConnectionToggleRequest
  ): Promise<ExternalReceiptConnectionRead> => {
    const response = await apiClient.patch<ExternalReceiptConnectionRead>(
      `/connections/${id}/enabled`,
      data
    );
    return response.data;
  },

  disconnectConnection: async (id: number): Promise<ConnectionDisconnectResponse> => {
    const response = await apiClient.post<ConnectionDisconnectResponse>(`/connections/${id}/disconnect`);
    return response.data;
  },

  // --- RECONCILIATION ---

  getReconciliationCandidates: async (
    status?: ReconciliationStatus
  ): Promise<ReconciliationListResponse> => {
    const response = await apiClient.get<ReconciliationListResponse>("/reconciliation/candidates", {
      params: status ? { status } : undefined,
    });
    return response.data;
  },

  refreshReconciliationCandidates: async (
    status?: ReconciliationStatus
  ): Promise<ReconciliationListResponse> => {
    const response = await apiClient.post<ReconciliationListResponse>(
      "/reconciliation/refresh",
      undefined,
      { params: status ? { status } : undefined }
    );
    return response.data;
  },

  acceptReconciliation: async (linkId: number): Promise<ReconciliationActionResponse> => {
    const response = await apiClient.post<ReconciliationActionResponse>(
      `/reconciliation/${linkId}/accept`
    );
    return response.data;
  },

  rejectReconciliation: async (linkId: number): Promise<ReconciliationActionResponse> => {
    const response = await apiClient.post<ReconciliationActionResponse>(
      `/reconciliation/${linkId}/reject`
    );
    return response.data;
  },

  unlinkReconciliation: async (linkId: number): Promise<ReconciliationActionResponse> => {
    const response = await apiClient.post<ReconciliationActionResponse>(
      `/reconciliation/${linkId}/unlink`
    );
    return response.data;
  },

  // --- RECURRING BILLS, LOANS & PAYMENT CALENDAR (#300) ---

  getBills: async (): Promise<RecurringBillRead[]> => {
    const res = await apiClient.get<RecurringBillRead[]>("/bills");
    return res.data;
  },

  createBill: async (data: RecurringBillCreate): Promise<RecurringBillRead> => {
    const res = await apiClient.post<RecurringBillRead>("/bills", data);
    return res.data;
  },

  updateBill: async (
    billId: number,
    data: RecurringBillUpdate
  ): Promise<RecurringBillRead> => {
    const res = await apiClient.patch<RecurringBillRead>(`/bills/${billId}`, data);
    return res.data;
  },

  deleteBill: async (billId: number): Promise<void> => {
    await apiClient.delete(`/bills/${billId}`);
  },

  getLoans: async (): Promise<LoanObligationRead[]> => {
    const res = await apiClient.get<LoanObligationRead[]>("/loans");
    return res.data;
  },

  createLoan: async (data: LoanObligationCreate): Promise<LoanObligationRead> => {
    const res = await apiClient.post<LoanObligationRead>("/loans", data);
    return res.data;
  },

  updateLoan: async (
    loanId: number,
    data: LoanObligationUpdate
  ): Promise<LoanObligationRead> => {
    const res = await apiClient.patch<LoanObligationRead>(`/loans/${loanId}`, data);
    return res.data;
  },

  deleteLoan: async (loanId: number): Promise<void> => {
    await apiClient.delete(`/loans/${loanId}`);
  },

  getCalendarObligations: async (
    year: number,
    month: number,
    budgetId?: number
  ): Promise<CalendarObligationsResponse> => {
    const res = await apiClient.get<CalendarObligationsResponse>(
      "/calendar/obligations",
      {
        params: {
          year,
          month,
          ...(budgetId !== undefined ? { budget_id: budgetId } : {}),
        },
      }
    );
    return res.data;
  },

  payObligation: async (
    data: PayObligationRequest
  ): Promise<ObligationPaymentRead> => {
    const res = await apiClient.post<ObligationPaymentRead>(
      "/calendar/obligations/pay",
      data
    );
    return res.data;
  },

  undoObligationPayment: async (paymentId: number): Promise<void> => {
    await apiClient.delete(`/calendar/obligations/payments/${paymentId}`);
  },

  mergeDuplicateReconciliation: async (
    linkId: number,
    data?: DuplicateMergeRequest
  ): Promise<ReconciliationActionResponse> => {
    const response = await apiClient.post<ReconciliationActionResponse>(
      `/reconciliation/${linkId}/merge-duplicate`,
      data ?? {}
    );
    return response.data;
  },
};
