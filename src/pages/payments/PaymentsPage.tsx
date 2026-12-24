import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { CreditCard, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { useTenantTheme } from "../../context/TenantThemeContext";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import {
  Badge,
  EmptyState,
  FilterDropdown,
  LoadingSpinner,
  Modal,
  Pagination,
  statusTone,
} from "../../components/common/UI";
import type {
  ApiEnvelope,
  InvoiceRecord,
  MemberRecord,
  PaginationMeta,
  PaymentRecord,
} from "../../types/saas";

export default function PaymentsPage() {
  const qc = useQueryClient();
  const { branding } = useTenantTheme();
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);

  const [form, setForm] = useState({
    member_id: "",
    amount: "59",
    method: "CARD",
    status: "COMPLETED",
    description: "Membership Renewal",
    reference: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["payments", page, statusFilter],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<PaymentRecord[]>>("/payments", {
        params: { page, limit: 15, status: statusFilter },
      });
      return { items: res.data.data, meta: res.data.meta as PaginationMeta };
    },
  });

  const { data: invoices = [] } = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<InvoiceRecord[]>>("/payments/invoices");
      return res.data.data;
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members-all"],
    queryFn: async () => {
      const res = await apiClient.get<ApiEnvelope<MemberRecord[]>>("/members", {
        params: { limit: 100 },
      });
      return res.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/payments", {
        ...form,
        amount: Number(form.amount),
        generate_invoice: true,
      }),
    onSuccess: () => {
      toast.success("Payment recorded & invoice generated");
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const viewInvoiceForPayment = (paymentId: string) => {
    const inv = invoices.find((i) => i.payment?.id === paymentId);
    if (inv) setSelectedInvoice(inv);
    else toast.info("No invoice linked to this payment.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Payments & Invoices</h1>
          <p className="text-sm text-[var(--brand-muted)]">
            Track manual & configured gateway payments and generate branded invoices.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" /> Record Payment
        </Button>
      </div>

      <Card>
        <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
          <p className="text-xs text-[var(--brand-muted)]">
            Gateway mode: <strong className="text-[var(--brand-text)]">Configurable (Manual Recording Active)</strong> — configure provider keys in backend `.env` for live checkout.
          </p>
          <FilterDropdown
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            options={[
              { value: "", label: "All Statuses" },
              { value: "COMPLETED", label: "Completed" },
              { value: "PENDING", label: "Pending" },
              { value: "FAILED", label: "Failed" },
              { value: "REFUNDED", label: "Refunded" },
            ]}
          />
        </div>

        {isLoading ? (
          <LoadingSpinner />
        ) : !data?.items.length ? (
          <EmptyState
            icon={<CreditCard className="w-6 h-6" />}
            title="No payments recorded"
            description="Record membership or personal training payments to generate invoices."
          />
        ) : (
          <>
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--brand-border)] text-left text-xs uppercase text-[var(--brand-muted)]">
                    <th className="py-3 pr-4">Date</th>
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--brand-border)]">
                  {data.items.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 text-xs text-[var(--brand-muted)]">
                        {format(new Date(p.created_at), "MMM d, yyyy")}
                      </td>
                      <td className="py-3 px-4 font-medium">{p.member?.full_name}</td>
                      <td className="py-3 px-4 text-[var(--brand-muted)]">{p.description}</td>
                      <td className="py-3 px-4 text-xs">{p.method}</td>
                      <td className="py-3 px-4 font-semibold">${Number(p.amount).toFixed(2)}</td>
                      <td className="py-3 px-4">
                        <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                      </td>
                      <td className="py-3 pl-4 text-right">
                        {p.invoice && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => viewInvoiceForPayment(p.id)}
                          >
                            <FileText className="w-3.5 h-3.5" /> {p.invoice.invoice_number}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={data.meta} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Payment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <Select
            label="Member"
            required
            value={form.member_id}
            onChange={(e) => setForm({ ...form, member_id: e.target.value })}
            options={[
              { value: "", label: "Select member..." },
              ...members.map((m) => ({ value: m.id, label: m.full_name })),
            ]}
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Amount ($)"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
            <Select
              label="Method"
              value={form.method}
              onChange={(e) => setForm({ ...form, method: e.target.value })}
              options={[
                { value: "CARD", label: "Card" },
                { value: "CASH", label: "Cash" },
                { value: "UPI", label: "UPI" },
                { value: "BANK_TRANSFER", label: "Bank Transfer" },
                { value: "ONLINE", label: "Online" },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              options={[
                { value: "COMPLETED", label: "Completed" },
                { value: "PENDING", label: "Pending" },
              ]}
            />
            <Input
              label="Reference #"
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
            />
          </div>
          <Input
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Save & Generate Invoice</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={`Invoice ${selectedInvoice?.invoice_number || ""}`}
      >
        {selectedInvoice && (
          <div className="space-y-4 text-sm">
            <div className="flex justify-between items-start pb-4 border-b border-[var(--brand-border)]">
              <div>
                <p className="font-bold text-base">{branding.gym_name}</p>
                <p className="text-xs text-[var(--brand-muted)]">{branding.contact_email}</p>
                <p className="text-xs text-[var(--brand-muted)]">{branding.address}</p>
              </div>
              <Badge tone={statusTone(selectedInvoice.status)}>{selectedInvoice.status}</Badge>
            </div>
            <div>
              <p className="text-xs text-[var(--brand-muted)] uppercase">Billed To</p>
              <p className="font-medium">{selectedInvoice.member.full_name}</p>
              <p className="text-xs text-[var(--brand-muted)]">{selectedInvoice.member.email}</p>
            </div>
            <div className="rounded-xl bg-[var(--brand-bg)] p-3 space-y-2">
              {(selectedInvoice.line_items || []).map((item, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>{item.label}</span>
                  <span className="font-medium">${Number(item.amount).toFixed(2)}</span>
                </div>
              ))}
              <div className="flex justify-between pt-2 border-t border-[var(--brand-border)] font-bold">
                <span>Total</span>
                <span>${Number(selectedInvoice.total_amount).toFixed(2)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
