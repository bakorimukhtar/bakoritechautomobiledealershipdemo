import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;
let saleId = null;

// Cached contract data
let SALE = null;
let CUSTOMER = null;
let VEHICLE = null;

let busy = false;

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

  // sale_id from URL
  const params = new URLSearchParams(window.location.search);
  saleId = Number(params.get("sale_id") || 0);
  if (!saleId) return showPageError("Invalid contract link. Missing sale_id.");

  // buttons
  document.getElementById("btnRefresh")?.addEventListener("click", async () => {
    await refreshAll();
  });

  document.getElementById("btnRecordPayment")?.addEventListener("click", () => openPayModal());

  // modal controls
  document.getElementById("btnClosePayModal")?.addEventListener("click", closePayModal);
  document.getElementById("btnCancelPay")?.addEventListener("click", closePayModal);

  document.getElementById("PayModal")?.addEventListener("click", (e) => {
    if (e.target && e.target.id === "PayModal") closePayModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePayModal();
  });

  // amount input: auto commas + words
  document.getElementById("PM_Amount")?.addEventListener("input", () => {
    const n = parseNairaInput(document.getElementById("PM_Amount").value);
    document.getElementById("PM_Amount").value = n > 0 ? formatWithCommas(n) : "";
    document.getElementById("PM_AmountWords").textContent = n > 0 ? nairaToWords(n) : "—";
    validatePayAmountLive();
  });

  document.getElementById("btnSavePayment")?.addEventListener("click", savePayment);

  await refreshAll();
});

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}
window.logout = logout;

async function refreshAll() {
  if (busy) return;
  busy = true;
  try {
    await loadContract();
    await loadPayments();
  } finally {
    busy = false;
  }
}

// ------------------------
// Load contract + embedded vehicle/customer
// Resource embedding requires FK relationships. [web:87][web:227]
// ------------------------
async function loadContract() {
  showPageError("");

  const { data, error } = await supabase
    .from("vehicle_sales")
    .select(`
      id,
      sale_code,
      customer_id,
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
      created_at,
      completed_at,
      customers:customer_id (
        id,
        customer_code,
        full_name,
        phone,
        email
      ),
      vehicles:vehicle_id (
        id,
        stock_number,
        brand,
        model,
        year,
        color,
        mileage_km,
        transmission,
        fuel_type,
        status,
        price,
        image_front_url,
        image_back_url,
        image_extra_urls
      )
    `)
    .eq("id", saleId)
    .single();

  if (error) {
    console.error(error);
    showPageError(error.message || "Failed to load contract.");
    return;
  }

  SALE = data;
  CUSTOMER = data.customers || null;
  VEHICLE = data.vehicles || null;

  const contractCode = SALE.sale_code || `#${SALE.id}`;
  document.title = `Contract ${contractCode} | BakoriTech Automobiles`;

  document.getElementById("ContractSub").textContent = `Contract: ${contractCode} • Sale ID: ${SALE.id}`;
  document.getElementById("ContractTitle").textContent = `Contract ${contractCode}`;
  document.getElementById("ContractMeta").textContent = `Opened: ${formatDate(SALE.created_at)} • Stand ID: ${SALE.stand_id}`;

  // pills
  const st = String(SALE.status || "—").toUpperCase();
  document.getElementById("PillStatus").textContent = st;
  document.getElementById("PillStatus").className =
    "px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-widest border " +
    (st === "ACTIVE" ? "bg-green-100 text-green-800 border-green-200" : "bg-gray-100 text-gray-900 border-gray-200");

  const pm = String(SALE.payment_mode || "FULL").toUpperCase();
  const planText = pm === "FULL" ? "Full payment" : `Installment • ${SALE.installment_months || "—"} months`;
  document.getElementById("PillPlan").textContent = planText;

  // money summary
  const final = toNum(SALE.final_price);
  const paid = toNum(SALE.amount_paid);
  const outstanding = Math.max(0, final - paid);

  document.getElementById("FinalPrice").textContent = money(final);
  document.getElementById("AmountPaid").textContent = money(paid);
  document.getElementById("Outstanding").textContent = money(outstanding);

  const discLine =
    toNum(SALE.discount_amount) > 0
      ? `Discount: ${money(SALE.discount_amount)}${SALE.discount_code ? ` (${SALE.discount_code})` : ""} • Original: ${money(SALE.original_price)}`
      : `Original price: ${money(SALE.original_price)} • No discount applied.`;
  document.getElementById("DiscountLine").textContent = discLine;

  // customer
  document.getElementById("C_Name").textContent = CUSTOMER?.full_name || "—";
  document.getElementById("C_Code").textContent = CUSTOMER?.customer_code || (CUSTOMER?.id ? `#${CUSTOMER.id}` : "—");
  document.getElementById("C_Phone").textContent = CUSTOMER?.phone || "—";
  document.getElementById("C_Email").textContent = CUSTOMER?.email || "—";

  if (CUSTOMER?.id) {
    document.getElementById("BtnCustomerProfile").href =
      `customer-details.html?customer_id=${encodeURIComponent(CUSTOMER.id)}`;
  }

  // vehicle
  const vName = VEHICLE ? `${VEHICLE.brand || ""} ${VEHICLE.model || ""}`.trim() : "—";
  document.getElementById("V_Stock").textContent = VEHICLE?.stock_number || "—";
  document.getElementById("V_Name").textContent = vName || "—";
  document.getElementById("V_Year").textContent = VEHICLE?.year ? String(VEHICLE.year) : "—";
  document.getElementById("V_Engine").textContent =
    VEHICLE ? `${VEHICLE.transmission || "—"} / ${VEHICLE.fuel_type || "—"}` : "—";
  document.getElementById("V_Status").textContent = VEHICLE?.status || "—";

  renderVehicleImages(VEHICLE);

  // enable/disable Record Payment
  const btn = document.getElementById("btnRecordPayment");
  const disabled = outstanding <= 0 || st === "COMPLETED";
  if (btn) {
    btn.disabled = disabled;
    btn.classList.toggle("opacity-50", disabled);
    btn.classList.toggle("cursor-not-allowed", disabled);
  }
}

// ------------------------
// Payments list (Supabase Postgres)
// Table: contract_payments(contract_id, invoice_number, ...)
// ------------------------
async function loadPayments() {
  showPayError("");

  const tb = document.getElementById("tbPayments");
  const empty = document.getElementById("paymentsEmpty");
  tb.innerHTML = "";
  empty.classList.add("hidden");

  const { data, error } = await supabase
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
      notes,
      proof_file_path,
      receipt_file_path,
      is_deleted,
      created_at
    `)
    .eq("contract_id", saleId)
    .eq("is_deleted", false)
    .order("payment_date", { ascending: false });

  if (error) {
    console.error(error);
    showPayError(error.message || "Failed to load payments.");
    empty.classList.remove("hidden");
    return;
  }

  const rows = data || [];
  if (!rows.length) {
    empty.classList.remove("hidden");
    return;
  }

  tb.innerHTML = rows.map((p) => {
    const dt = p.payment_date ? formatDate(p.payment_date) : formatDate(p.created_at);
    const amt = money(p.amount);
    const method = p.method || "—";
    const invoice = p.invoice_number || "—";
    const ref = p.reference || "—";
    const notes = p.notes || "—";

    const receiptBtn = p.receipt_file_path
      ? `<a class="px-3 py-2 rounded-xl border border-gray-200 bg-white text-[10px] font-extrabold uppercase tracking-widest text-gray-700 hover:bg-gray-50"
            href="${escapeAttr(p.receipt_file_path)}" target="_blank" rel="noopener">
            <i class="fas fa-receipt mr-2"></i> Receipt
          </a>`
      : `<span class="px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-[10px] font-extrabold uppercase tracking-widest text-gray-400">Receipt</span>`;

    const proofBtn = p.proof_file_path
      ? `<a class="px-3 py-2 rounded-xl bg-black text-white text-[10px] font-extrabold uppercase tracking-widest hover:bg-gray-900 ml-2"
            href="${escapeAttr(p.proof_file_path)}" target="_blank" rel="noopener">
            <i class="fas fa-image mr-2"></i> Proof
          </a>`
      : `<span class="px-3 py-2 rounded-xl bg-gray-200 text-gray-500 text-[10px] font-extrabold uppercase tracking-widest ml-2">Proof</span>`;

    return `
      <tr class="hover:bg-gray-50">
        <td class="py-3 px-3 text-xs font-semibold text-gray-900">${escapeHtml(dt)}</td>
        <td class="py-3 px-3 text-xs font-extrabold text-gray-900">${escapeHtml(amt)}</td>
        <td class="py-3 px-3 text-xs text-gray-900">${escapeHtml(method)}</td>
        <td class="py-3 px-3 text-xs font-extrabold text-gray-900">${escapeHtml(invoice)}</td>
        <td class="py-3 px-3 text-xs text-gray-900">${escapeHtml(ref)}</td>
        <td class="py-3 px-3 text-xs text-gray-600">${escapeHtml(notes)}</td>
        <td class="py-3 px-3 text-right whitespace-nowrap">
          ${receiptBtn}
          ${proofBtn}
        </td>
      </tr>
    `;
  }).join("");
}

// ------------------------
// Record payment modal
// ------------------------
function openPayModal() {
  if (!SALE) return;

  clearPayModalError();

  const final = toNum(SALE.final_price);
  const paid = toNum(SALE.amount_paid);
  const outstanding = Math.max(0, final - paid);

  const st = String(SALE.status || "").toUpperCase();
  if (st === "COMPLETED" || outstanding <= 0) {
    showPayModalError("This contract has no outstanding balance. It is completed.");
  }

  const contractCode = SALE.sale_code || `#${SALE.id}`;
  const custName = CUSTOMER?.full_name || "Customer";
  const vehName = VEHICLE ? `${VEHICLE.brand || ""} ${VEHICLE.model || ""} ${VEHICLE.year || ""}`.trim() : "Vehicle";

  document.getElementById("PM_Title").textContent = `Record Payment • ${contractCode}`;
  document.getElementById("PM_Sub").textContent = `Outstanding must not be exceeded`;

  document.getElementById("PM_Final").textContent = money(final);
  document.getElementById("PM_Paid").textContent = money(paid);
  document.getElementById("PM_Out").textContent = money(outstanding);

  document.getElementById("PM_ContractCode").textContent = contractCode;
  document.getElementById("PM_Customer").textContent = custName;
  document.getElementById("PM_Vehicle").textContent = vehName;

  const disc =
    toNum(SALE.discount_amount) > 0
      ? `${money(SALE.discount_amount)}${SALE.discount_code ? " (" + SALE.discount_code + ")" : ""}`
      : "—";
  document.getElementById("PM_Discount").textContent = disc;

  // defaults
  document.getElementById("PM_Amount").value = "";
  document.getElementById("PM_AmountWords").textContent = "—";
  document.getElementById("PM_Method").value = "";
  document.getElementById("PM_Ref").value = "";
  document.getElementById("PM_Notes").value = "";
  document.getElementById("PM_Date").value = new Date().toISOString().slice(0, 10);

  // disable save if completed
  const btnSave = document.getElementById("btnSavePayment");
  const disableSave = st === "COMPLETED" || outstanding <= 0;
  if (btnSave) {
    btnSave.disabled = disableSave;
    btnSave.classList.toggle("opacity-50", disableSave);
    btnSave.classList.toggle("cursor-not-allowed", disableSave);
  }

  openPayModalUI();
}

function openPayModalUI() {
  const m = document.getElementById("PayModal");
  m.classList.remove("hidden");
  m.classList.add("flex");
}

function closePayModal() {
  const m = document.getElementById("PayModal");
  if (!m) return;
  m.classList.add("hidden");
  m.classList.remove("flex");
  clearPayModalError();
}

function validatePayAmountLive() {
  if (!SALE) return;
  const final = toNum(SALE.final_price);
  const paid = toNum(SALE.amount_paid);
  const outstanding = Math.max(0, final - paid);

  const n = parseNairaInput(document.getElementById("PM_Amount").value);
  if (!n) return clearPayModalError();

  if (n > outstanding) {
    return showPayModalError(`Overpayment not allowed. Max you can record now is ${money(outstanding)}.`);
  }
  clearPayModalError();
}

async function savePayment() {
  if (!SALE || busy) return;

  clearPayModalError();

  const final = toNum(SALE.final_price);
  const paid = toNum(SALE.amount_paid);
  const outstanding = Math.max(0, final - paid);

  const amount = parseNairaInput(document.getElementById("PM_Amount").value);
  const paymentDate = String(document.getElementById("PM_Date").value || "").trim();
  const method = String(document.getElementById("PM_Method").value || "").trim();
  const reference = String(document.getElementById("PM_Ref").value || "").trim();
  const notes = String(document.getElementById("PM_Notes").value || "").trim();

  if (!paymentDate) return showPayModalError("Payment date is required.");
  if (!amount || amount <= 0) return showPayModalError("Enter a valid payment amount.");
  if (amount > outstanding) return showPayModalError(`Overpayment not allowed. Max is ${money(outstanding)}.`);

  busy = true;
  try {
    // Insert and return generated invoice number [web:129][web:131]
    const { data, error } = await supabase
      .from("contract_payments")
      .insert([{
        contract_id: SALE.id,
        payment_date: paymentDate,
        amount,
        method: method || null,
        reference: reference || null,
        notes: notes || null,
        proof_file_path: null,
        receipt_file_path: null,
        is_deleted: false
      }])
      .select("id, invoice_number")
      .single();

    if (error) {
      console.error(error);
      // Trigger exceptions may come as PostgREST error messages; show them [web:269]
      return showPayModalError(error.message || "Failed to record payment.");
    }

    closePayModal();

    // Optional: show tiny success message in page error bar
    showPayError(`Payment recorded successfully. Invoice: ${data?.invoice_number || "—"}`);

    // DB trigger updates vehicle_sales.amount_paid/status, so reload.
    await refreshAll();
  } finally {
    busy = false;
  }
}

function showPayModalError(msg) {
  const el = document.getElementById("PM_Error");
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

function clearPayModalError() {
  showPayModalError("");
}

// ------------------------
// UI helpers
// ------------------------
function showPageError(msg) {
  const el = document.getElementById("page-error");
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

function showPayError(msg) {
  const el = document.getElementById("pay-error");
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

function renderVehicleImages(v) {
  const wrap = document.getElementById("V_Images");
  if (!wrap) return;

  if (!v) {
    wrap.innerHTML = `<div class="col-span-2 text-xs text-gray-500">No vehicle data.</div>`;
    return;
  }

  const urls = [];
  if (v.image_front_url) urls.push(v.image_front_url);
  if (v.image_back_url) urls.push(v.image_back_url);
  if (Array.isArray(v.image_extra_urls)) v.image_extra_urls.forEach(u => u && urls.push(u));

  if (!urls.length) {
    wrap.innerHTML = `
      <div class="col-span-2 border border-gray-200 bg-white rounded-2xl p-6 text-center">
        <div class="w-16 h-16 rounded-full bg-gray-50 border border-gray-100 flex items-center justify-center mx-auto mb-3">
          <i class="fas fa-image text-2xl text-gray-300"></i>
        </div>
        <p class="text-sm font-extrabold text-gray-700">No images uploaded</p>
        <p class="text-xs text-gray-400 mt-1">Vehicle images will appear here.</p>
      </div>
    `;
    return;
  }

  wrap.innerHTML = urls.slice(0, 4).map((u) => `
    <a href="${escapeAttr(u)}" target="_blank" rel="noopener"
       class="block border border-gray-200 bg-white rounded-2xl overflow-hidden hover:shadow-sm transition">
      <div class="aspect-[4/3] bg-gray-100">
        <img src="${escapeAttr(u)}" alt="Vehicle image" class="w-full h-full object-cover" />
      </div>
    </a>
  `).join("");
}

// ------------------------
// Utils
// ------------------------
function toNum(x) {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

function money(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(num);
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

// ---- Amount formatting helpers
function parseNairaInput(v) {
  const raw = String(v || "").replaceAll(",", "").replace(/[^\d]/g, "");
  const n = Number(raw || 0);
  return Number.isFinite(n) ? n : 0;
}

function formatWithCommas(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num) || num <= 0) return "";
  return new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(num);
}

// ---- Amount in words (simple integer NGN)
function nairaToWords(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return "—";
  return `${numberToWords(num)} naira only`.replace(/\s+/g, " ").trim();
}

function numberToWords(n) {
  const ones = ["zero","one","two","three","four","five","six","seven","eight","nine"];
  const teens = ["ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
  const tens = ["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];

  function chunkToWords(x) {
    let out = [];
    const h = Math.floor(x / 100);
    const r = x % 100;
    if (h) out.push(ones[h] + " hundred");
    if (r >= 10 && r < 20) out.push(teens[r - 10]);
    else {
      const t = Math.floor(r / 10);
      const o = r % 10;
      if (t) out.push(tens[t]);
      if (o) out.push(ones[o]);
    }
    return out.join(" ");
  }

  if (n === 0) return "zero";
  if (n > 999999999) return "amount too large";

  const parts = [];
  const million = Math.floor(n / 1000000);
  const thousand = Math.floor((n % 1000000) / 1000);
  const rest = n % 1000;

  if (million) parts.push(chunkToWords(million) + " million");
  if (thousand) parts.push(chunkToWords(thousand) + " thousand");
  if (rest) parts.push(chunkToWords(rest));

  return parts.join(" ");
}
