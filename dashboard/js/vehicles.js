import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;

let stands = [];
let vehicles = []; // used only for summary counts

document.addEventListener("DOMContentLoaded", () => {
  // session hydrate
  const userJson = localStorage.getItem("user");
  if (!userJson) return (window.location.href = "../index.html");
  session = JSON.parse(userJson);

  const role = session.role || session.Role || "";
  const fullName = session.full_name || session.FullName || "";

  document.getElementById("user-fullname").textContent = fullName || "User";
  document.getElementById("user-role").textContent = role || "Staff";
  document.getElementById("user-initial").textContent = (fullName || "U").charAt(0).toUpperCase();

  initMobileSidebar();

  // buttons
  document.getElementById("BtnAddStand")?.addEventListener("click", openStandModal);
  document.getElementById("BtnAddStandSmall")?.addEventListener("click", openStandModal);
  document.getElementById("BtnCloseStandModal")?.addEventListener("click", closeStandModal);
  document.getElementById("BtnClearStand")?.addEventListener("click", clearStandForm);

  // form
  document.getElementById("StandForm")?.addEventListener("submit", saveStand);

  // search
  document.getElementById("TxtSearchStands")?.addEventListener("input", (e) => {
    renderStandsGrid(filterStandList(e.target.value));
  });

  // initial load
  loadAll();
});

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}
window.logout = logout;

// ----------------------
// Sidebar mobile
// ----------------------
function initMobileSidebar() {
  const mobileToggle = document.getElementById("mobile-toggle");
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebar-overlay");
  if (!sidebar || !overlay) return;

  if (window.innerWidth < 1024) sidebar.classList.add("-translate-x-full");
  else sidebar.classList.remove("-translate-x-full");

  const toggle = () => {
    sidebar.classList.toggle("-translate-x-full");
    overlay.classList.toggle("hidden");
  };

  mobileToggle?.addEventListener("click", toggle);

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

// ----------------------
// Data load
// ----------------------
async function loadAll() {
  await Promise.all([loadStands(), loadVehicles()]);
  updateSummary();
  renderStandsGrid(stands);
}

async function loadStands() {
  const { data, error } = await supabase
    .from("vehicle_stands")
    .select("*")
    .order("id", { ascending: true }); // ordering example per Supabase docs [web:79]

  if (error) {
    console.error(error);
    alert(error.message);
    stands = [];
    document.getElementById("total-stands").textContent = "0";
    return;
  }

  stands = data || [];
  document.getElementById("total-stands").textContent = String(stands.length);
}

async function loadVehicles() {
  // Used for summary counters only.
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, status")
    .order("id", { ascending: true }); // ordering example per Supabase docs [web:79]

  if (error) {
    console.error(error);
    alert(error.message);
    vehicles = [];
    document.getElementById("total-vehicles").textContent = "0";
    return;
  }

  vehicles = data || [];
  document.getElementById("total-vehicles").textContent = String(vehicles.length);
}

function updateSummary() {
  const available = vehicles.filter((v) => v.status === "Available").length;
  const reserved = vehicles.filter((v) => v.status === "Reserved").length;
  const sold = vehicles.filter((v) => v.status === "Sold").length;

  document.getElementById("count-available").textContent = String(available);
  document.getElementById("count-reserved-sold").textContent = String(reserved + sold);
}

// ----------------------
// Stands grid UI
// ----------------------
function filterStandList(term) {
  const t = String(term || "").trim().toLowerCase();
  if (!t) return stands;

  return stands.filter((s) => {
    return (
      String(s.stand_name || "").toLowerCase().includes(t) ||
      String(s.location || "").toLowerCase().includes(t) ||
      String(s.manager_name || "").toLowerCase().includes(t) ||
      String(s.contact_phone || "").toLowerCase().includes(t) ||
      String(s.stand_code || "").toLowerCase().includes(t)
    );
  });
}

function renderStandsGrid(list) {
  const grid = document.getElementById("StandsGrid");
  const empty = document.getElementById("StandsEmpty");
  if (!grid || !empty) return;

  if (!list.length) {
    empty.classList.remove("hidden");
    grid.innerHTML = "";
    return;
  }

  empty.classList.add("hidden");

  grid.innerHTML = list
    .map((s) => {
      const title = s.stand_name || "";
      const meta = `${s.location || ""}`.trim();
      const manager = s.manager_name || "";
      const phone = s.contact_phone || "";
      const code = s.stand_code ? ` • ${s.stand_code}` : "";

      // Link for navigation (correct semantic vs button for navigation) [web:62]
      return `
        <a href="stand.html?stand_id=${encodeURIComponent(s.id)}"
          class="border border-gray-100 rounded-3xl p-5 bg-white hover:bg-gray-50 transition shadow-sm block">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Stand</p>
              <p class="text-lg font-extrabold text-gray-900 tracking-tight truncate">${escapeHtml(title)}</p>
              <p class="text-xs text-gray-600 mt-1 truncate">${escapeHtml(meta)}</p>
              <p class="text-[10px] text-gray-400 mt-2 uppercase tracking-widest font-semibold truncate">
                Manager: ${escapeHtml(manager)} • ${escapeHtml(phone)}${escapeHtml(code)}
              </p>
            </div>
            <div class="w-11 h-11 rounded-2xl bg-gray-100 flex items-center justify-center text-gray-900 shrink-0">
              <i class="fas fa-warehouse"></i>
            </div>
          </div>

          <div class="mt-4 flex items-center justify-between">
            <span class="inline-flex items-center px-3 py-1 rounded-full bg-black text-white text-[10px] font-bold uppercase tracking-widest">
              View stand
            </span>
            <span class="text-[10px] text-gray-400 font-semibold uppercase tracking-widest">
              Open
            </span>
          </div>
        </a>
      `;
    })
    .join("");
}

// ----------------------
// Stand modal + save
// ----------------------
function openStandModal() {
  document.getElementById("StandModal")?.classList.remove("hidden");
}

function closeStandModal() {
  document.getElementById("StandModal")?.classList.add("hidden");
  clearStandForm();
}

function clearStandForm() {
  setText("StandError", "", true);

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v;
  };

  setVal("StandId", "");
  setVal("StandName", "");
  setVal("StandCode", "");
  setVal("StandLocation", "");
  setVal("StandManager", "");
  setVal("StandPhone", "");
  setVal("StandEmail", "");
  setVal("StandCapacity", "");
  setVal("StandNotes", "");
}

async function saveStand(e) {
  e.preventDefault();
  setText("StandError", "", true);

  const idRaw = document.getElementById("StandId")?.value || "";
  const id = idRaw ? Number(idRaw) : null;

  const payload = {
    stand_name: document.getElementById("StandName")?.value.trim(),
    stand_code: (document.getElementById("StandCode")?.value || "").trim() || null,
    location: document.getElementById("StandLocation")?.value.trim(),
    manager_name: document.getElementById("StandManager")?.value.trim(),
    contact_phone: document.getElementById("StandPhone")?.value.trim(),
    contact_email: (document.getElementById("StandEmail")?.value || "").trim() || null,
    capacity: document.getElementById("StandCapacity")?.value
      ? Number(document.getElementById("StandCapacity").value)
      : null,
    notes: (document.getElementById("StandNotes")?.value || "").trim() || null,
  };

  if (!payload.stand_name || !payload.location || !payload.manager_name || !payload.contact_phone) {
    return setText("StandError", "Stand Name, Location, Manager and Contact Number are required.", false);
  }

  const res = !id
    ? await supabase.from("vehicle_stands").insert(payload).select("*").single()
    : await supabase.from("vehicle_stands").update(payload).eq("id", id).select("*").single();

  if (res.error) return setText("StandError", res.error.message, false);

  closeStandModal();

  // refresh
  await loadStands();
  renderStandsGrid(filterStandList(document.getElementById("TxtSearchStands")?.value || ""));
}

// ----------------------
// helpers
// ----------------------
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
