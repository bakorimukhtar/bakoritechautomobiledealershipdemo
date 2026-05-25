import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const BUCKET = "vehicle-images";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let session = null;
let stands = [];
let categories = [];
let brands = [];
let models = [];

let mode = "add";              // add | edit
let editingVehicleId = null;   // number
let editingStandId = null;     // number
let existingVehicle = null;    // loaded row in edit mode

document.addEventListener("DOMContentLoaded", async () => {
  const userJson = localStorage.getItem("user");
  if (!userJson) return (window.location.href = "../index.html");
  session = JSON.parse(userJson);

  const role = session.role || session.Role || "";
  const fullName = session.full_name || session.FullName || "";
  document.getElementById("user-fullname").textContent = fullName || "User";
  document.getElementById("user-role").textContent = role || "Staff";
  document.getElementById("user-initial").textContent = (fullName || "U").charAt(0).toUpperCase();

  // URL params
  const params = new URLSearchParams(window.location.search);
  mode = String(params.get("mode") || "add").toLowerCase() === "edit" ? "edit" : "add";
  editingVehicleId = Number(params.get("vehicle_id") || 0) || null;
  editingStandId = Number(params.get("stand_id") || 0) || null;

  document.getElementById("BtnDecodeVIN")?.addEventListener("click", decodeVIN);
  document.getElementById("AddVehicleForm")?.addEventListener("submit", saveVehicle);

  document.getElementById("CategoryId")?.addEventListener("change", () => toggleOther("CategoryId", "CategoryOtherWrap"));
  document.getElementById("BrandId")?.addEventListener("change", async () => {
    toggleOther("BrandId", "BrandOtherWrap");
    await loadModelsForSelectedBrand();
  });
  document.getElementById("ModelId")?.addEventListener("change", () => toggleOther("ModelId", "ModelOtherWrap"));

  initPriceHelpers();

  // Load dropdowns first
  await loadStands();
  await loadCategories();
  await loadBrands();

  // Add mode: apply stand_id if provided
  if (mode === "add" && editingStandId) {
    const standSel = document.getElementById("VehicleStandId");
    if (standSel) standSel.value = String(editingStandId);
  }

  if (mode === "edit") {
    if (!editingVehicleId) return setText("VehicleError", "Invalid edit link. Missing vehicle_id.", false);
    await loadVehicleForEdit(editingVehicleId);
  } else {
    await loadModelsForSelectedBrand();
    setFormModeUI("add");
  }
});

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}
window.logout = logout;

// ----------------------
// Mode UI
// ----------------------
function setFormModeUI(which) {
  const title = document.getElementById("PageTitle");
  const subtitle = document.getElementById("PageSubtitle");
  const btn = document.getElementById("BtnSave");

  if (which === "edit") {
    if (title) title.textContent = "Edit Vehicle";
    if (subtitle) subtitle.textContent = "Update vehicle details, price and images";
    if (btn) btn.innerHTML = `<i class="fas fa-floppy-disk mr-2"></i> Update Vehicle`;
  } else {
    if (title) title.textContent = "Add Vehicle";
    if (subtitle) subtitle.textContent = "Add a new vehicle to inventory";
    if (btn) btn.innerHTML = `<i class="fas fa-floppy-disk mr-2"></i> Save Vehicle`;
  }
}

// ----------------------
// Price helper (commas + words)
// ----------------------
function initPriceHelpers() {
  const priceInput = document.getElementById("VehiclePrice");
  const words = document.getElementById("PriceWords");
  if (!priceInput || !words) return;

  const renderWords = () => {
    const v = parseMoneyInput(priceInput.value);
    if (!v) return (words.textContent = "—");
    words.textContent = `${toNairaWords(v)}.`;
  };

  priceInput.addEventListener("input", () => {
    const caret = priceInput.selectionStart || 0;
    const before = priceInput.value;

    const numeric = onlyDigits(before);
    const formatted = formatWithCommas(numeric);

    priceInput.value = formatted;

    const diff = formatted.length - before.length;
    try { priceInput.setSelectionRange(caret + diff, caret + diff); } catch {}

    renderWords();
  });

  priceInput.addEventListener("blur", renderWords);
  renderWords();
}

function onlyDigits(v) {
  return String(v || "").replace(/[^\d]/g, "");
}

function formatWithCommas(digits) {
  const s = String(digits || "").replace(/^0+(?=\d)/, "");
  if (!s) return "";
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function parseMoneyInput(v) {
  const digits = onlyDigits(v);
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

function toNairaWords(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num) || num <= 0) return "Zero naira";

  const ones = ["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const tens = ["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];

  const chunkToWords = (x) => {
    let out = [];
    const hundred = Math.floor(x / 100);
    const rest = x % 100;

    if (hundred) out.push(ones[hundred] + " Hundred");
    if (rest) {
      if (rest < 20) out.push(ones[rest]);
      else {
        const t = Math.floor(rest / 10);
        const o = rest % 10;
        out.push(tens[t] + (o ? " " + ones[o] : ""));
      }
    }
    return out.join(" ");
  };

  const parts = [];
  const billions = Math.floor(num / 1_000_000_000);
  const millions = Math.floor((num % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((num % 1_000_000) / 1000);
  const remainder = num % 1000;

  if (billions) parts.push(chunkToWords(billions) + " Billion");
  if (millions) parts.push(chunkToWords(millions) + " Million");
  if (thousands) parts.push(chunkToWords(thousands) + " Thousand");
  if (remainder) parts.push(chunkToWords(remainder));

  return parts.join(" ") + " Naira";
}

// ----------------------
// UI helpers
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

function toggleOther(selectId, wrapId) {
  const sel = document.getElementById(selectId);
  const wrap = document.getElementById(wrapId);
  if (!sel || !wrap) return;
  wrap.classList.toggle("hidden", sel.value !== "__other__");
}

// ----------------------
// Load dropdown data
// ----------------------
async function loadStands() {
  const { data, error } = await supabase.from("vehicle_stands").select("*").order("stand_name", { ascending: true });
  if (error) return alert(error.message);

  stands = data || [];
  const sel = document.getElementById("VehicleStandId");
  sel.innerHTML = `<option value="">Select stand</option>` + stands.map(s =>
    `<option value="${s.id}">${escapeHtml(s.stand_name)} — ${escapeHtml(s.location || "")}</option>`
  ).join("");
}

async function loadCategories() {
  const { data, error } = await supabase.from("vehicle_categories").select("*").order("name", { ascending: true });
  if (error) return alert(error.message);

  categories = data || [];
  const sel = document.getElementById("CategoryId");
  sel.innerHTML =
    `<option value="">Select</option>` +
    categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("") +
    `<option value="__other__">Others (Add new)</option>`;
}

async function loadBrands() {
  const { data, error } = await supabase.from("vehicle_brands").select("*").order("name", { ascending: true });
  if (error) return alert(error.message);

  brands = data || [];
  const sel = document.getElementById("BrandId");
  sel.innerHTML =
    `<option value="">Select</option>` +
    brands.map(b => `<option value="${b.id}">${escapeHtml(b.name)}</option>`).join("") +
    `<option value="__other__">Others (Add new)</option>`;
}

async function loadModelsForSelectedBrand() {
  const brandId = document.getElementById("BrandId").value;
  const sel = document.getElementById("ModelId");

  if (!brandId || brandId === "__other__") {
    sel.innerHTML = `<option value="">Select brand first</option><option value="__other__">Others (Add new)</option>`;
    models = [];
    return;
  }

  const { data, error } = await supabase
    .from("vehicle_models")
    .select("*")
    .eq("brand_id", Number(brandId))
    .order("name", { ascending: true });

  if (error) return alert(error.message);

  models = data || [];
  sel.innerHTML =
    `<option value="">Select</option>` +
    models.map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join("") +
    `<option value="__other__">Others (Add new)</option>`;
}

// ----------------------
// Create-or-get helpers (needed for VIN decode + manual "Other")
// ----------------------
async function safeFindByName(table, name) {
  const n = String(name || "").trim();
  if (!n) return null;

  const exact = await supabase.from(table).select("id,name").eq("name", n).maybeSingle();
  if (exact.data?.id) return exact.data;

  const ilike = await supabase.from(table).select("id,name").ilike("name", n).order("id", { ascending: true });
  if (ilike.data?.length) return ilike.data[0];

  return null;
}

async function getOrCreateCategoryId(name) {
  const n = String(name || "").trim();
  if (!n) throw new Error("Category name is required.");

  const found = await safeFindByName("vehicle_categories", n);
  if (found?.id) return found.id;

  const ins = await supabase.from("vehicle_categories").insert({ name: n }).select("id").single();
  if (!ins.error) return ins.data.id;

  if (ins.status === 409) {
    const again = await safeFindByName("vehicle_categories", n);
    if (again?.id) return again.id;
  }
  throw ins.error;
}

async function getOrCreateBrandId(name) {
  const n = String(name || "").trim();
  if (!n) throw new Error("Brand name is required.");

  const found = await safeFindByName("vehicle_brands", n);
  if (found?.id) return found.id;

  const ins = await supabase.from("vehicle_brands").insert({ name: n }).select("id").single();
  if (!ins.error) return ins.data.id;

  if (ins.status === 409) {
    const again = await safeFindByName("vehicle_brands", n);
    if (again?.id) return again.id;
  }
  throw ins.error;
}

async function getOrCreateModelId(brandId, name) {
  const n = String(name || "").trim();
  if (!brandId) throw new Error("Brand is required for model.");
  if (!n) throw new Error("Model name is required.");

  const exact = await supabase
    .from("vehicle_models")
    .select("id,name")
    .eq("brand_id", Number(brandId))
    .eq("name", n)
    .maybeSingle();

  if (exact.data?.id) return exact.data.id;

  const like = await supabase
    .from("vehicle_models")
    .select("id,name")
    .eq("brand_id", Number(brandId))
    .ilike("name", n)
    .order("id", { ascending: true });

  if (like.data?.length) return like.data[0].id;

  const ins = await supabase
    .from("vehicle_models")
    .insert({ brand_id: Number(brandId), name: n })
    .select("id")
    .single();

  if (!ins.error) return ins.data.id;

  if (ins.status === 409) {
    const again = await supabase
      .from("vehicle_models")
      .select("id,name")
      .eq("brand_id", Number(brandId))
      .ilike("name", n)
      .order("id", { ascending: true });

    if (again.data?.length) return again.data[0].id;
  }

  throw ins.error;
}

// ----------------------
// EDIT MODE: load + populate
// ----------------------
async function loadVehicleForEdit(vehicleId) {
  setText("VehicleError", "", true);
  setFormModeUI("edit");

  const { data, error } = await supabase
    .from("vehicles")
    .select("*")
    .eq("id", Number(vehicleId))
    .single();

  if (error) {
    console.error(error);
    return setText("VehicleError", error.message || "Failed to load vehicle for editing.", false);
  }

  existingVehicle = data;

  document.getElementById("VehicleStandId").value = String(data.stand_id || "");
  document.getElementById("VehicleStatus").value = String(data.status || "Available");
  document.getElementById('VehicleCondition').value = data.vehicle_condition || '';
  document.getElementById("VehicleStockNumber").value = data.stock_number || "";
  document.getElementById("VehicleVIN").value = data.vin || "";
  document.getElementById("VehicleYear").value = data.year ? String(data.year) : "";
  document.getElementById("VehicleColor").value = data.color || "";
  document.getElementById("VehicleMileage").value = data.mileage_km == null ? "" : String(data.mileage_km);
  document.getElementById("VehicleTransmission").value = data.transmission || "";
  document.getElementById("VehicleFuel").value = data.fuel_type || "";
  document.getElementById("VehicleDrive").value = data.drive_type || "";
  document.getElementById("VehicleNotes").value = data.notes || "";

  document.getElementById("VehiclePrice").value = data.price ? formatWithCommas(String(Number(data.price))) : "";
  document.getElementById("VehiclePrice").dispatchEvent(new Event("blur"));

  if (data.category_id) document.getElementById("CategoryId").value = String(data.category_id);
  if (data.brand_id) document.getElementById("BrandId").value = String(data.brand_id);

  toggleOther("CategoryId", "CategoryOtherWrap");
  toggleOther("BrandId", "BrandOtherWrap");

  await loadModelsForSelectedBrand();
  if (data.model_id) document.getElementById("ModelId").value = String(data.model_id);

  toggleOther("ModelId", "ModelOtherWrap");
  renderExistingImagePreview(data);
}

function renderExistingImagePreview(v) {
  const wrap = document.getElementById("ExistingImagesWrap");
  if (!wrap) return;

  const urls = [];
  if (v.image_front_url) urls.push({ label: "Front", url: v.image_front_url });
  if (v.image_back_url) urls.push({ label: "Back", url: v.image_back_url });
  if (Array.isArray(v.image_extra_urls)) v.image_extra_urls.forEach((u, i) => u && urls.push({ label: `Extra ${i + 1}`, url: u }));

  if (!urls.length) {
    wrap.innerHTML = `<p class="text-xs text-gray-500">No images currently saved.</p>`;
    return;
  }

  wrap.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
      ${urls.map(x => `
        <a href="${escapeHtml(x.url)}" target="_blank" rel="noopener"
           class="block border border-gray-200 rounded-2xl overflow-hidden bg-white hover:shadow-sm">
          <div class="aspect-[4/3] bg-gray-100">
            <img src="${escapeHtml(x.url)}" class="w-full h-full object-cover" alt="${escapeHtml(x.label)}"/>
          </div>
          <div class="p-2">
            <p class="text-[10px] font-bold uppercase tracking-widest text-gray-600">${escapeHtml(x.label)}</p>
          </div>
        </a>
      `).join("")}
    </div>
    <p class="text-[11px] text-gray-500 mt-3">Selecting new images will replace the saved ones for those fields.</p>
  `;
}

// ----------------------
// VIN decode
// ----------------------
async function decodeVIN() {
  setText("VehicleError", "", true);

  const vin = document.getElementById("VehicleVIN").value.trim();
  if (!vin) return setText("VehicleError", "Please enter a VIN to decode.", false);

  const btn = document.getElementById("BtnDecodeVIN");
  if (btn) btn.disabled = true;

  try {
    const url = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${encodeURIComponent(vin)}?format=json`;
    const res = await fetch(url);
    if (!res.ok) return setText("VehicleError", "VIN decode failed. Try again.", false);

    const json = await res.json();
    const row = json?.Results?.[0] || {};

    const make = (row.Make || "").trim();
    const model = (row.Model || "").trim();
    const year = Number(row.ModelYear || 0);

    if (!make && !model && !year) {
      return setText("VehicleError", "VIN decoded but did not return Make/Model/Year. You can fill manually.", false);
    }

    if (year) document.getElementById("VehicleYear").value = String(year);

    // Brand: create/get, reload brands, set value, load models
    if (make) {
      const brandId = await getOrCreateBrandId(make);
      await loadBrands();
      document.getElementById("BrandId").value = String(brandId);
      document.getElementById("BrandOtherWrap").classList.add("hidden");
      await loadModelsForSelectedBrand();
    }

    // Model: create/get under selected brand, reload models, set value
    const selectedBrand = document.getElementById("BrandId").value;
    if (model && selectedBrand && selectedBrand !== "__other__") {
      const modelId = await getOrCreateModelId(Number(selectedBrand), model);
      await loadModelsForSelectedBrand();
      document.getElementById("ModelId").value = String(modelId);
      document.getElementById("ModelOtherWrap").classList.add("hidden");
    }
  } catch (err) {
    console.error(err);
    setText("VehicleError", err?.message || "VIN decode failed.", false);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ----------------------
// Upload images
// ----------------------
async function uploadImage(file, stockNumber, tag) {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const safeStock = String(stockNumber).replace(/[^a-z0-9_-]/gi, "_");
  const path = `vehicles/${safeStock}/${tag}_${Date.now()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    upsert: true,
    contentType: file.type
  });
  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

// ----------------------
// Save vehicle (insert OR update)
// ----------------------
async function saveVehicle(e) {
  e.preventDefault();
  setText("VehicleError", "", true);

  const btn = document.getElementById("BtnSave");
  if (btn) btn.disabled = true;

  try {
    const stand_id = Number(document.getElementById("VehicleStandId").value);
    const status = document.getElementById("VehicleStatus").value;
    const vehicle_condition = document.getElementById('VehicleCondition').value || null;

    const stock_number = document.getElementById("VehicleStockNumber").value.trim();
    const price = parseMoneyInput(document.getElementById("VehiclePrice").value);
    const vin = document.getElementById("VehicleVIN").value.trim() || null;

    // Category
    let category_id_raw = document.getElementById("CategoryId").value;
    let category_id = null;
    if (category_id_raw === "__other__") {
      category_id = await getOrCreateCategoryId(document.getElementById("CategoryOther").value);
      await loadCategories();
      document.getElementById("CategoryId").value = String(category_id);
      document.getElementById("CategoryOtherWrap").classList.add("hidden");
    } else {
      category_id = category_id_raw ? Number(category_id_raw) : null;
    }

    // Brand
    let brand_id_raw = document.getElementById("BrandId").value;
    let brand_id = null;
    if (brand_id_raw === "__other__") {
      brand_id = await getOrCreateBrandId(document.getElementById("BrandOther").value);
      await loadBrands();
      document.getElementById("BrandId").value = String(brand_id);
      document.getElementById("BrandOtherWrap").classList.add("hidden");
      await loadModelsForSelectedBrand();
    } else {
      brand_id = brand_id_raw ? Number(brand_id_raw) : null;
    }

    // Model
    let model_id_raw = document.getElementById("ModelId").value;
    let model_id = null;
    if (model_id_raw === "__other__") {
      model_id = await getOrCreateModelId(brand_id, document.getElementById("ModelOther").value);
      await loadModelsForSelectedBrand();
      document.getElementById("ModelId").value = String(model_id);
      document.getElementById("ModelOtherWrap").classList.add("hidden");
    } else {
      model_id = model_id_raw ? Number(model_id_raw) : null;
    }

    const year = Number(document.getElementById("VehicleYear").value);

    const color = document.getElementById("VehicleColor").value.trim() || null;
    const mileage_km = document.getElementById("VehicleMileage").value ? Number(document.getElementById("VehicleMileage").value) : null;
    const transmission = document.getElementById("VehicleTransmission").value;
    const fuel_type = document.getElementById("VehicleFuel").value;
    const drive_type = document.getElementById("VehicleDrive").value || null;
    const notes = document.getElementById("VehicleNotes").value.trim() || null;

    if (!stand_id || !stock_number || !category_id || !brand_id || !model_id || !year || !transmission || !fuel_type) {
      return setText("VehicleError", "Stand, Stock Number, Category, Brand, Model, Year, Transmission and Fuel Type are required.", false);
    }

    const is_electric = fuel_type === "Electric";
    const is_hybrid = fuel_type === "Hybrid";
    const is_four_wheel_drive = drive_type === "4WD" || drive_type === "AWD";

    const category_name = categories.find(c => Number(c.id) === Number(category_id))?.name || null;
    const brand_name = brands.find(b => Number(b.id) === Number(brand_id))?.name || null;
    const model_name = models.find(m => Number(m.id) === Number(model_id))?.name || null;

    // Images: keep existing in edit mode, replace only selected
    const frontFile = document.getElementById("ImgFront").files?.[0] || null;
    const backFile = document.getElementById("ImgBack").files?.[0] || null;
    const extraFiles = Array.from(document.getElementById("ImgExtra").files || []);

    let image_front_url = (mode === "edit" ? existingVehicle?.image_front_url : null) || null;
    let image_back_url = (mode === "edit" ? existingVehicle?.image_back_url : null) || null;
    let image_extra_urls = (mode === "edit" ? existingVehicle?.image_extra_urls : null) || null;

    if (frontFile) image_front_url = await uploadImage(frontFile, stock_number, "front");
    if (backFile) image_back_url = await uploadImage(backFile, stock_number, "back");
    if (extraFiles.length) {
      const urls = [];
      for (let i = 0; i < extraFiles.length; i++) {
        urls.push(await uploadImage(extraFiles[i], stock_number, `extra-${i + 1}`));
      }
      image_extra_urls = urls;
    }

    const payload = {
      stand_id,
      status,
      stock_number,
      vin,
      year,
      price,

      category_id,
      brand_id,
      model_id,

      // compatibility columns
      category: category_name,
      brand: brand_name,
      model: model_name,

      color,
      mileage_km,
      transmission,
      fuel_type,
      drive_type,
      is_electric,
      is_hybrid,
      is_four_wheel_drive,
      notes,

      image_front_url,
      image_back_url,
      image_extra_urls,
        
      vehicle_condition // <-- add this line
      
    };

    if (mode === "edit") {
      const { error } = await supabase
        .from("vehicles")
        .update(payload)
        .eq("id", Number(editingVehicleId))
        .select(); // common pattern to return updated row [web:277]

      if (error) return setText("VehicleError", error.message, false);

      if (editingStandId) window.location.href = `stand.html?stand_id=${encodeURIComponent(editingStandId)}`;
      else window.location.href = "vehicles.html";
      return;
    }

    const { error } = await supabase.from("vehicles").insert(payload);
    if (error) return setText("VehicleError", error.message, false);

    window.location.href = "vehicles.html";
  } catch (err) {
    console.error(err);
    setText("VehicleError", err?.message || "Failed to save vehicle.", false);
  } finally {
    const btn = document.getElementById("BtnSave");
    if (btn) btn.disabled = false;
  }
}
