import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;
let isLoading = false;

let filters = {
  quickRange: "THIS_MONTH",
  start: null, // yyyy-mm-dd
  end: null,   // yyyy-mm-dd
  status: "ALL",     // ALL | ACTIVE | COMPLETED | CANCELLED
  planType: "ALL",   // ALL | FULL | INSTALLMENT
  standId: "ALL",    // ALL | number
  search: ""
};

document.addEventListener("DOMContentLoaded", async () => {
  // session
  const userJson = localStorage.getItem("user");
  if (!userJson) return (window.location.href = "../index.html");
  session = JSON.parse(userJson);

  const role = session.role || session.Role || "";
  const fullName = session.full_name || session.FullName || "";
  document.getElementById("user-fullname").textContent = fullName || "User";
  document.getElementById("user-role").textContent = role || "Staff";
  document.getElementById("user-initial").textContent = (fullName || "U").charAt(0).toUpperCase();

  // role-based nav (same pattern you used)
  const userRole = role;
  document.querySelectorAll(".nav-link").forEach(link => {
    const allowed = String(link.getAttribute("data-role") || "all");
    if (!allowed || allowed.toLowerCase() === "all") return;
    if (userRole === "Director") return;

    const roles = allowed.split(",").map(x => x.trim());
    if (!roles.includes(userRole)) link.remove();
  });

  // sidebar mobile
  wireMobileSidebar();

  // logout
  document.getElementById("BtnLogout")?.addEventListener("click", logout);

  // stands filter dropdown
  await loadStandFilter();

  // filters wiring
  wireFilters();

  // init range + load
  applyQuickRange("THIS_MONTH");
  await loadSales();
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

async function loadStandFilter() {
  const sel = document.getElementById("CmbStandFilter");
  if (!sel) return;

  const { data, error } = await supabase
    .from("vehicle_stands")
    .select("id, stand_name, location")
    .order("stand_name", { ascending: true });

  if (error) {
    console.error(error);
    return;
  }

  sel.innerHTML =
    `<option value="ALL">All Stands</option>` +
    (data || []).map(s =>
      `<option value="${s.id}">${escapeHtml(s.stand_name)}${s.location ? ` — ${escapeHtml(s.location)}` : ""}</option>`
    ).join("");
}

function wireFilters() {
  const quickRange = document.getElementById("CmbQuickRange");
  quickRange?.addEventListener("change", e => {
    applyQuickRange(e.target.value || "THIS_MONTH");
    loadSales();
  });

  const dpStart = document.getElementById("DpStart");
  const dpEnd = document.getElementById("DpEnd");
  dpStart?.addEventListener("change", onCustomDateChange);
  dpEnd?.addEventListener("change", onCustomDateChange);

  const statusSel = document.getElementById("CmbStatusFilter");
  statusSel?.addEventListener("change", () => {
    filters.status = statusSel.value || "ALL";
    loadSales();
  });

  const planSel = document.getElementById("CmbPlanTypeFilter");
  planSel?.addEventListener("change", () => {
    filters.planType = planSel.value || "ALL";
    loadSales();
  });

  const standSel = document.getElementById("CmbStandFilter");
  standSel?.addEventListener("change", () => {
    filters.standId = standSel.value || "ALL";
    loadSales();
  });

  const txtSearch = document.getElementById("TxtSearch");
  txtSearch?.addEventListener("input", e => {
    filters.search = String(e.target.value || "").trim();
    // debounce-lite
    clearTimeout(txtSearch._t);
    txtSearch._t = setTimeout(loadSales, 250);
  });

  const btnRefresh = document.getElementById("BtnRefresh");
  btnRefresh?.addEventListener("click", loadSales);
}

function applyQuickRange(tag) {
  filters.quickRange = tag;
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
    case "THIS_WEEK": {
      const day = today.getDay(); // 0 Sun
      const diff = (day + 6) % 7; // Mon based
      start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - diff);
      end = clone(today);
      break;
    }
    case "LAST_WEEK": {
      const day = today.getDay();
      const diff = (day + 6) % 7;
      const thisMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - diff);
      start = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 7);
      end = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 1);
      break;
    }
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
    case "ALL_TIME":
      start = null; end = null;
      break;
    case "CUSTOM":
      return; // user chooses
  }

  filters.start = start ? toIso(start) : null;
  filters.end = end ? toIso(end) : null;

  const dpStart = document.getElementById("DpStart");
  const dpEnd = document.getElementById("DpEnd");
  if (dpStart) dpStart.value = filters.start || "";
  if (dpEnd) dpEnd.value = filters.end || "";
}

function onCustomDateChange() {
  filters.quickRange = "CUSTOM";
  const dpStart = document.getElementById("DpStart");
  const dpEnd = document.getElementById("DpEnd");
  filters.start = dpStart?.value || null;
  filters.end = dpEnd?.value || null;
  loadSales();
}

function toIso(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function startDateIsoToTs(startYYYYMMDD) {
  // inclusive from local date start in ISO
  return new Date(`${startYYYYMMDD}T00:00:00.000Z`).toISOString();
}

function endDateIsoToTs(endYYYYMMDD) {
  // inclusive end of day
  return new Date(`${endYYYYMMDD}T23:59:59.999Z`).toISOString();
}

async function loadSales() {
  if (isLoading) return;
  isLoading = true;

  const tbody = document.getElementById("ContractsTableBody");
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="12" class="py-6 text-center text-gray-400 text-sm">Loading sales...</td></tr>`;
  }

  try {
    let q = supabase
      .from("vehicle_sales")
      .select(`
        id,
        sale_code,
        status,
        payment_mode,
        installment_months,
        final_price,
        amount_paid,
        created_at,
        completed_at,
        stand_id,
        customers:customer_id ( id, full_name, phone, customer_code ),
        vehicles:vehicle_id ( id, stock_number, vin, brand, model, year )
      `)
      .order("created_at", { ascending: false })
      .limit(500);

    // date filter (created_at)
    if (filters.start) q = q.gte("created_at", startDateIsoToTs(filters.start));
    if (filters.end) q = q.lte("created_at", endDateIsoToTs(filters.end)); // use ISO string for timestamptz comparisons [web:371][web:377]

    // status
    if (filters.status && filters.status !== "ALL") q = q.eq("status", filters.status);

    // plan type
    if (filters.planType && filters.planType !== "ALL") {
      q = q.eq("payment_mode", filters.planType === "FULL" ? "FULL" : "INSTALLMENT");
    }

    // stand
    if (filters.standId && filters.standId !== "ALL") q = q.eq("stand_id", Number(filters.standId));

    // search across sale_code, customer name, stock, vin
    const s = String(filters.search || "").trim();
    if (s) {
      const esc = s.replaceAll("%", "\\%").replaceAll("_", "\\_");
      // PostgREST "or" for multiple ilike filters [web:204]
      q = q.or(
        [
          `sale_code.ilike.%${esc}%`,
          `customers.full_name.ilike.%${esc}%`,
          `customers.phone.ilike.%${esc}%`,
          `vehicles.stock_number.ilike.%${esc}%`,
          `vehicles.vin.ilike.%${esc}%`,
          `vehicles.brand.ilike.%${esc}%`,
          `vehicles.model.ilike.%${esc}%`
        ].join(",")
      );
    }

    const { data, error } = await q;
    if (error) throw error;

    const rows = data || [];
    renderKpisFromRows(rows);
    renderContracts(rows);
  } catch (err) {
    console.error(err);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="12" class="py-6 text-center text-red-500 text-sm">Failed to load sales.</td></tr>`;
    }
  } finally {
    isLoading = false;
  }
}

function renderKpisFromRows(rows) {
  const totalContracts = rows.length;
  const totalValue = rows.reduce((a, r) => a + Number(r.final_price || 0), 0);
  const totalPaid = rows.reduce((a, r) => a + Number(r.amount_paid || 0), 0);
  const totalOutstanding = Math.max(0, totalValue - totalPaid);

  setText("TxtTotalContracts", String(totalContracts));
  setText("TxtTotalValue", money(totalValue));
  setText("TxtTotalPaid", money(totalPaid));
  setText("TxtTotalOutstanding", money(totalOutstanding));
}

function renderContracts(list) {
  const tbody = document.getElementById("ContractsTableBody");
  const meta = document.getElementById("TxtTableMeta");
  if (meta) meta.textContent = `Showing ${list.length} contract(s) matching the selected filters.`;

  if (!tbody) return;

  if (!list.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="12" class="py-6 text-center text-gray-400 text-sm">
          No contracts found for the selected filters
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = list.map(row => {
    const status = String(row.status || "").toUpperCase();
    const { badgeBg, badgeText, label } = statusBadge(status);

    const plan = String(row.payment_mode || "").toUpperCase();
    const planBadge = plan === "INSTALLMENT"
      ? `<span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700">Installment</span>`
      : `<span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-green-50 text-green-700">Full payment</span>`;

    const months = Number(row.installment_months || 0);
    const final = Number(row.final_price || 0);
    const paid = Number(row.amount_paid || 0);
    const outstanding = Math.max(0, final - paid);

    const customer = row.customers?.full_name || "—";
    const stock = row.vehicles?.stock_number || "—";
    const vin = row.vehicles?.vin || "";
    const vehicleText = `${row.vehicles?.brand || ""} ${row.vehicles?.model || ""} ${row.vehicles?.year || ""}`.trim() || "—";

    const created = formatDateLagos(row.created_at);

    return `
      <tr class="hover:bg-gray-50 transition-colors">
        <td class="px-4 py-3 font-semibold text-gray-800">${escapeHtml(created)}</td>
        <td class="px-4 py-3 font-semibold text-gray-900">${escapeHtml(row.sale_code || "—")}</td>
        <td class="px-4 py-3 text-gray-900">${escapeHtml(customer)}</td>
        <td class="px-4 py-3 font-semibold text-gray-900">
          ${escapeHtml(stock)}
          ${vin ? `<div class="text-[10px] text-gray-400 mt-1">VIN: ${escapeHtml(vin)}</div>` : ""}
        </td>
        <td class="px-4 py-3 text-gray-600">${escapeHtml(vehicleText)}</td>
        <td class="px-4 py-3">${planBadge}</td>
        <td class="px-4 py-3 text-center text-gray-600">${months || "—"}</td>
        <td class="px-4 py-3 font-bold text-sky-700 text-sm text-right">${money(final)}</td>
        <td class="px-4 py-3 font-semibold text-green-700 text-sm text-right">${money(paid)}</td>
        <td class="px-4 py-3 font-semibold text-red-700 text-sm text-right">${money(outstanding)}</td>
        <td class="px-4 py-3">
          <span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${badgeBg} ${badgeText}">
            ${escapeHtml(label)}
          </span>
        </td>
        <td class="px-4 py-3 text-right">
          <a href="contract.html?sale_id=${encodeURIComponent(row.id)}"
             class="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-black text-white text-[10px] font-extrabold uppercase tracking-widest hover:bg-gray-900">
            <i class="fas fa-up-right-from-square"></i>
            View
          </a>
        </td>
      </tr>
    `;
  }).join("");
}

function statusBadge(status) {
  if (status === "ACTIVE") return { badgeBg: "bg-green-50", badgeText: "text-green-700", label: "Active" };
  if (status === "COMPLETED") return { badgeBg: "bg-indigo-50", badgeText: "text-indigo-700", label: "Completed" };
  if (status === "CANCELLED") return { badgeBg: "bg-red-50", badgeText: "text-red-700", label: "Cancelled" };
  return { badgeBg: "bg-gray-100", badgeText: "text-gray-700", label: status || "—" };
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

function money(n) {
  const num = Number(n || 0);
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0
  }).format(Number.isFinite(num) ? num : 0);
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
