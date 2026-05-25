import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;
let standId = null;

let stand = null;
let vehicles = [];                 // raw vehicles
let vehicleSalesIndex = new Map(); // vehicle_id -> latest sale (ACTIVE or COMPLETED)

let sortMode = "stock_asc"; // stock_asc | stock_desc
let isRefreshing = false;

document.addEventListener("DOMContentLoaded", async () => {
  const userJson = localStorage.getItem("user");
  if (!userJson) return (window.location.href = "../index.html");
  session = JSON.parse(userJson);

  const role = session.role || session.Role || "";
  const fullName = session.full_name || session.fullname || session.FullName || "";

  document.getElementById("user-fullname").textContent = fullName || "User";
  document.getElementById("user-role").textContent = role || "Staff";
  document.getElementById("user-initial").textContent = (fullName || "U").charAt(0).toUpperCase();

  const params = new URLSearchParams(window.location.search);
  standId = Number(params.get("stand_id") || 0);
  if (!standId) {
    setEmptyState("Invalid stand. Go back and select a stand.");
    return;
  }

  // Keep Add Vehicle inside this stand
  const btnAdd = document.getElementById("BtnAddVehicle");
  if (btnAdd) btnAdd.href = `add_vehicle.html?stand_id=${encodeURIComponent(standId)}`;

  document.getElementById("TxtSearchVehicles")?.addEventListener("input", renderVehiclesUI);
  document.getElementById("FilterStatus")?.addEventListener("change", renderVehiclesUI);
  document.getElementById("FilterCondition")?.addEventListener("change", renderVehiclesUI);
  document.getElementById("BtnClearFilters")?.addEventListener("click", clearFilters);
  document.getElementById("BtnSort")?.addEventListener("click", toggleSort);

  document.getElementById("BtnCloseVehicleDetails")?.addEventListener("click", closeVehicleDetails);
  document.getElementById("VehicleDetailsModal")?.addEventListener("click", (e) => {
    if (e.target && e.target.id === "VehicleDetailsModal") closeVehicleDetails();
  });

  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible") await refreshAll();
  });

  await loadStand();
  await refreshAll();
});

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}
window.logout = logout;

// ----------------------
// Data loaders
// ----------------------
async function loadStand() {
  const { data, error } = await supabase
    .from("vehicle_stands")
    .select("*")
    .eq("id", standId)
    .single();

  if (error) {
    console.error(error);
    document.getElementById("StandTitle").textContent = "Stand";
    document.getElementById("StandMeta").textContent = "Failed to load stand.";
    return;
  }

  stand = data;
  document.getElementById("StandTitle").textContent = stand?.stand_name || "Stand";
  document.getElementById("StandMeta").textContent = `${stand?.location || ""} • Manager: ${stand?.manager_name || ""}`;
}

async function loadVehicles() {
  // IMPORTANT: select only columns that exist in your DB schema
  const { data, error } = await supabase
    .from("vehicles")
    .select(`
      id,
      stand_id,
      stock_number,
      vin,
      status,
      category,
      brand,
      model,
      year,
      color,
      mileage_km,
      transmission,
      fuel_type,
      drive_type,
      is_electric,
      is_hybrid,
      is_four_wheel_drive,
      image_front_url,
      image_back_url,
      image_extra_urls,
      notes,
      created_at,
      updated_at,
      price,
      vehicle_condition
    `)
    .eq("stand_id", standId)
    .order("id", { ascending: true });

  if (error) {
    console.error(error);
    setEmptyState("Failed to load vehicles.");
    vehicles = [];
    return;
  }

  vehicles = data || [];
}

// Build an index of each vehicle’s latest sale (ACTIVE or COMPLETED)
async function loadVehicleSalesIndex() {
  vehicleSalesIndex = new Map();

  const { data, error } = await supabase
    .from("vehicle_sales")
    .select(`
      id,
      vehicle_id,
      stand_id,
      sale_code,
      status,
      final_price,
      amount_paid,
      payment_mode,
      installment_months,
      monthly_amount,
      created_at,
      completed_at,
      customers:customer_id (
        id,
        customer_code,
        full_name,
        phone
      )
    `)
    .eq("stand_id", standId)
    .in("status", ["ACTIVE", "COMPLETED"])
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  for (const s of (data || [])) {
    const vid = Number(s.vehicle_id);
    if (!vehicleSalesIndex.has(vid)) vehicleSalesIndex.set(vid, s); // newest wins
  }
}

async function refreshAll() {
  if (isRefreshing) return;
  isRefreshing = true;
  try {
    await loadVehicles();
    await loadVehicleSalesIndex();
    updateSummary();
    renderVehiclesUI();
  } finally {
    isRefreshing = false;
  }
}

// ----------------------
// Filters
// ----------------------
function clearFilters() {
  const search = document.getElementById("TxtSearchVehicles");
  const status = document.getElementById("FilterStatus");
  const cond = document.getElementById("FilterCondition");

  if (search) search.value = "";
  if (status) status.value = "";
  if (cond) cond.value = "";

  renderVehiclesUI();
}

// ----------------------
// Status mapping
// ----------------------
function getDisplayStatus(vehicleRow) {
  const sale = vehicleSalesIndex.get(Number(vehicleRow.id));
  const saleStatus = String(sale?.status || "").toUpperCase();

  if (saleStatus === "COMPLETED") return "Sold";
  if (saleStatus === "ACTIVE") return "Reserved";
  return String(vehicleRow.status || "Available");
}

// ----------------------
// Summary + list
// ----------------------
function updateSummary() {
  const statuses = vehicles.map(v => getDisplayStatus(v));
  const available = statuses.filter(s => s === "Available").length;
  const reserved = statuses.filter(s => s === "Reserved").length;
  const sold = statuses.filter(s => s === "Sold").length;

  document.getElementById("CountAvailable").textContent = String(available);
  document.getElementById("CountReserved").textContent = String(reserved);
  document.getElementById("CountSold").textContent = String(sold);
}

function toggleSort() {
  sortMode = sortMode === "stock_asc" ? "stock_desc" : "stock_asc";
  renderVehiclesUI();
}

function renderVehiclesUI() {
  const grid = document.getElementById("VehiclesGrid");
  const empty = document.getElementById("VehiclesEmpty");
  if (!grid || !empty) return;

  const term = String(document.getElementById("TxtSearchVehicles")?.value || "").trim().toLowerCase();
  const statusFilter = String(document.getElementById("FilterStatus")?.value || "");
  const conditionFilter = String(document.getElementById("FilterCondition")?.value || "");

  let list = vehicles.map(v => {
    const sale = vehicleSalesIndex.get(Number(v.id)) || null;
    const displayStatus = getDisplayStatus(v);
    const condCode = String(v.vehicle_condition || "");
    return { v, sale, displayStatus, condCode };
  });

  if (term) {
    list = list.filter(({ v, sale, displayStatus }) => {
      const buyer = sale?.customers?.full_name || "";
      const saleCode = sale?.sale_code || "";
      const hay = [
        v.stock_number, v.vin, v.brand, v.model, v.category, displayStatus, v.year, v.color,
        saleCode, buyer, formatVehicleCondition(v.vehicle_condition)
      ].map(x => String(x || "").toLowerCase()).join(" ");
      return hay.includes(term);
    });
  }

  if (statusFilter) list = list.filter(x => String(x.displayStatus) === statusFilter);
  if (conditionFilter) list = list.filter(x => String(x.condCode) === conditionFilter);

  list.sort((a, b) => {
    const A = String(a.v.stock_number || "");
    const B = String(b.v.stock_number || "");
    return sortMode === "stock_asc" ? A.localeCompare(B) : B.localeCompare(A);
  });

  if (!list.length) {
    setEmptyState("No vehicles found for this stand.");
    grid.classList.add("hidden");
    return;
  }

  empty.classList.add("hidden");
  grid.classList.remove("hidden");

  grid.innerHTML = list.map(({ v, sale, displayStatus }) => {
    const pill = statusPill(displayStatus);
    const conditionP = conditionPill(v.vehicle_condition);

    const subtitle = `${v.brand || ""} ${v.model || ""} • ${v.year || ""}`.trim();

    const saleStatus = String(sale?.status || "").toUpperCase();
    const contractLine =
      saleStatus
        ? `${saleStatus === "COMPLETED" ? "Completed" : "Active"} • ${sale?.sale_code || "—"}`
        : "No contract";

    return `
      <button type="button"
        class="text-left border border-gray-100 rounded-3xl p-4 bg-white hover:bg-gray-50 transition shadow-sm"
        onclick="openVehicleDetails(${v.id})">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Stock</p>
            <p class="text-lg font-extrabold text-gray-900 tracking-tight truncate">${escapeHtml(v.stock_number || "")}</p>
            <p class="text-xs text-gray-600 mt-1 truncate">${escapeHtml(subtitle)}</p>
            <p class="text-[10px] text-gray-400 mt-2 font-semibold uppercase tracking-widest truncate">${escapeHtml(contractLine)}</p>
          </div>
          <div class="w-11 h-11 rounded-2xl bg-gray-100 flex items-center justify-center text-gray-900 shrink-0">
            <i class="fas fa-car-side"></i>
          </div>
        </div>

        <div class="mt-4 flex items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            ${pill}
            ${conditionP}
          </div>
          <span class="text-[10px] text-gray-400 font-semibold uppercase tracking-widest">View</span>
        </div>
      </button>
    `;
  }).join("");
}

function setEmptyState(message) {
  const empty = document.getElementById("VehiclesEmpty");
  const grid = document.getElementById("VehiclesGrid");
  if (grid) grid.classList.add("hidden");
  if (!empty) return;

  empty.classList.remove("hidden");
  empty.innerHTML = `
    <div class="w-20 h-20 rounded-full bg-gray-50 border border-gray-100 flex items-center justify-center mx-auto mb-4">
      <i class="fas fa-car text-3xl text-gray-300"></i>
    </div>
    <p class="font-bold text-gray-700">${escapeHtml(message)}</p>
    <p class="text-xs text-gray-400 mt-2 max-w-md mx-auto">
      You can add a vehicle and it will appear here.
    </p>
  `;
}

function statusPill(displayStatus) {
  const s = String(displayStatus || "Available");
  if (s === "Available") {
    return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-gray-900 text-white text-[10px] font-bold uppercase tracking-widest">Available</span>`;
  }
  if (s === "Reserved") {
    return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-gray-200 text-gray-900 text-[10px] font-bold uppercase tracking-widest">Reserved</span>`;
  }
  return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-black text-white text-[10px] font-bold uppercase tracking-widest">Sold</span>`;
}

function conditionPill(code) {
  const c = String(code || "");
  if (!c) return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold uppercase tracking-widest">—</span>`;
  if (c === "BRAND_NEW") return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-widest">Brand New</span>`;
  if (c === "NIGERIAN_USED") return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase tracking-widest">Nigerian Used</span>`;
  if (c === "FOREIGN_USED") return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold uppercase tracking-widest">Foreign Used</span>`;
  return `<span class="inline-flex items-center px-3 py-1 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold uppercase tracking-widest">${escapeHtml(c)}</span>`;
}

function formatVehicleCondition(code) {
  const c = String(code || "");
  if (!c) return "—";
  if (c === "BRAND_NEW") return "Brand New";
  if (c === "NIGERIAN_USED") return "Nigerian Used";
  if (c === "FOREIGN_USED") return "Foreign Used (Tokunbo)";
  return c;
}

// ----------------------
// Vehicle Details modal
// ----------------------
window.openVehicleDetails = async function (vehicleId) {
  const v = vehicles.find(x => Number(x.id) === Number(vehicleId));
  if (!v) return;

  const displayStatus = getDisplayStatus(v);

  // Header
  document.getElementById("VD_Title").textContent = v.stock_number || "Vehicle";
  document.getElementById("VD_Subtitle").textContent = `${v.brand || ""} ${v.model || ""} • ${v.year || ""}`.trim();

  // Status pill style + text
  const sp = document.getElementById("VD_StatusPill");
  if (sp) {
    sp.textContent = displayStatus;
    sp.className =
      "text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full " +
      (displayStatus === "Available"
        ? "bg-gray-900 text-white"
        : displayStatus === "Reserved"
          ? "bg-gray-200 text-gray-900"
          : "bg-black text-white");
  }

  // Condition pill
  const cp = document.getElementById("VD_ConditionPill");
  if (cp) {
    cp.textContent = formatVehicleCondition(v.vehicle_condition);
    cp.className =
      "text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full " +
      (v.vehicle_condition === "BRAND_NEW"
        ? "bg-emerald-100 text-emerald-800"
        : v.vehicle_condition === "NIGERIAN_USED"
          ? "bg-amber-100 text-amber-800"
          : v.vehicle_condition === "FOREIGN_USED"
            ? "bg-sky-100 text-sky-800"
            : "bg-gray-100 text-gray-800");
  }

  // Images
  renderVehicleImages(v);

  // Vehicle details
  setField("VD_StockNumber", v.stock_number || "—");
  setField("VD_VIN", v.vin || "—");
  setField("VD_Condition", formatVehicleCondition(v.vehicle_condition));
  setField("VD_Category", v.category || "—");
  setField("VD_Color", v.color || "—");
  setField("VD_Mileage", (Number.isFinite(Number(v.mileage_km)) ? `${Number(v.mileage_km).toLocaleString("en-NG")}` : "—"));
  setField("VD_DriveType", v.drive_type || "—");
  setField("VD_Transmission", v.transmission || "—");
  setField("VD_FuelType", v.fuel_type || "—");
  setField("VD_ElectricHybrid", `${boolText(v.is_electric, "Electric")} / ${boolText(v.is_hybrid, "Hybrid")}`);
  setField("VD_FourWD", v.is_four_wheel_drive ? "Yes" : "No");
  setField("VD_Notes", v.notes || "—");
  setField("VD_CarValue", money(v.price));

  const recordDates = `${formatDate(v.created_at)} • Updated: ${formatDate(v.updated_at)}`;
  setField("VD_RecordDates", recordDates);

  // Contract fields reset
  setField("VD_ContractValue", "—");
  setField("VD_Discount", "—");
  setField("VD_TotalPaid", "—");
  setField("VD_Outstanding", "—");
  setField("VD_Buyer", "—");
  setField("VD_PlanType", "—");
  setField("VD_PlanDuration", "—");
  setField("VD_OpenDate", "—");
  setField("VD_CompletedDate", "—");
  setField("VD_MonthlyAmount", "—");
  setField("VD_PaymentStatus", "—");
  setText("VD_Error", "", true);

  ensureViewContractButton();
  wireEditVehicleButton(v, displayStatus);

  // Badge default
  const badge = document.getElementById("VD_ContractBadge");
  if (badge) {
    badge.textContent = "Loading contract...";
    badge.className = "text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full bg-gray-100 text-gray-800";
  }

  openVehicleDetailsModal();

  // Latest contract for this vehicle (ACTIVE or COMPLETED)
  const { data: sale, error } = await supabase
    .from("vehicle_sales")
    .select(`
      id,
      sale_code,
      discount_code,
      discount_amount,
      final_price,
      amount_paid,
      payment_mode,
      installment_months,
      monthly_amount,
      status,
      created_at,
      completed_at,
      customers:customer_id (
        id,
        customer_code,
        full_name,
        phone
      )
    `)
    .eq("vehicle_id", v.id)
    .eq("stand_id", standId)
    .in("status", ["ACTIVE", "COMPLETED"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle(); // returns null if no row [web:271]

  if (error) {
    console.error(error);
    if (badge) {
      badge.textContent = "Contract load failed";
      badge.className = "text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full bg-red-100 text-red-700";
    }
    setText("VD_Error", error.message, false);
    hideViewContractButton();
    return;
  }

  if (!sale) {
    if (badge) {
      badge.textContent = "No contract";
      badge.className = "text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full bg-gray-100 text-gray-800";
    }
    hideViewContractButton();
    return;
  }

  vehicleSalesIndex.set(Number(v.id), sale);

  const saleStatus = String(sale.status || "").toUpperCase();
  const isCompleted = saleStatus === "COMPLETED";

  if (badge) {
    badge.textContent = sale.sale_code
      ? `Contract: ${sale.sale_code}`
      : (isCompleted ? "Completed contract" : "Active contract");

    badge.className =
      "text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full " +
      (isCompleted ? "bg-gray-900 text-white" : "bg-green-100 text-green-800");
  }

  // Buyer
  const buyer = sale.customers;
  const buyerText = buyer
    ? `${buyer.full_name || "Customer"} (${buyer.customer_code || buyer.id})${buyer.phone ? ` • ${buyer.phone}` : ""}`
    : "—";
  setField("VD_Buyer", buyerText);

  // Amounts
  const final = Number(sale.final_price || 0);
  const paid = Number(sale.amount_paid || 0);
  const outstanding = Math.max(0, final - paid);

  setField("VD_ContractValue", money(final));
  setField("VD_TotalPaid", money(paid));
  setField("VD_Outstanding", money(outstanding));
  setField("VD_Discount", money(sale.discount_amount ?? 0) + (sale.discount_code ? ` (${sale.discount_code})` : ""));

  // Plan
  const mode = String(sale.payment_mode || "FULL").toUpperCase();
  setField("VD_PlanType", mode === "FULL" ? "Full payment" : "Installment");
  const months = sale.installment_months ? Number(sale.installment_months) : null;
  setField("VD_PlanDuration", mode === "FULL" ? "—" : (months ? `${months} months` : "—"));
  setField("VD_MonthlyAmount", money(sale.monthly_amount));

  // Dates
  setField("VD_OpenDate", formatDate(sale.created_at));
  setField("VD_CompletedDate", sale.completed_at ? formatDateUTC(sale.completed_at) : "—");
  setField("VD_PaymentStatus", isCompleted ? "Completed" : (mode === "FULL" ? "Full payment" : "Installment plan"));

  showViewContractButton(sale.id);

  // refresh displayed status (COMPLETED => Sold)
  if (sp) sp.textContent = getDisplayStatus(v);
  updateSummary();
  renderVehiclesUI();
};

function wireEditVehicleButton(vehicle, displayStatus) {
  const btn = document.getElementById("VD_EditVehicleBtn");
  const hint = document.getElementById("VD_EditHint");
  if (!btn) return;

  const canEdit = String(displayStatus) === "Available";

  btn.disabled = !canEdit;
  btn.classList.toggle("opacity-50", !canEdit);
  btn.classList.toggle("cursor-not-allowed", !canEdit);

  if (hint) {
    hint.textContent = canEdit
      ? "You can edit this vehicle because it is Available."
      : "Editing is locked because this vehicle is Reserved/Sold.";
  }

  btn.onclick = () => {
    if (!canEdit) return;
    window.location.href =
      `add_vehicle.html?mode=edit&vehicle_id=${encodeURIComponent(vehicle.id)}&stand_id=${encodeURIComponent(standId)}`;
  };
}

// View Contract button (created dynamically if missing)
function ensureViewContractButton() {
  const existing = document.getElementById("VD_ViewContractBtn");
  if (existing) return;

  const host = document.getElementById("VD_Actions");
  if (!host) return;

  const btn = document.createElement("button");
  btn.id = "VD_ViewContractBtn";
  btn.type = "button";
  btn.className =
    "hidden w-full mt-3 py-2.5 rounded-xl bg-black text-white text-[10px] font-extrabold uppercase tracking-widest hover:bg-gray-900";
  btn.innerHTML = `<i class="fas fa-up-right-from-square mr-2"></i> View Contract`;
  host.appendChild(btn);
}

function showViewContractButton(saleId) {
  const btn = document.getElementById("VD_ViewContractBtn");
  if (!btn) return;
  btn.classList.remove("hidden");
  btn.onclick = () => window.location.href = `contract.html?sale_id=${encodeURIComponent(saleId)}`;
}

function hideViewContractButton() {
  const btn = document.getElementById("VD_ViewContractBtn");
  if (!btn) return;
  btn.classList.add("hidden");
  btn.onclick = null;
}

function renderVehicleImages(v) {
  const wrap = document.getElementById("VD_Images");
  if (!wrap) return;

  const urls = [];
  if (v.image_front_url) urls.push(v.image_front_url);
  if (v.image_back_url) urls.push(v.image_back_url);
  if (Array.isArray(v.image_extra_urls)) v.image_extra_urls.forEach(u => u && urls.push(u));

  if (!urls.length) {
    wrap.innerHTML = `
      <div class="border border-gray-200 bg-white rounded-2xl p-6 text-center col-span-full">
        <div class="w-16 h-16 rounded-full bg-gray-50 border border-gray-100 flex items-center justify-center mx-auto mb-3">
          <i class="fas fa-image text-2xl text-gray-300"></i>
        </div>
        <p class="text-sm font-bold text-gray-700">No images uploaded</p>
        <p class="text-xs text-gray-400 mt-1">Upload images from Add Vehicle or edit later.</p>
      </div>
    `;
    return;
  }

  wrap.innerHTML = urls.slice(0, 6).map((u) => `
    <a href="${escapeAttr(u)}" target="_blank" rel="noopener"
       class="block border border-gray-200 bg-white rounded-2xl overflow-hidden hover:shadow-sm transition">
      <div class="aspect-[4/3] bg-gray-100">
        <img src="${escapeAttr(u)}" alt="Vehicle image" class="w-full h-full object-cover" />
      </div>
    </a>
  `).join("");
}

function openVehicleDetailsModal() {
  document.getElementById("VehicleDetailsModal").classList.remove("hidden");
  document.getElementById("VehicleDetailsModal").classList.add("flex");
}

function closeVehicleDetails() {
  const m = document.getElementById("VehicleDetailsModal");
  m.classList.add("hidden");
  m.classList.remove("flex");
}

// ----------------------
// helpers
// ----------------------
function boolText(v, label) {
  return v ? label : "No";
}

function setField(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val ?? "—";
}

function setText(id, text, hidden) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text || "";
  if (hidden) el.classList.add("hidden");
  else el.classList.remove("hidden");
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function money(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(num);
}

function formatDateUTC(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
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
