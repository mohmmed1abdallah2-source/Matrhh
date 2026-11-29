"use strict";

const STORAGE_KEY = "matrah_erp_data_v1";
const FLEET_STORAGE_KEY = "matrah_erp_fleet_v1";
const CURRENCIES = { YER: "ريال يمني", SAR: "ريال سعودي", USD: "دولار أمريكي" };
const TYPES = { dispatch: "رد / توريد", receipt: "سند قبض", payment: "سند صرف" };
const $ = (id) => document.getElementById(id);
let records = loadRecords();
let vehicles = loadFleetArray("vehicles");
let drivers = loadFleetArray("drivers");
let fleetEntries = loadFleetArray("entries");
let selectedAccountName = null;

const INVENTORY_STORAGE_KEY = "matrah_erp_inventory_v1";
let stockMovements = loadStockMovements();
function loadStockMovements() {
  try {
    const value = JSON.parse(localStorage.getItem(INVENTORY_STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value.filter(isValidStockMovement) : [];
  } catch (error) { console.error("تعذر قراءة حركات المخزون", error); return []; }
}
function isValidStockMovement(m) {
  return m && typeof m.id === "string" && m.type === "stock_in" &&
    typeof m.item === "string" && m.item.trim() && typeof m.unit === "string" && m.unit.trim() &&
    Number.isFinite(m.qty) && m.qty > 0 && typeof m.date === "string" &&
    typeof m.note === "string";
}
function persistInventory() {
  try { localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(stockMovements)); return true; }
  catch (error) { notify("تعذر حفظ المخزون على هذا الجهاز."); console.error(error); return false; }
}
function inventoryKey(item, unit) { return item + "\\u0000" + unit; }
function calculateInventory() {
  const balances = new Map();
  const add = (item, unit, qty) => {
    const key = inventoryKey(item, unit);
    const old = balances.get(key) || { item, unit, qty: 0 };
    old.qty += qty; balances.set(key, old);
  };
  stockMovements.forEach(m => add(m.item, m.unit, m.qty));
  records.filter(r => r.type === "dispatch" && r.item && r.unit && Number.isFinite(Number(r.qty)))
    .forEach(r => add(r.item, r.unit, -Number(r.qty)));
  return [...balances.values()].sort((a,b)=>a.item.localeCompare(b.item,"ar") || a.unit.localeCompare(b.unit,"ar"));
}
function availableStock(item, unit) {
  return calculateInventory().find(x => x.item === item && x.unit === unit)?.qty || 0;
}
function renderInventory() {
  const balances = calculateInventory();
  $("inventoryList").innerHTML = balances.length ? balances.map(x =>
    '<article class="stock-balance"><div><strong>'+escapeHTML(x.item)+'</strong><small>الوحدة: '+escapeHTML(x.unit)+'</small></div><strong class="stock-qty '+(x.qty < 0 ? "low" : "")+'">'+escapeHTML(String(Number(x.qty.toFixed(3))))+' '+escapeHTML(x.unit)+'</strong></article>'
  ).join("") : '<p class="empty">لا توجد حركات مخزون بعد. سجّل رصيداً افتتاحياً من نموذج التوريد.</p>';
  $("stockHistoryBody").innerHTML = stockMovements.length ? stockMovements.slice().sort((a,b)=>String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date))).map(m =>
    '<tr><td>'+escapeHTML(m.date)+'</td><td>'+escapeHTML(m.item)+'</td><td>'+escapeHTML(m.unit)+'</td><td class="amount-positive">+'+escapeHTML(String(m.qty))+'</td><td>'+escapeHTML(m.note || "—")+'</td><td><button class="delete-btn" type="button" data-stock-delete="'+escapeHTML(m.id)+'">حذف</button></td></tr>'
  ).join("") : '<tr><td colspan="6" class="empty">لا توجد توريدات مسجلة.</td></tr>';
}


function loadRecords() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter(isValidRecord) : [];
  } catch (error) {
    console.error("تعذر قراءة البيانات المحلية", error);
    return [];
  }
}
function loadFleetArray(kind) {
  try {
    const data = JSON.parse(localStorage.getItem(FLEET_STORAGE_KEY) || "{}");
    const value = data[kind];
    return Array.isArray(value) ? value : [];
  } catch (error) {
    console.error("تعذر قراءة بيانات الأسطول", error);
    return [];
  }
}
function persistFleet() {
  try {
    localStorage.setItem(FLEET_STORAGE_KEY, JSON.stringify({ vehicles, drivers, entries: fleetEntries }));
    $("storageStatus").textContent = "تم حفظ بيانات الأسطول";
    return true;
  } catch (error) {
    $("storageStatus").textContent = "تعذر الحفظ";
    notify("تعذر حفظ بيانات الأسطول. صدّر نسخة احتياطية.");
    console.error(error);
    return false;
  }
}
function validVehicle(v) {
  return v && typeof v.id === "string" && typeof v.name === "string" && v.name.trim() &&
    typeof v.type === "string" && typeof v.plate === "string" && typeof v.owner === "string";
}
function validDriver(d) {
  return d && typeof d.id === "string" && typeof d.name === "string" && d.name.trim() &&
    typeof d.phone === "string" && typeof d.defaultVehicleId === "string";
}
function validFleetEntry(e) {
  return e && typeof e.id === "string" && ["fuel", "maintenance", "driverPayment", "matrahExpense"].includes(e.type) &&
    typeof e.date === "string" && typeof e.currency === "string" && Object.hasOwn(CURRENCIES,e.currency) &&
    Number.isSafeInteger(e.amountCents) && e.amountCents > 0 &&
    typeof e.vehicleId === "string" && typeof e.driverId === "string";
}
function saveFleetState() {
  if (persistFleet()) { renderAll(); return true; }
  return false;
}

function isValidRecord(r) {
  return r && typeof r === "object" && typeof r.id === "string" &&
    ["dispatch", "receipt", "payment"].includes(r.type) &&
    typeof r.customer === "string" && r.customer.trim().length > 0 && typeof r.currency === "string" &&
    Object.hasOwn(CURRENCIES, r.currency) && Number.isSafeInteger(r.amountCents) && r.amountCents >= 0 &&
    typeof r.date === "string";
}
function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    $("storageStatus").textContent = "تم الحفظ على الجهاز";
    return true;
  } catch (error) {
    $("storageStatus").textContent = "تعذر الحفظ";
    notify("تعذر حفظ البيانات. تحقق من مساحة المتصفح.");
    console.error(error);
    return false;
  }
}
function moneyToCents(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round((n + Number.EPSILON) * 100);
}
function fromCents(cents) { return cents / 100; }
function formatMoney(cents, currency) {
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(fromCents(cents)) + " " + (CURRENCIES[currency] || currency);
}
function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function makeId() {
  return globalThis.crypto?.randomUUID?.() || "r-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}
function notify(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => el.classList.remove("show"), 2600);
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}
function addRecord(data) {
  records.unshift({ id: makeId(), createdAt: new Date().toISOString(), ...data });
  if (!persist()) { records.shift(); return false; }
  renderAll();
  return true;
}

// الرصيد الموجب = عليه للمطراح، والسالب = له لدى المطراح.
// الرد يضيف مديونية، القبض يخفضها، والصرف للعميل يزيد ما يستحقه منه/يقلل مديونيته.
function getBalances() {
  const customers = new Map();
  for (const r of records) {
    const name = r.customer.trim();
    if (!name) continue;
    if (!customers.has(name)) customers.set(name, { name, site: "", currencies: {} });
    const c = customers.get(name);
    if (r.site) c.site = r.site;
    const old = c.currencies[r.currency] || 0;
    const delta = r.type === "dispatch" ? r.amountCents :
      r.type === "receipt" ? -r.amountCents : r.amountCents;
    c.currencies[r.currency] = old + delta;
  }
  return [...customers.values()].sort((a,b) => a.name.localeCompare(b.name, "ar"));
}
function sumByCurrency(type) {
  const totals = {};
  records.filter(r => !type || r.type === type).forEach(r => {
    totals[r.currency] = (totals[r.currency] || 0) + r.amountCents;
  });
  return totals;
}
function renderSummary() {
  const dispatchCount = records.filter(r => r.type === "dispatch").length;
  const dispatchTotals = sumByCurrency("dispatch");
  const receiptTotals = sumByCurrency("receipt");
  const cards = [
    ["عدد الردود", String(dispatchCount)],
    ...Object.keys(CURRENCIES).filter(c => dispatchTotals[c]).map(c => ["قيمة الردود · " + CURRENCIES[c], formatMoney(dispatchTotals[c], c)]),
    ...Object.keys(CURRENCIES).filter(c => receiptTotals[c]).map(c => ["المقبوض · " + CURRENCIES[c], formatMoney(receiptTotals[c], c)])
  ];
  $("summaryCards").innerHTML = cards.map(([label,value]) =>
    '<article class="stat"><span>' + escapeHTML(label) + '</span><strong>' + escapeHTML(value) + '</strong></article>'
  ).join("");
}
function renderCustomerOptions() {
  const names = [...new Set(records.map(r => r.customer.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ar"));
  $("customerOptions").innerHTML = names.map(n => '<option value="' + escapeHTML(n) + '"></option>').join("");
}
function renderBalances() {
  const query = ($("accountSearch").value || "").trim().toLocaleLowerCase();
  const customers = getBalances().filter(c => c.name.toLocaleLowerCase().includes(query));
  $("balancesList").innerHTML = customers.length ? customers.map(c => {
    const chips = Object.entries(c.currencies).sort(([a],[b])=>a.localeCompare(b)).map(([currency,balance]) => {
      const cls = balance > 0 ? "debt" : balance < 0 ? "credit" : "zero";
      const label = balance > 0 ? "عليه: " : balance < 0 ? "له: " : "مسدد: ";
      return '<span class="balance-chip ' + cls + '">' + label + escapeHTML(formatMoney(Math.abs(balance),currency)) + '</span>';
    }).join("");
    return '<article class="account-card"><div class="account-head"><strong>' + escapeHTML(c.name) +
      '</strong><small>' + escapeHTML(c.site || "بدون موقع محدد") + '</small></div><div class="currency-balances">' + chips +
      '</div><div class="account-actions"><button class="btn btn-quiet" type="button" data-statement="' + escapeHTML(c.name) + '">عرض كشف الحساب</button></div></article>';
  }).join("") : '<p class="empty">لا توجد حسابات مطابقة.</p>';
}

function accountMovements(name) {
  const ordered = records.filter(r => r.customer.trim() === name).slice().sort((a,b) =>
    String(a.createdAt || a.date).localeCompare(String(b.createdAt || b.date)) || String(a.id).localeCompare(String(b.id)));
  const running = {};
  return ordered.map(record => {
    const delta = record.type === "receipt" ? -record.amountCents : record.amountCents;
    running[record.currency] = (running[record.currency] || 0) + delta;
    return { record, balanceAfter: running[record.currency] };
  });
}
function statementDescription(r) {
  return r.type === "dispatch"
    ? [r.item, r.qty + " " + r.unit, r.deliveryMode, r.vehicle, r.description].filter(Boolean).join(" · ")
    : [r.description, r.method, r.reference].filter(Boolean).join(" · ");
}
function statementText(name) {
  const customer = getBalances().find(c => c.name === name);
  const rows = accountMovements(name);
  const lines = ["كشف حساب: " + name];
  if (customer?.site) lines.push("الموقع: " + customer.site);
  lines.push("--------------------------------");
  for (const {record:r,balanceAfter} of rows) {
    const sign = r.type === "receipt" ? "−" : "+";
    const state = balanceAfter > 0 ? "عليه" : balanceAfter < 0 ? "له" : "مسدد";
    lines.push([r.date, TYPES[r.type] || r.type, statementDescription(r),
      sign + " " + formatMoney(r.amountCents,r.currency),
      "الرصيد " + state + ": " + formatMoney(Math.abs(balanceAfter),r.currency)].filter(Boolean).join(" | "));
  }
  lines.push("--------------------------------", "الرصيد النهائي:");
  if (customer) Object.entries(customer.currencies).sort(([a],[b])=>a.localeCompare(b)).forEach(([currency,balance]) => {
    lines.push((balance > 0 ? "عليه: " : balance < 0 ? "له: " : "مسدد: ") + formatMoney(Math.abs(balance),currency));
  });
  return lines.join("\n");
}
function renderStatement() {
  const card = $("statementCard");
  if (!selectedAccountName) { card.hidden = true; return; }
  const customer = getBalances().find(c => c.name === selectedAccountName);
  if (!customer) { selectedAccountName = null; card.hidden = true; return; }
  card.hidden = false;
  $("statementTitle").textContent = "كشف حساب: " + customer.name;
  $("statementSummary").innerHTML = Object.entries(customer.currencies).map(([currency,balance]) => {
    const cls = balance > 0 ? "debt" : balance < 0 ? "credit" : "zero";
    const label = balance > 0 ? "عليه: " : balance < 0 ? "له: " : "مسدد: ";
    return '<span class="balance-chip ' + cls + '">' + label + escapeHTML(formatMoney(Math.abs(balance),currency)) + '</span>';
  }).join("") || '<span class="muted">لا توجد أرصدة</span>';
  const rows = accountMovements(customer.name);
  $("statementBody").innerHTML = rows.length ? rows.map(({record:r,balanceAfter}) => {
    const sign = r.type === "receipt" ? "−" : "+";
    const state = balanceAfter > 0 ? "عليه" : balanceAfter < 0 ? "له" : "مسدد";
    return '<tr><td>' + escapeHTML(r.date) + '</td><td>' + escapeHTML(TYPES[r.type] || r.type) +
      '</td><td>' + escapeHTML(statementDescription(r) || "—") + '</td><td>' + sign +
      escapeHTML(formatMoney(r.amountCents,r.currency)) + '</td><td>' +
      escapeHTML(state + ": " + formatMoney(Math.abs(balanceAfter),r.currency)) + '</td></tr>';
  }).join("") : '<tr><td colspan="5" class="empty">لا توجد حركات مسجلة.</td></tr>';
}
function renderHistory() {
  const q = ($("historySearch").value || "").trim().toLocaleLowerCase();
  const rows = records.filter(r => [r.customer,r.description,r.reference,r.vehicle,r.item,r.site].join(" ").toLocaleLowerCase().includes(q));
  $("historyBody").innerHTML = rows.length ? rows.map(r => {
    const typeClass = r.type === "receipt" ? "receipt" : r.type === "payment" ? "payment" : "";
    const description = r.type === "dispatch"
      ? [r.item, r.qty + " " + r.unit, r.deliveryMode, r.vehicle].filter(Boolean).join(" · ")
      : [r.description, r.method, r.reference].filter(Boolean).join(" · ");
    const sign = r.type === "receipt" ? "−" : "+";
    return '<tr><td>' + escapeHTML(r.date) + '</td><td><span class="type-tag ' + typeClass + '">' + TYPES[r.type] + '</span></td>' +
      '<td><strong>' + escapeHTML(r.customer) + '</strong><br><small>' + escapeHTML(r.site || "") + '</small></td>' +
      '<td>' + escapeHTML(description || "—") + '</td><td>' + CURRENCIES[r.currency] + '</td>' +
      '<td class="' + (r.type === "receipt" ? "amount-positive" : "") + '">' + sign + escapeHTML(formatMoney(r.amountCents,r.currency)) + '</td>' +
      '<td><button class="delete-btn" type="button" data-delete="' + escapeHTML(r.id) + '">حذف</button></td></tr>';
  }).join("") : '<tr><td colspan="7" class="empty">لا توجد حركات مسجلة.</td></tr>';
}
function renderAll() {
  renderSummary(); renderCustomerOptions(); renderBalances(); renderStatement(); renderHistory(); renderInventory();
  renderFleetSelectors(); renderFleetViews(); updateFleetEntryFields();
  $("todayText").textContent = new Intl.DateTimeFormat("ar-YE",{dateStyle:"full"}).format(new Date());
}

function fleetName(list, id) {
  return list.find(item => item.id === id)?.name || "غير محدد";
}
function renderSelectOptions(id, list, emptyLabel) {
  const select = $(id);
  if (!select) return;
  const current = select.value;
  select.innerHTML = '<option value="">' + escapeHTML(emptyLabel) + '</option>' +
    list.map(item => '<option value="' + escapeHTML(item.id) + '">' + escapeHTML(item.name) + '</option>').join("");
  if (list.some(item => item.id === current)) select.value = current;
}
function renderFleetSelectors() {
  ["dispatchVehicle","fleetVehicle","driverDefaultVehicle"].forEach(id => renderSelectOptions(id,vehicles,
    id === "driverDefaultVehicle" ? "غير محدد" : "اختر القلاب"));
  ["dispatchDriver","fleetDriver"].forEach(id => renderSelectOptions(id,drivers,"اختر السائق"));
}
function addMoney(map, currency, cents) {
  map[currency] = (map[currency] || 0) + cents;
}
function fleetTotals() {
  const vehicleStats = new Map(vehicles.map(v => [v.id,{vehicle:v,revenue:{},costs:{}}]));
  const driverStats = new Map(drivers.map(d => [d.id,{driver:d,earned:{},paid:{}}]));
  for (const r of records) {
    if (r.type !== "dispatch") continue;
    if (r.vehicleId && vehicleStats.has(r.vehicleId) && r.deliveryMode === "واصل") {
      addMoney(vehicleStats.get(r.vehicleId).revenue,r.currency,r.deliveryFeeCents || 0);
    }
    if (r.driverId && driverStats.has(r.driverId) && (r.driverWageCents || 0) > 0) {
      addMoney(driverStats.get(r.driverId).earned,r.currency,r.driverWageCents);
    }
  }
  for (const e of fleetEntries) {
    if (e.type === "driverPayment" && driverStats.has(e.driverId)) {
      addMoney(driverStats.get(e.driverId).paid,e.currency,e.amountCents);
    } else if ((e.type === "fuel" || e.type === "maintenance") && vehicleStats.has(e.vehicleId)) {
      addMoney(vehicleStats.get(e.vehicleId).costs,e.currency,e.amountCents);
    }
  }
  return {vehicleStats:[...vehicleStats.values()],driverStats:[...driverStats.values()]};
}
function balanceChips(balanceMap, subtractMap = {}) {
  const currencies = new Set([...Object.keys(balanceMap),...Object.keys(subtractMap)]);
  return [...currencies].sort().map(currency => {
    const value = (balanceMap[currency] || 0) - (subtractMap[currency] || 0);
    const label = value > 0 ? "صافي موجب: " : value < 0 ? "صافي سالب: " : "متوازن: ";
    const cls = value > 0 ? "credit" : value < 0 ? "debt" : "zero";
    return '<span class="balance-chip ' + cls + '">' + label + escapeHTML(formatMoney(Math.abs(value),currency)) + '</span>';
  }).join("");
}
function renderFleetViews() {
  $("vehiclesList").innerHTML = vehicles.length ? vehicles.map(v =>
    '<article class="fleet-card"><div><strong>' + escapeHTML(v.name) + '</strong><small>' +
    escapeHTML([v.type,v.plate && "لوحة: "+v.plate,v.owner && "المالك: "+v.owner].filter(Boolean).join(" · ")) +
    '</small></div><p>' + escapeHTML(v.notes || "—") + '</p></article>'
  ).join("") : '<p class="empty">لم تتم إضافة قلابات بعد.</p>';
  $("driversList").innerHTML = drivers.length ? drivers.map(d =>
    '<article class="fleet-card"><div><strong>' + escapeHTML(d.name) + '</strong><small>' +
    escapeHTML([d.phone && "هاتف: "+d.phone,d.defaultVehicleId && "القلاب المعتاد: "+fleetName(vehicles,d.defaultVehicleId)].filter(Boolean).join(" · ")) +
    '</small></div><p>' + escapeHTML(d.notes || "—") + '</p></article>'
  ).join("") : '<p class="empty">لم تتم إضافة سائقين بعد.</p>';
  const {vehicleStats,driverStats} = fleetTotals();
  const matrahExpenses = {};
  fleetEntries.filter(e=>e.type==="matrahExpense").forEach(e=>addMoney(matrahExpenses,e.currency,e.amountCents));
  const revenue={}, costs={}, earned={}, paid={};
  vehicleStats.forEach(s => { Object.entries(s.revenue).forEach(([c,n])=>addMoney(revenue,c,n)); Object.entries(s.costs).forEach(([c,n])=>addMoney(costs,c,n)); });
  driverStats.forEach(s => { Object.entries(s.earned).forEach(([c,n])=>addMoney(earned,c,n)); Object.entries(s.paid).forEach(([c,n])=>addMoney(paid,c,n)); });
  const currencies = new Set([...Object.keys(revenue),...Object.keys(costs)]);
  const fleetCards = [...currencies].sort().map(c =>
    '<article class="stat"><span>صافي النقل · '+CURRENCIES[c]+'</span><strong>'+escapeHTML(formatMoney((revenue[c]||0)-(costs[c]||0),c))+'</strong><small>إيراد '+escapeHTML(formatMoney(revenue[c]||0,c))+' · مصروف القلابات '+escapeHTML(formatMoney(costs[c]||0,c))+'</small></article>'
  );
  const matrahExpenseCards = Object.keys(matrahExpenses).sort().map(c =>
    '<article class="stat"><span>مصروفات المطراح العامة · '+CURRENCIES[c]+'</span><strong>'+escapeHTML(formatMoney(matrahExpenses[c],c))+'</strong><small>مصروفات غير مرتبطة بقلاب محدد</small></article>'
  );
  $("fleetSummary").innerHTML = [...fleetCards,...matrahExpenseCards].join("") || '<p class="empty">ستظهر مؤشرات التشغيل بعد تسجيل الردود والمصروفات.</p>';
  $("vehicleAccounts").innerHTML = vehicleStats.length ? vehicleStats.map(s =>
    '<article class="fleet-card"><div><strong>'+escapeHTML(s.vehicle.name)+'</strong><small>إيراد النقل</small></div><div class="currency-balances">'+balanceChips(s.revenue,s.costs)+'</div></article>'
  ).join("") : '<p class="empty">لا توجد مركبات مسجلة.</p>';
  $("driverAccounts").innerHTML = driverStats.length ? driverStats.map(s =>
    '<article class="fleet-card"><div><strong>'+escapeHTML(s.driver.name)+'</strong><small>المستحق = أجور الردود − ما تم صرفه</small></div><div class="currency-balances">'+balanceChips(s.earned,s.paid)+'</div></article>'
  ).join("") : '<p class="empty">لا يوجد سائقون مسجلون.</p>';
  const labels = {fuel:"ديزل",maintenance:"صيانة قلاب",driverPayment:"صرف سائق",matrahExpense:"مصروف مطراح"};
  $("fleetHistoryBody").innerHTML = fleetEntries.length ? fleetEntries.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(e => {
    const related = [e.vehicleId && fleetName(vehicles,e.vehicleId),e.driverId && fleetName(drivers,e.driverId)].filter(Boolean).join(" / ") || (e.type === "matrahExpense" ? "المطراح" : "—");
    return '<tr><td>'+escapeHTML(e.date)+'</td><td>'+labels[e.type]+'</td><td>'+escapeHTML(related)+'</td><td>'+escapeHTML(e.liters ? e.liters+" لتر" : "—")+'</td><td>'+escapeHTML(formatMoney(e.amountCents,e.currency))+'</td><td>'+escapeHTML([e.reference,e.notes].filter(Boolean).join(" · ")||"—")+'</td><td><button class="delete-btn" type="button" data-fleet-delete="'+escapeHTML(e.id)+'">حذف</button></td></tr>';
  }).join("") : '<tr><td colspan="7" class="empty">لا توجد مصروفات أو تسويات.</td></tr>';
}
function updateFleetEntryFields() {
  const type = $("fleetEntryType").value;
  const isDriverPayment = type === "driverPayment";
  const needsVehicle = ["fuel", "maintenance"].includes(type);
  $("fleetDriverWrap").hidden = !isDriverPayment;
  $("fleetVehicleWrap").hidden = !needsVehicle;
  $("fuelLitersWrap").hidden = type !== "fuel";
  $("fuelLiters").required = type === "fuel";
}

function dispatchAmount() {
  const qty = Number($("qty").value);
  const price = Number($("unitPrice").value);
  const fee = $("deliveryMode").value === "واصل" ? Number($("deliveryFee").value || 0) : 0;
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0 || !Number.isFinite(fee) || fee < 0) return null;
  const cents = moneyToCents(qty * price + fee);
  return Number.isSafeInteger(cents) ? cents : null;
}
function updateDispatchPreview() {
  const cents = dispatchAmount();
  $("dispatchTotal").textContent = cents === null ? "تحقق من الكمية والأسعار" : formatMoney(cents,$("currency").value);
}
function setDeliveryFields() {
  const wasel = $("deliveryMode").value === "واصل";
  $("deliveryFeeWrap").hidden = !wasel;
  if (!wasel) $("deliveryFee").value = "0";
  updateDispatchPreview();
}
function resetForm(formId) {
  $(formId).reset();
  if (formId === "dispatchForm") {
    $("qty").value = "1";
    $("deliveryFee").value = "0";
    setDeliveryFields();
  }
  if (formId === "receiptForm") $("receiptDate").value = todayISO();
  if (formId === "paymentForm") $("paymentDate").value = todayISO();
}

$("vehicleForm").addEventListener("submit",e => {
  e.preventDefault();
  const name = $("vehicleName").value.trim();
  if (!name) return notify("أدخل اسم أو رقم القلاب.");
  if (vehicles.some(v=>v.name.toLocaleLowerCase()===name.toLocaleLowerCase())) return notify("هذا القلاب مسجل مسبقاً.");
  vehicles.push({id:makeId(),name,type:$("vehicleType").value,plate:$("vehiclePlate").value.trim(),owner:$("vehicleOwner").value.trim(),notes:$("vehicleNotes").value.trim()});
  if (saveFleetState()) { $("vehicleForm").reset(); notify("تمت إضافة القلاب."); }
});
$("driverForm").addEventListener("submit",e => {
  e.preventDefault();
  const name = $("driverName").value.trim();
  if (!name) return notify("أدخل اسم السائق.");
  if (drivers.some(d=>d.name.toLocaleLowerCase()===name.toLocaleLowerCase())) return notify("هذا السائق مسجل مسبقاً.");
  drivers.push({id:makeId(),name,phone:$("driverPhone").value.trim(),defaultVehicleId:$("driverDefaultVehicle").value,notes:$("driverNotes").value.trim()});
  if (saveFleetState()) { $("driverForm").reset(); notify("تمت إضافة السائق."); }
});
$("fleetEntryType").addEventListener("change",updateFleetEntryFields);
$("fleetEntryForm").addEventListener("submit",e => {
  e.preventDefault();
  const type=$("fleetEntryType").value, amountCents=moneyToCents($("fleetAmount").value);
  const needsVehicle = ["fuel","maintenance"].includes(type);
  const vehicleId=needsVehicle ? $("fleetVehicle").value : "";
  const driverId=type==="driverPayment" ? $("fleetDriver").value : "";
  if (!amountCents || amountCents<=0) return notify("أدخل مبلغاً أكبر من صفر.");
  if (needsVehicle && !vehicleId) return notify("اختر القلاب لتحميل المصروف عليه.");
  if (type==="driverPayment" && !driverId) return notify("اختر السائق لتسوية مستحقاته.");
  if (type==="matrahExpense" && !$("fleetNotes").value.trim()) return notify("اكتب بيان مصروف المطراح.");
  const liters=type==="fuel" ? Number($("fuelLiters").value) : null;
  if (type==="fuel" && (!Number.isFinite(liters)||liters<=0)) return notify("أدخل كمية الديزل باللتر بصورة صحيحة.");
  const entry={id:makeId(),type,date:$("fleetEntryDate").value||todayISO(),vehicleId,driverId,currency:$("fleetCurrency").value,amountCents,liters,reference:$("fleetReference").value.trim(),notes:$("fleetNotes").value.trim(),createdAt:new Date().toISOString()};
  fleetEntries.unshift(entry);
  if (saveFleetState()) { $("fleetEntryForm").reset(); $("fleetEntryDate").value=todayISO(); updateFleetEntryFields(); notify("تم حفظ الحركة وتحديث الحساب."); }
  else fleetEntries.shift();
});
$("fleetHistoryBody").addEventListener("click",e=>{
  const button=e.target.closest("[data-fleet-delete]");
  if (!button) return;
  if (!confirm("حذف حركة الأسطول وإعادة احتساب الحسابات؟")) return;
  const old=fleetEntries;
  fleetEntries=fleetEntries.filter(x=>x.id!==button.dataset.fleetDelete);
  if (!saveFleetState()) fleetEntries=old;
  else notify("تم حذف الحركة وإعادة احتساب الحسابات.");
});
$("dispatchVehicle").addEventListener("change",()=>{
  const v=vehicles.find(x=>x.id===$("dispatchVehicle").value);
  if(v) $("vehicleInfo").value=[v.name,v.plate].filter(Boolean).join(" · ");
});
$("dispatchDriver").addEventListener("change",()=>{
  const d=drivers.find(x=>x.id===$("dispatchDriver").value);
  if(d) {
    if(d.defaultVehicleId) $("dispatchVehicle").value=d.defaultVehicleId;
    const v=vehicles.find(x=>x.id===d.defaultVehicleId);
    $("vehicleInfo").value=[v?.name,d.name].filter(Boolean).join(" · ");
  }
});
$("fleetEntryDate").value = todayISO();
$("receiptDate").value = todayISO();
$("paymentDate").value = todayISO();

$("dispatchForm").addEventListener("submit", e => {
  e.preventDefault();
  const customer = $("customerName").value.trim();
  const amountCents = dispatchAmount();
  if (!customer || amountCents === null) return notify("أدخل اسم العميل والكمية والأسعار بصورة صحيحة.");
  const item = $("itemType").value, unit = $("unitType").value, qty = Number($("qty").value);
  const available = availableStock(item, unit);
  if (available + 1e-9 < qty) return notify("الرصيد غير كافٍ: المتاح " + available + " " + unit + ". سجّل التوريد أولاً.");
  const record = {
    type:"dispatch", date:todayISO(), customer, site:$("siteLocation").value.trim(),
    currency:$("currency").value, amountCents, item:$("itemType").value,
    unit:$("unitType").value, qty:Number($("qty").value), unitPriceCents:moneyToCents($("unitPrice").value),
    deliveryMode:$("deliveryMode").value, deliveryFeeCents:moneyToCents($("deliveryMode").value === "واصل" ? $("deliveryFee").value : 0),
    vehicle:$("vehicleInfo").value.trim(), vehicleId:$("dispatchVehicle").value, driverId:$("dispatchDriver").value,
    driverWageCents:moneyToCents($("driverWage").value || 0), description:$("dispatchNotes").value.trim()
  };
  if (addRecord(record)) { resetForm("dispatchForm"); notify("تم حفظ الرد وترحيل قيمته على حساب العميل."); }
});
function bindVoucher(formId, type) {
  $(formId).addEventListener("submit", e => {
    e.preventDefault();
    const isReceipt = type === "receipt";
    const prefix = isReceipt ? "receipt" : "payment";
    const customer = $(prefix + "Customer").value.trim();
    const amountCents = moneyToCents($(prefix + "Amount").value);
    if (!customer || amountCents === null || amountCents <= 0) return notify("أدخل العميل ومبلغاً صحيحاً أكبر من صفر.");
    const record = {
      type, date:$(prefix + "Date").value || todayISO(), customer,
      currency:$(prefix + "Currency").value, amountCents,
      method:$(prefix + "Method").value, reference:$(prefix + "Reference").value.trim(),
      description:$(prefix + "Notes").value.trim(), site:""
    };
    if (addRecord(record)) {
      resetForm(formId);
      notify(isReceipt ? "تم حفظ سند القبض وتخفيض رصيد العميل." : "تم حفظ سند الصرف وتحديث رصيد العميل.");
    }
  });
}
bindVoucher("receiptForm","receipt");
bindVoucher("paymentForm","payment");

function activateMainSection(group) {
  document.querySelectorAll(".main-tab").forEach(button => {
    const active = button.dataset.mainTab === group;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".subtabs").forEach(nav => {
    nav.hidden = nav.dataset.subtabs !== group;
  });
}
document.querySelectorAll(".main-tab").forEach(button => button.addEventListener("click", () => {
  const group = button.dataset.mainTab;
  activateMainSection(group);
  const targetNav = document.querySelector('[data-subtabs="' + group + '"]');
  const firstTab = targetNav?.querySelector(".tab");
  if (firstTab) firstTab.click();
}));
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active",t === tab));
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("active",p.id === "panel-" + tab.dataset.tab));
  if (tab.dataset.group) activateMainSection(tab.dataset.group);
  if (tab.dataset.tab === "accounts") renderBalances();
}));
["qty","unitPrice","deliveryFee","currency","deliveryMode"].forEach(id => $(id).addEventListener("input",updateDispatchPreview));
$("deliveryMode").addEventListener("change",setDeliveryFields);
$("accountSearch").addEventListener("input",renderBalances);

$("balancesList").addEventListener("click",e => {
  const button = e.target.closest("[data-statement]");
  if (!button) return;
  selectedAccountName = button.dataset.statement;
  renderStatement();
  $("statementCard").scrollIntoView({behavior:"smooth",block:"nearest"});
});
$("closeStatementBtn").addEventListener("click",() => { selectedAccountName = null; renderStatement(); });
$("copyStatementBtn").addEventListener("click",async () => {
  if (!selectedAccountName) return;
  const text = statementText(selectedAccountName);
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const area = document.createElement("textarea");
      area.value = text; area.style.position = "fixed"; area.style.opacity = "0";
      document.body.appendChild(area); area.select();
      const copied = document.execCommand("copy"); area.remove();
      if (!copied) throw new Error("clipboard unavailable");
    }
    notify("تم نسخ كشف الحساب.");
  } catch (error) { notify("تعذر النسخ؛ تحقق من صلاحية الحافظة في المتصفح."); }
});
$("whatsappStatementBtn").addEventListener("click",() => {
  if (!selectedAccountName) return;
  const url = "https://wa.me/?text=" + encodeURIComponent(statementText(selectedAccountName));
  window.open(url,"_blank","noopener,noreferrer");
});

$("historySearch").addEventListener("input",renderHistory);
$("historyBody").addEventListener("click",e => {
  const button = e.target.closest("[data-delete]");
  if (!button) return;
  const record = records.find(r => r.id === button.dataset.delete);
  if (!record || !confirm("حذف هذه الحركة؟ سيعاد احتساب رصيد العميل بناءً على الحركات المتبقية.")) return;
  const previous = records;
  records = records.filter(r => r.id !== record.id);
  if (persist()) { renderAll(); notify("تم حذف الحركة وإعادة احتساب الرصيد."); }
  else records = previous;
});
$("exportBtn").addEventListener("click",() => {
  const payload = { app:"Matrah ERP", version:3, exportedAt:new Date().toISOString(), records, vehicles, drivers, fleetEntries, stockMovements };
  const blob = new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "matrah-backup-" + todayISO() + ".json"; a.click();
  URL.revokeObjectURL(url); notify("تم تجهيز النسخة الاحتياطية.");
});
$("importFile").addEventListener("change",async e => {
  const file = e.target.files?.[0]; if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    const incoming = Array.isArray(payload) ? payload : payload.records;
    const incomingVehicles = Array.isArray(payload.vehicles) ? payload.vehicles : vehicles;
    const incomingDrivers = Array.isArray(payload.drivers) ? payload.drivers : drivers;
    const incomingFleet = Array.isArray(payload.fleetEntries) ? payload.fleetEntries : fleetEntries;
    const incomingStock = Array.isArray(payload.stockMovements) ? payload.stockMovements : [];
    if (!Array.isArray(incoming) || !incoming.every(isValidRecord) ||
        !incomingVehicles.every(validVehicle) || !incomingDrivers.every(validDriver) || !incomingFleet.every(validFleetEntry) || !incomingStock.every(isValidStockMovement)) throw new Error("invalid backup");
    if (!confirm("ستستبدل الاستعادة الحركات والبيانات الرئيسية الحالية بالنسخة المختارة. هل تريد المتابعة؟")) return;
    const previous = {records,vehicles,drivers,fleetEntries,stockMovements};
    records=incoming; vehicles=incomingVehicles; drivers=incomingDrivers; fleetEntries=incomingFleet; stockMovements=incomingStock;
    if (persist() && persistFleet() && persistInventory()) { renderAll(); notify("تمت استعادة نسخة النظام كاملة."); }
    else { records=previous.records; vehicles=previous.vehicles; drivers=previous.drivers; fleetEntries=previous.fleetEntries; stockMovements=previous.stockMovements; persist(); persistFleet(); persistInventory(); }
  } catch (error) { notify("ملف النسخة الاحتياطية غير صالح."); }
  finally { e.target.value = ""; }
});


$("stockDate").value = todayISO();
$("stockForm").addEventListener("submit", e => {
  e.preventDefault();
  const qty = Number($("stockQty").value);
  const item = $("stockItem").value, unit = $("stockUnit").value;
  if (!Number.isFinite(qty) || qty <= 0) return notify("أدخل كمية توريد أكبر من صفر.");
  const movement = { id: makeId(), type: "stock_in", item, unit, qty, date: $("stockDate").value || todayISO(), note: $("stockNote").value.trim(), createdAt: new Date().toISOString() };
  stockMovements.unshift(movement);
  if (!persistInventory()) { stockMovements.shift(); return; }
  $("stockForm").reset(); $("stockDate").value = todayISO();
  renderAll(); notify("تمت إضافة الكمية إلى المخزون.");
});
$("stockHistoryBody").addEventListener("click", e => {
  const button = e.target.closest("[data-stock-delete]");
  if (!button) return;
  if (!confirm("حذف توريد المخزون؟ سيعاد احتساب الرصيد وقد يؤثر ذلك على إمكانية تسجيل الردود.")) return;
  const previous = stockMovements;
  stockMovements = stockMovements.filter(m => m.id !== button.dataset.stockDelete);
  if (persistInventory()) { renderAll(); notify("تم حذف التوريد وإعادة احتساب المخزون."); }
  else stockMovements = previous;
});
$("receiptDate").value = todayISO();
$("paymentDate").value = todayISO();
setDeliveryFields();
updateDispatchPreview();
renderAll();

// تسجيل التطبيق التقدمي للعمل دون اتصال بعد أول زيارة عبر HTTPS أو localhost.
if ("serviceWorker" in navigator) {
  const registerMatrahServiceWorker = () => {
    if (!window.isSecureContext) {
      console.info("يتطلب تشغيل Service Worker اتصالاً آمناً HTTPS أو localhost.");
      return;
    }
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch((err) => {
      console.error("فشل تسجيل Service Worker:", err);
    });
  };
  if (document.readyState === "complete") registerMatrahServiceWorker();
  else window.addEventListener("load", registerMatrahServiceWorker, { once: true });
}
