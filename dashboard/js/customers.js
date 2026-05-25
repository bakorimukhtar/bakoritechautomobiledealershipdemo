import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;

// ------------------------
// Main table paging/search
// ------------------------
const pageSize = 10;
let page = 1;
let total = 0;
let searchTerm = "";
let rows = [];

// ------------------------
// Contracts modal state (Pro)
// ------------------------
let CM_ALL = [];
let CM_FILTER = "ALL"; // ALL | ACTIVE | COMPLETED
let CM_QUERY = "";
let contractsModalEventsBound = false;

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

  // sidebar mobile
  document.getElementById("btn-open-sidebar")?.addEventListener("click", () => toggleSidebar(true));
  document.getElementById("sidebar-overlay")?.addEventListener("click", () => toggleSidebar(false));

  // search (main table)
  document.getElementById("txtSearch")?.addEventListener("input", debounce(async (e) => {
    searchTerm = String(e.target.value || "").trim();
    page = 1;
    await loadCustomers();
  }, 250));

  document.getElementById("btnClearSearch")?.addEventListener("click", async () => {
    document.getElementById("txtSearch").value = "";
    searchTerm = "";
    page = 1;
    await loadCustomers();
  });

  // pagination
  document.getElementById("btnPrev")?.addEventListener("click", async () => {
    if (page <= 1) return;
    page--;
    await loadCustomers();
  });

  document.getElementById("btnNext")?.addEventListener("click", async () => {
    const maxPage = Math.max(1, Math.ceil(total / pageSize));
    if (page >= maxPage) return;
    page++;
    await loadCustomers();
  });

  // modals
  document.getElementById("btnCloseContracts")?.addEventListener("click", closeContractsModal);
  document.getElementById("CM_CloseFooter")?.addEventListener("click", closeContractsModal);

  document.getElementById("ContractsModal")?.addEventListener("click", (e) => {
    if (e.target && e.target.id === "ContractsModal") closeContractsModal();
  });

  // ESC to close modal
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeContractsModal();
  });

  // Bind pro modal toolbar events once
  bindContractsModalEventsOnce();

  await loadCustomers();
});

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}
window.logout = logout;

function toggleSidebar(open) {
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebar-overlay");
  if (!sidebar || !overlay) return;

  if (open) {
    sidebar.classList.remove("-translate-x-full");
    overlay.classList.remove("hidden");
  } else {
    sidebar.classList.add("-translate-x-full");
    overlay.classList.add("hidden");
  }
}

// ------------------------
// Load customers (pagination + multi-search)
// range(from,to) for paging is supported by Supabase [web:199]
// ------------------------
async function loadCustomers() {
  showPageError("");

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let q = supabase
    .from("customers")
    .select(
      `
        id,
        customer_code,
        full_name,
        surname,
        first_name,
        phone,
        email,
        nok_name,
        nok_phone,
        created_at
      `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to); // [web:199]

  if (searchTerm) {
    const s = escapePostgrestLike(searchTerm);
    // ilike is case-insensitive pattern matching [web:206]
    // multi-column OR filters are supported [web:204]
    q = q.or(
      `customer_code.ilike.%${s}%,full_name.ilike.%${s}%,phone.ilike.%${s}%,email.ilike.%${s}%`
    );
  }

  const { data, error, count } = await q;

  if (error) {
    console.error(error);
    showPageError(error.message || "Failed to load customers.");
    rows = [];
    total = 0;
    renderCustomers();
    return;
  }

  rows = data || [];
  total = Number(count || 0);

  renderCustomers();
}

function renderCustomers() {
  document.getElementById("lblTotal").textContent = String(total || 0);

  const maxPage = Math.max(1, Math.ceil((total || 0) / pageSize));
  if (page > maxPage) page = maxPage;

  document.getElementById("lblPage").textContent = `Page ${page} / ${maxPage}`;
  document.getElementById("btnPrev").disabled = page <= 1;
  document.getElementById("btnNext").disabled = page >= maxPage;

  const tb = document.getElementById("tbCustomers");
  const empty = document.getElementById("emptyState");

  if (!rows.length) {
    tb.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");
  tb.innerHTML = rows
    .map((c) => {
      const code = c.customer_code || `#${c.id}`;
      const name =
        c.full_name || [c.surname, c.first_name].filter(Boolean).join(" ") || "Customer";
      const phone = c.phone || "—";
      const email = c.email || "—";
      const nok = c.nok_name ? `${c.nok_name}${c.nok_phone ? " • " + c.nok_phone : ""}` : "—";
      const created = formatDate(c.created_at);

      return `
      <tr class="hover:bg-gray-50">
        <td class="py-3 px-3">
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-gray-900 truncate">${escapeHtml(name)}</p>
            <p class="text-[10px] font-bold uppercase tracking-widest text-gray-500 mt-1">${escapeHtml(code)}</p>
          </div>
        </td>

        <td class="py-3 px-3">
          <p class="text-xs font-semibold text-gray-900">${escapeHtml(phone)}</p>
          <p class="text-[11px] text-gray-500 truncate">${escapeHtml(email)}</p>
        </td>

        <td class="py-3 px-3">
          <p class="text-xs font-semibold text-gray-900 truncate">${escapeHtml(nok)}</p>
        </td>

        <td class="py-3 px-3">
          <p class="text-xs text-gray-900 font-semibold">${escapeHtml(created)}</p>
        </td>

        <td class="py-3 px-3 text-right whitespace-nowrap">
          <button class="px-3 py-2 rounded-xl border border-gray-200 bg-white text-[10px] font-extrabold uppercase tracking-widest text-gray-700 hover:bg-gray-50"
            onclick="viewCustomer(${c.id})">
            <i class="fas fa-id-card mr-2"></i> View
          </button>

          <button class="px-3 py-2 rounded-xl bg-black text-white text-[10px] font-extrabold uppercase tracking-widest hover:bg-gray-900 ml-2"
            onclick="openContracts(${c.id}, '${escapeAttr(code)}', '${escapeAttr(name)}')">
            <i class="fas fa-file-signature mr-2"></i> Contracts
          </button>
        </td>
      </tr>
    `;
    })
    .join("");
}

// ------------------------
// Actions
// ------------------------
window.viewCustomer = function (customerId) {
  window.location.href = `customer-details.html?customer_id=${encodeURIComponent(customerId)}`;
};

// ------------------------
// Contracts modal (Pro)
// ------------------------
window.openContracts = async function (customerId, customerCode, customerName) {
  showContractsError("");

  // Reset modal state
  CM_ALL = [];
  CM_FILTER = "ALL";
  CM_QUERY = "";

  document.getElementById("CM_Title").textContent = `Contracts • ${customerName}`;
  document.getElementById("CM_Subtitle").textContent = `Customer: ${customerCode}`;

  document.getElementById("CM_Search").value = "";
  document.getElementById("CM_Loading").classList.remove("hidden");
  document.getElementById("CM_Grid").innerHTML = "";
  document.getElementById("CM_Empty").classList.add("hidden");

  setContractsFilterUI();
  setContractsBadges(0, 0, 0);

  openContractsModal();

  const { data, error } = await supabase
    .from("vehicle_sales")
    .select(`
      id,
      sale_code,
      vehicle_id,
      stand_id,
      original_price,
      discount_code,
      discount_amount,
      final_price,
      payment_mode,
      installment_months,
      monthly_amount,
      amount_paid,
      status,
      created_at
    `)
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });

  document.getElementById("CM_Loading").classList.add("hidden");

  if (error) {
    console.error(error);
    showContractsError(error.message || "Failed to load contracts.");
    CM_ALL = [];
    renderContractsGrid();
    return;
  }

  CM_ALL = data || [];

  const activeCount = CM_ALL.filter((x) => String(x.status).toUpperCase() === "ACTIVE").length;
  const completedCount = CM_ALL.filter((x) => String(x.status).toUpperCase() === "COMPLETED").length;

  setContractsBadges(CM_ALL.length, activeCount, completedCount);
  renderContractsGrid();
};

function bindContractsModalEventsOnce() {
  if (contractsModalEventsBound) return;
  contractsModalEventsBound = true;

  document.getElementById("CM_Search")?.addEventListener(
    "input",
    debounce((e) => {
      CM_QUERY = String(e.target.value || "").trim().toLowerCase();
      renderContractsGrid();
    }, 180)
  );

  document.getElementById("CM_FilterAll")?.addEventListener("click", () => {
    CM_FILTER = "ALL";
    setContractsFilterUI();
    renderContractsGrid();
  });

  document.getElementById("CM_FilterActive")?.addEventListener("click", () => {
    CM_FILTER = "ACTIVE";
    setContractsFilterUI();
    renderContractsGrid();
  });

  document.getElementById("CM_FilterCompleted")?.addEventListener("click", () => {
    CM_FILTER = "COMPLETED";
    setContractsFilterUI();
    renderContractsGrid();
  });
}

function renderContractsGrid() {
  const grid = document.getElementById("CM_Grid");
  const empty = document.getElementById("CM_Empty");

  let list = [...CM_ALL];

  // filter
  if (CM_FILTER !== "ALL") {
    list = list.filter((x) => String(x.status).toUpperCase() === CM_FILTER);
  }

  // search within modal
  if (CM_QUERY) {
    list = list.filter((s) => {
      const hay = [
        s.sale_code,
        s.status,
        s.payment_mode,
        s.vehicle_id,
        s.stand_id,
        s.discount_code,
        s.installment_months
      ]
        .map((v) => String(v || "").toLowerCase())
        .join(" ");
      return hay.includes(CM_QUERY);
    });
  }

  if (!list.length) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");
  grid.innerHTML = list.map(renderContractCardPro).join("");
}

function renderContractCardPro(s) {
  const code = s.sale_code || `#${s.id}`;
  const status = String(s.status || "—").toUpperCase();

  const statusPill =
    status === "ACTIVE"
      ? "bg-green-100 text-green-800 border-green-200"
      : "bg-gray-100 text-gray-900 border-gray-200";

  const planMode = String(s.payment_mode || "FULL").toUpperCase();
  const planText =
    planMode === "FULL"
      ? "Full payment"
      : `Installment • ${s.installment_months || "—"} months`;

  const contractPrice = money(s.final_price);
  const discount =
    Number(s.discount_amount || 0) > 0
      ? `${money(s.discount_amount)}${s.discount_code ? " (" + s.discount_code + ")" : ""}`
      : "—";

  const paid = money(s.amount_paid || 0);
  const outstanding = money(
    Math.max(0, Number(s.final_price || 0) - Number(s.amount_paid || 0))
  );

  return `
    <div class="bg-white border border-gray-200 rounded-2xl p-4 hover:shadow-sm transition">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-[10px] font-bold uppercase tracking-widest text-gray-500">Contract</p>
          <p class="text-sm font-extrabold text-gray-900 truncate">${escapeHtml(code)}</p>
          <p class="text-[11px] text-gray-500 mt-1 truncate">${escapeHtml(planText)}</p>
          <p class="text-[11px] text-gray-400 mt-1 truncate">Opened: ${escapeHtml(formatDate(s.created_at))}</p>
        </div>
        <span class="inline-flex items-center px-3 py-1 rounded-full border text-[10px] font-extrabold uppercase tracking-widest ${statusPill}">
          ${escapeHtml(status)}
        </span>
      </div>

      <div class="grid grid-cols-2 gap-3 mt-4">
        <div class="bg-gray-50 border border-gray-200 rounded-xl p-3">
          <p class="text-[10px] font-bold uppercase tracking-widest text-gray-500">Contract price</p>
          <p class="text-sm font-extrabold text-gray-900 mt-1">${escapeHtml(contractPrice)}</p>
        </div>
        <div class="bg-gray-50 border border-gray-200 rounded-xl p-3">
          <p class="text-[10px] font-bold uppercase tracking-widest text-gray-500">Discount</p>
          <p class="text-sm font-extrabold text-gray-900 mt-1">${escapeHtml(discount)}</p>
        </div>
        <div class="bg-gray-50 border border-gray-200 rounded-xl p-3">
          <p class="text-[10px] font-bold uppercase tracking-widest text-gray-500">Paid</p>
          <p class="text-sm font-extrabold text-gray-900 mt-1">${escapeHtml(paid)}</p>
        </div>
        <div class="bg-gray-50 border border-gray-200 rounded-xl p-3">
          <p class="text-[10px] font-bold uppercase tracking-widest text-gray-500">Outstanding</p>
          <p class="text-sm font-extrabold text-gray-900 mt-1">${escapeHtml(outstanding)}</p>
        </div>
      </div>

      <div class="flex items-center justify-between gap-2 mt-4">
        <p class="text-[11px] text-gray-500 truncate">
          Vehicle ID: ${escapeHtml(String(s.vehicle_id ?? "—"))} • Stand ID: ${escapeHtml(String(s.stand_id ?? "—"))}
        </p>
        <button class="px-4 py-2 rounded-xl bg-black text-white text-[10px] font-extrabold uppercase tracking-widest hover:bg-gray-900"
          onclick="window.location.href='contract.html?sale_id=${encodeURIComponent(s.id)}'">
          Open <i class="fas fa-arrow-right ml-2"></i>
        </button>
      </div>
    </div>
  `;
}

function setContractsBadges(totalCount, activeCount, completedCount) {
  document.getElementById("CM_CountBadge").textContent = `${Number(totalCount || 0)} total`;
  document.getElementById("CM_ActiveBadge").textContent = `${Number(activeCount || 0)} active`;
  document.getElementById("CM_CompletedBadge").textContent = `${Number(completedCount || 0)} completed`;
}

function setContractsFilterUI() {
  const all = document.getElementById("CM_FilterAll");
  const act = document.getElementById("CM_FilterActive");
  const com = document.getElementById("CM_FilterCompleted");

  const base = "px-4 h-11 text-[10px] font-extrabold uppercase tracking-widest";
  const activeCls = base + " text-gray-900 bg-gray-50";
  const idleCls = base + " text-gray-700 hover:bg-gray-50";

  all.className = CM_FILTER === "ALL" ? activeCls : idleCls;
  act.className = CM_FILTER === "ACTIVE" ? activeCls : idleCls;
  com.className = CM_FILTER === "COMPLETED" ? activeCls : idleCls;
}

// ------------------------
// Contracts modal helpers
// ------------------------
function openContractsModal() {
  const m = document.getElementById("ContractsModal");
  m.classList.remove("hidden");
  m.classList.add("flex");
}
function closeContractsModal() {
  const m = document.getElementById("ContractsModal");
  if (!m) return;
  m.classList.add("hidden");
  m.classList.remove("flex");
  showContractsError("");
}
function showContractsError(msg) {
  const el = document.getElementById("CM_Error");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

// ------------------------
// Page error
// ------------------------
function showPageError(msg) {
  const el = document.getElementById("page-error");
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

// ------------------------
// Utils
// ------------------------
function debounce(fn, ms) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function money(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatDate(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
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

// Prevent filter string breaking (simple)
function escapePostgrestLike(s) {
  return String(s || "").replaceAll("%", "").replaceAll(",", "");
}
