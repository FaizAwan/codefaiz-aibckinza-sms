/* ==========================================================
   db.js - Data layer. All data lives in localStorage.
   Tables: users, students, classes, attendance, fees, exams, results
   ========================================================== */
const DB = (() => {
  const KEY = "sms_db_v1";

  const emptyDB = () => ({
    users: [],
    students: [],
    classes: [],
    attendance: [],
    fees: [],
    exams: [],
    results: [],
    settings: { schoolName: "Greenfield High School" },
    seq: { students: 0, classes: 0, attendance: 0, fees: 0, exams: 0, results: 0, users: 0 }
  });

  let data = null;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      data = raw ? JSON.parse(raw) : emptyDB();
    } catch (e) {
      data = emptyDB();
    }
    return data;
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  function get() {
    if (!data) load();
    return data;
  }

  // Create a new record in a table with an auto-increment id
  function insert(table, record) {
    const d = get();
    d.seq[table] = (d.seq[table] || 0) + 1;
    const row = { id: d.seq[table], ...record };
    d[table].push(row);
    save();
    return row;
  }

  function update(table, id, changes) {
    const d = get();
    const row = d[table].find(r => r.id === id);
    if (!row) return null;
    Object.assign(row, changes);
    save();
    return row;
  }

  function remove(table, id) {
    const d = get();
    const before = d[table].length;
    d[table] = d[table].filter(r => r.id !== id);
    save();
    return d[table].length < before;
  }

  function find(table, id) {
    return get()[table].find(r => r.id === id) || null;
  }

  function all(table) {
    return get()[table];
  }

  function reset() {
    data = emptyDB();
    save();
  }

  return { get, save, insert, update, remove, find, all, reset };
})();