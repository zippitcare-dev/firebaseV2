// settings.js — Pack categories, label sheets, expense categories
import { DB, nowISO } from './firebase.js';
import { toast } from './app.js';
import { auditLog } from './audit.js';
import { currentUser } from './users.js';

export let settings = {
  packCategories:     [],  // {id, model, size, bottlesPerPack}
  labelSheets:        [],  // {id, categoryId, labelsPerSheet, pricePerSheet}
  expenseCategories:  [],
};

// ── LOAD SETTINGS ─────────────────────────────────────────────
export async function loadSettings() {
  const data = await DB.get('settings');
  if (data) {
    settings.packCategories    = data.packCategories    || defaultPackCategories();
    settings.labelSheets       = data.labelSheets       || defaultLabelSheets();
    settings.expenseCategories = data.expenseCategories || defaultExpCats();
  } else {
    settings.packCategories    = defaultPackCategories();
    settings.labelSheets       = defaultLabelSheets();
    settings.expenseCategories = defaultExpCats();
    await DB.set('settings', settings);
  }
}

function defaultPackCategories() {
  return [
    { id: 'sq1l',   model: 'Square',  size: '1L',    bottlesPerPack: 12 },
    { id: 'sq500',  model: 'Square',  size: '500ml',  bottlesPerPack: 24 },
    { id: 'sq250',  model: 'Square',  size: '250ml',  bottlesPerPack: 35 },
    { id: 'pr1l',   model: 'Premium', size: '1L',    bottlesPerPack: 12 },
    { id: 'pr500',  model: 'Premium', size: '500ml',  bottlesPerPack: 24 },
    { id: 'pr250',  model: 'Premium', size: '250ml',  bottlesPerPack: 35 },
  ];
}

function defaultLabelSheets() {
  return [
    { id: 'ls_sq1l',  categoryId: 'sq1l',  labelsPerSheet: 24, pricePerSheet: 25 },
    { id: 'ls_sq500', categoryId: 'sq500', labelsPerSheet: 44, pricePerSheet: 25 },
    { id: 'ls_sq250', categoryId: 'sq250', labelsPerSheet: 60, pricePerSheet: 25 },
    { id: 'ls_pr1l',  categoryId: 'pr1l',  labelsPerSheet: 15, pricePerSheet: 25 },
    { id: 'ls_pr500', categoryId: 'pr500', labelsPerSheet: 30, pricePerSheet: 25 },
    { id: 'ls_pr250', categoryId: 'pr250', labelsPerSheet: 48, pricePerSheet: 25 },
  ];
}

function defaultExpCats() {
  return ['Vehicle', 'Salary', 'Utilities', 'Packaging', 'Maintenance', 'Other'];
}

// ── HELPERS ───────────────────────────────────────────────────
export function getCategoryName(catId) {
  const cat = settings.packCategories.find(c => c.id === catId);
  return cat ? `${cat.model} ${cat.size}` : catId;
}

export function getLabelSheet(catId) {
  return settings.labelSheets.find(s => s.categoryId === catId) || null;
}

// Cost per label for a category
export function costPerLabel(catId) {
  const sheet = getLabelSheet(catId);
  if (!sheet) return 0;
  return sheet.pricePerSheet / sheet.labelsPerSheet;
}

// Label cost per pack for a category
export function labelCostPerPack(catId) {
  const cat   = settings.packCategories.find(c => c.id === catId);
  const cpl   = costPerLabel(catId);
  if (!cat) return 0;
  return cpl * cat.bottlesPerPack;
}

// ── SETTINGS MODAL ────────────────────────────────────────────
export function openSettingsModal() {
  renderPackCatList();
  renderLabelSheetList();
  renderExpCatList();
  document.getElementById('modal-settings').classList.add('show');
}

function renderPackCatList() {
  const el = document.getElementById('s-pack-cats');
  el.innerHTML = settings.packCategories.map((c, i) => `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
      <span style="flex:1;font-size:13px;color:var(--text)">${c.model} ${c.size} <span style="color:var(--text3)">(${c.bottlesPerPack} bottles/pack)</span></span>
      <button onclick="window.removePackCat(${i})" class="btn-danger" style="padding:4px 10px;font-size:11px;border-radius:8px">✕</button>
    </div>`).join('');
}

function renderLabelSheetList() {
  const el = document.getElementById('s-label-sheets');
  el.innerHTML = settings.labelSheets.map((s, i) => {
    const catName = getCategoryName(s.categoryId);
    return `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
        <span style="flex:1;font-size:13px;color:var(--text)">${catName}: ${s.labelsPerSheet} labels/sheet @ ₹${s.pricePerSheet}</span>
        <button onclick="window.removeLabelSheet(${i})" class="btn-danger" style="padding:4px 10px;font-size:11px;border-radius:8px">✕</button>
      </div>`;
  }).join('');
}

function renderExpCatList() {
  const el = document.getElementById('s-exp-cats');
  el.innerHTML = settings.expenseCategories.map((c, i) => `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
      <span style="flex:1;font-size:13px;color:var(--text)">${c}</span>
      <button onclick="window.removeExpCat(${i})" class="btn-danger" style="padding:4px 10px;font-size:11px;border-radius:8px">✕</button>
    </div>`).join('');
}

// ── ADD PACK CATEGORY ─────────────────────────────────────────
export async function addPackCategory() {
  const model   = document.getElementById('new-cat-model').value.trim();
  const size    = document.getElementById('new-cat-size').value.trim();
  const bottles = Number(document.getElementById('new-cat-bottles').value || 0);
  if (!model || !size || !bottles) { toast('Fill model, size and bottle count', true); return; }
  const id = model.toLowerCase().replace(/\s+/g,'') + size.toLowerCase().replace(/\s+/g,'') + Date.now();
  settings.packCategories.push({ id, model, size, bottlesPerPack: bottles });
  document.getElementById('new-cat-model').value   = '';
  document.getElementById('new-cat-size').value    = '';
  document.getElementById('new-cat-bottles').value = '';
  await saveSettings('Pack category added');
  renderPackCatList();
}

export async function removePackCat(idx) {
  settings.packCategories.splice(idx, 1);
  await saveSettings('Pack category removed');
  renderPackCatList();
}

// ── ADD LABEL SHEET ───────────────────────────────────────────
export async function addLabelSheet() {
  const catId  = document.getElementById('new-sheet-cat').value;
  const labels = Number(document.getElementById('new-sheet-labels').value || 0);
  const price  = Number(document.getElementById('new-sheet-price').value || 25);
  if (!catId || !labels) { toast('Select category and enter labels per sheet', true); return; }
  // Remove existing sheet for this category if any
  settings.labelSheets = settings.labelSheets.filter(s => s.categoryId !== catId);
  settings.labelSheets.push({ id: 'ls_' + catId + '_' + Date.now(), categoryId: catId, labelsPerSheet: labels, pricePerSheet: price });
  document.getElementById('new-sheet-labels').value = '';
  document.getElementById('new-sheet-price').value  = '25';
  await saveSettings('Label sheet updated');
  renderLabelSheetList();
}

export function populateLabelSheetCatSelect() {
  const sel = document.getElementById('new-sheet-cat');
  if (!sel) return;
  sel.innerHTML = '<option value="">— Select category —</option>' +
    settings.packCategories.map(c => `<option value="${c.id}">${c.model} ${c.size}</option>`).join('');
}

// ── ADD EXPENSE CATEGORY ──────────────────────────────────────
export async function addExpCat() {
  const val = document.getElementById('new-exp-cat').value.trim();
  if (!val) return;
  settings.expenseCategories.push(val);
  document.getElementById('new-exp-cat').value = '';
  await saveSettings('Expense category added');
  renderExpCatList();
}

export async function removeExpCat(idx) {
  settings.expenseCategories.splice(idx, 1);
  await saveSettings('Expense category removed');
  renderExpCatList();
}

async function saveSettings(detail = 'Settings updated') {
  await DB.set('settings', settings);
  await auditLog('UPDATE', 'Settings', 'settings', null, detail);
  toast(detail + '!');
}

// Expose to window
window.removePackCat    = removePackCat;
window.removeLabelSheet = async (idx) => { settings.labelSheets.splice(idx, 1); await saveSettings('Label sheet removed'); renderLabelSheetList(); };
window.removeExpCat     = removeExpCat;
