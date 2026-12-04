/* ==========================================================
   ui.js - Shared helpers: toast, modal, table, escaping,
   formatting money & dates, and CSV-free print report.
   ========================================================== */
const UI = (() => {
  // Escape text so user input can't inject HTML
  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function money(n) {
    return "Rs. " + Number(n || 0).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function percent(n) {
    return (Math.round(n * 100) / 100).toFixed(2) + "%";
  }

  function toast(message, type = "") {
    const t = document.getElementById("toast");
    t.textContent = message;
    t.className = "toast " + type;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => t.classList.add("hidden"), 2600);
  }

  // Modal form: fields = [{name,label,type,options?,required?,value?}]
  // onSubmit(values) returns true to close the modal
  function openModal(title, fields, values, onSubmit) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const inputs = fields.map(f => {
      const val = values?.[f.name] ?? f.value ?? "";
      let control;
      if (f.type === "select") {
        control = `<select name="${f.name}" ${f.required ? "required" : ""}>
          <option value="">-- Select --</option>
          ${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(val) ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
        </select>`;
      } else if (f.type === "textarea") {
        control = `<textarea name="${f.name}" rows="3">${esc(val)}</textarea>`;
      } else {
        control = `<input type="${f.type || "text"}" name="${f.name}" value="${esc(val)}" ${f.required ? "required" : ""} ${f.step ? `step="${f.step}"` : ""} ${f.min !== undefined ? `min="${f.min}"` : ""}>`;
      }
      return `<label>${esc(f.label)}${control}</label>`;
    }).join("");

    backdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <h3>${esc(title)}</h3>
        <form>
          <div class="form-grid">${inputs}</div>
          <p class="error" data-err></p>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    backdrop.querySelector("[data-cancel]").onclick = close;
    backdrop.addEventListener("click", e => { if (e.target === backdrop) close(); });
    backdrop.querySelector("form").onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const out = {};
      fields.forEach(f => {
        const raw = fd.get(f.name);
        if (f.type === "number") out[f.name] = raw === "" ? "" : Number(raw);
        else out[f.name] = typeof raw === "string" ? raw.trim() : raw;
      });
      const errBox = backdrop.querySelector("[data-err]");
      const result = onSubmit(out);
      if (result === true) close();
      else if (typeof result === "string") errBox.textContent = result;
    };
    const first = backdrop.querySelector("input,select,textarea");
    if (first) first.focus();
  }

  function confirmBox(message, onYes) {
    if (window.confirm(message)) onYes();
  }

  // Build a table from column definitions
  // columns: [{key, label, render?(row)}], rows: array
  function table(columns, rows, actionsRender) {
    if (!rows.length) return `<p class="muted">No records found.</p>`;
    return `
      <div class="table-wrap"><table>
        <thead><tr>${columns.map(c => `<th>${esc(c.label)}</th>`).join("")}${actionsRender ? "<th>Actions</th>" : ""}</tr></thead>
        <tbody>
          ${rows.map(row => `<tr>
            ${columns.map(c => `<td>${c.render ? c.render(row) : esc(row[c.key])}</td>`).join("")}
            ${actionsRender ? `<td class="actions">${actionsRender(row)}</td>` : ""}
          </tr>`).join("")}
        </tbody>
      </table></div>`;
  }

  // Simple text match across chosen fields
  function matches(row, query, keys) {
    if (!query) return true;
    const q = query.toLowerCase();
    return keys.some(k => String(row[k] ?? "").toLowerCase().includes(q));
  }

  // Open a printable window with a report body
  function printReport(title, bodyHtml) {
    const school = DB.get().settings.schoolName;
    const w = window.open("", "_blank");
    if (!w) { toast("Allow pop-ups to print.", "error"); return; }
    w.document.write(`<!DOCTYPE html><html><head><title>${esc(title)}</title>
      <style>
        body{font-family:Arial,sans-serif;padding:24px;color:#111}
        h2,h3{margin:4px 0} .head{text-align:center;border-bottom:2px solid #111;margin-bottom:14px;padding-bottom:8px}
        table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
        th,td{border:1px solid #999;padding:6px;text-align:left}
        th{background:#eee} .card{border:2px solid #111;padding:14px;margin-bottom:16px;page-break-inside:avoid}
        .right{text-align:right} .bold{font-weight:bold}
      </style></head><body>
      <div class="head"><h2>${esc(school)}</h2><div>${esc(title)}</div></div>
      ${bodyHtml}
      <script>window.onload=function(){window.print();}<\/script>
      </body></html>`);
    w.document.close();
  }

  return { esc, money, percent, toast, openModal, confirmBox, table, matches, printReport };
})();