import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;

let stands = [];
let standVehicles = [];
let selectedVehicle = null;

let appliedDiscount = null;
let discountAmount = 0;

document.addEventListener("DOMContentLoaded", async () => {
  const userJson = localStorage.getItem("user");
  if (!userJson) return (window.location.href = "../index.html");
  session = JSON.parse(userJson);

  const role = session.role || session.Role || "";
  const fullName = session.full_name || session.FullName || "";

  document.getElementById("user-fullname").textContent = fullName || "";
  document.getElementById("user-role").textContent = role || "";
  document.getElementById("user-initial").textContent = (fullName || "U").charAt(0).toUpperCase();

  ["surname", "firstName", "otherName"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", syncFullName);
  });

  document.getElementById("standSelect").addEventListener("change", onStandChange);
  document.getElementById("vehicleSelect").addEventListener("change", onVehicleChange);

  document.getElementById("btn-apply-discount").addEventListener("click", applyDiscount);

  document.getElementById("paymentMode").addEventListener("change", onPlanChange);
  document.getElementById("installmentMonths").addEventListener("change", recalc);

  document.getElementById("add-customer-form").addEventListener("submit", saveAll);

  await loadStands();
  syncFullName();
  onPlanChange();
  recalc();
});

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}
window.logout = logout;

// --------------------
// UI helpers
// --------------------
function showError(msg) {
  const el = document.getElementById("form-error");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function money(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return "₦0";
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(num);
}

function toNairaWords(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num) || num <= 0) return "Zero naira";

  const ones = ["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const tens = ["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];

  const chunk = (x) => {
    let out = [];
    const h = Math.floor(x / 100);
    const r = x % 100;
    if (h) out.push(ones[h] + " Hundred");
    if (r) {
      if (r < 20) out.push(ones[r]);
      else {
        const t = Math.floor(r / 10);
        const o = r % 10;
        out.push(tens[t] + (o ? " " + ones[o] : ""));
      }
    }
    return out.join(" ");
  };

  const parts = [];
  const b = Math.floor(num / 1_000_000_000);
  const m = Math.floor((num % 1_000_000_000) / 1_000_000);
  const k = Math.floor((num % 1_000_000) / 1000);
  const r = num % 1000;

  if (b) parts.push(chunk(b) + " Billion");
  if (m) parts.push(chunk(m) + " Million");
  if (k) parts.push(chunk(k) + " Thousand");
  if (r) parts.push(chunk(r));

  return parts.join(" ") + " Naira";
}

// --------------------
// Customer name auto
// --------------------
function syncFullName() {
  const s = (document.getElementById("surname").value || "").trim();
  const f = (document.getElementById("firstName").value || "").trim();
  const o = (document.getElementById("otherName").value || "").trim();
  const full = [s, f, o].filter(Boolean).join(" ");
  document.getElementById("fullName").value = full;
}

// --------------------
// Load stands + vehicles
// --------------------
async function loadStands() {
  const { data, error } = await supabase
    .from("vehicle_stands")
    .select("id, stand_name, location")
    .order("stand_name", { ascending: true });

  if (error) {
    console.error(error);
    showError(error.message);
    return;
  }

  stands = data || [];
  const sel = document.getElementById("standSelect");
  sel.innerHTML =
    `<option value="">Select...</option>` +
    stands.map((s) => `<option value="${s.id}">${escapeHtml(s.stand_name)} — ${escapeHtml(s.location || "")}</option>`).join("");
}

async function onStandChange() {
  appliedDiscount = null;
  discountAmount = 0;
  document.getElementById("discountCode").value = "";
  document.getElementById("discountInfo").textContent = "";

  selectedVehicle = null;
  setMoneyFields(0, 0, 0);

  const standId = Number(document.getElementById("standSelect").value || 0);
  const vehicleSel = document.getElementById("vehicleSelect");

  if (!standId) {
    vehicleSel.innerHTML = `<option value="">Select stand first...</option>`;
    return;
  }

  const { data, error } = await supabase
    .from("vehicles")
    .select("id, stock_number, brand, model, year, price, stand_id, status")
    .eq("stand_id", standId)
    .eq("status", "Available")
    .order("stock_number", { ascending: true });

  if (error) {
    console.error(error);
    showError(error.message);
    vehicleSel.innerHTML = `<option value="">Failed to load vehicles</option>`;
    return;
  }

  standVehicles = data || [];
  if (!standVehicles.length) {
    vehicleSel.innerHTML = `<option value="">No Available vehicles in this stand</option>`;
    return;
  }

  vehicleSel.innerHTML =
    `<option value="">Select...</option>` +
    standVehicles.map((v) => {
      const label = `${v.stock_number} — ${v.brand || ""} ${v.model || ""} ${v.year || ""}`.trim();
      return `<option value="${v.id}">${escapeHtml(label)}</option>`;
    }).join("");
}

function onVehicleChange() {
  const vehicleId = Number(document.getElementById("vehicleSelect").value || 0);
  selectedVehicle = standVehicles.find((v) => Number(v.id) === vehicleId) || null;

  appliedDiscount = null;
  discountAmount = 0;
  document.getElementById("discountCode").value = "";
  document.getElementById("discountInfo").textContent = "";

  recalc();
}

// --------------------
// Discount apply
async function applyDiscount() {
  showError("");

  if (!selectedVehicle) return showDiscountInfo("Select a vehicle first.", true);

  const code = (document.getElementById("discountCode").value || "").trim().toUpperCase();
  if (!code) return showDiscountInfo("Enter a discount code.", true);

  const { data, error } = await supabase
    .from("discounts")
    .select("id, name, code, type, value, start_date, end_date, max_uses, times_used, is_active")
    .eq("code", code)
    .maybeSingle();

  if (error) {
    console.error(error);
    return showDiscountInfo(error.message, true);
  }
  if (!data) return showDiscountInfo("Invalid discount code.", true);
  if (!data.is_active) return showDiscountInfo("Discount is inactive.", true);

  if (data.max_uses != null && Number(data.times_used || 0) >= Number(data.max_uses)) {
    return showDiscountInfo("Discount has reached max uses.", true);
  }

  const today = new Date();
  const startOk = !data.start_date || new Date(data.start_date) <= today;
  const endOk = !data.end_date || new Date(data.end_date) >= today;
  if (!startOk || !endOk) return showDiscountInfo("Discount is not valid for the current date.", true);

  appliedDiscount = data;
  recalc();

  const t = data.type === "PERCENTAGE" ? `${Number(data.value)}%` : money(Number(data.value));
  showDiscountInfo(`Applied: ${data.name} (${t}).`, false);
}

function showDiscountInfo(msg, isError) {
  const el = document.getElementById("discountInfo");
  el.textContent = msg || "";
  el.className = "text-xs mt-1 " + (isError ? "text-red-600 font-semibold" : "text-emerald-700 font-semibold");
}

// --------------------
// Payment plan calculations
function onPlanChange() {
  const mode = document.getElementById("paymentMode").value;
  const monthsSel = document.getElementById("installmentMonths");
  monthsSel.disabled = mode !== "INSTALLMENT";
  if (mode !== "INSTALLMENT") monthsSel.value = "";
  recalc();
}

function recalc() {
  const original = Number(selectedVehicle?.price || 0);

  discountAmount = calcDiscount(original, appliedDiscount);
  const finalPrice = Math.max(0, original - discountAmount);

  const mode = document.getElementById("paymentMode").value;
  let monthly = 0;
  if (mode === "INSTALLMENT") {
    const months = Number(document.getElementById("installmentMonths").value || 0);
    monthly = months ? Math.ceil(finalPrice / months) : 0;
  }

  setMoneyFields(original, discountAmount, finalPrice, monthly);
  renderSummary(original, discountAmount, finalPrice);
}

function calcDiscount(original, disc) {
  if (!disc) return 0;
  const val = Number(disc.value || 0);
  if (disc.type === "PERCENTAGE") return Math.round((val / 100) * original);
  return Math.min(original, val);
}

function setMoneyFields(original, discount, final, monthly = 0) {
  document.getElementById("originalPrice").value = money(original);
  document.getElementById("discountAmount").value = money(discount);
  document.getElementById("finalPrice").value = money(final);
  document.getElementById("monthlyAmount").value = monthly ? money(monthly) : money(0);
}

function renderSummary(original, discount, final) {
  document.getElementById("originalPricePreview").textContent = money(original);
  document.getElementById("discountPreview").textContent = money(discount);
  document.getElementById("finalPricePreview").textContent = money(final);
  document.getElementById("finalPriceWords").textContent = final > 0 ? `${toNairaWords(final)}.` : "—";
}

// --------------------
// Save all via RPC (atomic) [web:117]
async function saveAll(e) {
  e.preventDefault();
  showError("");

  const btn = document.getElementById("btn-save");
  btn.disabled = true;

  try {
    const surname = (document.getElementById("surname").value || "").trim();
    const firstName = (document.getElementById("firstName").value || "").trim();
    const otherName = (document.getElementById("otherName").value || "").trim();
    const full_name = (document.getElementById("fullName").value || "").trim();

    const phone = (document.getElementById("phone").value || "").trim();

    if (!surname || !firstName || !full_name || !phone) {
      throw new Error("Surname, First Name, Full Name and Phone Number are required.");
    }

    const stand_id = Number(document.getElementById("standSelect").value || 0);
    const vehicle_id = Number(document.getElementById("vehicleSelect").value || 0);
    if (!stand_id || !vehicle_id || !selectedVehicle) {
      throw new Error("Please select stand and an Available vehicle.");
    }

    const payment_mode = document.getElementById("paymentMode").value;
    const installment_months =
      payment_mode === "INSTALLMENT" ? Number(document.getElementById("installmentMonths").value || 0) : null;

    if (payment_mode === "INSTALLMENT" && !installment_months) {
      throw new Error("Select installment duration (months).");
    }

    const discount_code = appliedDiscount?.code || null;

    const payload = {
      p_surname: surname,
      p_first_name: firstName,
      p_other_name: otherName || null,
      p_full_name: full_name,
      p_gender: document.getElementById("gender").value || null,
      p_date_of_birth: document.getElementById("dob").value || null, // maps to date_of_birth column in DB
      p_marital_status: document.getElementById("maritalStatus").value || null,
      p_address: (document.getElementById("address").value || "").trim() || null,
      p_phone: phone,
      p_alt_phone: (document.getElementById("altPhone").value || "").trim() || null,
      p_email: (document.getElementById("email").value || "").trim() || null,

      p_nok_name: (document.getElementById("nokName")?.value || "").trim() || null,
      p_nok_relationship: (document.getElementById("nokRelationship")?.value || "").trim() || null,
      p_nok_phone: (document.getElementById("nokPhone")?.value || "").trim() || null,
      p_nok_email: (document.getElementById("nokEmail")?.value || "").trim() || null,
      p_nok_address: (document.getElementById("nokAddress")?.value || "").trim() || null,

      p_stand_id: stand_id,
      p_vehicle_id: vehicle_id,

      p_discount_code: discount_code,
      p_payment_mode: payment_mode,
      p_installment_months: installment_months
    };

    const res = await supabase.rpc("create_customer_and_contract", payload);
    if (res.error) throw res.error;

    window.location.href = "customers.html";
  } catch (err) {
    console.error(err);
    showError(err?.message || "Failed to save customer and contract.");
  } finally {
    btn.disabled = false;
  }
}
