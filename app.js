// app.js — Main orchestrator
import { DB, objToArr, colorFor, initials, nowISO } from './firebase.js';
import { STATE } from './state.js';
import { toast, confirm2, closeOnBackdrop } from './ui.js';
import { loadSettings, openSettingsModal, sAddPack, sAddSheet, sAddExpCat, saveLowLabelThreshold, populateSheetCatSel } from './settings.js';
import { loadUsers, buildUserGrid, buildNumpad, checkPin, goStep1, openUsersModal, addUser } from './users.js';
import { loadBatches, renderInventory, openBatchModal, submitBatch, calcBatchPreview, openBatchDetail, toggleBatchSoldOut, deleteBatch, openBatchWastageModal, submitBatchWastage } from './batches.js';
import { loadClients, renderClients, openClientModal, submitClient, openClientDetail, submitPriceUpdate, deleteClientConfirm } from './clients.js';
import { renderLabels, openAddSheetModal, submitAddSheets, openLabelWastageModal, submitLabelWastage } from './labels.js';
import { loadSales, renderSales, openSaleModal, loadSalePackRows, calcSaleTotal, togglePaidField, submitSale, openSaleDetail, editSalePayment, deleteSale, updateSaleDot } from './sales.js';
import { loadPayments, renderPayments, openPayModal, previewPayment, submitPayment } from './payments.js';
import { loadExpenses, renderExpenses, openExpModal, submitExpense, deleteExpense } from './expenses.js';
import { renderProfit } from './profit.js';
import { renderDashboard, initMonthPicker } from './dashboard.js';
import { openAuditModal } from './audit.js';

// ── SHARED UI ─────────────────────────────────────────────────
window.toast     = toast;
window.confirm2  = confirm2;
window.__confirmResolve = null;

// ── THEME ─────────────────────────────────────────────────────
let isLight=false;
function applyTheme(light){
  isLight=light;
  document.body.classList.toggle('light',light);
  const btn=document.getElementById('theme-btn');
  if(btn) btn.textContent=light?'🌙':'☀️';
}
window.toggleTheme=()=>{applyTheme(!isLight);localStorage.setItem('zp-theme',isLight?'light':'dark');};

// ── LOGO ──────────────────────────────────────────────────────
let _pendingLogo=null;
window.openLogoModal=()=>{
  const saved=localStorage.getItem('zp-logo');
  if(saved){document.getElementById('logo-prev-text').style.display='none';document.getElementById('logo-prev-img').style.display='block';document.getElementById('logo-prev-img').src=saved;}
  else{document.getElementById('logo-prev-text').style.display='block';document.getElementById('logo-prev-img').style.display='none';}
  document.getElementById('modal-logo').classList.add('show');
};
window.previewLogo=(e)=>{const f=e.target.files[0];if(!f) return;const r=new FileReader();r.onload=ev=>{_pendingLogo=ev.target.result;document.getElementById('logo-prev-text').style.display='none';document.getElementById('logo-prev-img').style.display='block';document.getElementById('logo-prev-img').src=_pendingLogo;};r.readAsDataURL(f);};
window.saveLogo=()=>{if(!_pendingLogo){toast('Choose an image first',true);return;}localStorage.setItem('zp-logo',_pendingLogo);applyLogoSilent(_pendingLogo);document.getElementById('modal-logo').classList.remove('show');toast('Logo saved!');};
window.removeLogo=()=>{localStorage.removeItem('zp-logo');applyLogoSilent(null);document.getElementById('modal-logo').classList.remove('show');toast('Logo removed');};

function applyLogoSilent(url){
  ['tb-logo-text','login-logo-text'].forEach(id=>{const el=document.getElementById(id);if(el)el.style.display=url?'none':'block';});
  ['tb-logo-img','login-logo-img'].forEach(id=>{const el=document.getElementById(id);if(el){el.style.display=url?'block':'none';if(url)el.src=url;}});
}

// ── NAVIGATION ────────────────────────────────────────────────
const PAGE_TITLES={dashboard:'Dashboard',inventory:'Stock',clients:'Clients',sales:'Sales',labels:'Labels',more:'More',payments:'Payments',expenses:'Expenses',profit:'Profit Report'};
const FAB_PAGES=['inventory','clients','sales','expenses','labels'];
let currentPage='dashboard';

function showPage(name){
  currentPage=name;
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('on'));
  document.querySelectorAll('.bnav-item').forEach(b=>b.classList.remove('on'));
  document.getElementById('pg-'+name)?.classList.add('on');
  document.querySelector(`.bnav-item[data-p="${name}"]`)?.classList.add('on');
  document.getElementById('tb-title').textContent=PAGE_TITLES[name]||name;
  document.getElementById('fab').classList.toggle('hide',!FAB_PAGES.includes(name));

  if(name==='dashboard') renderDashboard();
  if(name==='inventory')  renderInventory();
  if(name==='clients')    renderClients();
  if(name==='sales')      renderSales();
  if(name==='labels')     renderLabels();
  if(name==='payments')   renderPayments();
  if(name==='expenses')   renderExpenses();
  if(name==='profit')     renderProfit();
}
window.showPage=showPage;

function openAddModal(){
  if(currentPage==='inventory') openBatchModal();
  else if(currentPage==='clients') openClientModal();
  else if(currentPage==='expenses') openExpModal();
  else if(currentPage==='labels') toast('Select a client below to add sheets','');
  else openSaleModal();
}
window.openAddModal=openAddModal;

// ── SETUP ROLES ───────────────────────────────────────────────
function setupRoles(){
  const r=STATE.user.role;
  if(r==='staff'){
    ['menu-pay','menu-exp','menu-profit','owner-tools'].forEach(id=>document.getElementById(id)?.classList.add('hide'));
  }
  if(r==='partner'){
    document.getElementById('owner-tools')?.classList.add('hide');
  }
}

// ── LOGOUT ────────────────────────────────────────────────────
window.logout=()=>{
  STATE.user=null;
  document.getElementById('app').classList.remove('show');
  document.getElementById('login').style.display='';
  document.getElementById('login').classList.remove('out');
  document.getElementById('step-user').style.display='block';
  document.getElementById('step-pin').style.display='none';
  document.getElementById('ls2').classList.remove('on');
  document.querySelectorAll('.user-btn').forEach(b=>b.classList.remove('sel'));
  if(window._expChart){window._expChart.destroy();window._expChart=null;}
  if(window._profitChart){window._profitChart.destroy();window._profitChart=null;}
};

// ── LOAD ALL DATA ─────────────────────────────────────────────
async function loadAll(){
  await Promise.all([loadBatches(),loadClients(),loadSales(),loadExpenses(),loadPayments()]);
  updateSaleDot();
}

// ── BOOT ──────────────────────────────────────────────────────
async function boot(){
  if(localStorage.getItem('zp-theme')==='light') applyTheme(true);
  const savedLogo=localStorage.getItem('zp-logo');
  if(savedLogo) applyLogoSilent(savedLogo);
  closeOnBackdrop();

  await new Promise(r=>setTimeout(r,2200));
  document.getElementById('splash').classList.add('out');
  setTimeout(()=>document.getElementById('splash').style.display='none',450);

  await loadSettings();
  await loadUsers();
  buildNumpad();
  initMonthPicker();
}

// Login success
window.addEventListener('login-success',async(e)=>{
  const user=e.detail;
  document.getElementById('login').classList.add('out');
  setTimeout(()=>document.getElementById('login').style.display='none',400);
  document.getElementById('app').classList.add('show');
  document.getElementById('chip-av').textContent=user.initials||user.name.slice(0,2);
  document.getElementById('chip-av').style.background=user.color||'#6c63ff';
  document.getElementById('chip-name').textContent=user.name;
  document.getElementById('logout-sub').textContent=`${user.name} · ${user.role}`;
  setupRoles();
  await loadAll();
  renderDashboard();
});

// Data changed
window.addEventListener('data-changed',async()=>{await loadAll();if(currentPage==='sales')renderSales();if(currentPage==='payments')renderPayments();if(currentPage==='dashboard')renderDashboard();if(currentPage==='labels')renderLabels();});

// Wire all functions to window
window.checkPin=checkPin; window.goStep1=goStep1;
window.openSettingsModal=openSettingsModal; window.sAddPack=sAddPack; window.sAddSheet=sAddSheet; window.sAddExpCat=sAddExpCat; window.saveLowLabelThreshold=saveLowLabelThreshold;
window.openUsersModal=openUsersModal; window.addUser=addUser;
window.openBatchModal=openBatchModal; window.submitBatch=submitBatch; window.calcBatchPreview=calcBatchPreview; window.openBatchDetail=openBatchDetail; window.toggleBatchSoldOut=toggleBatchSoldOut; window.deleteBatch=deleteBatch; window.openBatchWastageModal=openBatchWastageModal; window.submitBatchWastage=submitBatchWastage;
window.openClientModal=openClientModal; window.submitClient=submitClient; window.openClientDetail=openClientDetail; window.submitPriceUpdate=submitPriceUpdate; window.deleteClientConfirm=deleteClientConfirm;
window.submitAddSheets=submitAddSheets; window.submitLabelWastage=submitLabelWastage;
window.openSaleModal=openSaleModal; window.loadSalePackRows=loadSalePackRows; window.calcSaleTotal=calcSaleTotal; window.togglePaidField=togglePaidField; window.submitSale=submitSale; window.openSaleDetail=openSaleDetail; window.editSalePayment=editSalePayment; window.deleteSale=deleteSale;
window.openPayModal=openPayModal; window.previewPayment=previewPayment; window.submitPayment=submitPayment;
window.openExpModal=openExpModal; window.submitExpense=submitExpense; window.deleteExpense=deleteExpense;
window.openAuditModal=openAuditModal;

document.addEventListener('DOMContentLoaded',boot);
