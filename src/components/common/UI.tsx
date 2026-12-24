import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Loader2, Search, X } from "lucide-react";
import { Button } from "../ui/Button";
import type { PaginationMeta } from "../../types/saas";

export function DashboardCard({
  title,
  value,
  subtitle,
  icon,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-2xl p-5 bg-[var(--brand-surface)] border border-[var(--brand-border)] flex items-start justify-between gap-4 hover:border-[var(--brand-primary)]/50 transition-colors">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wider text-[var(--brand-muted)] mb-2">
          {title}
        </p>
        <p className="text-2xl md:text-3xl font-bold tracking-tight truncate">
          {value}
        </p>
        {subtitle && (
          <p className="text-xs text-[var(--brand-muted)] mt-1.5">{subtitle}</p>
        )}
      </div>
      <div className="w-11 h-11 rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center shrink-0">
        {icon}
      </div>
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "success" | "warning" | "danger" | "info" | "neutral";
}) {
  const styles = {
    success: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    warning: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    danger: "bg-red-500/15 text-red-400 border-red-500/30",
    info: "bg-[var(--brand-primary)]/15 text-[var(--brand-accent)] border-[var(--brand-primary)]/30",
    neutral: "bg-slate-500/15 text-[var(--brand-muted)] border-[var(--brand-border)]",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export function statusTone(
  status: string
): "success" | "warning" | "danger" | "info" | "neutral" {
  switch (status.toUpperCase()) {
    case "ACTIVE":
    case "COMPLETED":
    case "PAID":
      return "success";
    case "TRIAL":
    case "PENDING":
    case "ISSUED":
      return "warning";
    case "SUSPENDED":
    case "EXPIRED":
    case "CANCELLED":
    case "FAILED":
    case "OVERDUE":
      return "danger";
    default:
      return "neutral";
  }
}

export function LoadingSpinner({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-3 text-[var(--brand-muted)]">
      <Loader2 className="w-7 h-7 animate-spin text-[var(--brand-primary)]" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-2xl border border-dashed border-[var(--brand-border)] bg-[var(--brand-surface)]/50">
      <div className="w-12 h-12 rounded-2xl bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold mb-1">{title}</h3>
      <p className="text-sm text-[var(--brand-muted)] max-w-md mb-5">
        {description}
      </p>
      {action}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative flex-1 min-w-[200px]">
      <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--brand-muted)]" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-10 pr-3.5 py-2 bg-[var(--brand-bg)] border border-[var(--brand-border)] rounded-xl text-sm text-[var(--brand-text)] placeholder:text-[var(--brand-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40 focus:border-[var(--brand-primary)]"
      />
    </div>
  );
}

export function FilterDropdown({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  label?: string;
}) {
  return (
    <select
      aria-label={label || "Filter"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="px-3.5 py-2 bg-[var(--brand-bg)] border border-[var(--brand-border)] rounded-xl text-sm text-[var(--brand-text)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40 cursor-pointer"
    >
      {options.map((opt) => (
        <option
          key={opt.value}
          value={opt.value}
          className="bg-[var(--brand-surface)] text-[var(--brand-text)]"
        >
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function Pagination({
  meta,
  onPageChange,
}: {
  meta?: PaginationMeta;
  onPageChange: (page: number) => void;
}) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-4 pt-4 text-sm text-[var(--brand-muted)]">
      <span>
        Page <strong className="text-[var(--brand-text)]">{meta.page}</strong> of{" "}
        <strong className="text-[var(--brand-text)]">{meta.totalPages}</strong> ({meta.total} total)
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={meta.page <= 1}
          onClick={() => onPageChange(meta.page - 1)}
        >
          <ChevronLeft className="w-4 h-4" /> Prev
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onPageChange(meta.page + 1)}
        >
          Next <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div
        className={`w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--brand-surface)] border border-[var(--brand-border)] shadow-2xl`}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--brand-border)] sticky top-0 bg-[var(--brand-surface)] z-10">
          <h3 className="font-semibold text-base">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--brand-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-surface-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  onConfirm,
  onCancel,
  loading = false,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <p className="text-sm text-[var(--brand-muted)] mb-6">{message}</p>
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={loading}>
          {loading ? "Processing..." : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
