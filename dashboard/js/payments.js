import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;
let isLoading = false;
let lastRows = []; // for report + export

let paymentsFilters = {
  quickRange: "THIS_MONTH",
  start: null, // yyyy-mm-dd
  end: null,   // yyyy-mm-dd
  search: ""
};

document.addEventListener("DOMContentLoaded", async () => {
  const userJson = localStorage.getItem("user");
  if (!userJson) return (window.location.href = "../index.html");
  session = JSON.parse(userJson);

  const role = session.role || session.Role || "";
  const fullName = session.full_name || session.FullName || "";

  setText("user-fullname", fullName || "User");
  setText("user-role", role || "Staff");
  setText("user-initial", (fullName || "U").charAt(0).toUpperCase());

  // Role-based navigation filter
  const userRole = role;
  document.querySelectorAll(".nav-link").forEach(link => {
    const allowed = String(link.getAttribute("data-role") || "all");
    if (!allowed || allowed.toLowerCase() === "all") return;
    if (userRole === "Director") return;
    const roles = allowed.split(",").map(r => r.trim());
    if (!roles.includes(userRole)) link.remove();
  });

  wireMobileSidebar();
  document.getElementById("BtnLogout")?.addEventListener("click", logout);

  // search
  const searchInput = document.getElementById("TxtSearch");
  if (searchInput) {
    searchInput.addEventListener("input", e => {
      paymentsFilters.search = String(e.target.value || "").trim();
      clearTimeout(searchInput._t);
      searchInput._t = setTimeout(loadPayments, 250);
    });
  }

  // quick range
  document.getElementById("CmbQuickRange")?.addEventListener("change", e => {
    applyQuickRange(e.target.value || "THIS_MONTH");
    loadPayments();
  });

  // dates
  document.getElementById("DpStart")?.addEventListener("change", onCustomDateChange);
  document.getElementById("DpEnd")?.addEventListener("change", onCustomDateChange);

  // refresh
  document.getElementById("BtnRefresh")?.addEventListener("click", loadPayments);

  // report/export
  document.getElementById("BtnViewReport")?.addEventListener("click", openReportWindow);
  document.getElementById("BtnExportExcel")?.addEventListener("click", exportCsv);

  applyQuickRange("THIS_MONTH");
  await loadPayments();
});

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}

function wireMobileSidebar() {
  const mobileToggle = document.getElementById("mobile-toggle");
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebar-overlay");

  if (sidebar) {
    if (window.innerWidth < 1024) sidebar.classList.add("-translate-x-full");
    else sidebar.classList.remove("-translate-x-full");
  }

  if (mobileToggle && sidebar && overlay) {
    mobileToggle.addEventListener("click", () => {
      sidebar.classList.toggle("-translate-x-full");
      overlay.classList.toggle("hidden");
    });

    overlay.addEventListener("click", () => {
      sidebar.classList.add("-translate-x-full");
      overlay.classList.add("hidden");
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth >= 1024) {
        sidebar.classList.remove("-translate-x-full");
        overlay.classList.add("hidden");
      } else {
        sidebar.classList.add("-translate-x-full");
      }
    });
  }
}

// ---------------- ranges ----------------

function toIso(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function applyQuickRange(tag) {
  paymentsFilters.quickRange = tag;
  const today = new Date();
  const clone = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  let start = null, end = null;

  switch (tag) {
    case "TODAY":
      start = end = clone(today);
      break;
    case "YESTERDAY":
      start = end = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
      break;
    case "LAST7":
      end = clone(today);
      start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
      break;
    case "THIS_MONTH":
      start = new Date(today.getFullYear(), today.getMonth(), 1);
      end = clone(today);
      break;
    case "LAST_MONTH":
      start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      end = new Date(today.getFullYear(), today.getMonth(), 0);
      break;
    case "THIS_YEAR":
      start = new Date(today.getFullYear(), 0, 1);
      end = clone(today);
      break;
    case "LAST_YEAR":
      start = new Date(today.getFullYear() - 1, 0, 1);
      end = new Date(today.getFullYear() - 1, 11, 31);
      break;
    case "CUSTOM":
      return;
    default:
      start = null; end = null;
      break;
  }

  paymentsFilters.start = start ? toIso(start) : null;
  paymentsFilters.end = end ? toIso(end) : null;

  const dpStart = document.getElementById("DpStart");
  const dpEnd = document.getElementById("DpEnd");
  if (dpStart) dpStart.value = paymentsFilters.start || "";
  if (dpEnd) dpEnd.value = paymentsFilters.end || "";
}

function onCustomDateChange() {
  paymentsFilters.quickRange = "CUSTOM";
  paymentsFilters.start = document.getElementById("DpStart")?.value || null;
  paymentsFilters.end = document.getElementById("DpEnd")?.value || null;
  loadPayments();
}

function startDateIsoToTs(startYYYYMMDD) {
  return new Date(`${startYYYYMMDD}T00:00:00.000Z`).toISOString();
}
function endDateIsoToTs(endYYYYMMDD) {
  return new Date(`${endYYYYMMDD}T23:59:59.999Z`).toISOString();
}

// ---------------- load + render ----------------

async function loadPayments() {
  if (isLoading) return;
  isLoading = true;

  const tbody = document.getElementById("PaymentsTableBody");
  if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="py-6 text-center text-gray-400 text-sm">Loading payments...</td></tr>`;

  try {
    // IMPORTANT:
    // Uses contract_payments table from your schema.
    // Nested selects require FK: contract_payments.contract_id -> vehicle_sales.id. [web:87][web:97]
    let q = supabase
      .from("contract_payments")
      .select(`
        id,
        uuid,
        contract_id,
        invoice_number,
        payment_date,
        amount,
        method,
        reference,
        proof_file_path,
        receipt_file_path,
        created_at,
        contract:contract_id (
          id,
          sale_code,
          final_price,
          amount_paid,
          customers:customer_id ( id, full_name, phone ),
          vehicles:vehicle_id ( id, stock_number, vin, brand, model, year )
        )
      `)
      .order("created_at", { ascending: false })
      .limit(500);

    // period filter:
    // - You have payment_date (date) AND created_at (timestamptz).
    // - We'll filter by payment_date since your UI is "Payments in period".
    if (paymentsFilters.start) q = q.gte("payment_date", paymentsFilters.start);
    if (paymentsFilters.end) q = q.lte("payment_date", paymentsFilters.end);

    // search (PostgREST OR with ilike) [web:204][web:206]
    const s = String(paymentsFilters.search || "").trim();
    if (s) {
      const esc = s.replaceAll("%", "\\%").replaceAll("_", "\\_");
      q = q.or(
        [
          `invoice_number.ilike.%${esc}%`,
          `reference.ilike.%${esc}%`,
          `method.ilike.%${esc}%`,
          `contract.sale_code.ilike.%${esc}%`,
          `contract.customers.full_name.ilike.%${esc}%`,
          `contract.customers.phone.ilike.%${esc}%`,
          `contract.vehicles.stock_number.ilike.%${esc}%`,
          `contract.vehicles.vin.ilike.%${esc}%`
        ].join(",")
      );
    }

    const { data, error } = await q;
    if (error) throw error;

    lastRows = data || [];

    renderKpis(lastRows);
    renderPayments(lastRows);
  } catch (err) {
    console.error("Payments error:", err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="py-6 text-center text-red-500 text-sm">Failed to load payments.</td></tr>`;
  } finally {
    isLoading = false;
  }
}

function renderKpis(rows) {
  const totalReceived = rows.reduce((a, r) => a + Number(r.amount || 0), 0);

  // expected/outstanding computed from unique contracts (vehicle_sales) referenced by the loaded rows
  const contractMap = new Map();
  for (const r of rows) {
    const c = r.contract;
    if (c?.id && !contractMap.has(c.id)) contractMap.set(c.id, c);
  }
  const contracts = Array.from(contractMap.values());

  const totalExpected = contracts.reduce((a, c) => a + Number(c.final_price || 0), 0);
  const totalPaid = contracts.reduce((a, c) => a + Number(c.amount_paid || 0), 0);
  const totalOutstanding = Math.max(0, totalExpected - totalPaid);

  setText("TxtTotalReceived", money(totalReceived));
  setText("TxtTotalExpected", money(totalExpected));
  setText("TxtTotalOutstanding", money(totalOutstanding));
}

function renderPayments(list) {
  const tbody = document.getElementById("PaymentsTableBody");
  const meta = document.getElementById("TxtTableMeta");
  if (meta) meta.textContent = `Showing ${list.length} payment(s) in the selected period.`;

  if (!tbody) return;

  if (!list.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="py-6 text-center text-gray-400 text-sm">
          No payments found for the selected filters
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = list.map(p => {
    const date = formatDateLagos(p.payment_date || p.created_at);
    const invoice = p.invoice_number || "—";

    const saleCode = p.contract?.sale_code || "—";
    const customer = p.contract?.customers?.full_name || "—";

    const stock = p.contract?.vehicles?.stock_number || "—";
    const amount = money(p.amount || 0);
    const method = p.method || "N/A";
    const reference = p.reference || "";

    const hasProof = !!p.proof_file_path;
    const proofBtn = hasProof
      ? `<button class="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100 border border-emerald-100 transition"
          onclick="window.__openProof('${encodeURIComponent(p.proof_file_path)}')">
          <i class="fas fa-file-image mr-1 text-xs"></i> View
        </button>`
      : `<span class="inline-flex items-center px-3 py-1.5 rounded-lg bg-gray-100 text-gray-400 text-[10px] font-semibold">
          <i class="fas fa-file-circle-xmark mr-1 text-xs"></i> None
        </span>`;

    return `
      <tr class="hover:bg-gray-50 transition-colors">
        <td class="px-4 py-3 font-semibold text-gray-800">${escapeHtml(date)}</td>
        <td class="px-4 py-3 font-semibold text-gray-700">${escapeHtml(invoice)}</td>
        <td class="px-4 py-3 font-semibold text-gray-900">${escapeHtml(customer)}</td>
        <td class="px-4 py-3 font-semibold text-gray-900">${escapeHtml(saleCode)}</td>
        <td class="px-4 py-3 font-semibold text-gray-900">${escapeHtml(stock)}</td>
        <td class="px-4 py-3 font-bold text-green-700 text-right">${escapeHtml(amount)}</td>
        <td class="px-4 py-3">
          <span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${methodBadgeBg(method)} ${methodBadgeText(method)}">
            ${escapeHtml(method)}
          </span>
        </td>
        <td class="px-4 py-3 text-[11px] text-gray-500 font-mono">${escapeHtml(reference)}</td>
        <td class="px-4 py-3 text-center">${proofBtn}</td>
        <td class="px-4 py-3 text-center">
          <a href="contract.html?sale_id=${encodeURIComponent(p.contract_id)}"
             class="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-black text-white text-[11px] font-semibold hover:bg-gray-900 transition-all">
             <i class="fas fa-receipt mr-1 text-xs"></i> Contract
          </a>
        </td>
      </tr>
    `;
  }).join("");
}

// proof helper: open stored path (you may later map to Supabase Storage signed URL)
window.__openProof = (encodedPath) => {
  const path = decodeURIComponent(encodedPath || "");
  if (!path) return;
  window.open(`../${path}`, "_blank");
};

// ---------------- report + export ----------------

function openReportWindow() {
  const w = window.open("", "_blank");
  if (!w) return;

  const title = `Payments Report (${paymentsFilters.start || "All"} to ${paymentsFilters.end || "All"})`;
  const rows = lastRows || [];

  const html = `
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 18px; }
          h1 { font-size: 16px; margin: 0 0 10px; }
          p { margin: 0 0 12px; color: #555; font-size: 12px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #eee; padding: 8px; text-align: left; }
          th { background: #f7f7f7; }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(title)}</h1>
        <p>Generated: ${new Date().toLocaleString()}</p>
        <table>
          <thead>
            <tr>
              <th>Date</th><th>Invoice</th><th>Customer</th><th>Sale Code</th><th>Stock</th><th>Amount</th><th>Method</th><th>Reference</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td>${escapeHtml(formatDateLagos(r.payment_date || r.created_at))}</td>
                <td>${escapeHtml(r.invoice_number || "")}</td>
                <td>${escapeHtml(r.contract?.customers?.full_name || "")}</td>
                <td>${escapeHtml(r.contract?.sale_code || "")}</td>
                <td>${escapeHtml(r.contract?.vehicles?.stock_number || "")}</td>
                <td>${escapeHtml(money(r.amount || 0))}</td>
                <td>${escapeHtml(r.method || "")}</td>
                <td>${escapeHtml(r.reference || "")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
        <script>window.print()</script>
      </body>
    </html>
  `;

  w.document.open();
  w.document.write(html);
  w.document.close();
}

function exportCsv() {
  const rows = lastRows || [];
  if (!rows.length) return alert("No data to export.");

  const header = ["Date","InvoiceNumber","Customer","SaleCode","StockNumber","Amount","Method","Reference"];
  const lines = [header.join(",")];

  for (const r of rows) {
    const cols = [
      formatDateLagos(r.payment_date || r.created_at),
      r.invoice_number || "",
      r.contract?.customers?.full_name || "",
      r.contract?.sale_code || "",
      r.contract?.vehicles?.stock_number || "",
      String(Number(r.amount || 0)),
      r.method || "",
      r.reference || ""
    ].map(csvEscape);

    lines.push(cols.join(","));
  }

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `payments_${paymentsFilters.start || "all"}_${paymentsFilters.end || "all"}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------------- helpers ----------------

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function money(n) {
  const num = Number(n || 0);
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2
  }).format(Number.isFinite(num) ? num : 0);
}

function formatDateLagos(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(d);
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function csvEscape(v) {
  const s = String(v ?? "");
  if (/[,"\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

function methodBadgeBg(method) {
  const m = String(method || "").toLowerCase();
  if (m === "cash") return "bg-green-50";
  if (m.includes("transfer") || m.includes("bank")) return "bg-sky-50";
  if (m.includes("pos") || m.includes("card")) return "bg-indigo-50";
  if (m.includes("cheque")) return "bg-amber-50";
  return "bg-gray-100";
}

function methodBadgeText(method) {
  const m = String(method || "").toLowerCase();
  if (m === "cash") return "text-green-700";
  if (m.includes("transfer") || m.includes("bank")) return "text-sky-700";
  if (m.includes("pos") || m.includes("card")) return "text-indigo-700";
  if (m.includes("cheque")) return "text-amber-700";
  return "text-gray-700";
}
