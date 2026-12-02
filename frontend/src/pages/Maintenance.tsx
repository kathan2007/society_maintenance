import React, { useEffect, useState } from "react";
import {
  Wallet,
  CheckCircle,
  FileText,
  Search,
  Download,
  Clock,
  CreditCard,
  Plus,
  RefreshCw,
  Filter,
  Droplets,
  Save,
} from "lucide-react";
import apiClient from "../api/client";
import { useAuth } from "../context/AuthContext";
import UpiQrModal from "../components/payment/UpiQrModal";
import { formatCurrency, formatDate, generateReceiptPdf } from "../utils";
import toast from "react-hot-toast";
import type { Maintenance } from "../types";

const MaintenancePage: React.FC = () => {
  const [bills, setBills] = useState<Maintenance[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [activeOrder, setActiveOrder] = useState<any>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [generateMonth, setGenerateMonth] = useState("");
  const [generating, setGenerating] = useState(false);
  const [waterRatePerUnit, setWaterRatePerUnit] = useState<number>(10);
  const [unitDrafts, setUnitDrafts] = useState<Record<string, string>>({});
  const [savingUnitId, setSavingUnitId] = useState<string | null>(null);

  const { user } = useAuth();
  const role = user?.role || localStorage.getItem("role");
  const userName = user?.name || localStorage.getItem("name") || "Resident";
  const userFlatNo = user?.flatNo || localStorage.getItem("flatNo") || "—";

  const fetchBills = async () => {
    try {
      setLoading(true);
      const [billsRes, settingsRes] = await Promise.allSettled([
        apiClient.get<Maintenance[]>("/maintenance"),
        apiClient.get("/settings"),
      ]);
      if (billsRes.status === "fulfilled") {
        const list = billsRes.value.data || [];
        setBills(list);
        const drafts: Record<string, string> = {};
        list.forEach((b) => {
          drafts[b._id] = String(b.waterUnits ?? 0);
        });
        setUnitDrafts(drafts);
      } else {
        toast.error("Failed to load maintenance records");
      }
      if (settingsRes.status === "fulfilled" && settingsRes.value.data) {
        setWaterRatePerUnit(settingsRes.value.data.waterRatePerUnit ?? 10);
      }
    } catch (err) {
      toast.error("Failed to load maintenance records");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBills();
  }, []);

  const getBillTotal = (b: Maintenance) =>
    b.totalAmount && b.totalAmount > 0
      ? b.totalAmount
      : (b.amount || 0) + (b.waterCharge || 0) + (b.penalty || 0);

  const handleSaveWaterUnits = async (bill: Maintenance) => {
    const raw = unitDrafts[bill._id] ?? "0";
    const units = Math.max(0, Number(raw) || 0);
    try {
      setSavingUnitId(bill._id);
      const res = await apiClient.put(`/maintenance/${bill._id}/water-units`, {
        waterUnits: units,
      });
      const updated: Maintenance = res.data.bill;
      setBills((prev) => prev.map((item) => (item._id === bill._id ? updated : item)));
      toast.success(
        `Water units saved: ${units} × ₹${waterRatePerUnit} = ${formatCurrency(updated.waterCharge || 0)}`
      );
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update water units");
    } finally {
      setSavingUnitId(null);
    }
  };

  const handlePay = async (bill: Maintenance) => {
    try {
      toast.loading("Initiating secure payment order...", { id: "pay-order" });
      const payAmount = getBillTotal(bill);
      const res = await apiClient.post("/api/payment/create-order", {
        maintenanceId: bill._id,
        amount: payAmount,
      });
      toast.dismiss("pay-order");
      setActiveOrder(res.data);
      setShowQrModal(true);
    } catch (err: any) {
      toast.dismiss("pay-order");
      toast.error(err.response?.data?.message || "Failed to initialize payment");
    }
  };

  const handleMarkCollected = async (bill: Maintenance) => {
    if (!window.confirm(`Mark Unit ${typeof bill.userId === "object" ? bill.userId?.flatNo : ""} bill for ${bill.month} as Paid (Cash / Offline)?`)) {
      return;
    }
    try {
      await apiClient.put(`/maintenance/${bill._id}/collect`, {
        transactionId: `OFFLINE-${Date.now().toString().slice(-6)}`,
      });
      toast.success("Bill marked as Paid");
      fetchBills();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to mark as paid");
    }
  };

  const handleDownloadReceipt = (bill: Maintenance) => {
    generateReceiptPdf({
      societyName: "Shree Hari Gift City Residential Association",
      flatNo: (typeof bill.userId === "object" ? bill.userId?.flatNo : userFlatNo) || userFlatNo,
      residentName: (typeof bill.userId === "object" ? bill.userId?.name : userName) || userName,
      month: bill.month,
      amount: bill.amount,
      waterUnits: bill.waterUnits || 0,
      waterCharge: bill.waterCharge || 0,
      penalty: bill.penalty || 0,
      totalAmount: getBillTotal(bill),
      transactionId: bill.transactionId || `TXN${bill._id.slice(-8)}`,
      paidAt: bill.paidAt || bill.createdAt,
    });
    toast.success("Receipt downloaded successfully");
  };

  const handleGenerateAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!generateMonth) return;
    try {
      setGenerating(true);
      await apiClient.post("/maintenance/generate", { month: generateMonth });
      toast.success(`Bills generated for ${generateMonth}`);
      setGenerateMonth("");
      fetchBills();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to generate bills");
    } finally {
      setGenerating(false);
    }
  };

  // Filter bills
  const filteredBills = bills.filter((b) => {
    const matchesStatus = filterStatus === "All" || b.status === filterStatus;
    const matchesSearch =
      b.month.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (typeof b.userId === "object" && b.userId?.name?.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (typeof b.userId === "object" && b.userId?.flatNo?.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesStatus && matchesSearch;
  });

  const totalDues = bills
    .filter((b) => b.status === "Pending")
    .reduce((sum, b) => sum + getBillTotal(b), 0);

  return (
    <div>
      {/* ── Page Header ── */}
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3 mb-5">
        <div>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "var(--text-3xl)",
              fontWeight: 700,
              color: "var(--text-primary)",
              marginBottom: "var(--space-1)",
            }}
          >
            Maintenance & Payments
          </h1>
          <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", marginBottom: 0 }}>
            Review statements, pay monthly society fees, and retrieve verifiable PDF receipts.
          </p>
        </div>

        {role === "admin" ? (
          <form onSubmit={handleGenerateAll} className="d-flex align-items-center gap-2">
            <input
              type="month"
              className="form-control-v3"
              style={{ minHeight: "40px", maxWidth: "160px" }}
              value={generateMonth}
              onChange={(e) => setGenerateMonth(e.target.value)}
              required
            />
            <button type="submit" className="btn-gold" style={{ minHeight: "40px" }} disabled={generating}>
              <Plus size={16} />
              <span>{generating ? "Generating..." : "Generate Month"}</span>
            </button>
          </form>
        ) : (
          totalDues > 0 && (
            <div
              style={{
                padding: "10px 16px",
                backgroundColor: "var(--warning-bg)",
                border: "1px solid rgba(122, 75, 0, 0.2)",
                borderRadius: "var(--radius-md)",
                color: "var(--warning)",
                fontWeight: 600,
                fontSize: "var(--text-sm)",
              }}
            >
              Pending Outstanding: {formatCurrency(totalDues)}
            </div>
          )
        )}
      </div>

      {/* ── Search and Filter Controls ── */}
      <div
        className="app-card mb-4"
        style={{ padding: "var(--space-4)", display: "flex", flexWrap: "wrap", gap: "var(--space-3)", alignItems: "center", justifyContent: "space-between" }}
      >
        <div className="d-flex align-items-center gap-2 flex-grow-1" style={{ maxWidth: "360px" }}>
          <Search size={18} style={{ color: "var(--text-muted)", marginLeft: "8px" }} />
          <input
            type="text"
            className="form-control-v3"
            placeholder="Search by month or flat..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ minHeight: "40px" }}
          />
        </div>

        <div className="d-flex align-items-center gap-2">
          <Filter size={16} style={{ color: "var(--text-muted)" }} />
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", fontWeight: 600 }}>Filter:</span>
          {["All", "Pending", "Paid"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              style={{
                border: "none",
                borderRadius: "var(--radius-sm)",
                padding: "6px 14px",
                fontSize: "var(--text-xs)",
                fontWeight: filterStatus === st ? 600 : 500,
                backgroundColor: filterStatus === st ? "var(--accent)" : "var(--bg-canvas)",
                color: filterStatus === st ? "var(--on-accent)" : "var(--text-secondary)",
                cursor: "pointer",
                transition: "all var(--transition-fast)",
              }}
            >
              {st}
            </button>
          ))}
          <button
            onClick={fetchBills}
            title="Refresh"
            style={{
              background: "none",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-sm)",
              padding: "6px 10px",
              color: "var(--text-secondary)",
              cursor: "pointer",
            }}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* ── Bills Table ── */}
      <div className="app-card p-0 overflow-hidden">
        {loading ? (
          <div className="py-5 text-center" style={{ color: "var(--text-muted)" }}>
            <div className="spinner-border text-primary mb-2" role="status" />
            <p style={{ fontSize: "var(--text-sm)" }}>Loading maintenance registry...</p>
          </div>
        ) : filteredBills.length > 0 ? (
          <div className="table-responsive">
            <table className="table-v3">
              <thead>
                <tr>
                  {role === "admin" && <th>Resident / Unit</th>}
                  <th>Billing Month</th>
                  <th>Base Dues</th>
                  <th>
                    <span className="d-inline-flex align-items-center gap-1">
                      <Droplets size={14} style={{ color: "var(--primary)" }} />
                      Water Meter (₹{waterRatePerUnit}/u)
                    </span>
                  </th>
                  <th>Penalty</th>
                  <th>Total Payable</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.map((b) => (
                  <tr key={b._id}>
                    {role === "admin" && (
                      <td>
                        <span style={{ fontWeight: 600, color: "var(--text-primary)", display: "block" }}>
                          {typeof b.userId === "object" ? b.userId?.name : "Resident"}
                        </span>
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                          Flat {typeof b.userId === "object" ? b.userId?.flatNo : "—"}
                        </span>
                      </td>
                    )}
                    <td style={{ fontWeight: 600 }}>{b.month}</td>
                    <td className="tabular-nums">{formatCurrency(b.amount)}</td>
                    <td>
                      {role === "admin" && b.status !== "Paid" ? (
                        <div className="d-flex align-items-center gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            className="form-control-v3 tabular-nums"
                            value={unitDrafts[b._id] ?? String(b.waterUnits ?? 0)}
                            onChange={(e) =>
                              setUnitDrafts((prev) => ({
                                ...prev,
                                [b._id]: e.target.value.replace(/[^0-9]/g, ""),
                              }))
                            }
                            style={{ width: "76px", minHeight: "34px", padding: "4px 8px", fontSize: "var(--text-xs)" }}
                            aria-label={`Water units for ${b.month}`}
                          />
                          <button
                            type="button"
                            className="btn-outline-gold"
                            onClick={() => handleSaveWaterUnits(b)}
                            disabled={savingUnitId === b._id}
                            style={{ minHeight: "34px", padding: "0 10px", fontSize: "var(--text-xs)" }}
                            title="Calculate & save water charge"
                          >
                            <Save size={13} />
                            <span>{savingUnitId === b._id ? "..." : "Save"}</span>
                          </button>
                          <span className="tabular-nums" style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                            = {formatCurrency((Number(unitDrafts[b._id] ?? b.waterUnits ?? 0) || 0) * waterRatePerUnit)}
                          </span>
                        </div>
                      ) : (
                        <div className="tabular-nums">
                          <span style={{ fontWeight: 600 }}>{b.waterUnits || 0} u</span>
                          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)", marginLeft: "6px" }}>
                            ({formatCurrency(b.waterCharge || 0)})
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="tabular-nums" style={{ color: (b.penalty || 0) > 0 ? "var(--danger)" : "var(--text-muted)" }}>
                      {formatCurrency(b.penalty || 0)}
                    </td>
                    <td className="tabular-nums" style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                      {formatCurrency(getBillTotal(b))}
                    </td>
                    <td>
                      <span className={`badge-v3 ${b.status === "Paid" ? "badge-paid" : "badge-pending"}`}>
                        {b.status === "Paid" ? <CheckCircle size={13} /> : <Clock size={13} />}
                        <span>{b.status}</span>
                      </span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="d-flex align-items-center justify-content-end gap-2">
                        {b.status === "Paid" ? (
                          <button
                            type="button"
                            className="btn-outline-gold"
                            onClick={() => handleDownloadReceipt(b)}
                            style={{ minHeight: "36px", padding: "0 12px", fontSize: "var(--text-xs)" }}
                          >
                            <Download size={14} />
                            <span>Receipt PDF</span>
                          </button>
                        ) : role === "admin" ? (
                          <button
                            type="button"
                            className="btn-outline-gold"
                            onClick={() => handleMarkCollected(b)}
                            style={{ minHeight: "36px", padding: "0 12px", fontSize: "var(--text-xs)" }}
                            title="Mark resident dues as collected offline / cash"
                          >
                            <CheckCircle size={14} />
                            <span>Mark Paid</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-gold"
                            onClick={() => handlePay(b)}
                            style={{ minHeight: "36px", padding: "0 14px", fontSize: "var(--text-xs)" }}
                          >
                            <CreditCard size={14} />
                            <span>Pay Dues</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-5" style={{ color: "var(--text-muted)" }}>
            <Wallet size={40} className="mx-auto mb-3 opacity-40" />
            <h5 style={{ color: "var(--text-primary)", fontWeight: 600, marginBottom: "4px" }}>
              No Maintenance Bills Found
            </h5>
            <p style={{ fontSize: "var(--text-sm)", margin: 0 }}>
              {filterStatus !== "All"
                ? `No bills matching filter '${filterStatus}'.`
                : "Your account is up-to-date with zero outstanding records."}
            </p>
          </div>
        )}
      </div>

      {/* ── UPI QR Payment Modal ── */}
      <UpiQrModal
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        order={activeOrder}
        onSuccess={() => {
          fetchBills();
          toast.success("Payment confirmed! Updating records...");
        }}
      />
    </div>
  );
};

export default MaintenancePage;
