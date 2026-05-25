import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import bcrypt from "https://esm.sh/bcryptjs@2.4.3";

const SUPABASE_URL = "https://hpribekyiveubksebcku.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kolOYXearayxj2JGUJ9AIw_4EU2pcNh";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const identifierEl =
    document.getElementById("identifier") || document.getElementById("email");

  const identifier = (identifierEl?.value || "").trim();
  const password = document.getElementById("password").value;

  const errorDisplay = document.getElementById("errorMessage");
  const submitBtn = document.getElementById("submitBtn") || e.target.querySelector("button");

  errorDisplay.classList.add("hidden");
  errorDisplay.textContent = "";

  const originalBtnText = submitBtn.textContent;
  submitBtn.disabled = true;
  submitBtn.textContent = "Authenticating...";

  try {
    if (!identifier || !password) throw new Error("Enter username/email and password.");

    const ident = identifier.trim();
    const isEmail = ident.includes("@");

    const base = supabase
      .from("users")
      .select("id, full_name, username, email, role, allow_web_access, password_hash")
      .limit(1);

    const { data: user, error } = isEmail
      ? await base.eq("email", ident.toLowerCase()).maybeSingle()
      : await base.eq("username", ident).maybeSingle();

    if (error) throw error;
    if (!user) throw new Error("Invalid username/email or password.");

    if (user.allow_web_access === false) {
      throw new Error("Web access disabled for this account.");
    }

    const stored = String(user.password_hash || "");

    // Allow both:
    // A) plain text stored (prototype) => direct match
    // B) bcrypt stored => bcrypt compare
    let ok = false;

    if (stored && stored === password) ok = true;

    if (!ok && stored) {
      // If migrated from PHP password_hash(), hashes may start with $2y$
      const normalizedHash = stored.replace(/^\$2y\$/, "$2b$");

      try {
        ok = await bcrypt.compare(String(password), normalizedHash);
      } catch {
        // If stored is not a bcrypt string, compare() may throw; ignore.
        ok = false;
      }
    }

    if (!ok) throw new Error("Invalid username/email or password.");

    localStorage.setItem("user", JSON.stringify({
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      email: user.email,
      role: user.role,
      allow_web_access: user.allow_web_access,
    }));

    window.location.href = "/dashboard/dashboard.html";
  } catch (err) {
    console.error("Login Error:", err);
    errorDisplay.textContent = err?.message || "Server communication error. Please try again.";
    errorDisplay.classList.remove("hidden");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalBtnText;
  }
});
