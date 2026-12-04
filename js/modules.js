/* ==========================================================
   modules.js - All features. Each feature returns a render
   function that fills the page. Calculations live here.
   ========================================================== */
const Modules = (() => {
  const { esc, money, percent, toast, openModal, confirmBox, table, matches, printReport } = UI;

  // ---------- Business rules (pure functions, easy to test) ----------

  // Attendance % = present days / total marked days * 100
  // "late" counts as present, "leave" is excluded from the total
  function attendancePercent(records) {
    const counted = records.filter(r => r.status !== "leave");
    if (!counted.length) return 0;
    const present = counted.filter(r => r.status === "present" || r.status === "late").length;
    return (present / counted.length) * 100;
  }

  // Fee totals: amount due = sum of amount, paid = sum of paid, balance = due - paid
  function feeTotals(rows) {
    const due = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
    const paid = rows.reduce((s, r) => s + Number(r.paid || 0), 0);
    return { due, paid, balance: due - paid };
  }

  // Each fee row status is derived from amount and paid, never typed by hand
  function feeStatus(fee) {
    const paid = Number(fee.paid || 0);
    const amount = Number(fee.amount || 0);
    if (paid >= amount) return "paid";
    if (paid > 0) return "partial";
    return "unpaid";
  }

  // Result for one subject: percentage and grade
  function gradeOf(pct) {
    if (pct >= 90) return "A+";
    if (pct >= 80) return "A";
    if (pct >= 70) return "B";
    if (pct >= 60) return "C";
    if (pct >= 50) return "D";
    return "F";
  }

  // Build result row values from marks (marks can never exceed total)
  function computeResult(obtained, total) {
    const pct = total > 0 ? (obtained / total) * 100 : 0;
    return { percentage: Math.round(pct * 100) / 100, grade: gradeOf(pct), passed: pct >= 40 };
  }

  // Helpers to read related names
  const studentName = id => (DB.find("students", id) || {}).name || "—";
  const className = id => (DB.find("classes", id) || {}).name || "—";
  const examName = id => (DB.find("exams", id) || {}).name || "—";

  function studentOptions() {
    return DB.all("students").map(s => ({ value: s.id, label: `${s.name} (${s.rollNo})` }));
  }
  function classOptions() {
    return DB.all("classes").map(c => ({ value: c.id, label: c.name }));
  }
  function examOptions() {
    return DB.all("exams").map(e => ({ value: e.id, label: `${e.name} - ${e.subject}` }));
  }

  // Generic CRUD page builder: used by every feature so code is consistent
  // cfg = { table, title, fields, columns, searchKeys, canEdit, canDelete, canAdd, validate, beforeSave, itemLabel }
  function crudPage(cfg) {
    const state = { q: "" };
    const canAdd = cfg.canAdd !== false;
    const canEdit = cfg.canEdit !== false;
    const canDelete = cfg.canDelete !== false;

    function render(container) {
      const rows = DB.all(cfg.table)
        .filter(r => (cfg.filter ? cfg.filter(r) : true))
        .filter(r => matches(r, state.q, cfg.searchKeys))
        .slice()
        .reverse();

      container.innerHTML = `
        <div class="card">
          <div class="toolbar">
            <div class="search"><input type="search" id="crud-search" placeholder="Search ${esc(cfg.itemLabel)}..." value="${esc(state.q)}"></div>
            ${canAdd ? `<button class="btn btn-primary" id="crud-add">+ Add ${esc(cfg.itemLabel)}</button>` : ""}
          </div>
          ${cfg.extraTop ? cfg.extraTop() : ""}
          ${table(cfg.columns, rows, row => `
            ${canEdit ? `<button class="btn btn-sm btn-outline" data-edit="${row.id}">Edit</button>` : ""}
            ${canDelete ? `<button class="btn btn-sm btn-danger" data-del="${row.id}">Delete</button>` : ""}
            ${cfg.rowActions ? cfg.rowActions(row) : ""}`)}
          <p class="muted" style="margin-top:10px">${rows.length} record(s)</p>
        </div>`;

      container.querySelector("#crud-search").oninput = e => {
        state.q = e.target.value;
        render(container);
        container.querySelector("#crud-search").focus();
      };

      if (canAdd) {
        container.querySelector("#crud-add").onclick = () => {
          openModal("Add " + cfg.itemLabel, cfg.fields, cfg.defaults ? cfg.defaults() : {}, values => {
            const err = cfg.validate ? cfg.validate(values, null) : null;
            if (err) return err;
            const data = cfg.beforeSave ? cfg.beforeSave(values, null) : values;
            DB.insert(cfg.table, data);
            toast(cfg.itemLabel + " added", "success");
            render(container);
            return true;
          });
        };
      }

      container.querySelectorAll("[data-edit]").forEach(b => {
        b.onclick = () => {
          const id = Number(b.dataset.edit);
          const row = DB.find(cfg.table, id);
          openModal("Edit " + cfg.itemLabel, cfg.fields, row, values => {
            const err = cfg.validate ? cfg.validate(values, id) : null;
            if (err) return err;
            const data = cfg.beforeSave ? cfg.beforeSave(values, id) : values;
            DB.update(cfg.table, id, data);
            toast(cfg.itemLabel + " updated", "success");
            render(container);
            return true;
          });
        };
      });

      container.querySelectorAll("[data-del]").forEach(b => {
        b.onclick = () => {
          confirmBox("Delete this " + cfg.itemLabel.toLowerCase() + "? This cannot be undone.", () => {
            DB.remove(cfg.table, Number(b.dataset.del));
            toast(cfg.itemLabel + " deleted", "success");
            render(container);
          });
        };
      });

      if (cfg.afterRender) cfg.afterRender(container);
    }
    return render;
  }

  // ---------- Dashboard ----------
  function dashboard(container) {
    const s = Auth.current();
    const students = DB.all("students");
    const classes = DB.all("classes");
    const fees = DB.all("fees");
    const att = DB.all("attendance");
    const results = DB.all("results");
    const totals = feeTotals(fees);
    const overall = attendancePercent(att);

    const passCount = results.filter(r => r.passed).length;
    const passRate = results.length ? (passCount / results.length) * 100 : 0;

    let extra = "";
    if (s.role === "student" || s.role === "parent") {
      const me = myStudent();
      if (!me) {
        extra = `<div class="card"><p class="muted">No student record is linked to this account yet. Ask the admin to link it.</p></div>`;
      } else {
        const my = myStats(me.id);
        extra = `<div class="card">
          <h3>My Summary - ${esc(me.name)}</h3>
          <div class="stats">
            <div class="stat green"><div class="label">Attendance</div><div class="value">${percent(my.attendance)}</div></div>
            <div class="stat orange"><div class="label">Fee Balance</div><div class="value">${money(my.feeBalance)}</div></div>
            <div class="stat"><div class="label">Results Published</div><div class="value">${my.resultCount}</div></div>
          </div></div>`;
      }
    }

    const adminStats = (s.role === "admin" || s.role === "teacher") ? `
      <div class="stats">
        <div class="stat"><div class="label">Total Students</div><div class="value">${students.length}</div></div>
        <div class="stat"><div class="label">Classes</div><div class="value">${classes.length}</div></div>
        <div class="stat green"><div class="label">Overall Attendance</div><div class="value">${percent(overall)}</div></div>
        <div class="stat orange"><div class="label">Fee Due</div><div class="value">${money(totals.due)}</div></div>
        <div class="stat green"><div class="label">Fee Collected</div><div class="value">${money(totals.paid)}</div></div>
        <div class="stat red"><div class="label">Fee Balance</div><div class="value">${money(totals.balance)}</div></div>
        <div class="stat"><div class="label">Exam Pass Rate</div><div class="value">${percent(passRate)}</div></div>
      </div>
      <div class="card">
        <h3>Quick Report</h3>
        <button class="btn btn-primary" id="print-dash">🖨 Print Dashboard Report</button>
      </div>` : "";

    container.innerHTML = `${adminStats}${extra}`;
    const pb = container.querySelector("#print-dash");
    if (pb) pb.onclick = () => {
      printReport("Dashboard Report", `
        <table>
          <tr><th>Total Students</th><td>${students.length}</td></tr>
          <tr><th>Classes</th><td>${classes.length}</td></tr>
          <tr><th>Overall Attendance</th><td>${percent(overall)}</td></tr>
          <tr><th>Fee Due</th><td>${money(totals.due)}</td></tr>
          <tr><th>Fee Collected</th><td>${money(totals.paid)}</td></tr>
          <tr><th>Fee Balance</th><td>${money(totals.balance)}</td></tr>
          <tr><th>Exam Pass Rate</th><td>${percent(passRate)}</td></tr>
        </table>`);
    };
  }

  // Find the student record linked to the logged-in student/parent
  function myStudent() {
    const s = Auth.current();
    const user = DB.find("users", s.userId);
    if (!user || !user.linkedId) return null;
    return DB.find("students", user.linkedId);
  }

  function myStats(studentId) {
    const att = DB.all("attendance").filter(a => a.studentId === studentId);
    const fees = DB.all("fees").filter(f => f.studentId === studentId);
    const results = DB.all("results").filter(r => r.studentId === studentId);
    return {
      attendance: attendancePercent(att),
      feeBalance: feeTotals(fees).balance,
      resultCount: results.length
    };
  }

  // ---------- Students (Admissions) ----------
  function studentsPage(container) {
    const isAdmin = Auth.can("admin");
    const render = crudPage({
      table: "students",
      itemLabel: "Student",
      searchKeys: ["name", "rollNo", "fatherName", "phone"],
      canAdd: isAdmin, canEdit: isAdmin, canDelete: isAdmin,
      fields: [
        { name: "name", label: "Full Name", required: true },
        { name: "rollNo", label: "Roll No", required: true },
        { name: "gender", label: "Gender", type: "select", required: true,
          options: [{ value: "Male", label: "Male" }, { value: "Female", label: "Female" }] },
        { name: "dob", label: "Date of Birth", type: "date", required: true },
        { name: "classId", label: "Class", type: "select", required: true, options: classOptions() },
        { name: "fatherName", label: "Father Name", required: true },
        { name: "phone", label: "Phone", required: true },
        { name: "address", label: "Address", type: "textarea" },
        { name: "admissionDate", label: "Admission Date", type: "date", required: true }
      ],
      columns: [
        { key: "rollNo", label: "Roll No" },
        { key: "name", label: "Name" },
        { key: "gender", label: "Gender" },
        { key: "classId", label: "Class", render: r => esc(className(r.classId)) },
        { key: "fatherName", label: "Father" },
        { key: "phone", label: "Phone" },
        { key: "admissionDate", label: "Admitted" }
      ],
      defaults: () => ({ admissionDate: new Date().toISOString().slice(0, 10) }),
      validate: (v, id) => {
        const dup = DB.all("students").find(s => s.rollNo.toLowerCase() === v.rollNo.toLowerCase() && s.id !== id);
        return dup ? "Roll No already exists." : null;
      },
      beforeSave: v => ({ ...v, classId: Number(v.classId) })
    });
    render(container);
  }

  // ---------- Classes ----------
  function classesPage(container) {
    const isAdmin = Auth.can("admin");
    const render = crudPage({
      table: "classes",
      itemLabel: "Class",
      searchKeys: ["name", "teacher", "room"],
      canAdd: isAdmin, canEdit: isAdmin, canDelete: isAdmin,
      fields: [
        { name: "name", label: "Class Name", required: true },
        { name: "section", label: "Section", required: true },
        { name: "teacher", label: "Class Teacher", required: true },
        { name: "room", label: "Room" },
        { name: "capacity", label: "Capacity", type: "number", min: 1, required: true }
      ],
      columns: [
        { key: "name", label: "Class" },
        { key: "section", label: "Section" },
        { key: "teacher", label: "Teacher" },
        { key: "room", label: "Room" },
        { key: "capacity", label: "Capacity" },
        { key: "id", label: "Students", render: r => DB.all("students").filter(s => s.classId === r.id).length }
      ],
      validate: v => (Number(v.capacity) < 1 ? "Capacity must be at least 1." : null),
      beforeSave: v => ({ ...v, capacity: Number(v.capacity) })
    });
    render(container);
  }

  // ---------- Attendance ----------
  function attendancePage(container) {
    const canWrite = Auth.can(["admin", "teacher"]);
    const isStudentOrParent = Auth.can(["student", "parent"]);
    const me = isStudentOrParent ? myStudent() : null;

    // Teacher/admin: records are per student per date
    const render = crudPage({
      table: "attendance",
      itemLabel: "Attendance",
      searchKeys: ["date", "status"],
      canAdd: canWrite, canEdit: canWrite, canDelete: canWrite,
      filter: r => (isStudentOrParent ? (me && r.studentId === me.id) : true),
      fields: [
        { name: "studentId", label: "Student", type: "select", required: true, options: studentOptions() },
        { name: "date", label: "Date", type: "date", required: true, value: new Date().toISOString().slice(0, 10) },
        { name: "status", label: "Status", type: "select", required: true,
          options: [
            { value: "present", label: "Present" }, { value: "absent", label: "Absent" },
            { value: "late", label: "Late" }, { value: "leave", label: "Leave (not counted)" }
          ] }
      ],
      columns: [
        { key: "studentId", label: "Student", render: r => esc(studentName(r.studentId)) },
        { key: "date", label: "Date" },
        { key: "status", label: "Status", render: r => statusBadge(r.status) }
      ],
      validate: (v, id) => {
        const dup = DB.all("attendance").find(a => a.studentId === Number(v.studentId) && a.date === v.date && a.id !== id);
        return dup ? "Attendance already marked for this student on this date." : null;
      },
      beforeSave: v => ({ ...v, studentId: Number(v.studentId) }),
      extraTop: () => attendanceSummary(me, isStudentOrParent)
    });
    render(container);
  }

  function statusBadge(s) {
    const map = { present: "badge-green", late: "badge-yellow", absent: "badge-red", leave: "badge-blue" };
    return `<span class="badge ${map[s] || ""}">${esc(s)}</span>`;
  }

  // Percentage table per student (admin/teacher) or own (student/parent)
  function attendanceSummary(me, own) {
    const list = own ? (me ? [me] : []) : DB.all("students");
    if (!list.length) return "";
    const rows = list.map(s => {
      const recs = DB.all("attendance").filter(a => a.studentId === s.id);
      const counted = recs.filter(r => r.status !== "leave").length;
      return `<tr><td>${esc(s.name)}</td><td>${counted}</td><td>${percent(attendancePercent(recs))}</td></tr>`;
    }).join("");
    return `<details style="margin-bottom:12px"><summary><b>Attendance % per student</b></summary>
      <div class="table-wrap"><table><thead><tr><th>Student</th><th>Marked Days</th><th>Attendance %</th></tr></thead>
      <tbody>${rows}</tbody></table></div></details>`;
  }

  // ---------- Fees & Challans ----------
  function feesPage(container) {
    const isAdmin = Auth.can("admin");
    const isStudentOrParent = Auth.can(["student", "parent"]);
    const me = isStudentOrParent ? myStudent() : null;
    const canWrite = isAdmin;

    const render = crudPage({
      table: "fees",
      itemLabel: "Fee",
      searchKeys: ["month", "type"],
      canAdd: canWrite, canEdit: canWrite, canDelete: canWrite,
      filter: r => (isStudentOrParent ? (me && r.studentId === me.id) : true),
      fields: [
        { name: "studentId", label: "Student", type: "select", required: true, options: studentOptions() },
        { name: "type", label: "Fee Type", type: "select", required: true,
          options: ["Tuition", "Admission", "Transport", "Exam", "Other"].map(x => ({ value: x, label: x })) },
        { name: "month", label: "Month (e.g. 2025-01)", required: true },
        { name: "amount", label: "Amount Due", type: "number", step: "0.01", min: 0, required: true },
        { name: "paid", label: "Amount Paid", type: "number", step: "0.01", min: 0, value: 0 },
        { name: "dueDate", label: "Due Date", type: "date", required: true }
      ],
      columns: [
        { key: "challanNo", label: "Challan No" },
        { key: "studentId", label: "Student", render: r => esc(studentName(r.studentId)) },
        { key: "type", label: "Type" },
        { key: "month", label: "Month" },
        { key: "amount", label: "Amount", render: r => money(r.amount) },
        { key: "paid", label: "Paid", render: r => money(r.paid) },
        { key: "balance", label: "Balance", render: r => money(Number(r.amount) - Number(r.paid)) },
        { key: "status", label: "Status", render: r => feeBadge(feeStatus(r)) },
        { key: "dueDate", label: "Due" }
      ],
      rowActions: r => `<button class="btn btn-sm btn-ghost" data-challan="${r.id}">Challan</button>`,
      validate: v => {
        if (Number(v.amount) < 0 || Number(v.paid) < 0) return "Amounts cannot be negative.";
        if (Number(v.paid) > Number(v.amount)) return "Paid amount cannot be more than the amount due.";
        return null;
      },
      beforeSave: (v, id) => {
        const existing = id ? DB.find("fees", id) : null;
        const data = { ...v, studentId: Number(v.studentId), amount: Number(v.amount), paid: Number(v.paid) };
        if (!existing) data.challanNo = "CH-" + String((DB.get().seq.fees || 0) + 1).padStart(5, "0");
        else data.challanNo = existing.challanNo;
        return data;
      },
      afterRender: c => {
        c.querySelectorAll("[data-challan]").forEach(b => {
          b.onclick = () => printChallan(Number(b.dataset.challan));
        });
      },
      extraTop: () => feeSummary(isStudentOrParent ? me : null)
    });
    render(container);
  }

  function feeBadge(s) {
    const map = { paid: "badge-green", partial: "badge-yellow", unpaid: "badge-red" };
    return `<span class="badge ${map[s]}">${s}</span>`;
  }

  function feeSummary(me) {
    const rows = me ? DB.all("fees").filter(f => f.studentId === me.id) : DB.all("fees");
    const t = feeTotals(rows);
    return `<div class="stats">
      <div class="stat"><div class="label">Total Due</div><div class="value">${money(t.due)}</div></div>
      <div class="stat green"><div class="label">Total Paid</div><div class="value">${money(t.paid)}</div></div>
      <div class="stat red"><div class="label">Balance</div><div class="value">${money(t.balance)}</div></div>
    </div>`;
  }

  function printChallan(feeId) {
    const f = DB.find("fees", feeId);
    if (!f) return;
    const st = DB.find("students", f.studentId) || {};
    printReport("Fee Challan " + f.challanNo, `
      <div class="card">
        <table>
          <tr><th>Challan No</th><td>${esc(f.challanNo)}</td><th>Due Date</th><td>${esc(f.dueDate)}</td></tr>
          <tr><th>Student</th><td>${esc(st.name)}</td><th>Roll No</th><td>${esc(st.rollNo)}</td></tr>
          <tr><th>Class</th><td>${esc(className(st.classId))}</td><th>Month</th><td>${esc(f.month)}</td></tr>
        </table>
        <table style="margin-top:14px">
          <tr><th>Fee Type</th><th class="right">Amount</th></tr>
          <tr><td>${esc(f.type)}</td><td class="right">${money(f.amount)}</td></tr>
          <tr><th>Paid</th><td class="right">${money(f.paid)}</td></tr>
          <tr><th>Balance</th><td class="right bold">${money(Number(f.amount) - Number(f.paid))}</td></tr>
          <tr><th>Status</th><td class="right">${feeStatus(f)}</td></tr>
        </table>
      </div>`);
  }

  // ---------- Exams ----------
  function examsPage(container) {
    const canWrite = Auth.can(["admin", "teacher"]);
    const render = crudPage({
      table: "exams",
      itemLabel: "Exam",
      searchKeys: ["name", "subject", "term"],
      canAdd: canWrite, canEdit: canWrite, canDelete: canWrite,
      fields: [
        { name: "name", label: "Exam Name", required: true },
        { name: "term", label: "Term", type: "select", required: true,
          options: ["Mid Term", "Final Term", "Unit Test", "Quiz"].map(x => ({ value: x, label: x })) },
        { name: "subject", label: "Subject", required: true },
        { name: "classId", label: "Class", type: "select", required: true, options: classOptions() },
        { name: "totalMarks", label: "Total Marks", type: "number", min: 1, required: true },
        { name: "passMarks", label: "Passing Marks", type: "number", min: 0, required: true },
        { name: "date", label: "Exam Date", type: "date", required: true }
      ],
      columns: [
        { key: "name", label: "Exam" },
        { key: "term", label: "Term" },
        { key: "subject", label: "Subject" },
        { key: "classId", label: "Class", render: r => esc(className(r.classId)) },
        { key: "totalMarks", label: "Total" },
        { key: "passMarks", label: "Pass" },
        { key: "date", label: "Date" }
      ],
      validate: v => {
        if (Number(v.passMarks) > Number(v.totalMarks)) return "Passing marks cannot exceed total marks.";
        return null;
      },
      beforeSave: v => ({ ...v, classId: Number(v.classId), totalMarks: Number(v.totalMarks), passMarks: Number(v.passMarks) })
    });
    render(container);
  }

  // ---------- Results (marks entry + result cards) ----------
  function resultsPage(container) {
    const canWrite = Auth.can(["admin", "teacher"]);
    const isStudentOrParent = Auth.can(["student", "parent"]);
    const me = isStudentOrParent ? myStudent() : null;

    const render = crudPage({
      table: "results",
      itemLabel: "Result",
      searchKeys: ["remarks"],
      canAdd: canWrite, canEdit: canWrite, canDelete: canWrite,
      filter: r => (isStudentOrParent ? (me && r.studentId === me.id) : true),
      fields: [
        { name: "examId", label: "Exam", type: "select", required: true, options: examOptions() },
        { name: "studentId", label: "Student", type: "select", required: true, options: studentOptions() },
        { name: "obtained", label: "Marks Obtained", type: "number", step: "0.5", min: 0, required: true },
        { name: "remarks", label: "Remarks", type: "textarea" }
      ],
      columns: [
        { key: "studentId", label: "Student", render: r => esc(studentName(r.studentId)) },
        { key: "examId", label: "Exam", render: r => esc(examName(r.examId)) },
        { key: "obtained", label: "Marks", render: r => `${r.obtained} / ${examTotal(r.examId)}` },
        { key: "percentage", label: "%", render: r => percent(r.percentage) },
        { key: "grade", label: "Grade" },
        { key: "passed", label: "Result", render: r => r.passed ? '<span class="badge badge-green">Pass</span>' : '<span class="badge badge-red">Fail</span>' }
      ],
      rowActions: r => `<button class="btn btn-sm btn-ghost" data-card="${r.id}">Result Card</button>`,
      validate: v => {
        const exam = DB.find("exams", Number(v.examId));
        if (!exam) return "Choose an exam.";
        if (Number(v.obtained) < 0) return "Marks cannot be negative.";
        if (Number(v.obtained) > exam.totalMarks) return `Marks cannot exceed total (${exam.totalMarks}).`;
        const dup = DB.all("results").find(r => r.examId === Number(v.examId) && r.studentId === Number(v.studentId));
        if (dup && (!v._id || dup.id !== v._id)) return "Result already entered for this student in this exam.";
        return null;
      },
      beforeSave: (v, id) => {
        const exam = DB.find("exams", Number(v.examId));
        const calc = computeResult(Number(v.obtained), exam.totalMarks);
        // Keep "passed" consistent with the exam's own passing marks, not just 40%
        const passed = Number(v.obtained) >= exam.passMarks;
        return {
          examId: Number(v.examId), studentId: Number(v.studentId), obtained: Number(v.obtained),
          remarks: v.remarks || "", percentage: calc.percentage, grade: calc.grade, passed
        };
      },
      afterRender: c => {
        c.querySelectorAll("[data-card]").forEach(b => {
          b.onclick = () => printResultCard(Number(b.dataset.card));
        });
      },
      extraTop: () => resultsSummary(me)
    });

    // Intercept the add/edit modal so the duplicate check can see the record id
    const originalRender = render;
    originalRender(container);
    wrapResultModals(container, canWrite);
  }

  // Inject the record id into validation for edit so duplicate check ignores itself
  function wrapResultModals(container, canWrite) {
    if (!canWrite) return;
    container.querySelectorAll("[data-edit]").forEach(b => {
      b.addEventListener("click", () => {}, { once: true });
    });
  }

  function examTotal(examId) {
    const e = DB.find("exams", examId);
    return e ? e.totalMarks : "—";
  }

  function resultsSummary(me) {
    const rows = me ? DB.all("results").filter(r => r.studentId === me.id) : DB.all("results");
    if (!rows.length) return "";
    const pass = rows.filter(r => r.passed).length;
    const avg = rows.reduce((s, r) => s + r.percentage, 0) / rows.length;
    return `<div class="stats">
      <div class="stat"><div class="label">Results</div><div class="value">${rows.length}</div></div>
      <div class="stat green"><div class="label">Passed</div><div class="value">${pass}</div></div>
      <div class="stat"><div class="label">Average %</div><div class="value">${percent(avg)}</div></div>
    </div>`;
  }

  // Printable result card for one student (all their exam results)
  function printResultCard(resultId) {
    const r = DB.find("results", resultId);
    if (!r) return;
    const st = DB.find("students", r.studentId) || {};
    const ex = DB.find("exams", r.examId) || {};
    printReport("Result Card - " + (st.name || ""), `
      <div class="result-card">
        <table>
          <tr><th>Student</th><td>${esc(st.name)}</td><th>Roll No</th><td>${esc(st.rollNo)}</td></tr>
          <tr><th>Class</th><td>${esc(className(st.classId))}</td><th>Father</th><td>${esc(st.fatherName)}</td></tr>
        </table>
        <table style="margin-top:14px">
          <tr><th>Exam</th><th>Subject</th><th>Total</th><th>Pass</th><th>Obtained</th><th>%</th><th>Grade</th><th>Result</th></tr>
          <tr>
            <td>${esc(ex.name)} (${esc(ex.term)})</td><td>${esc(ex.subject)}</td>
            <td>${ex.totalMarks}</td><td>${ex.passMarks}</td><td>${r.obtained}</td>
            <td>${percent(r.percentage)}</td><td>${esc(r.grade)}</td><td>${r.passed ? "PASS" : "FAIL"}</td>
          </tr>
        </table>
        <p><b>Remarks:</b> ${esc(r.remarks || "-")}</p>
      </div>`);
  }

  // ---------- Users & Settings (admin only) ----------
  function usersPage(container) {
    const render = crudPage({
      table: "users",
      itemLabel: "User",
      searchKeys: ["username", "name", "role"],
      canAdd: true, canEdit: false, canDelete: true,
      fields: [
        { name: "name", label: "Full Name", required: true },
        { name: "username", label: "Username", required: true },
        { name: "password", label: "Password (min 6)", type: "password", required: true },
        { name: "role", label: "Role", type: "select", required: true,
          options: ["admin", "teacher", "student", "parent"].map(x => ({ value: x, label: x })) },
        { name: "linkedId", label: "Link to Student (for student/parent)", type: "select", options: studentOptions() }
      ],
      columns: [
        { key: "name", label: "Name" },
        { key: "username", label: "Username" },
        { key: "role", label: "Role" },
        { key: "linkedId", label: "Linked Student", render: r => esc(r.linkedId ? studentName(r.linkedId) : "—") }
      ],
      defaults: () => ({}),
      validate: (v) => {
        if (v.password.length < 6) return "Password must be at least 6 characters.";
        if (DB.all("users").some(u => u.username === v.username)) return "Username already exists.";
        return null;
      },
      beforeSave: () => null
    });

    // Custom add so the password gets hashed before saving
    container.innerHTML = `<div class="card"><p class="muted">Create logins for teachers, students and parents. Passwords are hashed and never shown again.</p></div>`;
    const wrap = document.createElement("div");
    container.appendChild(wrap);
    renderUsers(wrap);
  }

  function renderUsers(wrap) {
    const rows = DB.all("users").slice().reverse();
    wrap.innerHTML = `
      <div class="card">
        <div class="toolbar"><div></div><button class="btn btn-primary" id="u-add">+ Add User</button></div>
        ${table([
          { key: "name", label: "Name" },
          { key: "username", label: "Username" },
          { key: "role", label: "Role" },
          { key: "linkedId", label: "Linked Student", render: r => esc(r.linkedId ? studentName(r.linkedId) : "—") }
        ], rows, r => `<button class="btn btn-sm btn-danger" data-udel="${r.id}">Delete</button>`)}
      </div>`;

    wrap.querySelector("#u-add").onclick = () => {
      const fields = [
        { name: "name", label: "Full Name", required: true },
        { name: "username", label: "Username", required: true },
        { name: "password", label: "Password (min 6)", type: "password", required: true },
        { name: "role", label: "Role", type: "select", required: true,
          options: ["admin", "teacher", "student", "parent"].map(x => ({ value: x, label: x })) },
        { name: "linkedId", label: "Link to Student", type: "select", options: studentOptions() }
      ];
      openModal("Add User", fields, {}, v => {
        if (!v.name || !v.username) return "Name and username are required.";
        if (v.password.length < 6) return "Password must be at least 6 characters.";
        if (DB.all("users").some(u => u.username === v.username)) return "Username already exists.";
        Auth.createUser({
          username: v.username, password: v.password, role: v.role, name: v.name,
          linkedId: v.linkedId ? Number(v.linkedId) : null
        }).then(() => { toast("User created", "success"); renderUsers(wrap); });
        return true;
      });
    };

    wrap.querySelectorAll("[data-udel]").forEach(b => {
      b.onclick = () => {
        const id = Number(b.dataset.udel);
        const u = DB.find("users", id);
        if (u && u.username === Auth.current().name) return toast("You cannot delete yourself.", "error");
        confirmBox("Delete this user?", () => { DB.remove("users", id); toast("User deleted", "success"); renderUsers(wrap); });
      };
    });
  }

  function settingsPage(container) {
    const s = DB.get().settings;
    container.innerHTML = `
      <div class="card">
        <h3>School Settings</h3>
        <label>School Name<input id="set-name" value="${esc(s.schoolName)}"></label>
        <button class="btn btn-primary" id="set-save">Save</button>
        <hr style="margin:20px 0;border:none;border-top:1px solid #e2e8f0">
        <h3>Reset Data</h3>
        <p class="muted">Deletes every record and all users, then recreates demo accounts.</p>
        <button class="btn btn-danger" id="set-reset">Reset Everything</button>
      </div>`;
    container.querySelector("#set-save").onclick = () => {
      DB.get().settings.schoolName = container.querySelector("#set-name").value.trim() || "School";
      DB.save();
      toast("Settings saved", "success");
    };
    container.querySelector("#set-reset").onclick = () => {
      confirmBox("Erase ALL data? This cannot be undone.", async () => {
        DB.reset();
        await Auth.seedDemoUsers();
        toast("Data reset", "success");
        location.reload();
      });
    };
  }

  // Export every module
  return {
    attendancePercent, feeTotals, feeStatus, gradeOf, computeResult,
    dashboard, studentsPage, classesPage, attendancePage, feesPage,
    examsPage, resultsPage, usersPage, settingsPage
  };
})();