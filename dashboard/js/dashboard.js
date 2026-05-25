import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

document.addEventListener("DOMContentLoaded", async () => {
  // --------------------
  // Session + sidebar UI
  // --------------------
  const userJson = localStorage.getItem("user");
  if (!userJson) {
    window.location.href = "../index.html";
    return;
  }
  const user = JSON.parse(userJson);

  const fullName = user.full_name || user.fullname || user.FullName || "User";
  const role = user.role || user.Role || "Staff";

  setText("user-fullname", fullName || "User");
  setText("user-role", role || "Staff");
  setText("user-initial", String(fullName || "U").charAt(0).toUpperCase());

  // Role-based nav (Director sees all; others see only data-role="all")
  document.querySelectorAll(".nav-link").forEach((link) => {
    const allowed = link.getAttribute("data-role");
    if (!allowed || allowed === "all") return;
    if (String(role).toLowerCase() === "director") return;
    const roles = allowed.split(",").map((r) => r.trim().toLowerCase());
    if (!roles.includes(String(role).toLowerCase())) link.remove();
  });

  // Mobile sidebar toggle
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebar-overlay");
  const mobileToggle = document.getElementById("mobile-toggle");

  const toggleSidebar = () => {
    if (!sidebar || !overlay) return;
    sidebar.classList.toggle("-translate-x-full");
    overlay.classList.toggle("hidden");
  };

  mobileToggle?.addEventListener("click", toggleSidebar);
  overlay?.addEventListener("click", toggleSidebar);

  // Make logout available for inline onclick="logout()"
  window.logout = logout;

  // --------------------
  // Load dashboard data
  // --------------------
  await loadDashboard();
});

async function loadDashboard() {
  setText("total-revenue", "₦0");
  setText("available-vehicles", "00");
  setText("total-customers", "00");
  setText("outstanding-balance", "₦0");

  await Promise.allSettled([
    loadCountsAndTotals(),
    loadRecentPayments(),
    loadRecentSales(),
  ]);
}

// --------------------
// KPIs (Top cards)
// --------------------
async function loadCountsAndTotals() {
  // Available vehicles count
  const { count: availableCount, error: avErr } = await supabase
    .from("vehicles")
    .select("*", { count: "exact", head: true })
    .eq("status", "Available"); // uses your DB default values

  if (avErr) console.error(avErr);
  setText("available-vehicles", pad2(availableCount || 0));

  // Customers count
  const { count: customerCount, error: cErr } = await supabase
    .from("customers")
    .select("*", { count: "exact", head: true });

  if (cErr) console.error(cErr);
  setText("total-customers", pad2(customerCount || 0));

  // Revenue + Outstanding:
  // We compute from vehicle_sales:
  // - Revenue = sum(final_price) for COMPLETED sales
  // - Outstanding = sum(max(0, final_price - amount_paid)) for ACTIVE sales
  //
  // Note: Supabase has a default 1000 row cap on selects; if you have >1000 sales
  // we should replace this with a SQL view/RPC for exact sums.
  const { data: sales, error: sErr } = await supabase
    .from("vehicle_sales")
    .select("status, final_price, amount_paid")
    .in("status", ["ACTIVE", "COMPLETED"])
    .order("id", { ascending: false })
    .limit(1000);

  if (sErr) {
    console.error(sErr);
    return;
  }

  let revenue = 0;
  let outstanding = 0;

  for (const r of (sales || [])) {
    const status = String(r.status || "").toUpperCase();
    const finalPrice = Number(r.final_price || 0);
    const paid = Number(r.amount_paid || 0);

    if (status === "COMPLETED") revenue += finalPrice;
    if (status === "ACTIVE") outstanding += Math.max(0, finalPrice - paid);
  }

  setText("total-revenue", money(revenue));
  setText("outstanding-balance", money(outstanding));
}

// --------------------
// Recent payments table
// --------------------
async function loadRecentPayments() {
  const tbody = document.getElementById("recent-payments-body");
  if (!tbody) return;

  // contract_payments has contract_id but you didn’t show a contracts table in your schema dump.
  // So we show "Contract #ID" as the label (still useful).
  const { data, error } = await supabase
    .from("contract_payments")
    .select("payment_date, amount, method, contract_id, invoice_number")
    .eq("is_deleted", false)
    .order("payment_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(10);

  if (error) {
    console.error(error);
    tbody.innerHTML = rowMessage(4, "Failed to load recent payments.");
    return;
  }

  if (!data || !data.length) {
    tbody.innerHTML = rowMessage(4, "No payments yet. Once you start recording payments, they will show up here.");
    return;
  }

  tbody.innerHTML = data.map(p => {
    const dateText = formatDate(p.payment_date);
    const customerText = p.invoice_number
      ? `Invoice: ${p.invoice_number}`
      : `Contract #${p.contract_id}`;

    const methodText = String(p.method || "—");

    return `
      <tr class="hover:bg-gray-50">
        <td class="px-4 py-3 whitespace-nowrap text-gray-700 font-medium">${escapeHtml(dateText)}</td>
        <td class="px-4 py-3 text-gray-900 font-semibold truncate">${escapeHtml(customerText)}</td>
        <td class="px-4 py-3 whitespace-nowrap text-gray-900 font-bold">${escapeHtml(money(p.amount))}</td>
        <td class="px-4 py-3 whitespace-nowrap text-gray-600 font-semibold">${escapeHtml(methodText)}</td>
      </tr>
    `;
  }).join("");
}

// --------------------
// Recent sales table
// --------------------
async function loadRecentSales() {
  const tbody = document.getElementById("recent-sales-body");
  if (!tbody) return;

  // Join customer + vehicle via relationships (works if FK constraints exist) [web:97]
  const { data, error } = await supabase
    .from("vehicle_sales")
    .select(`
      created_at,
      status,
      sale_code,
      customers:customer_id (
        full_name,
        customer_code
      ),
      vehicles:vehicle_id (
        brand,
        model,
        year,
        stock_number
      )
    `)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error) {
    console.error(error);
    tbody.innerHTML = rowMessage(4, "Failed to load recent sales.");
    return;
  }

  if (!data || !data.length) {
    tbody.innerHTML = rowMessage(4, "No sales yet. New vehicle sales will appear here.");
    return;
  }

  tbody.innerHTML = data.map(s => {
    const dateText = formatDate(s.created_at);

    const customerName = s.customers?.full_name || "—";
    const customerCode = s.customers?.customer_code ? ` (${s.customers.customer_code})` : "";
    const customerText = `${customerName}${customerCode}`;

    const v = s.vehicles || {};
    const vehicleText = `${v.brand || ""} ${v.model || ""} • ${v.year || ""}`.trim() || (v.stock_number ? `Stock: ${v.stock_number}` : "—");

    const statusText = String(s.status || "—").toUpperCase();
    const badge = saleStatusBadge(statusText);

    return `
      <tr class="hover:bg-gray-50">
        <td class="px-4 py-3 whitespace-nowrap text-gray-700 font-medium">${escapeHtml(dateText)}</td>
        <td class="px-4 py-3 text-gray-900 font-semibold truncate">${escapeHtml(customerText)}</td>
        <td class="px-4 py-3 text-gray-700 font-semibold truncate">${escapeHtml(vehicleText)}</td>
        <td class="px-4 py-3 whitespace-nowrap">${badge}</td>
      </tr>
    `;
  }).join("");
}

function saleStatusBadge(statusUpper) {
  if (statusUpper === "COMPLETED") {
    return `<span class="px-3 py-1 rounded-full bg-black text-white text-[10px] font-extrabold uppercase tracking-widest">Completed</span>`;
  }
  if (statusUpper === "ACTIVE") {
    return `<span class="px-3 py-1 rounded-full bg-gray-200 text-gray-900 text-[10px] font-extrabold uppercase tracking-widest">Active</span>`;
  }
  return `<span class="px-3 py-1 rounded-full bg-gray-100 text-gray-700 text-[10px] font-extrabold uppercase tracking-widest">${escapeHtml(statusUpper || "—")}</span>`;
}

// --------------------
// Logout
// --------------------
function logout() {
  localStorage.removeItem("user");
  window.location.href = "../index.html";
}

// --------------------
// Helpers
// --------------------
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text ?? "";
}

function pad2(n) {
  const x = Number(n || 0);
  return x < 10 ? `0${x}` : String(x);
}

function money(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "₦0";
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(num);
}

function formatDate(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    year: "numeric",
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

function rowMessage(colspan, msg) {
  return `
    <tr>
      <td colspan="${Number(colspan)}" class="px-4 py-6 text-center text-gray-400 text-xs">
        ${escapeHtml(msg)}
      </td>
    </tr>
  `;
}
