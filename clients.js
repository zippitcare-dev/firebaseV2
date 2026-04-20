// clients.js — Client management + label tracking per client
import { DB, objToArr, fmt, today, nowISO, colorFor, initials } from './firebase.js';
import { toast, confirm2 } from './app.js';
import { settings, getCategoryName, getLabelSheet, labelCostPerPack } from './settings.js';
import { currentUser } from './users.js';
import { auditLog } from './audit.js';

export let clients = [];

// ── LOAD ──────────────────────────────────────────────────────
export async function loadClients() {
  const data = await DB.get('clients');
  clients = objToArr(data).filter(c => c.active !== false);
}

// ── RENDER CLIENTS PAGE ───────────────────────────────────────
export function renderClients() {
  const filter = document.querySelector('#cli-chips .chip-f.on')?.dataset.f || 'all';
  const search = (document.getElementById('cli-search')?.value || '').toLowerCase();
  const sortBy = document.getElementById('cli-sort')?.value || 'name';

  let list = clients.filter(c => {
    if (search && !c.name?.toLowerCase().includes(search) && !c.location?.toLowerCase().includes(search)) return false;
    if (filter === 'low-labels') {
      // Has at least one category with < 100 labels remaining
      const labels = c.labels || {};
      const hasLow = Object.values(labels).some(l => {
        const remaining = Number(l.totalLabels || 0) - Number(l.labelsUsed || 0) - Number(l.labelsWasted || 0);
        return remaining < 100;
      });
      if (!hasLow) return false;
    }
    return true;
  });

  // Sort
  if (sortBy === 'labels-high' || sortBy === 'labels-low') {
    list = list.sort((a, b) => {
      const aLabels = getTotalLabelsRemaining(a);
      const bLabels = getTotalLabelsRemaining(b);
      return sortBy === 'labels-high' ? bLabels - aLabels : aLabels - bLabels;
    });
  }

  document.getElementById('cli-count').textContent = list.length + ' Clients';
  const el = document.getElementById('cli-list');

  if (!list.length) {
    el.innerHTML = `<div class="empty"><div class="empty-icon">👥</div><div class="empty-text">No clients yet</div><div class="empty-sub">Tap + to add your first client</div></div>`;
    return;
  }

  el.innerHTML = '<div class="card">';
  list.forEach(c => {
    const labelsRemaining = getTotalLabelsRemaining(c);
    const packsReady      = getTotalPacksReady(c);
    el.innerHTML += `
      <div class="li" onclick="window.openClientDetail('${c.id}')" style="cursor:pointer">
        <div class="li-av" style="background:${colorFor(c.id)}">${initials(c.name)}</div>
        <div class="li-info">
          <div class="li-name">${c.name}</div>
          <div class="li-sub">📍${c.location || '—'} · 🏷️ ${labelsRemaining} labels · 📦 ${packsReady} packs ready</div>
        </div>
        <div class="li-right">
          <span class="badge ${labelsRemaining < 50 ? 'b-red' : labelsRemaining < 200 ? 'b-amber' : 'b-green'}">
            ${labelsRemaining < 50 ? 'Low!' : labelsRemaining < 200 ? 'Medium' : 'Good'}
          </span>
        </div>
      </div>`;
  });
  el.innerHTML += '</div>';

  // Chip listeners
  document.querySelectorAll('#cli-chips .chip-f').forEach(ch => {
    ch.onclick = () => { document.querySelectorAll('#cli-chips .chip-f').forEach(x => x.classList.remove('on')); ch.classList.add('on'); renderClients(); };
  });
}

// ── LABEL HELPERS ─────────────────────────────────────────────
function getLabelsRemaining(client, catId) {
  const l = client.labels?.[catId] || {};
  return Math.max(0, Number(l.totalLabels || 0) - Number(l.labelsUsed || 0) - Number(l.labelsWasted || 0));
}

function getPacksReady(client, catId) {
  const cat = settings.packCategories.find(c => c.id === catId);
  if (!cat || !cat.bottlesPerPack) return 0;
  return Math.floor(getLabelsRemaining(client, catId) / cat.bottlesPerPack);
}

export function getTotalLabelsRemaining(client) {
  return Object.keys(client.labels || {}).reduce((s, catId) => s + getLabelsRemaining(client, catId), 0);
}

export function getTotalPacksReady(client) {
  return Object.keys(client.labels || {}).reduce((s, catId) => s + getPacksReady(client, catId), 0);
}

// ── CLIENT MODAL ──────────────────────────────────────────────
export function openClientModal(editId = null) {
  window._editCliId = editId;
  const c = editId ? clients.find(x => x.id === editId) : null;
  document.getElementById('cli-modal-title').textContent = editId ? 'Edit Client' : 'New Client';
  document.getElementById('c-name').value     = c?.name     || '';
  document.getElementById('c-loc').value      = c?.location || '';
  document.getElementById('c-phone').value    = c?.phone    || '';
  document.getElementById('c-notes').value    = c?.notes    || '';
  buildClientCatRows(c);
  if (editId) document.getElementById('modal-cli-detail').classList.remove('show');
  document.getElementById('modal-client').classList.add('show');
}

function buildClientCatRows(c = null) {
  const el = document.getElementById('cli-cat-rows');
  el.innerHTML = '<div class="section-label" style="margin-bottom:8px">Selling Price per Pack (₹) — leave 0 to skip</div>';
  settings.packCategories.forEach(cat => {
    const existing = c?.categories?.[cat.id]?.sellingPrice || '';
    el.innerHTML += `
      <div class="pack-card" style="margin-bottom:8px">
        <div class="pack-card-title">${cat.model} ${cat.size}</div>
        <div class="pack-field">
          <label class="pack-field-label">Selling Price / Pack (₹)</label>
          <input class="pack-input" type="number" min="0" placeholder="0"
            id="csp_${cat.id}" value="${existing}"/>
        </div>
      </div>`;
  });
}

export async function submitClient() {
  const name = document.getElementById('c-name').value.trim();
  if (!name) { toast('Enter client name', true); return; }

  const categories = {};
  settings.packCategories.forEach(cat => {
    const price = Number(document.getElementById('csp_' + cat.id)?.value || 0);
    if (price > 0) categories[cat.id] = { sellingPrice: price, priceHistory: [] };
  });

  const data = {
    name, location: document.getElementById('c-loc').value,
    phone: document.getElementById('c-phone').value,
    notes: document.getElementById('c-notes').value,
    categories, labels: window._editCliId ? (clients.find(x => x.id === window._editCliId)?.labels || {}) : {},
    active: true, createdAt: nowISO(), createdBy: currentUser.name,
    modifiedAt: nowISO(), modifiedBy: currentUser.name,
  };

  const btn = document.querySelector('#modal-client .btn-primary');
  btn.textContent = 'Saving…'; btn.disabled = true;

  if (window._editCliId) {
    await DB.update('clients/' + window._editCliId, data);
    await auditLog('UPDATE', 'Clients', window._editCliId, null, name);
  } else {
    const r = await DB.push('clients', data);
    await auditLog('CREATE', 'Clients', r.key, null, name);
  }

  btn.textContent = 'Save Client'; btn.disabled = false;
  document.getElementById('modal-client').classList.remove('show');
  toast('Client saved!');
  await loadClients();
  renderClients();
}

// ── CLIENT DETAIL MODAL ───────────────────────────────────────
export function openClientDetail(clientId) {
  window._editCliId = clientId;
  const c = clients.find(x => x.id === clientId);
  if (!c) return;

  document.getElementById('cdet-av').textContent    = initials(c.name);
  document.getElementById('cdet-av').style.background = colorFor(c.id);
  document.getElementById('cdet-name').textContent  = c.name;
  document.getElementById('cdet-sub').textContent   = `📍${c.location || '—'} · 📞${c.phone || '—'}`;

  // Prices
  let priceHtml = '';
  Object.entries(c.categories || {}).forEach(([catId, cat]) => {
    priceHtml += `<div class="info-row"><span class="info-label">${getCategoryName(catId)}</span><span class="info-val">${fmt(cat.sellingPrice)}/pack</span></div>`;
  });
  document.getElementById('cdet-prices').innerHTML = priceHtml || '<div style="color:var(--text3);font-size:13px">No prices set</div>';

  // Labels
  renderClientLabelDetail(c);

  // Pack selector for price update
  const opts = Object.keys(c.categories || {}).map(catId => `<option value="${catId}">${getCategoryName(catId)}</option>`).join('');
  document.getElementById('cdet-cat-sel').innerHTML = opts;
  document.getElementById('cdet-new-price').value = '';

  document.getElementById('modal-cli-detail').classList.add('show');
}

function renderClientLabelDetail(c) {
  let html = '';
  Object.entries(c.labels || {}).forEach(([catId, l]) => {
    const sheet     = getLabelSheet(catId);
    const remaining = getLabelsRemaining(c, catId);
    const ready     = getPacksReady(c, catId);
    const total     = Number(l.totalLabels || 0);
    const pct       = total > 0 ? Math.min(100, (remaining / total) * 100) : 0;
    html += `
      <div class="pack-card" style="margin-bottom:8px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <span class="pack-card-title">${getCategoryName(catId)}</span>
          <span class="badge ${remaining < 50 ? 'b-red' : remaining < 200 ? 'b-amber' : 'b-green'}">${remaining} labels</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:11px;text-align:center;margin-bottom:8px">
          <div style="background:var(--bg);border-radius:8px;padding:6px"><div style="color:var(--text2)">Total</div><div style="font-weight:800">${total}</div></div>
          <div style="background:var(--bg);border-radius:8px;padding:6px"><div style="color:var(--text2)">Used</div><div style="font-weight:800;color:var(--accent)">${l.labelsUsed || 0}</div></div>
          <div style="background:var(--bg);border-radius:8px;padding:6px"><div style="color:var(--text2)">Wasted</div><div style="font-weight:800;color:var(--red)">${l.labelsWasted || 0}</div></div>
        </div>
        <div class="prog"><div class="prog-fill" style="width:${pct}%;background:${pct > 50 ? 'var(--green)' : pct > 20 ? 'var(--amber)' : 'var(--red)'}"></div></div>
        <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px;color:var(--text2)">
          <span>📦 ${ready} packs ready</span>
          <span>${sheet ? `${l.sheetsAdded || 0} sheets · ${sheet.labelsPerSheet} labels/sheet` : 'No sheet configured'}</span>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px">
          <button class="btn-sm" style="flex:1" onclick="window.openAddSheetModal('${c.id}','${catId}')">Add Sheets</button>
          <button class="btn-sm outline" style="flex:1" onclick="window.openLabelWastageModal('${c.id}','${catId}')">Label Wastage</button>
        </div>
      </div>`;
  });
  document.getElementById('cdet-labels').innerHTML = html || '<div style="color:var(--text3);font-size:13px;padding:12px 0">No label sheets added yet. Add sheets after configuring categories.</div>';
}

// ── ADD LABEL SHEETS ──────────────────────────────────────────
export function openAddSheetModal(clientId, catId) {
  window._sheetClientId = clientId;
  window._sheetCatId    = catId;
  document.getElementById('sheet-cat-name').textContent = getCategoryName(catId);
  const sheet = getLabelSheet(catId);
  document.getElementById('sheet-labels-info').textContent = sheet
    ? `${sheet.labelsPerSheet} labels/sheet · ₹${sheet.pricePerSheet}/sheet`
    : 'No sheet configured in settings';
  document.getElementById('add-sheet-count').value = '';
  document.getElementById('modal-add-sheets').classList.add('show');
}

export async function submitAddSheets() {
  const clientId   = window._sheetClientId;
  const catId      = window._sheetCatId;
  const sheetCount = Number(document.getElementById('add-sheet-count').value || 0);
  if (!sheetCount) { toast('Enter sheet count', true); return; }

  const sheet = getLabelSheet(catId);
  if (!sheet) { toast('No label sheet configured for this category in Settings', true); return; }

  const c        = clients.find(x => x.id === clientId);
  const existing = c?.labels?.[catId] || { totalLabels: 0, sheetsAdded: 0, labelsUsed: 0, labelsWasted: 0, notes: [] };
  const newLabels = sheetCount * sheet.labelsPerSheet;

  await confirm2(`Add ${sheetCount} sheets for ${getCategoryName(catId)}?`,
    `This adds ${newLabels} labels for ${c?.name}`, async () => {
    await DB.update(`clients/${clientId}/labels/${catId}`, {
      totalLabels:  (existing.totalLabels  || 0) + newLabels,
      sheetsAdded:  (existing.sheetsAdded  || 0) + sheetCount,
      labelsUsed:   existing.labelsUsed   || 0,
      labelsWasted: existing.labelsWasted || 0,
    });
    await auditLog('UPDATE', 'Labels', clientId, null, `Added ${sheetCount} sheets (${newLabels} labels) for ${getCategoryName(catId)} — ${c?.name}`);
    document.getElementById('modal-add-sheets').classList.remove('show');
    toast(`Added ${newLabels} labels!`);
    await loadClients();
    openClientDetail(clientId);
  });
}

// ── LABEL WASTAGE ─────────────────────────────────────────────
export function openLabelWastageModal(clientId, catId) {
  window._labelWasteClientId = clientId;
  window._labelWasteCatId    = catId;
  const c = clients.find(x => x.id === clientId);
  const remaining = getLabelsRemaining(c, catId);
  document.getElementById('lw-cat-name').textContent  = getCategoryName(catId);
  document.getElementById('lw-remaining').textContent = remaining + ' labels remaining';
  document.getElementById('lw-qty').value  = '';
  document.getElementById('lw-note').value = '';
  document.getElementById('modal-label-wastage').classList.add('show');
}

export async function submitLabelWastage() {
  const clientId = window._labelWasteClientId;
  const catId    = window._labelWasteCatId;
  const qty      = Number(document.getElementById('lw-qty').value  || 0);
  const note     = document.getElementById('lw-note').value.trim();
  if (!qty || !note) { toast('Enter quantity and note', true); return; }

  const c         = clients.find(x => x.id === clientId);
  const remaining = getLabelsRemaining(c, catId);
  if (qty > remaining) { toast(`Only ${remaining} labels remaining`, true); return; }

  await confirm2(`Mark ${qty} labels as wastage?`, `Note: "${note}"`, async () => {
    const existing = c?.labels?.[catId] || {};
    await DB.update(`clients/${clientId}/labels/${catId}`, {
      labelsWasted: (existing.labelsWasted || 0) + qty,
    });
    // Log wastage
    await DB.push('wastage', {
      type: 'label', clientId, clientName: c?.name, categoryId: catId,
      qty, note, createdAt: nowISO(), createdBy: currentUser.name,
    });
    await auditLog('CREATE', 'Wastage', clientId, null, `${qty} labels wasted — ${getCategoryName(catId)} — ${c?.name} — ${note}`);
    document.getElementById('modal-label-wastage').classList.remove('show');
    toast('Label wastage recorded');
    await loadClients();
    openClientDetail(clientId);
  });
}

// ── PRICE UPDATE ──────────────────────────────────────────────
export async function submitPriceUpdate() {
  const clientId = window._editCliId;
  const catId    = document.getElementById('cdet-cat-sel').value;
  const newPrice = Number(document.getElementById('cdet-new-price').value);
  if (!newPrice) { toast('Enter new price', true); return; }

  const c        = clients.find(x => x.id === clientId);
  const oldPrice = c?.categories?.[catId]?.sellingPrice || 0;
  const history  = [...(c?.categories?.[catId]?.priceHistory || []), {
    oldPrice, newPrice, date: today(), changedBy: currentUser.name
  }];

  await DB.update(`clients/${clientId}/categories/${catId}`, { sellingPrice: newPrice, priceHistory: history });
  await auditLog('UPDATE', 'Clients', clientId, `${getCategoryName(catId)}: ₹${oldPrice}`, `₹${newPrice}`);
  toast('Price updated!');
  await loadClients();
  openClientDetail(clientId);
}

// ── DELETE CLIENT ─────────────────────────────────────────────
export async function deleteClient() {
  const clientId = window._editCliId;
  const c = clients.find(x => x.id === clientId);
  await confirm2(`Delete ${c?.name}?`, 'All client data will be removed.', async () => {
    await DB.update('clients/' + clientId, { active: false });
    await auditLog('DELETE', 'Clients', clientId, c?.name, null);
    document.getElementById('modal-cli-detail').classList.remove('show');
    toast('Client deleted');
    await loadClients();
    renderClients();
  });
}

// Expose to window
window.openClientDetail       = openClientDetail;
window.openAddSheetModal      = openAddSheetModal;
window.openLabelWastageModal  = openLabelWastageModal;
