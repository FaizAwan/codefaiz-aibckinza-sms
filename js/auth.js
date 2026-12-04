/* ==========================================================
   auth.js - Login, logout, password hashing and roles.
   Passwords are NEVER stored as plain text. We store a
   SHA-256 hash (with a salt) made with the Web Crypto API.
   ========================================================== */
const Auth = (() => {
  const SESSION_KEY = "sms_session_v1";

  // Turn a password into a SHA-256 hex string using salt + password
  async function hashPassword(password, salt) {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(salt + ":" + password);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");
  }

  // Random salt so two users with the same password get different hashes
  function makeSalt() {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr).map(b => b.toString(16).padStart(2, "0")).join("");
  }

  async function createUser({ username, password, role, name, linkedId = null }) {
    const salt = makeSalt();
    const hash = await hashPassword(password, salt);
    return DB.insert("users", { username, role, name, linkedId, salt, hash });
  }

  // Creates the demo accounts on first run
  async function seedDemoUsers() {
    if (DB.all("users").length > 0) return;
    await createUser({ username: "admin", password: "admin123", role: "admin", name: "Principal Admin" });
    await createUser({ username: "teacher1", password: "teacher123", role: "teacher", name: "Ms. Sarah Khan", linkedId: null });
    await createUser({ username: "student1", password: "student123", role: "student", name: "Ali Ahmed", linkedId: null });
    await createUser({ username: "parent1", password: "parent123", role: "parent", name: "Mr. Ahmed Khan", linkedId: null });
  }

  async function login(username, password) {
    const user = DB.all("users").find(u => u.username === username.trim());
    if (!user) return { ok: false, message: "Invalid username or password." };
    const hash = await hashPassword(password, user.salt);
    if (hash !== user.hash) return { ok: false, message: "Invalid username or password." };
    const session = { userId: user.id, role: user.role, name: user.name, at: Date.now() };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return { ok: true, session };
  }

  function current() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY));
    } catch { return null; }
  }

  function logout() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  // Role check helper: used before every screen
  function can(role) {
    const s = current();
    return !!s && (Array.isArray(role) ? role.includes(s.role) : s.role === role);
  }

  return { seedDemoUsers, createUser, login, current, logout, can, hashPassword };
})();