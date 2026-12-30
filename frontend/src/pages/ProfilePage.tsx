import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { Trash2, UserPlus, CheckCircle, Shield, Plus, Pencil } from "lucide-react";
import { BudgetIcon, BUDGET_ICON_KEYS } from "@/components/BudgetIcon";
import type { BudgetMemberCreate, BudgetMode, UserBudgetRead } from "@/client";
import { cn } from "@/lib/utils";

const passwordSchema = z.object({
  old_password: z.string().min(1, t("profile.old_password_required")),
  new_password: z.string().min(6, t("profile.password_min")),
  confirm_password: z.string().min(1, t("profile.confirm_required")),
}).refine((data) => data.new_password === data.confirm_password, {
  message: t("profile.passwords_dont_match"),
  path: ["confirm_password"],
});

type PasswordFormValues = z.infer<typeof passwordSchema>;

const inviteSchema = z.object({
  email: z.string().email(t("profile.email_invalid")),
  role: z.enum(["owner", "editor", "viewer"]),
});

type InviteFormValues = z.infer<typeof inviteSchema>;

const budgetFormSchema = z.object({
  name: z.string().min(1, t("profile.budget_name_required")),
  budget_mode: z.enum(["full", "bills_only"]),
  icon: z.string().min(1),
});

type BudgetFormValues = z.infer<typeof budgetFormSchema>;

export function ProfilePage() {
  const { user, activeBudgetId, switchBudget, updateUser, isDemo } = useAuth();
  const queryClient = useQueryClient();
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [budgetToDelete, setBudgetToDelete] = useState<number | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isCreateBudgetModalOpen, setIsCreateBudgetModalOpen] = useState(false);
  const [budgetToEdit, setBudgetToEdit] = useState<UserBudgetRead | null>(null);

  const { data: budgets = [], isLoading } = useQuery({
    queryKey: ["my-budgets"],
    queryFn: api.getMyBudgets,
  });

  const activeBudget = budgets.find(b => b.id === activeBudgetId) || budgets?.[0];
  const isOwner = activeBudget?.role === "owner";
  const canInvite = isOwner;

  // Password Form
  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { old_password: "", new_password: "", confirm_password: "" },
  });

  const passwordMutation = useMutation({
    mutationFn: (values: PasswordFormValues) => api.changePassword({
      old_password: values.old_password,
      new_password: values.new_password,
    }),
    onSuccess: () => {
      toast.success(t("profile.success_password"));
      passwordForm.reset();
    },
    onError: () => toast.error(t("profile.error_password")),
  });

  // Invite Form
  const inviteForm = useForm<InviteFormValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "editor" },
  });

  const inviteMutation = useMutation({
    mutationFn: (values: InviteFormValues) => api.inviteMember(values as BudgetMemberCreate),
    onSuccess: () => {
      toast.success(t("profile.success_invite"));
      setIsInviteModalOpen(false);
      inviteForm.reset();
    },
    onError: (err: Error & { response?: { data?: { detail?: string } } }) => toast.error(err.response?.data?.detail || t("profile.error_invite")),
  });

  // Set Default Budget
  const defaultBudgetMutation = useMutation({
    mutationFn: (id: number) => api.updateMe({ default_budget_id: id }),
    onSuccess: (updatedUser) => {
      toast.success(t("profile.success_default"));
      updateUser(updatedUser);
    },
    onError: () => toast.error(t("profile.error_default")),
  });

  // Delete Budget
  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteBudget(id),
    onSuccess: () => {
      toast.success(t("profile.success_delete"));
      queryClient.invalidateQueries({ queryKey: ["my-budgets"] });
      if (activeBudgetId === budgetToDelete) {
        const freshBudgets = queryClient.getQueryData<UserBudgetRead[]>(["my-budgets"]) || budgets;
        const nextBudget = freshBudgets.find(b => b.id !== budgetToDelete);
        if (nextBudget) switchBudget(nextBudget.id);
      }
    },
    onError: (err: Error & { response?: { data?: { detail?: string } } }) => toast.error(err.response?.data?.detail || t("profile.error_delete_fallback")),
  });

  // Create Budget
  const createBudgetForm = useForm<BudgetFormValues>({
    resolver: zodResolver(budgetFormSchema),
    defaultValues: { name: "", budget_mode: "full", icon: "home" },
  });

  const createBudgetMutation = useMutation({
    mutationFn: (values: BudgetFormValues) => api.createBudget(values),
    onSuccess: () => {
      toast.success(t("profile.success_create_budget"));
      setIsCreateBudgetModalOpen(false);
      createBudgetForm.reset({ name: "", budget_mode: "full", icon: "home" });
      queryClient.invalidateQueries({ queryKey: ["my-budgets"] });
    },
    onError: () => toast.error(t("profile.error_create_budget")),
  });

  // Edit Budget (name, mode, icon)
  const editBudgetForm = useForm<BudgetFormValues>({
    resolver: zodResolver(budgetFormSchema),
    defaultValues: { name: "", budget_mode: "full", icon: "home" },
  });

  const editBudgetMutation = useMutation({
    mutationFn: (values: BudgetFormValues) => {
      if (!budgetToEdit) throw new Error("No budget selected");
      return api.updateBudget(budgetToEdit.id, values);
    },
    onSuccess: () => {
      toast.success(t("profile.success_rename_budget"));
      setBudgetToEdit(null);
      editBudgetForm.reset({ name: "", budget_mode: "full", icon: "home" });
      queryClient.invalidateQueries({ queryKey: ["my-budgets"] });
    },
    onError: () => toast.error(t("profile.error_rename_budget")),
  });

  return (
    <div className="p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">{t("profile.title")}</h2>
          <p className="text-muted-foreground">{t("profile.subtitle")}</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Account Details */}
          <Card>
            <CardHeader>
              <CardTitle>{t("profile.account_details")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                <p className="text-sm font-medium leading-none">{t("profile.email")}</p>
                <p className="text-sm text-muted-foreground">{user?.email}</p>
              </div>
            </CardContent>
          </Card>

          {/* Change Password */}
          <Card className={cn(isDemo && "opacity-75")}>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle>{t("profile.change_password")}</CardTitle>
              </div>
              {isDemo && (
                <span className="text-xs text-muted-foreground border border-border px-2 py-0.5 rounded-full font-medium">
                  {t("demo.disabled_in_demo")}
                </span>
              )}
            </CardHeader>
            <CardContent>
              <Form {...passwordForm}>
                <form
                  onSubmit={passwordForm.handleSubmit((v) => {
                    if (isDemo) return;
                    passwordMutation.mutate(v);
                  })}
                  className="space-y-4"
                >
                  <FormField
                    control={passwordForm.control}
                    name="old_password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("profile.old_password")}</FormLabel>
                        <FormControl><Input type="password" disabled={isDemo} {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={passwordForm.control}
                    name="new_password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("profile.new_password")}</FormLabel>
                        <FormControl><Input type="password" disabled={isDemo} {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={passwordForm.control}
                    name="confirm_password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("profile.confirm_password")}</FormLabel>
                        <FormControl><Input type="password" disabled={isDemo} {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <Button
                    type="submit"
                    disabled={isDemo || passwordMutation.isPending}
                    title={isDemo ? t("demo.disabled_in_demo") : undefined}
                  >
                    {t("profile.change_password")}
                  </Button>
                </form>
              </Form>
            </CardContent>
          </Card>
        </div>

        {/* Budgets List */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>{t("profile.my_budgets")}</CardTitle>
              <CardDescription>{t("profile.budgets_subtitle")}</CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (isDemo) return;
                setIsCreateBudgetModalOpen(true);
              }}
              disabled={isDemo}
              title={isDemo ? t("demo.disabled_in_demo") : undefined}
              className={cn(isDemo && "opacity-50 cursor-not-allowed")}
            >
              <Plus className="w-4 h-4 mr-2" /> {t("profile.create_budget")}
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? (
              <p>{t("profile.loading_budgets")}</p>
            ) : (
              <div className="space-y-4">
                {budgets.map((b) => {
                  const isActive = b.id === activeBudget?.id;
                  const isDefault = b.id === user?.default_budget_id;
                  const isBillsMode = b.budget_mode === "bills_only";
                  return (
                    <div key={b.id} className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border rounded-2xl ${isActive ? 'bg-accent/60 border-primary/40' : 'border-border/70'}`}>
                      <div className="flex items-start gap-3">
                        <span className={cn(
                          "size-10 rounded-full grid place-items-center shrink-0 mt-0.5",
                          isBillsMode
                            ? "bg-[var(--budget-secondary)]/15 text-[var(--budget-secondary)]"
                            : "bg-accent text-primary"
                        )}>
                          <BudgetIcon name={b.icon} className="size-5" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold">{b.name}</h4>
                            <span className={cn(
                              "text-xs px-2 py-0.5 rounded-full font-medium",
                              isBillsMode
                                ? "bg-[var(--budget-secondary)]/15 text-[var(--budget-secondary)]"
                                : "bg-muted text-muted-foreground"
                            )}>
                              {isBillsMode
                                ? t("profile.mode_badge_bills_only")
                                : t("profile.mode_badge_full")}
                            </span>
                            {isActive && <span className="flex items-center text-xs bg-primary text-primary-foreground px-2 py-0.5 rounded-full"><CheckCircle className="w-3 h-3 mr-1"/> {t("profile.active")}</span>}
                            {isDefault && <span className="text-xs bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full">{t("profile.default")}</span>}
                          </div>
                          <p className="text-sm text-muted-foreground flex items-center mt-1">
                            <Shield className="w-4 h-4 mr-1" />
                            {t("profile.role_label")} <span className="capitalize ml-1">{t(`profile.role_${b.role}`)}</span>
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-[1fr_auto] sm:flex sm:flex-nowrap items-center gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                        <div className="flex gap-2 w-full">
                          {!isDefault && (
                            <Button className="flex-1" variant="secondary" size="sm" onClick={() => defaultBudgetMutation.mutate(b.id)} disabled={defaultBudgetMutation.isPending}>
                              {t("profile.set_default")}
                            </Button>
                          )}
                          {!isActive && (
                            <Button className="flex-1" variant="outline" size="sm" onClick={() => switchBudget(b.id)}>
                              {t("profile.switch")}
                            </Button>
                          )}
                          {isActive && canInvite && (
                            <Button
                              className={cn("flex-1", isDemo && "opacity-50 cursor-not-allowed")}
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                if (isDemo) return;
                                setIsInviteModalOpen(true);
                              }}
                              disabled={isDemo}
                              title={isDemo ? t("demo.disabled_in_demo") : undefined}
                            >
                              <UserPlus className="w-4 h-4 mr-1" /> {t("profile.invite")}
                            </Button>
                          )}
                        </div>
                        {b.role === "owner" && (
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="icon"
                              aria-label={t("profile.edit_budget_title")}
                              onClick={() => {
                                if (isDemo) return;
                                const mode: BudgetMode =
                                  b.budget_mode === "bills_only" ? "bills_only" : "full";
                                setBudgetToEdit(b);
                                editBudgetForm.reset({
                                  name: b.name,
                                  budget_mode: mode,
                                  icon: b.icon ?? (mode === "bills_only" ? "heart" : "home"),
                                });
                              }}
                              disabled={isDemo}
                              title={isDemo ? t("demo.disabled_in_demo") : undefined}
                              className={cn(isDemo && "opacity-50 cursor-not-allowed")}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="destructive"
                              size="icon"
                              aria-label={t("profile.delete_budget_title")}
                              onClick={() => {
                                if (isDemo) return;
                                setBudgetToDelete(b.id);
                              }}
                              disabled={isDemo}
                              title={isDemo ? t("demo.disabled_in_demo") : undefined}
                              className={cn(isDemo && "opacity-50 cursor-not-allowed")}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={isInviteModalOpen} onOpenChange={setIsInviteModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("profile.invite_to_budget")}</DialogTitle>
          </DialogHeader>
          <Form {...inviteForm}>
            <form onSubmit={inviteForm.handleSubmit((v) => inviteMutation.mutate(v))} className="space-y-4">
              <FormField
                control={inviteForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.email")}</FormLabel>
                    <FormControl><Input placeholder="user@example.com" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={inviteForm.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.role")}</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger><SelectValue placeholder={t("profile.role")} /></SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="viewer">{t("profile.role_viewer")}</SelectItem>
                        <SelectItem value="editor">{t("profile.role_editor")}</SelectItem>
                        <SelectItem value="owner">{t("profile.role_owner")}</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="submit" disabled={isDemo || inviteMutation.isPending}>{t("profile.send_invite")}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog open={budgetToDelete !== null} onOpenChange={(open) => {
        if (!open) {
          setBudgetToDelete(null);
          setDeleteConfirmText("");
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("profile.delete_budget_title")}</DialogTitle>
            <DialogDescription>
              {t("profile.delete_budget_desc1")}
              <br />
              {t("profile.delete_budget_desc2", { keyword: t("profile.delete_keyword") })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={t("profile.type_delete_to_confirm", { keyword: t("profile.delete_keyword") })}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => {
                setBudgetToDelete(null);
                setDeleteConfirmText("");
              }}>{t("profile.cancel")}</Button>
              <Button
                variant="destructive"
                disabled={isDemo || deleteConfirmText !== t("profile.delete_keyword") || deleteMutation.isPending}
                onClick={() => {
                  if (isDemo) return;
                  if (budgetToDelete) {
                    deleteMutation.mutate(budgetToDelete);
                    setBudgetToDelete(null);
                    setDeleteConfirmText("");
                  }
                }}
              >
                {t("profile.delete")}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isCreateBudgetModalOpen} onOpenChange={setIsCreateBudgetModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("profile.create_budget_title")}</DialogTitle>
            <DialogDescription>{t("profile.create_budget_desc")}</DialogDescription>
          </DialogHeader>
          <Form {...createBudgetForm}>
            <form onSubmit={createBudgetForm.handleSubmit((v) => createBudgetMutation.mutate(v))} className="space-y-4">
              <FormField
                control={createBudgetForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.budget_name")}</FormLabel>
                    <FormControl><Input placeholder={t("profile.budget_name")} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={createBudgetForm.control}
                name="budget_mode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.budget_mode_label")}</FormLabel>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(["full", "bills_only"] as const).map((mode) => {
                        const selected = field.value === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              field.onChange(mode);
                              const currentIcon = createBudgetForm.getValues("icon");
                              if (mode === "bills_only" && currentIcon === "home") {
                                createBudgetForm.setValue("icon", "heart");
                              } else if (mode === "full" && currentIcon === "heart") {
                                createBudgetForm.setValue("icon", "home");
                              }
                            }}
                            className={cn(
                              "rounded-2xl border p-3 text-left transition-all cursor-pointer",
                              selected
                                ? "border-primary bg-accent text-foreground"
                                : "border-border hover:bg-muted/60 text-muted-foreground"
                            )}
                          >
                            <div className="text-sm font-semibold text-foreground">
                              {mode === "full"
                                ? t("profile.budget_mode_full")
                                : t("profile.budget_mode_bills_only")}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {mode === "full"
                                ? t("profile.budget_mode_full_desc")
                                : t("profile.budget_mode_bills_only_desc")}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={createBudgetForm.control}
                name="icon"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.budget_icon_label")}</FormLabel>
                    <div className="grid grid-cols-6 gap-2">
                      {BUDGET_ICON_KEYS.map((iconKey) => {
                        const selected = field.value === iconKey;
                        return (
                          <button
                            key={iconKey}
                            type="button"
                            aria-label={iconKey}
                            aria-pressed={selected}
                            onClick={() => field.onChange(iconKey)}
                            className={cn(
                              "h-10 rounded-xl border grid place-items-center transition-all cursor-pointer",
                              selected
                                ? "border-primary bg-accent text-primary"
                                : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                            )}
                          >
                            <BudgetIcon name={iconKey} className="size-5" />
                          </button>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setIsCreateBudgetModalOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={isDemo || createBudgetMutation.isPending}>{t("profile.create")}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog open={budgetToEdit !== null} onOpenChange={(open) => !open && setBudgetToEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("profile.edit_budget_title")}</DialogTitle>
            <DialogDescription>{t("profile.edit_budget_desc")}</DialogDescription>
          </DialogHeader>
          <Form {...editBudgetForm}>
            <form onSubmit={editBudgetForm.handleSubmit((v) => editBudgetMutation.mutate(v))} className="space-y-4">
              <FormField
                control={editBudgetForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.budget_name")}</FormLabel>
                    <FormControl><Input placeholder={t("profile.budget_name")} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={editBudgetForm.control}
                name="budget_mode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.budget_mode_label")}</FormLabel>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(["full", "bills_only"] as const).map((mode) => {
                        const selected = field.value === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => field.onChange(mode)}
                            className={cn(
                              "rounded-2xl border p-3 text-left transition-all cursor-pointer",
                              selected
                                ? "border-primary bg-accent text-foreground"
                                : "border-border hover:bg-muted/60 text-muted-foreground"
                            )}
                          >
                            <div className="text-sm font-semibold text-foreground">
                              {mode === "full"
                                ? t("profile.budget_mode_full")
                                : t("profile.budget_mode_bills_only")}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {mode === "full"
                                ? t("profile.budget_mode_full_desc")
                                : t("profile.budget_mode_bills_only_desc")}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={editBudgetForm.control}
                name="icon"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("profile.budget_icon_label")}</FormLabel>
                    <div className="grid grid-cols-6 gap-2">
                      {BUDGET_ICON_KEYS.map((iconKey) => {
                        const selected = field.value === iconKey;
                        return (
                          <button
                            key={iconKey}
                            type="button"
                            aria-label={iconKey}
                            aria-pressed={selected}
                            onClick={() => field.onChange(iconKey)}
                            className={cn(
                              "h-10 rounded-xl border grid place-items-center transition-all cursor-pointer",
                              selected
                                ? "border-primary bg-accent text-primary"
                                : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                            )}
                          >
                            <BudgetIcon name={iconKey} className="size-5" />
                          </button>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setBudgetToEdit(null)}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={isDemo || editBudgetMutation.isPending}>{t("profile.save_budget")}</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
