// batches.js — Inventory / batch management
import { DB, objToArr, fmt, today, nowISO } from './firebase.js';
import { toast, confirm2 } from './app.js';
import { settings, getCategoryName, labelCostPerPack } from './settings.js';
import { currentUser } from './users.js';
import { auditLog } from './audit.js';

export let batches = [];

// ── LOAD ──────────────────────────────────────────────────────
export async function loadBatches() {
  const data = await DB.get('batches');
  batches = objToArr(data);
}

// ── RENDER INVENTORY PAGE ─────────────────────────────────────
export function renderInventory() {
  const totalBatches = batches.length;
  let   totalPacks   = 0;
  batches.forEach(b => {
    Object.values(b.items || {}).forEach(it => { totalPacks += Number(it.qtyRemaining || 0); });
  });
  document.getElementById('inv-batches').textContent = totalBatches;
  document.getElementById('inv-packs').textContent   = totalPacks.toLocaleString();

  const el = document.getElementById('inv-list');
  if (!batches.length) {
    el.innerHTML = `<div class="empty"><div class="empty-icon">📦</div><div class="empty-text">No batches yet</div><div class="empty-sub">Tap + to add your first batch</div></div>`;
    return;
  }
  el.innerHTML = '';
  [...batches].reverse().forEach(b => renderBatchCard(el, b));
}

function renderBatchCard(container, b) {
  const items = Object.values(b.items || {});
  const totalQtyBought    = items.reduce((s, it) => s + Number(it.qtyBought    || 0), 0);
  const totalQtyRemaining = items.reduce((s, it) => s + Number(it.qtyRemaining || 0), 0);
  const totalQtyWasted    = items.reduce((s, it) => s + Number(it.qtyWasted    || 0), 0);

  let itemsHtml = items.map(it => `
    <div class="pack-card" style="margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <span class="pack-card-title">${getCategoryName(it.categoryId)}</span>
        <span class="badge b-purple">${Number(it.qtyRemaining || 0)} remaining</span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:11px;text-align:center">
        <div style="background:var(--surface);border-radius:8px;padding:6px">
          <div style="color:var(--text2)">Bought</div>
          <div style="font-weight:800;color:var(--text)">${it.qtyBought}</div>
        </div>
        <div style="background:var(--surface);border-radius:8px;padding:6px">
          <div style="color:var(--text2)">Sold</div>
          <div style="font-weight:800;color:var(--green)">${Number(it.qtySold || 0)}</div>
        </div>
        <div style="background:var(--surface);border-radius:8px;padding:6px">
          <div style="color:var(--text2)">Wasted</div>
          <div style="font-weight:800;color:var(--red)">${Number(it.qtyWasted || 0)}</div>
        </div>
      </div>
      <div style="margin-top:8px;font-size:11px;color:var(--text2)">
        Buy cost: ${fmt(it.buyingCostPerPack)}/pack · Delivery: ${fmt(it.deliveryShare)}/pack · <span style="color:var(--accent);font-weight:700">Total: ${fmt(it.totalCostPerPack)}/pack</span>
      </div>
    </div>`).join('');

  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `
    <div class="card-header">
      <div>
        <div style="font-size:16px;font-weight:800;color:var(--text)">${b.batchNo}</div>
        <div style="font-size:12px;color:var(--text2);margin-top:2px">📅 ${b.purchaseDate} · By ${b.createdBy}</div>
      </div>
      <span class="badge ${totalQtyRemaining > 0 ? 'b-green' : 'b-red'}">${totalQtyRemaining > 0 ? 'Active' : 'Empty'}</span>
    </div>
    ${itemsHtml}
    <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:4px;display:flex;justify-content:space-between;align-items:center;font-size:12px">
      <span style="color:var(--text2)">Delivery: ${fmt(b.deliveryCharge)} · ${totalQtyBought} total packs</span>
      <div style="display:flex;gap:8px">
        ${currentUser.role !== 'staff' ? `<button class="btn-sm outline" onclick="window.openWastageModal('${b.id}')">Mark Wastage</button>` : ''}
        ${currentUser.role === 'owner' ? `<button class="btn-danger" style="padding:5px 10px;font-size:11px;border-radius:8px" onclick="window.deleteBatch('${b.id}')">Delete</button>` : ''}
      </div>
    </div>
    ${b.notes ? `<div style="font-size:12px;color:var(--text2);margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">${b.notes}</div>` : ''}`;
  container.appendChild(card);
}

// ── OPEN BATCH MODAL ──────────────────────────────────────────
export function openBatchModal() {
  document.getElementById('b-no').value       = '';
  document.getElementById('b-date').value     = today();
  document.getElementById('b-total-cost').value = '';
  document.getElementById('b-delivery').value = '';
  document.getElementById('b-notes').value    = '';
  buildBatchItemRows();
  updateBatchCostPreview();
  document.getElementById('modal-batch').classList.add('show');
}

function buildBatchItemRows() {
  const el = document.getElementById('batch-item-rows');
  el.innerHTML = '';
  settings.packCategories.forEach(cat => {
    const row = document.createElement('div');
    row.className = 'pack-card';
    row.id = `brow_${cat.id}`;
    row.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <div class="pack-card-title">${cat.model} ${cat.size}</div>
        <span style="font-size:11px;color:var(--text2)">${cat.bottlesPerPack} bottles/pack</span>
      </div>
      <div class="pack-field">
        <label class="pack-field-label">Quantity (packs)</label>
        <input class="pack-input" type="number" min="0" placeholder="0"
          id="bq_${cat.id}" oninput="window.updateBatchCostPreview()"/>
      </div>
      <div class="pack-field">
        <label class="pack-field-label">Buying Cost per Pack (₹)</label>
        <input class="pack-input" type="number" min="0" placeholder="0"
          id="bc_${cat.id}" oninput="window.updateBatchCostPreview()"/>
      </div>
      <div class="pack-preview" id="bprev_${cat.id}"></div>`;
    el.appendChild(row);
  });
}

export function updateBatchCostPreview() {
  const totalCost = Number(document.getElementById('b-total-cost')?.value || 0);
  const delivery  = Number(document.getElementById('b-delivery')?.value   || 0);
  let totalPacks  = 0;
  settings.packCategories.forEach(cat => {
    totalPacks += Number(document.getElementById('bq_' + cat.id)?.value || 0);
  });
  const deliveryPerPack = totalPacks > 0 ? delivery / totalPacks : 0;
  settings.packCategories.forEach(cat => {
    const qty   = Number(document.getElementById('bq_'  + cat.id)?.value || 0);
    const cost  = Number(document.getElementById('bc_'  + cat.id)?.value || 0);
    const prev  = document.getElementById('bprev_' + cat.id);
    if (!prev) return;
    if (qty > 0 && cost > 0) {
      const total = cost + deliveryPerPack;
      prev.textContent = `Buy: ${fmt(cost)} + Delivery: ${fmt(deliveryPerPack)} = ${fmt(total)}/pack`;
    } else {
      prev.textContent = '';
    }
  });
}

// ── SUBMIT BATCH ──────────────────────────────────────────────
export async function submitBatch() {
  const batchNo    = document.getElementById('b-no').value.trim();
  const date       = document.getElementById('b-date').value;
  const delivery   = Number(document.getElementById('b-delivery').value || 0);
  const notes      = document.getElementById('b-notes').value;
  if (!batchNo || !date) { toast('Fill batch number and date', true); return; }

  let totalPacks = 0;
  const items    = {};
  settings.packCategories.forEach(cat => {
    const qty  = Number(document.getElementById('bq_' + cat.id)?.value || 0);
    const cost = Number(document.getElementById('bc_' + cat.id)?.value || 0);
    if (qty > 0) {
      totalPacks += qty;
      items[cat.id] = { categoryId: cat.id, qtyBought: qty, buyingCostPerPack: cost, qtySold: 0, qtyWasted: 0, qtyRemaining: qty };
    }
  });

  if (!totalPacks) { toast('Add at least one pack type with quantity', true); return; }

  // Calculate delivery share and total cost per pack
  const deliveryPerPack = totalPacks > 0 ? delivery / totalPacks : 0;
  Object.keys(items).forEach(catId => {
    items[catId].deliveryShare    = deliveryPerPack;
    items[catId].totalCostPerPack = items[catId].buyingCostPerPack + deliveryPerPack;
  });

  const btn = document.querySelector('#modal-batch .btn-primary');
  btn.textContent = 'Saving…'; btn.disabled = true;

  const batch = {
    batchNo, purchaseDate: date, deliveryCharge: delivery,
    totalPacks, items, notes,
    createdAt: nowISO(), createdBy: currentUser.name,
    modifiedAt: nowISO(), modifiedBy: currentUser.name,
  };

  const r = await DB.push('batches', batch);
  await auditLog('CREATE', 'Inventory', r.key, null, batchNo);

  btn.textContent = 'Save Batch'; btn.disabled = false;
  document.getElementById('modal-batch').classList.remove('show');
  toast('Batch saved!');

  const data = await DB.get('batches');
  batches = objToArr(data);
  renderInventory();
}

// ── DELETE BATCH ──────────────────────────────────────────────
export async function deleteBatch(id) {
  const b = batches.find(x => x.id === id);
  await confirm2(`Delete batch ${b?.batchNo}?`, 'This cannot be undone.', async () => {
    await DB.remove('batches/' + id);
    await auditLog('DELETE', 'Inventory', id, b?.batchNo, null);
    toast('Batch deleted');
    const data = await DB.get('batches');
    batches = objToArr(data);
    renderInventory();
  });
}

// ── WASTAGE MODAL ─────────────────────────────────────────────
export function openWastageModal(batchId) {
  const b = batches.find(x => x.id === batchId);
  if (!b) return;
  window._wastageTargetBatchId = batchId;
  const sel = document.getElementById('w-batch-cat');
  sel.innerHTML = '<option value="">— Select pack type —</option>' +
    Object.values(b.items || {}).map(it =>
      `<option value="${it.categoryId}">${getCategoryName(it.categoryId)} (${it.qtyRemaining} remaining)</option>`
    ).join('');
  document.getElementById('w-qty').value   = '';
  document.getElementById('w-note').value  = '';
  document.getElementById('w-batch-no').textContent = b.batchNo;
  document.getElementById('modal-wastage').classList.add('show');
}

export async function submitWastage() {
  const batchId = window._wastageTargetBatchId;
  const catId   = document.getElementById('w-batch-cat').value;
  const qty     = Number(document.getElementById('w-qty').value || 0);
  const note    = document.getElementById('w-note').value.trim();
  if (!catId || !qty || !note) { toast('Select pack type, quantity and note are required', true); return; }

  const b  = batches.find(x => x.id === batchId);
  const it = b?.items?.[catId];
  if (!it) return;
  if (qty > it.qtyRemaining) { toast(`Only ${it.qtyRemaining} packs remaining`, true); return; }

  await confirm2(`Mark ${qty} packs of ${getCategoryName(catId)} as wastage?`, `Note: "${note}"\nThis cannot be undone.`, async () => {
    const newRemaining = it.qtyRemaining - qty;
    const newWasted    = (it.qtyWasted || 0) + qty;
    await DB.update(`batches/${batchId}/items/${catId}`, {
      qtyRemaining: newRemaining, qtyWasted: newWasted,
    });
    // Log wastage record
    await DB.push('wastage', {
      type: 'pack', batchId, batchNo: b.batchNo, categoryId: catId,
      qty, note, cost: it.totalCostPerPack * qty,
      createdAt: nowISO(), createdBy: currentUser.name,
    });
    await auditLog('CREATE', 'Wastage', batchId, null, `${qty} packs ${getCategoryName(catId)} — ${note}`);
    document.getElementById('modal-wastage').classList.remove('show');
    toast('Wastage recorded');
    const data = await DB.get('batches');
    batches = objToArr(data);
    renderInventory();
  });
}

// Expose to window
window.updateBatchCostPreview = updateBatchCostPreview;
window.openWastageModal       = openWastageModal;
window.deleteBatch            = deleteBatch;
