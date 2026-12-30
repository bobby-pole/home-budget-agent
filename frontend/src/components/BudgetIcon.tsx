import {
  Home,
  Heart,
  Users,
  Building2,
  Wallet,
  PiggyBank,
  Briefcase,
  Car,
  GraduationCap,
  Plane,
  Baby,
  PawPrint,
  type LucideIcon,
} from "lucide-react";

export const BUDGET_ICON_KEYS = [
  "home",
  "heart",
  "users",
  "building-2",
  "wallet",
  "piggy-bank",
  "briefcase",
  "car",
  "graduation-cap",
  "plane",
  "baby",
  "paw-print",
] as const;

export type BudgetIconKey = (typeof BUDGET_ICON_KEYS)[number];

const BUDGET_ICON_MAP: Record<BudgetIconKey, LucideIcon> = {
  home: Home,
  heart: Heart,
  users: Users,
  "building-2": Building2,
  wallet: Wallet,
  "piggy-bank": PiggyBank,
  briefcase: Briefcase,
  car: Car,
  "graduation-cap": GraduationCap,
  plane: Plane,
  baby: Baby,
  "paw-print": PawPrint,
};

interface BudgetIconProps {
  name?: string | null;
  className?: string;
  strokeWidth?: number;
}

export function BudgetIcon({
  name,
  className = "size-[17px]",
  strokeWidth = 1.75,
}: BudgetIconProps) {
  const normalized = (name ?? "home").toLowerCase() as BudgetIconKey;
  const Icon = BUDGET_ICON_MAP[normalized] ?? Home;
  return <Icon className={className} strokeWidth={strokeWidth} />;
}
