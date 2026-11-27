import React, { useEffect, useState } from 'react';
import {
  Ban,
  Bell,
  CheckCircle,
  Gift,
  MessageSquare,
  Printer,
  Send,
  ShieldBan,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';
import { apiFetch, getAdminToken } from '../../lib/apiClient.ts';

interface AdminOrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  order_status: string;
  payment_method: string;
  payment_status: string;
  total_amount: string;
  due_cod_amount: string;
  shipping_address: {
    full_name: string;
    phone: string;
    division: string;
    district: string;
    area: string;
    street_address: string;
  };
  trx_id?: string | null;
  sender_number?: string | null;
  trx_status?: string | null;
  courier_name?: string | null;
  tracking_code?: string | null;
  courier_status?: string | null;
  created_at: string;
}

export const AdminOrdersView: React.FC = () => {
  const { identity, showToast } = useStore();
  const [statusFilter, setStatusFilter] = useState('');
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderRow | null>(null);
  const [courierChoice, setCourierChoice] = useState<'steadfast' | 'pathao' | 'redx' | 'custom'>('steadfast');
  const [printOrder, setPrintOrder] = useState<AdminOrderRow | null>(null);

  const load = async () => {
    const res = await apiFetch<{ orders: AdminOrderRow[]; items: Record<string, unknown>[] }>(
      `/admin/orders?status=${encodeURIComponent(statusFilter)}`,
      { isAdmin: true }
    );
    const list = res.orders || [];
    setOrders(list);
    setItems(res.items || []);
    setSelectedOrder((prev) => (prev ? list.find((o) => o.id === prev.id) || null : null));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const updateStatus = async (id: string, order_status: string) => {
    try {
      await apiFetch(`/admin/orders/${id}`, { method: 'PATCH', isAdmin: true, body: JSON.stringify({ order_status }) });
      showToast(`Order marked ${order_status}`, 'success');
      await load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const verifyPayment = async (id: string, decision: 'approve' | 'reject') => {
    try {
      await apiFetch(`/admin/orders/${id}/verify-payment`, {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ decision }),
      });
      showToast(`Payment ${decision}d!`, 'success');
      await load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const bookCourier = async (id: string) => {
    try {
      const res = await apiFetch<{ booking: { trackingCode: string } }>(`/admin/orders/${id}/book-courier`, {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ courier: courierChoice }),
      });
      showToast(`Parcel booked! Tracking: ${res.booking.trackingCode}`, 'success');
      await load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-3 flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {['', 'pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'].map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded font-semibold uppercase ${
                statusFilter === st ? 'bg-[#0f172a] text-white' : 'bg-[#f8fafc] border border-[#e2e8f0] text-[#475569]'
              }`}
            >
              {st || 'All Orders'}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full max-w-full min-w-0 bg-white border border-[#e2e8f0] rounded-lg overflow-x-auto">
        <table className="w-full text-left min-w-[680px]">
          <thead className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[#64748b]">
            <tr>
              <th className="p-3">Order #</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Payment / TrxID</th>
              <th className="p-3">Total / COD Due</th>
              <th className="p-3">Courier</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f5f9]">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#64748b]">
                  No orders found for this filter.
                </td>
              </tr>
            ) : (
              orders.map((o) => (
                <tr key={o.id} className="hover:bg-[#f8fafc]">
                  <td className="p-3">
                    <div className="font-mono font-bold text-[#0f172a]">{o.order_number}</div>
                    <div className="text-[10px] text-[#64748b]">{new Date(o.created_at).toLocaleString()}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-semibold">{o.shipping_address?.full_name || o.customer_name}</div>
                    <div className="text-[#64748b]">{o.shipping_address?.phone}</div>
                  </td>
                  <td className="p-3">
                    <div className="uppercase font-semibold">{o.payment_method} ({o.payment_status})</div>
                    {o.trx_id && (
                      <div className="font-mono text-[11px] text-[#003e52]">
                        Trx: {o.trx_id} · {o.sender_number} [{o.trx_status}]
                      </div>
                    )}
                  </td>
                  <td className="p-3 tabular-nums">
                    <div className="font-bold">{identity.currency_symbol}{Number(o.total_amount).toLocaleString()}</div>
                    {Number(o.due_cod_amount) > 0 && (
                      <div className="text-[11px] text-[#f85606]">COD: {identity.currency_symbol}{Number(o.due_cod_amount).toLocaleString()}</div>
                    )}
                  </td>
                  <td className="p-3">
                    {o.tracking_code ? (
                      <div>
                        <span className="font-bold uppercase">{o.courier_name}</span>
                        <div className="font-mono text-[11px]">{o.tracking_code}</div>
                      </div>
                    ) : (
                      <span className="text-[#94a3b8]">Not Booked</span>
                    )}
                  </td>
                  <td className="p-3">
                    <select
                      value={o.order_status}
                      onChange={(e) => updateStatus(o.id, e.target.value)}
                      className="px-2 py-1 border rounded bg-white font-semibold uppercase text-[11px]"
                    >
                      {['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(o)}
                        className="px-2.5 py-1 bg-[#0f172a] text-white rounded font-semibold"
                      >
                        Manage
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintOrder(o)}
                        className="px-2 py-1 border rounded hover:bg-white"
                        title="Print Label / Invoice"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Order Action Drawer/Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-sm font-bold font-mono">{selectedOrder.order_number}</h3>
              <button type="button" onClick={() => setSelectedOrder(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#f8fafc] p-3 rounded border">
              <div>
                <div className="font-bold">Shipping Address</div>
                <div>{selectedOrder.shipping_address?.full_name} ({selectedOrder.shipping_address?.phone})</div>
                <div className="text-[#64748b]">
                  {selectedOrder.shipping_address?.street_address}, {selectedOrder.shipping_address?.area},{' '}
                  {selectedOrder.shipping_address?.district}, {selectedOrder.shipping_address?.division}
                </div>
              </div>
              <div>
                <div className="font-bold">Line Items</div>
                {items
                  .filter((it) => it.order_id === selectedOrder.id)
                  .map((it, idx) => (
                    <div key={idx} className="text-[#334155]">
                      {String(it.title_snapshot)} × {String(it.quantity)} ({identity.currency_symbol}
                      {Number(it.unit_price).toLocaleString()})
                    </div>
                  ))}
              </div>
            </div>

            {selectedOrder.trx_id && ['pending', 'submitted'].includes(selectedOrder.trx_status || '') && (
              <div className="p-3 bg-[#fff7ed] border border-[#fed7aa] rounded flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold">Manual Mobile Banking Verification Pending</div>
                  <div>Sender: {selectedOrder.sender_number} · TrxID: <strong className="font-mono">{selectedOrder.trx_id}</strong></div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => verifyPayment(selectedOrder.id, 'approve')}
                    className="px-3 py-1.5 bg-[#00a650] text-white font-bold rounded"
                  >
                    Approve Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => verifyPayment(selectedOrder.id, 'reject')}
                    className="px-3 py-1.5 bg-[#b91c1c] text-white font-bold rounded"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}

            <div className="p-3 border rounded space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#f85606]" />
                1-Click Courier Parcel Booking
              </div>
              <div className="flex gap-2">
                <select
                  value={courierChoice}
                  onChange={(e) => setCourierChoice(e.target.value as typeof courierChoice)}
                  className="px-3 py-2 border rounded bg-white flex-1"
                >
                  <option value="steadfast">Steadfast Courier</option>
                  <option value="pathao">Pathao Courier</option>
                  <option value="redx">RedX Logistics</option>
                  <option value="custom">Custom Webhook Courier</option>
                </select>
                <button
                  type="button"
                  onClick={() => bookCourier(selectedOrder.id)}
                  className="px-4 py-2 bg-[#f85606] text-white font-bold rounded"
                >
                  Book Parcel Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Invoice & Shipping Label Modal */}
      {printOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-center no-print">
              <h3 className="font-bold text-sm">Shipping Label & Invoice</h3>
              <button type="button" onClick={() => setPrintOrder(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="border-2 border-dashed border-[#0f172a] p-4 space-y-2">
              <div className="flex justify-between items-center border-b pb-2">
                <strong className="text-base">{identity.site_name}</strong>
                <span className="font-mono font-bold">{printOrder.order_number}</span>
              </div>
              <div>
                <strong>DELIVER TO:</strong> {printOrder.shipping_address?.full_name} ({printOrder.shipping_address?.phone})
              </div>
              <div>
                {printOrder.shipping_address?.street_address}, {printOrder.shipping_address?.area},{' '}
                {printOrder.shipping_address?.district}, {printOrder.shipping_address?.division}
              </div>
              <div className="pt-2 border-t flex justify-between font-bold text-sm">
                <span>COD COLLECT: {identity.currency_symbol}{Number(printOrder.due_cod_amount).toLocaleString()}</span>
                <span>TOTAL: {identity.currency_symbol}{Number(printOrder.total_amount).toLocaleString()}</span>
              </div>
              {printOrder.tracking_code && (
                <div className="text-[11px] font-mono">
                  Courier: {printOrder.courier_name?.toUpperCase()} · {printOrder.tracking_code}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full py-2.5 bg-[#0f172a] text-white font-bold rounded no-print flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" />
              Print Label / Save PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminReturnsView: React.FC = () => {
  const { identity, showToast } = useStore();
  const [returns, setReturns] = useState<
    {
      id: string;
      order_number: string;
      customer_name: string;
      customer_phone: string;
      reason: string;
      description: string;
      status: string;
      total_amount: string;
      refund_method?: string;
      refund_account_number?: string;
      return_courier_name?: string;
      return_tracking_number?: string;
      shipping_payer?: string;
      return_warehouse_address?: string;
    }[]
  >([]);
  const [restock, setRestock] = useState(true);

  const load = () => apiFetch<{ returns: typeof returns }>('/admin/returns', { isAdmin: true }).then((r) => setReturns(r.returns || []));
  useEffect(() => {
    load();
  }, []);

  const act = async (id: string, status: string) => {
    try {
      await apiFetch(`/admin/returns/${id}`, {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({ status, restock }),
      });
      showToast(`Return marked ${status}`, 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#0f172a]">Return & Refund Requests</h3>
        <label className="flex items-center gap-1.5 font-semibold">
          <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
          Auto-Restock Inventory on Approval/Refund
        </label>
      </div>
      {returns.length === 0 ? (
        <div className="p-6 text-center text-[#64748b]">No return requests yet.</div>
      ) : (
        <div className="divide-y divide-[#f1f5f9]">
          {returns.map((r) => (
            <div key={r.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-2xl">
                <div className="font-bold flex flex-wrap items-center gap-2">
                  <span>
                    {r.order_number} · {r.customer_name || 'Guest'} ({r.customer_phone || 'N/A'})
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      r.shipping_payer === 'merchant'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {r.shipping_payer === 'merchant' ? 'Courier Fee: Merchant Pays' : 'Courier Fee: Customer Pays'}
                  </span>
                </div>
                <div className="text-[#475569]">
                  <strong>Reason:</strong> {r.reason} {r.description ? `— ${r.description}` : ''}
                </div>
                {(r.return_courier_name || r.return_tracking_number) && (
                  <div className="text-[11px] bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 inline-flex flex-wrap gap-3">
                    <span>
                      <strong>Courier:</strong> {r.return_courier_name || 'N/A'}
                    </span>
                    <span>
                      <strong>Tracking #:</strong> <span className="font-mono font-bold">{r.return_tracking_number || 'N/A'}</span>
                    </span>
                  </div>
                )}
                {(r.refund_method || r.refund_account_number) && (
                  <div className="text-[11px] text-[#0f172a]">
                    <strong>Refund To:</strong> <span className="uppercase font-semibold">{r.refund_method}</span> —{' '}
                    <span className="font-mono font-bold text-[#f85606]">{r.refund_account_number}</span>
                  </div>
                )}
                <div className="text-[11px] text-[#64748b]">
                  Order Total: {identity.currency_symbol}{Number(r.total_amount || 0).toLocaleString()} · Status:{' '}
                  <strong className="uppercase">{r.status}</strong>
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button type="button" onClick={() => act(r.id, 'approved')} className="px-3 py-1.5 bg-[#2563eb] text-white rounded font-semibold">
                  Approve
                </button>
                <button type="button" onClick={() => act(r.id, 'refunded')} className="px-3 py-1.5 bg-[#00a650] text-white rounded font-semibold">
                  Mark Refunded
                </button>
                <button type="button" onClick={() => act(r.id, 'rejected')} className="px-3 py-1.5 bg-[#b91c1c] text-white rounded font-semibold">
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const AdminCustomersView: React.FC = () => {
  const { identity, showToast } = useStore();
  const [customers, setCustomers] = useState<
    { id: string; name: string; email: string; phone: string; coins_balance: number; is_banned: boolean; order_count: number; total_spent: string }[]
  >([]);
  const [blocks, setBlocks] = useState<{ id: string; type: string; value: string; reason: string }[]>([]);
  const [blockForm, setBlockForm] = useState({ type: 'phone', value: '', reason: '' });

  const load = async () => {
    const r = await apiFetch<{ customers: typeof customers; blocks: typeof blocks }>('/admin/customers', { isAdmin: true });
    setCustomers(r.customers || []);
    setBlocks(r.blocks || []);
  };
  useEffect(() => {
    load();
  }, []);

  const toggleBan = async (id: string, current: boolean) => {
    try {
      await apiFetch(`/admin/customers/${id}`, {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({ is_banned: !current, ban_reason: !current ? 'Banned by admin' : '' }),
      });
      showToast(!current ? 'Customer banned' : 'Customer unbanned', 'info');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const addBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/security/blocks', { method: 'POST', isAdmin: true, body: JSON.stringify(blockForm) });
      setBlockForm({ type: 'phone', value: '', reason: '' });
      showToast('Security block rule added!', 'success');
      load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs min-w-0">
      <div className="lg:col-span-8 min-w-0 bg-white border border-[#e2e8f0] rounded-lg overflow-x-auto">
        <div className="p-4 border-b border-[#e2e8f0] font-bold text-sm text-[#0f172a]">Customer Directory</div>
        <table className="w-full text-left min-w-[520px]">
          <thead className="bg-[#f8fafc] border-b text-[#64748b]">
            <tr>
              <th className="p-3">Customer</th>
              <th className="p-3">Orders</th>
              <th className="p-3">Total Spent</th>
              <th className="p-3">Coins</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f5f9]">
            {customers.map((c) => (
              <tr key={c.id}>
                <td className="p-3">
                  <div className="font-bold">{c.name}</div>
                  <div className="text-[#64748b]">{c.email || c.phone}</div>
                </td>
                <td className="p-3 tabular-nums">{c.order_count}</td>
                <td className="p-3 tabular-nums font-semibold">
                  {identity.currency_symbol}{Number(c.total_spent).toLocaleString()}
                </td>
                <td className="p-3 tabular-nums">{c.coins_balance}</td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleBan(c.id, c.is_banned)}
                    className={`px-2.5 py-1 rounded font-semibold inline-flex items-center gap-1 ${
                      c.is_banned ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'
                    }`}
                  >
                    <Ban className="w-3 h-3" />
                    {c.is_banned ? 'Unban' : 'Ban'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="lg:col-span-4 min-w-0 bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3 h-fit">
        <h3 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5">
          <ShieldBan className="w-4 h-4 text-[#b91c1c]" />
          IP / Phone / Email Blocklist
        </h3>
        <form onSubmit={addBlock} className="space-y-2">
          <select
            value={blockForm.type}
            onChange={(e) => setBlockForm({ ...blockForm, type: e.target.value })}
            className="w-full px-2.5 py-2 border rounded bg-white"
          >
            <option value="phone">Block Phone Number</option>
            <option value="ip">Block IP Address</option>
            <option value="email">Block Email</option>
          </select>
          <input
            type="text"
            required
            placeholder="Value to block"
            value={blockForm.value}
            onChange={(e) => setBlockForm({ ...blockForm, value: e.target.value })}
            className="w-full px-2.5 py-2 border rounded"
          />
          <input
            type="text"
            placeholder="Reason"
            value={blockForm.reason}
            onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })}
            className="w-full px-2.5 py-2 border rounded"
          />
          <button type="submit" className="w-full py-2 bg-[#b91c1c] text-white font-bold rounded">
            + Add Block Rule
          </button>
        </form>
        <div className="divide-y pt-2">
          {blocks.map((b) => (
            <div key={b.id} className="py-2 flex justify-between items-center">
              <div>
                <span className="uppercase font-bold text-[10px] bg-[#fee2e2] text-[#b91c1c] px-1.5 py-0.5 rounded mr-1.5">
                  {b.type}
                </span>
                <span className="font-mono">{b.value}</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`/admin/security/blocks/${b.id}`, { method: 'DELETE', isAdmin: true });
                    showToast('Block rule removed', 'info');
                    load();
                  } catch (err) {
                    showToast((err as Error).message, 'error');
                  }
                }}
                className="text-[#64748b] hover:text-[#0f172a]"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AdminReviewsView: React.FC = () => {
  const { showToast } = useStore();
  const [reviews, setReviews] = useState<{ id: string; product_title: string; customer_name: string; rating: number; comment: string; admin_reply?: string | null; is_approved: boolean }[]>([]);
  const [questions, setQuestions] = useState<{ id: string; product_title: string; customer_name: string; question: string; answer?: string | null }[]>([]);
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [ansMap, setAnsMap] = useState<Record<string, string>>({});
  const [sendingReviewId, setSendingReviewId] = useState<string | null>(null);
  const [sendingQaId, setSendingQaId] = useState<string | null>(null);

  const load = async () => {
    const r = await apiFetch<{ reviews: typeof reviews; questions: typeof questions }>('/admin/reviews', { isAdmin: true });
    setReviews(r.reviews || []);
    setQuestions(r.questions || []);
  };
  useEffect(() => {
    load();
  }, []);

  const submitReply = async (id: string) => {
    const text = (replyMap[id] || '').trim();
    if (!text) {
      showToast('Please write a reply first', 'error');
      return;
    }
    setSendingReviewId(id);
    try {
      await apiFetch(`/admin/reviews/${id}`, {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({ admin_reply: text, is_approved: true }),
      });
      setReplyMap((prev) => ({ ...prev, [id]: '' }));
      showToast('Reply sent and published!', 'success');
      await load();
    } catch (err) {
      showToast((err as Error).message || 'Failed to send reply', 'error');
    } finally {
      setSendingReviewId(null);
    }
  };

  const toggleApprove = async (id: string, currentApproved: boolean) => {
    try {
      await apiFetch(`/admin/reviews/${id}`, {
        method: 'PATCH',
        isAdmin: true,
        body: JSON.stringify({ is_approved: !currentApproved }),
      });
      showToast(!currentApproved ? 'Review approved' : 'Review hidden', 'info');
      await load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const submitAnswer = async (id: string) => {
    const text = (ansMap[id] || '').trim();
    if (!text) {
      showToast('Please type an answer first', 'error');
      return;
    }
    setSendingQaId(id);
    try {
      await apiFetch(`/admin/questions/${id}/answer`, {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ answer: text }),
      });
      setAnsMap((prev) => ({ ...prev, [id]: '' }));
      showToast('Question answered!', 'success');
      await load();
    } catch (err) {
      showToast((err as Error).message || 'Failed to send answer', 'error');
    } finally {
      setSendingQaId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-bold">Customer Reviews Moderation ({reviews.length})</h3>
        {reviews.length === 0 ? (
          <div className="p-6 text-center text-[#64748b]">No customer reviews yet.</div>
        ) : (
          reviews.map((r) => (
            <div key={r.id} className="p-3 border rounded space-y-2">
              <div className="flex justify-between font-bold gap-2">
                <span>
                  {r.product_title} ({r.rating}★)
                  {!r.is_approved && (
                    <span className="ml-2 px-1.5 py-0.5 bg-[#fee2e2] text-[#b91c1c] rounded text-[10px]">Hidden</span>
                  )}
                </span>
                <span className="shrink-0">by {r.customer_name}</span>
              </div>
              <p className="text-[#334155]">{r.comment}</p>
              {r.admin_reply && (
                <div className="p-2 bg-[#f0fdf4] border border-[#bbf7d0] rounded text-[#166534]">
                  <strong>Store Reply:</strong> {r.admin_reply}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder={r.admin_reply ? 'Update store reply...' : 'Write official store reply...'}
                  value={replyMap[r.id] || ''}
                  onChange={(e) => setReplyMap({ ...replyMap, [r.id]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitReply(r.id);
                    }
                  }}
                  className="flex-1 min-w-0 px-2.5 py-1.5 border rounded"
                />
                <button
                  type="button"
                  disabled={sendingReviewId === r.id}
                  onClick={() => submitReply(r.id)}
                  className="px-3 py-1.5 bg-[#0f172a] hover:bg-[#1e293b] text-white rounded font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  {sendingReviewId === r.id ? 'Sending...' : r.admin_reply ? 'Update Reply' : 'Reply'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleApprove(r.id, r.is_approved)}
                  className="px-2.5 py-1.5 border rounded whitespace-nowrap"
                >
                  {r.is_approved ? 'Hide' : 'Approve'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-bold">Product Q&A Inbox ({questions.length})</h3>
        {questions.length === 0 ? (
          <div className="p-6 text-center text-[#64748b]">No product questions yet.</div>
        ) : (
          questions.map((q) => (
            <div key={q.id} className="p-3 border rounded space-y-2">
              <div className="font-bold">{q.product_title}</div>
              <div className="text-[#0f172a]">Q ({q.customer_name}): {q.question}</div>
              {q.answer && (
                <div className="p-2 bg-[#f0fdf4] border border-[#bbf7d0] rounded text-[#166534]">
                  <strong>A:</strong> {q.answer}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder={q.answer ? 'Update official answer...' : 'Type official answer...'}
                  value={ansMap[q.id] || ''}
                  onChange={(e) => setAnsMap({ ...ansMap, [q.id]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitAnswer(q.id);
                    }
                  }}
                  className="flex-1 min-w-0 px-2.5 py-1.5 border rounded"
                />
                <button
                  type="button"
                  disabled={sendingQaId === q.id}
                  onClick={() => submitAnswer(q.id)}
                  className="px-3 py-1.5 bg-[#f85606] text-white rounded font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  {sendingQaId === q.id ? 'Sending...' : 'Answer'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const AdminChatView: React.FC = () => {
  const { showToast } = useStore();
  const [conversations, setConversations] = useState<
    { id: string; customer_name: string; customer_phone: string; last_message: string; last_message_at: string }[]
  >([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<
    { id: string; conversation_id: string; sender_name: string; sender_role: string; message: string; product_title?: string; created_at: string }[]
  >([]);
  const [input, setInput] = useState('');

  const loadConvs = () =>
    apiFetch<{ conversations: typeof conversations }>('/admin/chat/conversations', { isAdmin: true }).then((r) => {
      setConversations(r.conversations || []);
      if (!activeId && r.conversations.length > 0) setActiveId(r.conversations[0].id);
    });

  const loadMessages = (cid: string) =>
    apiFetch<{ messages: typeof messages }>(`/admin/chat/conversations/${cid}/messages`, { isAdmin: true }).then((r) =>
      setMessages(r.messages || [])
    );

  useEffect(() => {
    loadConvs();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getAdminToken() || '';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws?mode=admin&token=${encodeURIComponent(token)}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.event === 'chat:message') {
          loadConvs();
          if (msg.payload?.conversation_id === activeId) {
            setMessages((prev) => (prev.some((m) => m.id === msg.payload.id) ? prev : [...prev, msg.payload]));
          }
        }
      } catch {
        // ignore
      }
    };
    return () => ws.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    if (activeId) loadMessages(activeId);
  }, [activeId]);

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !input.trim()) return;
    try {
      const res = await apiFetch<{ message: (typeof messages)[0] }>(`/admin/chat/conversations/${activeId}/messages`, {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify({ message: input }),
      });
      setInput('');
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="bg-white border border-[#e2e8f0] rounded-lg grid grid-cols-1 md:grid-cols-12 h-[540px] overflow-hidden text-xs">
      <div className="md:col-span-4 border-r border-[#e2e8f0] overflow-y-auto">
        <div className="p-3 border-b font-bold text-sm flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#f85606]" />
          Live Customer Inbox
        </div>
        {conversations.length === 0 ? (
          <div className="p-6 text-center text-[#64748b]">No live conversations yet.</div>
        ) : (
          conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveId(c.id)}
              className={`w-full text-left p-3 border-b hover:bg-[#f8fafc] ${activeId === c.id ? 'bg-[#fff7ed]' : ''}`}
            >
              <div className="font-bold text-[#0f172a]">{c.customer_name}</div>
              <div className="text-[11px] text-[#64748b] truncate">{c.last_message}</div>
            </button>
          ))
        )}
      </div>

      <div className="md:col-span-8 flex flex-col">
        <div className="flex-1 p-4 overflow-y-auto space-y-2.5 bg-[#f8fafc]">
          {messages.map((m) => {
            const isAdminMsg = m.sender_role === 'admin' || m.sender_role === 'sub_admin';
            return (
              <div key={m.id} className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[75%] px-3 py-2 rounded-lg ${
                    isAdminMsg ? 'bg-[#0f172a] text-white' : 'bg-white border border-[#e2e8f0] text-[#0f172a]'
                  }`}
                >
                  {m.product_title && <div className="text-[10px] opacity-80 mb-1">Product: {m.product_title}</div>}
                  <div>{m.message}</div>
                </div>
              </div>
            );
          })}
        </div>
        <form onSubmit={sendReply} className="p-3 border-t flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Reply to customer in real-time..."
            className="flex-1 px-3 py-2 border rounded"
          />
          <button type="submit" className="px-4 py-2 bg-[#f85606] text-white font-bold rounded flex items-center gap-1">
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
};

export const AdminBroadcastView: React.FC = () => {
  const { showToast } = useStore();
  const [campaigns, setCampaigns] = useState<
    {
      id: string;
      title: string;
      body?: string;
      target_audience: string;
      sent_count: number;
      coupon_code?: string | null;
      coupon_discount_type?: string | null;
      coupon_discount_value?: string | null;
      coupon_usage_limit?: number | null;
      free_gift_product_id?: string | null;
      created_at: string;
    }[]
  >([]);
  const [products, setProducts] = useState<{ id: string; title_en: string; base_price: string }[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('/flash-sale');
  const [target, setTarget] = useState<'all_customers' | 'admins'>('all_customers');
  const [channels, setChannels] = useState<('in_app' | 'push' | 'email')[]>(['in_app', 'push']);

  // Coupon / BOGO Free Gift options
  const [offerMode, setOfferMode] = useState<'none' | 'discount_coupon' | 'bogo_free_gift'>('none');
  const [couponCode, setCouponCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('15');
  const [usageLimit, setUsageLimit] = useState('50');
  const [applyAllProducts, setApplyAllProducts] = useState(true);
  const [targetProductIds, setTargetProductIds] = useState<string[]>([]);
  const [requiredProductId, setRequiredProductId] = useState('');
  const [freeGiftProductId, setFreeGiftProductId] = useState('');
  const [sending, setSending] = useState(false);

  const load = async () => {
    const [bRes, pRes] = await Promise.all([
      apiFetch<{ campaigns: typeof campaigns }>('/admin/notifications/broadcasts', { isAdmin: true }),
      apiFetch<{ products: { id: string; title_en: string; base_price: string }[] }>('/admin/products', { isAdmin: true }),
    ]);
    setCampaigns(bRes.campaigns || []);
    setProducts(pRes.products || []);
  };
  useEffect(() => {
    load();
  }, []);

  const toggleTargetProd = (pid: string) => {
    setTargetProductIds((prev) => (prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]));
  };

  const removeCampaign = async (id: string) => {
    try {
      await apiFetch(`/admin/notifications/broadcasts/${id}`, { method: 'DELETE', isAdmin: true });
      showToast('Broadcast notification removed', 'info');
      await load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (channels.length === 0) {
      showToast('Select at least one delivery channel', 'error');
      return;
    }
    if (offerMode !== 'none' && !couponCode.trim()) {
      showToast('অফারের জন্য একটি কুপন কোড লিখুন (যেমন: EID20 বা BOGO50)', 'error');
      return;
    }
    if (offerMode === 'bogo_free_gift' && (!requiredProductId || !freeGiftProductId)) {
      showToast('Buy 1 Get 1 অফারের জন্য মূল পণ্য এবং ফ্রি গিফট পণ্য উভয়ই সিলেক্ট করুন', 'error');
      return;
    }

    setSending(true);
    try {
      const payload: Record<string, unknown> = {
        title,
        body,
        link,
        target_audience: target,
        channels,
      };
      if (offerMode === 'discount_coupon') {
        payload.coupon_code = couponCode.toUpperCase().trim();
        payload.coupon_discount_type = discountType;
        payload.coupon_discount_value = Number(discountValue || 0);
        payload.coupon_usage_limit = Math.max(1, Number(usageLimit || 50));
        payload.target_product_ids = applyAllProducts ? [] : targetProductIds;
      } else if (offerMode === 'bogo_free_gift') {
        payload.coupon_code = couponCode.toUpperCase().trim();
        payload.coupon_discount_type = 'free_gift';
        payload.coupon_usage_limit = Math.max(1, Number(usageLimit || 50));
        payload.required_product_id = requiredProductId;
        payload.free_gift_product_id = freeGiftProductId;
      }

      const res = await apiFetch<{ sentCount: number; pushSent?: number }>('/admin/notifications/broadcast', {
        method: 'POST',
        isAdmin: true,
        body: JSON.stringify(payload),
      });
      const pushSummary = channels.includes('push') ? ` (${res.pushSent || 0} Web Push sent)` : '';
      showToast(`Real-time broadcast delivered to ${res.sentCount} recipients${pushSummary}!`, 'success');
      setTitle('');
      setBody('');
      setCouponCode('');
      setOfferMode('none');
      setTargetProductIds([]);
      setRequiredProductId('');
      setFreeGiftProductId('');
      await load();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
      <form onSubmit={send} className="lg:col-span-7 bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2 text-[#0f172a]">
          <Bell className="w-4 h-4 text-[#f85606]" />
          Send Instant Real-Time Notification & Offer Broadcast
        </h3>
        <input
          type="text"
          required
          placeholder="Announcement Title (যেমন: ফ্ল্যাশ অফার! আজই কিনলে ফ্রি গিফট!)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full px-3 py-2 border rounded"
        />
        <textarea
          rows={3}
          required
          placeholder="Message body..."
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="w-full px-3 py-2 border rounded"
        />
        <div className="grid grid-cols-2 gap-2">
          <select value={target} onChange={(e) => setTarget(e.target.value as typeof target)} className="px-2.5 py-2 border rounded bg-white">
            <option value="all_customers">All Storefront Visitors & Customers</option>
            <option value="admins">Store Admins Only</option>
          </select>
          <input type="text" placeholder="Action Link" value={link} onChange={(e) => setLink(e.target.value)} className="px-2.5 py-2 border rounded" />
        </div>

        {/* Coupon & BOGO Free Gift Attachment Builder */}
        <div className="p-3 bg-[#fff7f2] border border-[#fed7aa] rounded-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#9a3412] flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-[#f85606]" />
              নোটিফিকেশনের সাথে কুপন বা ফ্রি গিফট (BOGO) যুক্ত করুন:
            </span>
            <select
              value={offerMode}
              onChange={(e) => setOfferMode(e.target.value as typeof offerMode)}
              className="px-2.5 py-1.5 border border-[#fdba74] rounded bg-white font-semibold"
            >
              <option value="none">No Coupon Attached (সাধারণ বার্তা)</option>
              <option value="discount_coupon">Discount Coupon (% বা ৳ ছাড়)</option>
              <option value="bogo_free_gift">Buy 1 Get 1 Free Gift (একটার সাথে আরেকটা ফ্রি)</option>
            </select>
          </div>

          {offerMode === 'discount_coupon' && (
            <div className="space-y-2.5 pt-1 border-t border-[#fed7aa]">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#9a3412] mb-1">কুপন কোড *</label>
                  <input
                    type="text"
                    required
                    placeholder="SAVE20"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    className="w-full px-2 py-1.5 border rounded bg-white font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#9a3412] mb-1">ছাড়ের ধরন</label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed')}
                    className="w-full px-2 py-1.5 border rounded bg-white"
                  >
                    <option value="percent">% Percent</option>
                    <option value="fixed">৳ Fixed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#9a3412] mb-1">ছাড়ের পরিমাণ</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full px-2 py-1.5 border rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#9a3412] mb-1">প্রথম কয়জন ব্যবহার করবে?</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={usageLimit}
                    onChange={(e) => setUsageLimit(e.target.value)}
                    className="w-full px-2 py-1.5 border rounded bg-white"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input type="radio" checked={applyAllProducts} onChange={() => setApplyAllProducts(true)} />
                    সব প্রোডাক্টে প্রযোজ্য (Storewide)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input type="radio" checked={!applyAllProducts} onChange={() => setApplyAllProducts(false)} />
                    নির্দিষ্ট প্রোডাক্টে ({targetProductIds.length} selected)
                  </label>
                </div>
                {!applyAllProducts && (
                  <div className="max-h-32 overflow-y-auto bg-white border rounded p-1.5 divide-y">
                    {products.map((p) => (
                      <label key={p.id} className="flex items-center gap-2 px-2 py-1 cursor-pointer hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={targetProductIds.includes(p.id)}
                          onChange={() => toggleTargetProd(p.id)}
                        />
                        <span className="truncate">{p.title_en}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {offerMode === 'bogo_free_gift' && (
            <div className="space-y-2.5 pt-1 border-t border-[#fed7aa]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#9a3412] mb-1">ফ্রি গিফট কুপন কোড *</label>
                  <input
                    type="text"
                    required
                    placeholder="GIFT50"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    className="w-full px-2.5 py-1.5 border rounded bg-white font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#9a3412] mb-1">প্রথম কয়জন কাস্টমার পাবে? (Max Limit)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={usageLimit}
                    onChange={(e) => setUsageLimit(e.target.value)}
                    className="w-full px-2.5 py-1.5 border rounded bg-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#9a3412] mb-1">যে পণ্য কিনলে ফ্রি পাবে (Required Product) *</label>
                  <select
                    required
                    value={requiredProductId}
                    onChange={(e) => setRequiredProductId(e.target.value)}
                    className="w-full px-2 py-1.5 border rounded bg-white"
                  >
                    <option value="">-- মূল পণ্য বেছে নিন --</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title_en} (৳{Number(p.base_price).toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-emerald-800 mb-1 flex items-center gap-1">
                    <Gift className="w-3 h-3 text-emerald-600" />
                    যে পণ্যটি ফ্রি পাবে (Free Gift Product at ৳0) *
                  </label>
                  <select
                    required
                    value={freeGiftProductId}
                    onChange={(e) => setFreeGiftProductId(e.target.value)}
                    className="w-full px-2 py-1.5 border border-emerald-400 rounded bg-white"
                  >
                    <option value="">-- ফ্রি গিফট পণ্য বেছে নিন --</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title_en} (৳0 ফ্রি)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-[#9a3412]">
                এই কুপন কোড ব্যবহার করে কাস্টমার মূল পণ্য অর্ডার করলে, ফ্রি পণ্যটি স্বয়ংক্রিয়ভাবে অর্ডারের সাথে ৳0 মূল্যে চলে আসবে।
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-4">
          {(['in_app', 'push', 'email'] as const).map((ch) => (
            <label key={ch} className="flex items-center gap-1.5 font-semibold">
              <input
                type="checkbox"
                checked={channels.includes(ch)}
                onChange={(e) =>
                  setChannels(e.target.checked ? [...channels, ch] : channels.filter((x) => x !== ch))
                }
              />
              {ch === 'in_app'
                ? 'Real-Time Storefront Bell & Toast'
                : ch === 'push'
                ? 'Mobile & Browser Push (PWA)'
                : 'Email Blast (Auto-Rotated)'}
            </label>
          ))}
        </div>
        <button
          type="submit"
          disabled={sending}
          className="w-full py-2.5 bg-[#f85606] hover:bg-[#d94802] text-white font-bold rounded disabled:opacity-50"
        >
          {sending ? 'Broadcasting Instant Alert...' : 'Send Instant Broadcast Now'}
        </button>
      </form>

      <div className="lg:col-span-5 bg-white border border-[#e2e8f0] rounded-lg p-4 space-y-2 max-h-[640px] overflow-y-auto">
        <h3 className="text-sm font-bold text-[#0f172a]">Sent Broadcast History (Last 20 Shown Live on Storefront)</h3>
        {campaigns.map((c) => (
          <div key={c.id} className="py-2.5 border-b space-y-1">
            <div className="flex justify-between items-start gap-2">
              <div className="font-bold flex items-center gap-1 text-[#0f172a]">
                <CheckCircle className="w-3.5 h-3.5 text-[#00a650] shrink-0" />
                <span>{c.title}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-bold tabular-nums text-[11px] text-[#475569]">{c.sent_count} sent</span>
                <button
                  type="button"
                  onClick={() => removeCampaign(c.id)}
                  title="Delete broadcast"
                  className="text-[#94a3b8] hover:text-red-600 p-0.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {c.coupon_code && (
              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <span className="px-2 py-0.5 bg-[#fff7f2] border border-[#fed7aa] text-[#f85606] rounded font-mono font-bold">
                  {c.coupon_code}
                </span>
                <span className="text-[#0f172a] font-semibold">
                  {c.coupon_discount_type === 'free_gift'
                    ? 'Buy 1 Get 1 Free Gift'
                    : c.coupon_discount_type === 'percent'
                    ? `${c.coupon_discount_value}% OFF`
                    : `৳${c.coupon_discount_value} OFF`}
                </span>
                {c.coupon_usage_limit && (
                  <span className="text-[#64748b]">First {c.coupon_usage_limit} users</span>
                )}
              </div>
            )}
            <div className="text-[11px] text-[#64748b]">
              {c.target_audience} · {new Date(c.created_at).toLocaleString()}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
