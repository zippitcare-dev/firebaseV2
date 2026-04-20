// settings.js
import { DB, objToArr, nowISO } from './firebase.js';
import { STATE } from './state.js';
import { toast } from './ui.js';

export async function loadSettings() {
  const data = await DB.get('settings');
  if (data) {
    STATE.settings.packCategories    = data.packCategories    || defaultPacks();
    STATE.settings.labelSheets       = data.labelSheets       || defaultSheets();
    STATE.settings.expenseCategories = data.expenseCategories || defaultExpCats();
    STATE.settings.lowLabelAlertPacks = data.lowLabelAlertPacks ?? 5;
  } else {
    STATE.settings.packCategories    = defaultPacks();
    STATE.settings.labelSheets       = defaultSheets();
    STATE.settings.expenseCategories = defaultExpCats();
    STATE.settings.lowLabelAlertPacks = 5;
    await DB.set('settings', STATE.settings);
  }
}

function defaultPacks() {
  return [
    {id:'sq1l',  model:'Square',  size:'1L',    bottlesPerPack:12},
    {id:'sq500', model:'Square',  size:'500ml', bottlesPerPack:24},
    {id:'sq250', model:'Square',  size:'250ml', bottlesPerPack:35},
    {id:'pr1l',  model:'Premium', size:'1L',    bottlesPerPack:12},
    {id:'pr500', model:'Premium', size:'500ml', bottlesPerPack:24},
    {id:'pr250', model:'Premium', size:'250ml', bottlesPerPack:35},
  ];
}
function defaultSheets() {
  return [
    {id:'ls_sq1l',  catId:'sq1l',  labelsPerSheet:24, pricePerSheet:25},
    {id:'ls_sq500', catId:'sq500', labelsPerSheet:44, pricePerSheet:25},
    {id:'ls_sq250', catId:'sq250', labelsPerSheet:60, pricePerSheet:25},
    {id:'ls_pr1l',  catId:'pr1l',  labelsPerSheet:15, pricePerSheet:25},
    {id:'ls_pr500', catId:'pr500', labelsPerSheet:30, pricePerSheet:25},
    {id:'ls_pr250', catId:'pr250', labelsPerSheet:48, pricePerSheet:25},
  ];
}
function defaultExpCats() {
  return ['Vehicle','Salary','Utilities','Packaging','Maintenance','Other'];
}

export function getCatName(catId) {
  const c = STATE.settings.packCategories.find(x=>x.id===catId);
  return c ? `${c.model} ${c.size}` : catId;
}
export function getSheet(catId) {
  return STATE.settings.labelSheets.find(s=>s.catId===catId)||null;
}
export function labelCostPerPack(catId) {
  const s = getSheet(catId); if(!s) return 0;
  const c = STATE.settings.packCategories.find(x=>x.id===catId); if(!c) return 0;
  return (s.pricePerSheet/s.labelsPerSheet)*c.bottlesPerPack;
}

async function saveSettings(msg) {
  await DB.set('settings', STATE.settings);
  toast(msg||'Settings saved!');
}

// ── RENDER SETTINGS MODAL ────────────────────────
export function openSettingsModal() {
  renderPackList(); renderSheetList(); renderExpCatList();
  populateSheetCatSel();
  const v = STATE.settings.lowLabelAlertPacks;
  const el = document.getElementById('low-label-threshold');
  if(el) el.value = v;
  document.getElementById('modal-settings').classList.add('show');
}

function renderPackList(){
  document.getElementById('s-packs').innerHTML = STATE.settings.packCategories.map((c,i)=>`
    <div class="settings-row">
      <span>${c.model} ${c.size} <em>(${c.bottlesPerPack} btl/pack)</em></span>
      <button onclick="window.sRemovePack(${i})">✕</button>
    </div>`).join('');
}
function renderSheetList(){
  document.getElementById('s-sheets').innerHTML = STATE.settings.labelSheets.map((s,i)=>`
    <div class="settings-row">
      <span>${getCatName(s.catId)}: ${s.labelsPerSheet} labels/sheet @ ₹${s.pricePerSheet}</span>
      <button onclick="window.sRemoveSheet(${i})">✕</button>
    </div>`).join('');
}
function renderExpCatList(){
  document.getElementById('s-expcats').innerHTML = STATE.settings.expenseCategories.map((c,i)=>`
    <div class="settings-row">
      <span>${c}</span>
      <button onclick="window.sRemoveExpCat(${i})">✕</button>
    </div>`).join('');
}
function populateSheetCatSel(){
  const sel = document.getElementById('new-sheet-cat');
  if(!sel) return;
  sel.innerHTML = '<option value="">— Category —</option>'+
    STATE.settings.packCategories.map(c=>`<option value="${c.id}">${c.model} ${c.size}</option>`).join('');
}

export async function sAddPack(){
  const model   = document.getElementById('new-pack-model').value.trim();
  const size    = document.getElementById('new-pack-size').value.trim();
  const bottles = Number(document.getElementById('new-pack-bottles').value||0);
  if(!model||!size||!bottles){toast('Fill model, size and bottles/pack',true);return;}
  const id = model.toLowerCase().replace(/\s/g,'')+size.toLowerCase().replace(/\s/g,'')+Date.now();
  STATE.settings.packCategories.push({id,model,size,bottlesPerPack:bottles});
  document.getElementById('new-pack-model').value='';
  document.getElementById('new-pack-size').value='';
  document.getElementById('new-pack-bottles').value='';
  await saveSettings('Pack category added!');
  renderPackList(); populateSheetCatSel();
}
export async function sRemovePack(i){
  STATE.settings.packCategories.splice(i,1);
  await saveSettings('Pack category removed');
  renderPackList(); populateSheetCatSel();
}
export async function sAddSheet(){
  const catId  = document.getElementById('new-sheet-cat').value;
  const labels = Number(document.getElementById('new-sheet-labels').value||0);
  const price  = Number(document.getElementById('new-sheet-price').value||25);
  if(!catId||!labels){toast('Select category and enter labels/sheet',true);return;}
  STATE.settings.labelSheets = STATE.settings.labelSheets.filter(s=>s.catId!==catId);
  STATE.settings.labelSheets.push({id:'ls_'+catId+'_'+Date.now(),catId,labelsPerSheet:labels,pricePerSheet:price});
  document.getElementById('new-sheet-labels').value='';
  document.getElementById('new-sheet-price').value='25';
  await saveSettings('Label sheet updated!');
  renderSheetList();
}
export async function sRemoveSheet(i){
  STATE.settings.labelSheets.splice(i,1);
  await saveSettings('Label sheet removed');
  renderSheetList();
}
export async function sAddExpCat(){
  const v = document.getElementById('new-expcat').value.trim();
  if(!v) return;
  STATE.settings.expenseCategories.push(v);
  document.getElementById('new-expcat').value='';
  await saveSettings('Category added!');
  renderExpCatList();
}
export async function sRemoveExpCat(i){
  STATE.settings.expenseCategories.splice(i,1);
  await saveSettings('Category removed');
  renderExpCatList();
}
export async function saveLowLabelThreshold(){
  const v = Number(document.getElementById('low-label-threshold').value||5);
  STATE.settings.lowLabelAlertPacks = v;
  await saveSettings('Alert threshold updated!');
}

window.sRemovePack   = sRemovePack;
window.sRemoveSheet  = sRemoveSheet;
window.sRemoveExpCat = sRemoveExpCat;
