// app.js — Main orchestrator, navigation, shared utilities
import { DB, objToArr } from './firebase.js';
import { loadSettings, settings, openSettingsModal, addPackCategory, addLabelSheet, addExpCat, populateLabelSheetCatSelect } from './settings.js';
import { loadUsers, currentUser, buildNumpad, checkPin, goStep1, openUsersModal, addUser } from './users.js';
import { loadBatches, batches, renderInventory, openBatchModal, submitBatch, updateBatchCostPreview, submitWastage } from './batches.js';
import { loadClients, clients, renderClients, openClientModal, submitClient, openClientDetail, submitPriceUpdate, submitAddSheets, submitLabelWastage, deleteClient } from './clients.js';
import { loadSales, sales, renderSales, openSaleModal, loadSalePackRows, calcSaleTotal, togglePaidField, submitSale, openSaleDetail, editSalePayment, deleteSale } from './sales.js';
import { renderDashboard, initMonthPicker } from './dashboard.js';
import { openAuditModal, auditLog } from './audit.js';

export let expenses = [];

// ── SHARED UTILITIES ──────────────────────────────────────────
export function toast(msg, err = false) {
  if (!msg) return;
  const t = document.getElementById('toast');
  document.getElementById('toast-icon').textContent = err ? '✕' : '✓';
  document.getElementById('toast-msg').textContent  = msg;
  t.style.background = err ? 'var(--red-d)'   : 'var(--surface)';
  t.style.color      = err ? 'var(--red)'     : 'var(--text)';
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2800);
}

export function confirm2(title, msg, onConfirm) {
  return new Promise(resolve => {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-msg').textContent   = msg;
    document.getElementById('confirm-modal').classList.add('show');
    window._confirmResolve = async () => {
      document.getElementById('confirm-modal').classList.remove('show');
      await onConfirm();
      resolve(true);
    };
    window._confirmCancel = () => {
      document.getElementById('confirm-modal').classList.remove('show');
      resolve(false);
    };
  });
}

export function showPage(name) { _showPage(name); }

// ── THEME ─────────────────────────────────────────────────────
let isLight = false;
function toggleTheme() {
  isLight = !isLight;
  document.body.classList.toggle('light', isLight);
  document.getElementById('theme-btn').textContent = isLight ? '🌙' : '☀️';
  localStorage.setItem('zp-theme', isLight ? 'light' : 'dark');
}

// ── LOGO ──────────────────────────────────────────────────────
let pendingLogoUrl = null;
function openLogoModal() {
  const saved = localStorage.getItem('zp-logo');
  if (saved) { document.getElementById('logo-prev-text').style.display='none'; document.getElementById('logo-prev-img').style.display='block'; document.getElementById('logo-prev-img').src=saved; }
  else { document.getElementById('logo-prev-text').style.display='block'; document.getElementById('logo-prev-img').style.display='none'; }
  document.getElementById('modal-logo').classList.add('show');
}
function previewLogo(e) {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => { pendingLogoUrl = ev.target.result; document.getElementById('logo-prev-text').style.display='none'; document.getElementById('logo-prev-img').style.display='block'; document.getElementById('logo-prev-img').src=pendingLogoUrl; };
  reader.readAsDataURL(file);
}
function saveLogo() {
  if (!pendingLogoUrl) { toast('Choose an image first', true); return; }
  localStorage.setItem('zp-logo', pendingLogoUrl);
  applyLogoSilent(pendingLogoUrl);
  document.getElementById('modal-logo').classList.remove('show');
  toast('Logo saved!');
}
function removeLogo() {
  localStorage.removeItem('zp-logo'); applyLogoSilent(null);
  document.getElementById('modal-logo').classList.remove('show');
  toast('Logo removed');
}
export function applyLogoSilent(url) {
  const text = document.getElementById('tb-logo-text');
  const img  = document.getElementById('tb-logo-img');
  const lt   = document.getElementById('login-logo-text');
  const li   = document.getElementById('login-logo-img');
  if (url) {
    if (text) text.style.display = 'none'; if (img) { img.style.display='block'; img.src=url; }
    if (lt)   lt.style.display   = 'none'; if (li)  { li.style.display='block';  li.src=url;  }
  } else {
    if (text) text.style.display = 'block'; if (img) img.style.display='none';
    if (lt)   lt.style.display   = 'block'; if (li)  li.style.display='none';
  }
}

// ── NAVIGATION ────────────────────────────────────────────────
const PAGE_TITLES = {
  dashboard:'Dashboard', inventory:'Stock', clients:'Clients', sales:'Sales',
  more:'More', payments:'Payments', expenses:'Expenses', profit:'Profit Report'
};
const FAB_PAGES = ['inventory','clients','sales','expenses'];

function _showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('on'));
  document.querySelectorAll('.bnav-item').forEach(b => b.classList.remove('on'));
  document.getElementById('pg-' + name)?.classList.add('on');
  document.querySelector(`.bnav-item[data-p="${name}"]`)?.classList.add('on');
  document.getElementById('tb-title').textContent = PAGE_TITLES[name] || name;
  document.getElementById('fab').classList.toggle('hide', !FAB_PAGES.includes(name));

  if (name === 'dashboard') renderDashboard(expenses);
  if (name === 'inventory')  renderInventory();
  if (name === 'clients')    renderClients();
  if (name === 'sales')      renderSales();
}

function openAddModal() {
  const pg = document.querySelector('.page.on')?.id?.replace('pg-','');
  if (pg === 'inventory') openBatchModal();
  else if (pg === 'clients') openClientModal();
  else openSaleModal();
}

// ── MODAL CLOSE HELPERS ───────────────────────────────────────
function closeAllModals() {
  document.querySelectorAll('.modal-bg').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
  });
}

// ── ROLE SETUP ────────────────────────────────────────────────
export function setupRoles() {
  const r = currentUser?.role;
  if (r === 'staff') {
    document.getElementById('menu-pay')?.classList.add('hide');
    document.getElementById('menu-exp')?.classList.add('hide');
    document.getElementById('menu-profit')?.classList.add('hide');
    document.getElementById('owner-tools')?.classList.add('hide');
  }
  if (r === 'partner') {
    document.getElementById('owner-tools')?.classList.add('hide');
  }
}

// ── LOAD EXPENSES ─────────────────────────────────────────────
async function loadExpenses() {
  const data = await DB.get('expenses');
  expenses = objToArr(data);
}

// ── BOOT ──────────────────────────────────────────────────────
async function boot() {
  // Apply saved preferences silently
  if (localStorage.getItem('zp-theme') === 'light') toggleTheme();
  const savedLogo = localStorage.getItem('zp-logo');
  if (savedLogo) applyLogoSilent(savedLogo);

  // Splash
  await new Promise(r => setTimeout(r, 2200));
  document.getElementById('splash').classList.add('out');
  setTimeout(() => document.getElementById('splash').style.display = 'none', 450);

  // Load settings + users for login
  await loadSettings();
  await loadUsers();
  buildNumpad();
  initMonthPicker();
}

// Login success
window.addEventListener('login-success', async (e) => {
  const user = e.detail;
  document.getElementById('login').classList.add('out');
  setTimeout(() => document.getElementById('login').style.display = 'none', 400);
  document.getElementById('app').classList.add('show');

  document.getElementById('chip-av').textContent       = user.initials || user.name.slice(0,2);
  document.getElementById('chip-av').style.background  = user.color || '#6c63ff';
  document.getElementById('chip-name').textContent     = user.name;
  document.getElementById('logout-sub').textContent    = `${user.name} · ${user.role}`;

  setupRoles();
  await Promise.all([loadBatches(), loadClients(), loadSales(), loadExpenses()]);
  renderDashboard(expenses);

  // Real-time listeners
  DB.listen('batches',  data => { const { batches: b } = { batches: objToArr(data) }; });
  DB.listen('sales',    data => { });
  DB.listen('clients',  data => { });
});

// Data changed event (after sale saves)
window.addEventListener('data-changed', async () => {
  await Promise.all([loadBatches(), loadClients(), loadSales(), loadExpenses()]);
});

// ── WIRE UP ALL WINDOW FUNCTIONS ──────────────────────────────
window.checkPin         = checkPin;
window.goStep1          = goStep1;
window.showPage         = _showPage;
window.openAddModal     = openAddModal;
window.toggleTheme      = toggleTheme;
window.openLogoModal    = openLogoModal;
window.previewLogo      = previewLogo;
window.saveLogo         = saveLogo;
window.removeLogo       = removeLogo;
window.openSettingsModal = openSettingsModal;
window.addPackCategory  = addPackCategory;
window.addLabelSheet    = addLabelSheet;
window.populateLabelSheetCatSelect = populateLabelSheetCatSelect;
window.addExpCat        = addExpCat;
window.openUsersModal   = openUsersModal;
window.addUser          = addUser;
window.openAuditModal   = openAuditModal;
window.submitBatch      = submitBatch;
window.submitWastage    = submitWastage;
window.openClientModal  = openClientModal;
window.submitClient     = submitClient;
window.submitPriceUpdate = submitPriceUpdate;
window.submitAddSheets  = submitAddSheets;
window.submitLabelWastage = submitLabelWastage;
window.deleteClient     = deleteClient;
window.openSaleModal    = openSaleModal;
window.loadSalePackRows = loadSalePackRows;
window.togglePaidField  = togglePaidField;
window.submitSale       = submitSale;
window.editSalePayment  = editSalePayment;
window.deleteSale       = deleteSale;
window._confirmResolve  = null;
window._confirmCancel   = null;

// Close modals on backdrop click
document.addEventListener('DOMContentLoaded', () => {
  closeAllModals();
  boot();
});
