"use strict";

const STORAGE_KEY = "matrah_erp_data_v1";
const CURRENCIES = { YER: "ريال يمني", SAR: "ريال سعودي", USD: "دولار أمريكي" };
const TYPES = { dispatch: "رد / توريد", receipt: "سند قبض", payment: "سند صرف" };
const $ = (id) => document.getElementById(id);
let records = loadRecords();

function loadRecords() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter(isValidRecord) : [];
  } catch (error) {
    console.error("تعذر قراءة البيانات المحلية", error);
    return [];
  }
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
      '</strong><small>' + escapeHTML(c.site || "بدون موقع محدد") + '</small></div><div class="currency-balances">' + chips + '</div></article>';
  }).join("") : '<p class="empty">لا توجد حسابات مطابقة.</p>';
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
  renderSummary(); renderCustomerOptions(); renderBalances(); renderHistory();
  $("todayText").textContent = new Intl.DateTimeFormat("ar-YE",{dateStyle:"full"}).format(new Date());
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
  if (formId === "dispatchForm") { $("qty").value = "1"; $("deliveryFee").value = "0"; setDeliveryFields(); }
  if (formId === "receiptForm") $("receiptDate").value = todayISO();
  if (formId === "paymentForm") $("paymentDate").value = todayISO();
}

$("dispatchForm").addEventListener("submit", e => {
  e.preventDefault();
  const customer = $("customerName").value.trim();
  const amountCents = dispatchAmount();
  if (!customer || amountCents === null) return notify("أدخل اسم العميل والكمية والأسعار بصورة صحيحة.");
  const record = {
    type:"dispatch", date:todayISO(), customer, site:$("siteLocation").value.trim(),
    currency:$("currency").value, amountCents, item:$("itemType").value,
    unit:$("unitType").value, qty:Number($("qty").value), unitPriceCents:moneyToCents($("unitPrice").value),
    deliveryMode:$("deliveryMode").value, deliveryFeeCents:moneyToCents($("deliveryMode").value === "واصل" ? $("deliveryFee").value : 0),
    vehicle:$("vehicleInfo").value.trim(), description:$("dispatchNotes").value.trim()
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

document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active",t === tab));
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("active",p.id === "panel-" + tab.dataset.tab));
  if (tab.dataset.tab === "accounts") renderBalances();
}));
["qty","unitPrice","deliveryFee","currency","deliveryMode"].forEach(id => $(id).addEventListener("input",updateDispatchPreview));
$("deliveryMode").addEventListener("change",setDeliveryFields);
$("accountSearch").addEventListener("input",renderBalances);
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
  const payload = { app:"Matrah ERP", version:1, exportedAt:new Date().toISOString(), records };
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
    if (!Array.isArray(incoming) || !incoming.every(isValidRecord)) throw new Error("invalid backup");
    if (!confirm("ستستبدل الاستعادة جميع البيانات الحالية. هل تريد المتابعة؟")) return;
    const previous = records; records = incoming;
    if (persist()) { renderAll(); notify("تمت استعادة النسخة الاحتياطية."); }
    else records = previous;
  } catch (error) { notify("ملف النسخة الاحتياطية غير صالح."); }
  finally { e.target.value = ""; }
});

$("receiptDate").value = todayISO();
$("paymentDate").value = todayISO();
setDeliveryFields();
updateDispatchPreview();
renderAll();