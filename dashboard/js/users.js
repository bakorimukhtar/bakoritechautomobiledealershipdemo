import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

let allUsers = [];
let session = null;

document.addEventListener("DOMContentLoaded", () => {
  const userJson = localStorage.getItem("user");
  if (!userJson) return (window.location.href = "../index.html");
  session = JSON.parse(userJson);

  const role = session.role || session.Role || "";
  const fullName = session.full_name || session.FullName || "";

  // (optional) keep guard just for UI
  if (role !== "Director") {
    alert("You are not allowed to access User Management.");
    return (window.location.href = "dashboard.html");
  }

  document.getElementById("user-fullname").textContent = fullName || "Director";
  document.getElementById("user-role").textContent = role || "Director";
  document.getElementById("user-initial").textContent = (fullName || "D").charAt(0).toUpperCase();

  initMobileSidebar();

  document.getElementById("BtnNewUser")?.addEventListener("click", (e) => { e.preventDefault(); clearForm(); });
  document.getElementById("BtnClearForm")?.addEventListener("click", (e) => { e.preventDefault(); clearForm(); });
  document.getElementById("BtnSaveUser")?.addEventListener("click", (e) => { e.preventDefault(); saveUser(); });
  document.getElementById("BtnResetPassword")?.addEventListener("click", (e) => { e.preventDefault(); resetPassword(); });

  const search = document.getElementById("TxtSearchUsers");
  if (search) search.addEventListener("input", () => filterUsers(search.value.trim().toLowerCase()));

  loadUsers();
});

function initMobileSidebar() {
  const mobileToggle = document.getElementById("mobile-toggle");
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebar-overlay");
  if (!sidebar || !overlay) return;

  if (window.innerWidth < 1024) sidebar.classList.add("-translate-x-full");
  else sidebar.classList.remove("-translate-x-full");

  mobileToggle?.addEventListener("click", () => {
    sidebar.classList.toggle("-translate-x-full");
    overlay.classList.toggle("hidden");
  });

  overlay.addEventListener("click", () => {
    sidebar.classList.add("-translate-x-full");
    overlay.classList.add("hidden");
  });
}

function logout() {
  localStorage.removeItem("user");
  window.location.replace("../index.html");
}

async function loadUsers() {
  const tbody = document.getElementById("UsersTableBody");
  if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-gray-400 text-sm">Loading users...</td></tr>`;

  const { data, error } = await supabase
    .from("users")
    .select("id, full_name, username, email, role, allow_web_access, last_modified")
    .order("id", { ascending: true });

  if (error) {
    console.error(error);
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-red-500 text-sm">${error.message}</td></tr>`;
    return;
  }

  allUsers = data || [];
  renderUsers(allUsers);
}

function renderUsers(list) {
  const tbody = document.getElementById("UsersTableBody");
  const countEl = document.getElementById("UsersCount");
  if (countEl) countEl.textContent = String(list.length);
  if (!tbody) return;

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-gray-400 text-sm">No users found</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map((u) => {
    const webAllowed = !!u.allow_web_access;

    const webBadge = webAllowed
      ? `<span class="inline-flex items-center px-2 py-1 rounded-full bg-green-50 text-green-700 text-[11px] font-semibold"><i class="fas fa-check mr-1 text-[9px]"></i>Allowed</span>`
      : `<span class="inline-flex items-center px-2 py-1 rounded-full bg-gray-100 text-gray-600 text-[11px] font-semibold"><i class="fas fa-ban mr-1 text-[9px]"></i>Disabled</span>`;

    const safeName = String(u.full_name || "").replace(/'/g, "\\'");

    return `
      <tr class="hover:bg-gray-50 transition-colors">
        <td class="px-4 py-3 text-xs text-gray-500">${u.id}</td>
        <td class="px-4 py-3 font-semibold text-gray-900">${u.full_name ?? ""}</td>
        <td class="px-4 py-3 text-gray-700">${u.username ?? ""}</td>
        <td class="px-4 py-3 text-gray-500 text-[11px]">${u.email ?? ""}</td>
        <td class="px-4 py-3 text-gray-900 font-semibold">${u.role ?? ""}</td>
        <td class="px-4 py-3 text-center">${webBadge}</td>
        <td class="px-4 py-3 text-center">
          <div class="inline-flex items-center justify-end gap-1">
            <button class="w-7 h-7 rounded-md bg-gray-50 text-gray-600 hover:bg-gray-100 hover:text-black text-xs"
                    title="Edit user" onclick="editUser(${u.id})"><i class="fas fa-pen"></i></button>
            <button class="w-7 h-7 rounded-md bg-gray-50 text-gray-600 hover:bg-gray-100 hover:text-black text-xs"
                    title="Reset password" onclick="resetPasswordPrompt(${u.id})"><i class="fas fa-key"></i></button>
            <button class="w-7 h-7 rounded-md bg-gray-50 text-gray-600 hover:bg-gray-100 hover:text-red-600 text-xs"
                    title="Toggle web access" onclick="toggleWebAccess(${u.id})"><i class="fas fa-user-slash"></i></button>
            <button class="w-7 h-7 rounded-md bg-gray-50 text-gray-400 hover:bg-red-50 hover:text-red-600 text-xs"
                    title="Delete user" onclick="deleteUser(${u.id}, '${safeName}')"><i class="fas fa-trash"></i></button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function filterUsers(term) {
  if (!term) return renderUsers(allUsers);
  renderUsers(allUsers.filter((u) => {
    const full = (u.full_name ?? "").toLowerCase();
    const user = (u.username ?? "").toLowerCase();
    const email = (u.email ?? "").toLowerCase();
    const role = (u.role ?? "").toLowerCase();
    return full.includes(term) || user.includes(term) || email.includes(term) || role.includes(term);
  }));
}

function clearForm() {
  document.getElementById("UserId").value = "";
  document.getElementById("TxtFullName").value = "";
  document.getElementById("TxtUsername").value = "";
  document.getElementById("TxtEmail").value = "";
  document.getElementById("CmbRole").value = "";
  document.getElementById("ChkWebAccess").checked = false;
  document.getElementById("TxtPassword").value = "";
  document.getElementById("FormMode").textContent = "New";
  document.getElementById("BtnResetPassword").classList.add("hidden");
}

function editUser(id) {
  const u = allUsers.find((x) => Number(x.id) === Number(id));
  if (!u) return;

  document.getElementById("UserId").value = u.id;
  document.getElementById("TxtFullName").value = u.full_name || "";
  document.getElementById("TxtUsername").value = u.username || "";
  document.getElementById("TxtEmail").value = u.email || "";
  document.getElementById("CmbRole").value = u.role || "";
  document.getElementById("ChkWebAccess").checked = !!u.allow_web_access;
  document.getElementById("TxtPassword").value = "";
  document.getElementById("FormMode").textContent = "Edit";
  document.getElementById("BtnResetPassword").classList.remove("hidden");
}

async function saveUser() {
  const idRaw = document.getElementById("UserId").value || "";
  const id = idRaw ? Number(idRaw) : null;

  const full_name = document.getElementById("TxtFullName").value.trim();
  const username = document.getElementById("TxtUsername").value.trim();
  const email = document.getElementById("TxtEmail").value.trim().toLowerCase();
  const role = document.getElementById("CmbRole").value;
  const allow_web_access = document.getElementById("ChkWebAccess").checked;
  const password = document.getElementById("TxtPassword").value;

  if (!full_name || !username || !email || !role) return alert("Full name, username, email and role are required.");
  if (!id && !password) return alert("Initial password is required for a new user.");

  // Prototype-only: store password directly (BAD for production)
  // Better prototype: store password_hash = password (still insecure)
  const payload = {
    full_name,
    username,
    email,
    role,
    allow_web_access,
    password_hash: password ? password : null,
    last_modified: new Date().toISOString(),
  };

  let res;
  if (!id) {
    res = await supabase.from("users").insert(payload);
  } else {
    // don’t overwrite password_hash if password is blank
    if (!password) delete payload.password_hash;
    res = await supabase.from("users").update(payload).eq("id", id);
  }

  if (res.error) {
    console.error(res.error);
    return alert(res.error.message);
  }

  clearForm();
  await loadUsers();
}

function resetPasswordPrompt(id) {
  const newPwd = prompt("Enter new password for this user:");
  if (!newPwd) return;
  resetPassword(id, newPwd);
}

async function resetPassword(idParam, newPwdParam) {
  const idRaw = idParam || document.getElementById("UserId").value;
  if (!idRaw) return alert("Select a user first.");

  const id = Number(idRaw);
  const newPassword = newPwdParam || prompt("Enter new password:");
  if (!newPassword) return;

  const { error } = await supabase
    .from("users")
    .update({ password_hash: newPassword, last_modified: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    console.error(error);
    return alert(error.message);
  }

  alert("Password reset successfully.");
  document.getElementById("TxtPassword").value = "";
}

async function toggleWebAccess(id) {
  const u = allUsers.find((x) => Number(x.id) === Number(id));
  if (!u) return;

  const { error } = await supabase
    .from("users")
    .update({ allow_web_access: !u.allow_web_access, last_modified: new Date().toISOString() })
    .eq("id", Number(id));

  if (error) {
    console.error(error);
    return alert(error.message);
  }

  await loadUsers();
}

async function deleteUser(id, name) {
  const confirmed = confirm(`Delete user?\n\nID: ${id}\nName: ${name || ""}`);
  if (!confirmed) return;

  const { error } = await supabase.from("users").delete().eq("id", Number(id));
  if (error) {
    console.error(error);
    return alert(error.message);
  }

  await loadUsers();
}

window.logout = logout;
window.editUser = editUser;
window.resetPasswordPrompt = resetPasswordPrompt;
window.toggleWebAccess = toggleWebAccess;
window.deleteUser = deleteUser;
