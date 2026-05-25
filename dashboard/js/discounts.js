import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let discounts = [];
let editingId = null;

document.addEventListener("DOMContentLoaded", () => {
  const userJson = localStorage.getItem("user");
  if (!userJson) {
    window.location.href = "../index.html";
    return;
  }

  const user = JSON.parse(userJson);
  const role = user.role || user.Role || "";
  const fullName = user.full_name || user.FullName || "";

  // HARD GUARD: Director only (match your system)
  if (role !== "Director") {
    alert("You are not allowed to access Discounts.");
    window.location.href = "dashboard.html";
    return;
  }

  // user info
  document.getElementById("user-fullname").textContent = fullName || "";
  document.getElementById("user-role").textContent = role || "";
  document.getElementById("user-initial").textContent = (fullName || "D").charAt(0).toUpperCase();

  // events
  document.getElementById("BtnGenerateCode")?.addEventListener("click", generateCode);
  document.getElementById("CmbDiscountType")?.addEventListener("change", onTypeChange);
  document.getElementById("BtnClearForm")?.addEventListener("click", clearForm);
  document.getElementById("BtnSaveDiscount")?.addEventListener("click", saveDiscount);
  document.getElementById("BtnDelete")?.addEventListener("click", deleteDiscount);

  onTypeChange();
  loadDiscounts();
});

function showError(msg) {
  const el = document.getElementById("FormError");
  if (!el) return;
  el.textContent = msg || "";
  if (!msg) el.classList.add("hidden");
  else el.classList.remove("hidden");
}

function generateCode() {
  const input = document.getElementById("TxtDiscountCode");
  if (!input) return;

  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "BK-";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  input.value = code;
}

function onTypeChange() {
  const cmb = document.getElementById("CmbDiscountType");
  const lbl = document.getElementById("LblValue");
  if (!cmb || !lbl) return;

  lbl.textContent = cmb.value === "PERCENTAGE" ? "Percentage (%) *" : "Amount (₦) *";
}

function clearForm() {
  editingId = null;
  showError("");

  document.getElementById("DiscountId").value = "";
  document.getElementById("TxtDiscountName").value = "";
  document.getElementById("TxtDiscountCode").value = "";
  document.getElementById("CmbDiscountType").value = "PERCENTAGE";
  document.getElementById("TxtDiscountValue").value = "";
  document.getElementById("DpStartDate").value = "";
  document.getElementById("DpEndDate").value = "";
  document.getElementById("TxtMaxUses").value = "";
  document.getElementById("ChkIsActive").checked = true;

  document.getElementById("FormMode").textContent = "New";
  document.getElementById("BtnDelete").classList.add("hidden");

  onTypeChange();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function loadDiscounts() {
  const tbody = document.getElementById("DiscountsTableBody");
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-gray-400 text-sm">Loading discounts...</td></tr>`;
  }

  const { data, error } = await supabase
    .from("discounts")
    .select("id, name, code, type, value, start_date, end_date, max_uses, is_active, created_at")
    .order("id", { ascending: true });

  if (error) {
    console.error(error);
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-red-600 text-sm">${error.message}</td></tr>`;
    return;
  }

  discounts = data || [];
  renderDiscounts();
}

function renderDiscounts() {
  const tbody = document.getElementById("DiscountsTableBody");
  const countEl = document.getElementById("TxtDiscountCount");
  if (!tbody) return;

  if (countEl) countEl.textContent = String(discounts.length);

  if (!discounts.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="py-6 text-center text-gray-400 text-sm">
          No discounts defined yet
        </td>
      </tr>`;
    return;
  }

  const fmtDate = (d) => (d ? d : "");

  tbody.innerHTML = discounts.map(d => {
    const typeBadge = d.type === "PERCENTAGE" ? "bg-sky-50 text-sky-600" : "bg-emerald-50 text-emerald-700";
    const typeText = d.type === "PERCENTAGE" ? "Percentage" : "Fixed Amount";
    const valueText = d.type === "PERCENTAGE"
      ? `${Number(d.value || 0)}%`
      : `₦${Number(d.value || 0).toLocaleString()}`;

    const statusBadge = d.is_active ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700";
    const statusText = d.is_active ? "Active" : "Inactive";

    return `
      <tr class="hover:bg-gray-50 cursor-pointer transition-colors" onclick="editDiscount(${d.id})">
        <td class="px-4 py-3 font-mono font-extrabold text-black">${escapeHtml(d.code)}</td>
        <td class="px-4 py-3 font-semibold text-gray-900">${escapeHtml(d.name)}</td>
        <td class="px-4 py-3">
          <span class="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold ${typeBadge}">
            ${typeText}
          </span>
        </td>
        <td class="px-4 py-3 font-extrabold text-[13px] text-gray-900">${valueText}</td>
        <td class="px-4 py-3 text-[11px] text-gray-500">${fmtDate(d.start_date)}</td>
        <td class="px-4 py-3 text-[11px] text-gray-500">${fmtDate(d.end_date)}</td>
        <td class="px-4 py-3 text-center">
          <span class="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold ${statusBadge}">
            ${statusText}
          </span>
        </td>
      </tr>
    `;
  }).join("");
}

window.editDiscount = function (id) {
  const d = discounts.find(x => Number(x.id) === Number(id));
  if (!d) return;

  editingId = d.id;
  showError("");

  document.getElementById("DiscountId").value = d.id;
  document.getElementById("TxtDiscountName").value = d.name || "";
  document.getElementById("TxtDiscountCode").value = d.code || "";
  document.getElementById("CmbDiscountType").value = d.type || "PERCENTAGE";
  document.getElementById("TxtDiscountValue").value = d.value ?? "";
  document.getElementById("DpStartDate").value = d.start_date || "";
  document.getElementById("DpEndDate").value = d.end_date || "";
  document.getElementById("TxtMaxUses").value = d.max_uses ?? "";
  document.getElementById("ChkIsActive").checked = !!d.is_active;

  document.getElementById("FormMode").textContent = "Edit";
  document.getElementById("BtnDelete").classList.remove("hidden");

  onTypeChange();
  window.scrollTo({ top: 0, behavior: "smooth" });
};

async function saveDiscount() {
  showError("");

  const name = document.getElementById("TxtDiscountName").value.trim();
  const code = document.getElementById("TxtDiscountCode").value.trim();
  const type = document.getElementById("CmbDiscountType").value;
  const valueRaw = document.getElementById("TxtDiscountValue").value.trim();

  const start_date = document.getElementById("DpStartDate").value || null;
  const end_date = document.getElementById("DpEndDate").value || null;

  const maxUsesRaw = document.getElementById("TxtMaxUses").value.trim();
  const max_uses = maxUsesRaw === "" ? null : parseInt(maxUsesRaw, 10);

  const is_active = document.getElementById("ChkIsActive").checked;

  if (!name || !code || !valueRaw) {
    showError("Please fill in Discount Name, Discount Code and Value.");
    return;
  }

  const value = Number(valueRaw);
  if (Number.isNaN(value) || value <= 0) {
    showError("Discount value must be a valid number greater than 0.");
    return;
  }

  if (type === "PERCENTAGE" && value > 100) {
    showError("Percentage cannot be more than 100.");
    return;
  }

  const payload = { name, code, type, value, start_date, end_date, max_uses, is_active };

  let res;
  if (!editingId) {
    // insert + return row (using select() pattern) [web:262]
    res = await supabase.from("discounts").insert(payload).select().single();
  } else {
    res = await supabase.from("discounts").update(payload).eq("id", editingId).select().single(); // update docs [web:258]
  }

  if (res.error) {
    console.error(res.error);
    showError(res.error.message);
    return;
  }

  clearForm();
  await loadDiscounts();
}

async function deleteDiscount() {
  if (!editingId) return;

  const d = discounts.find(x => Number(x.id) === Number(editingId));
  const ok = confirm(`Delete this discount?\n\n${d?.code || ""} - ${d?.name || ""}\n\nThis cannot be undone.`);
  if (!ok) return;

  const { error } = await supabase.from("discounts").delete().eq("id", editingId);
  if (error) {
    console.error(error);
    showError(error.message);
    return;
  }

  clearForm();
  await loadDiscounts();
}

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}
window.logout = logout;

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
