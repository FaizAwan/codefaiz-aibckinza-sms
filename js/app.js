/* ==========================================================
   app.js - Starts the app, handles login, builds the menu
   and only shows pages that the logged-in role is allowed to see.
   ========================================================== */
(function () {
  // Each page: id, label, role list allowed, render function
  const PAGES = [
    { id: "dashboard",  label: "🏠 Dashboard",       roles: ["admin", "teacher", "student", "parent"], render: Modules.dashboard },
    { id: "students",   label: "🧑‍🎓 Admissions",      roles: ["admin", "teacher"],                      render: Modules.studentsPage },
    { id: "classes",    label: "🏫 Classes",         roles: ["admin", "teacher"],                      render: Modules.classesPage },
    { id: "attendance", label: "📅 Attendance",      roles: ["admin", "teacher", "student", "parent"], render: Modules.attendancePage },
    { id: "fees",       label: "💰 Fees & Challans", roles: ["admin", "student", "parent"],            render: Modules.feesPage },
    { id: "exams",      label: "📝 Exams",           roles: ["admin", "teacher"],                      render: Modules.examsPage },
    { id: "results",    label: "📊 Results",         roles: ["admin", "teacher", "student", "parent"], render: Modules.resultsPage },
    { id: "users",      label: "👥 Users",           roles: ["admin"],                                 render: Modules.usersPage },
    { id: "settings",   label: "⚙️ Settings",        roles: ["admin"],                                 render: Modules.settingsPage }
  ];

  const $ = sel => document.querySelector(sel);
  let currentPage = null;

  function showLogin() {
    $("#login-screen").classList.remove("hidden");
    $("#app").classList.add("hidden");
  }

  function showApp() {
    $("#login-screen").classList.add("hidden");
    $("#app").classList.remove("hidden");
    const s = Auth.current();
    $("#user-info").innerHTML = `<b>${UI.esc(s.name)}</b><br><span class="muted" style="color:#94a3b8">${UI.esc(s.role)}</span>`;
    $("#settings-hint") && null;
    buildNav();
    const first = PAGES.find(p => p.roles.includes(s.role));
    navigate(first.id);
  }

  function buildNav() {
    const s = Auth.current();
    $("#nav").innerHTML = PAGES
      .filter(p => p.roles.includes(s.role))
      .map(p => `<button class="nav-btn" data-page="${p.id}">${p.label}</button>`)
      .join("");
    $("#nav").querySelectorAll(".nav-btn").forEach(b => {
      b.onclick = () => {
        navigate(b.dataset.page);
        $("#sidebar").classList.remove("open");
      };
    });
  }

  // Security check: a role can only open pages in its own list
  function navigate(id) {
    const s = Auth.current();
    const page = PAGES.find(p => p.id === id);
    if (!s || !page || !page.roles.includes(s.role)) {
      UI.toast("You do not have access to this page.", "error");
      return;
    }
    currentPage = id;
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.page === id));
    $("#page-title").textContent = page.label.replace(/^\S+\s/, "");
    const container = $("#page");
    container.innerHTML = "";
    page.render(container);
  }

  // Menu toggle for phones
  $("#menu-toggle").onclick = () => $("#sidebar").classList.toggle("open");

  // Login
  $("#login-form").onsubmit = async e => {
    e.preventDefault();
    const u = $("#login-username").value;
    const p = $("#login-password").value;
    const result = await Auth.login(u, p);
    if (!result.ok) {
      $("#login-error").textContent = result.message;
      return;
    }
    $("#login-error").textContent = "";
    $("#login-form").reset();
    showApp();
  };

  // Logout
  $("#logout-btn").onclick = () => {
    Auth.logout();
    showLogin();
  };

  // Start: seed demo accounts on first run, then decide what to show
  (async function init() {
    await Auth.seedDemoUsers();
    if (Auth.current()) showApp();
    else showLogin();
  })();
})();