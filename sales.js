// sales.js — Sales management with full cost + profit calculation
import { DB, objToArr, fmt, today, nowISO, colorFor, initials } from './firebase.js';
import { toast, confirm2 } from './app.js';
import { settings, getCategoryName, labelCostPerPack } from './settings.js';
import { batches } from './batches.js';
import { clients } from './clients.js';
import { currentUser } from './users.js';
import { auditLog } from './audit.js';

export let sales = [];

// ── LOAD ──────────────────────────────────────────────────────
export async function loadSales() {
  const data = await DB.get('sales');
  sales = objToArr(data);
}

// ── RENDER SALES PAGE ─────────────────────────────────────────
export function renderSales() {
  const filter = document.querySelector('#sale-chips .chip-f.on')?.dataset.s || '';
  let list = filter ? sales.filter(s => s.paymentStatus === filter) : [...sales];
  list.sort((a, b) => (b.saleDate > a.saleDate ? 1 : -1));

  const rev  = list.reduce((s, r) => s + Number(r.totalRevenue   || 0), 0);
  const pend = list.reduce((s, r) => s + Number(r.amountPending  || 0), 0);
  document.getElementById('sale-rev').textContent  = fmt(rev);
  document.getElementById('sale-pend').textContent = fmt(pend);
  document.getElementById('sale-count').textContent = list.length + ' Sales';

  const el = document.getElementById('sale-list');
  if (!list.length) {
    el.innerHTML = `<div class="empty"><div class="empty-icon">🧾</div><div class="empty-text">No sales yet</div><div class="empty-sub">Tap + to record a sale</div></div>`;
    return;
  }
  el.innerHTML = '<div class="card">';
  list.forEach(s => {
    const badge     = s.paymentStatus === 'paid' ? 'b-green' : s.paymentStatus === 'partial' ? 'b-amber' : 'b-red';
    const badgeText = s.paymentStatus === 'paid' ? 'Paid' : s.paymentStatus === 'partial' ? 'Partial' : 'Pending';
    el.innerHTML += `
      <div class="li" onclick="window.openSaleDetail('${s.id}')" style="cursor:pointer">
        <div class="li-av" style="background:${colorFor(s.clientId || 'x')}">${initials(s.clientName || '?')}</div>
        <div class="li-info">
          <div class="li-name">${s.clientName || s.clientId}</div>
          <div class="li-sub">${s.saleDate} · Batch: ${s.batchNo || '—'} · ${s.totalPacks} packs</div>
        </div>
        <div class="li-right">
          <div class="li-amt">${fmt(s.totalRevenue)}</div>
          <span class="badge ${badge}">${badgeText}</span>
        </div>
      </div>`;
  });
  el.innerHTML += '</div>';

  document.querySelectorAll('#sale-chips .chip-f').forEach(ch => {
    ch.onclick = () => { document.querySelectorAll('#sale-chips .chip-f').forEach(x => x.classList.remove('on')); ch.classList.add('on'); renderSales(); };
  });

  updateSaleDot();
}

// ── OPEN SALE MODAL ───────────────────────────────────────────
export function openSaleModal() {
  // Populate client select
  const cSel = document.getElementById('s-client');
  cSel.innerHTML = '<option value="">— Select client —</option>';
  clients.forEach(c => cSel.innerHTML += `<option value="${c.id}">${c.name}</option>`);

  // Populate batch select
  const bSel = document.getElementById('s-batch');
  bSel.innerHTML = '<option value="">— Select batch —</option>';
  [...batches].reverse().forEach(b => {
    const totalRemaining = Object.values(b.items || {}).reduce((s, it) => s + Number(it.qtyRemaining || 0), 0);
    if (totalRemaining > 0)
      bSel.innerHTML += `<option value="${b.id}">${b.batchNo} (${totalRemaining} packs left)</option>`;
  });

  document.getElementById('s-date').value     = today();
  document.getElementById('s-pay-status').value = 'paid';
  document.getElementById('s-paid-wrap').style.display = 'none';
  document.getElementById('sale-pack-rows').innerHTML  = '<div style="color:var(--text3);font-size:13px;padding:12px 0">Select a client and batch to see pack types</div>';
  document.getElementById('s-enterer').textContent     = currentUser.name;
  document.getElementById('s-ts').textContent          = new Date().toLocaleString('en-IN');
  resetSaleCalc();
  document.getElementById('modal-sale').classList.add('show');
}

// ── BUILD SALE PACK ROWS ──────────────────────────────────────
export function loadSalePackRows() {
  const clientId = document.getElementById('s-client').value;
  const batchId  = document.getElementById('s-batch').value;
  if (!clientId || !batchId) { resetSaleCalc(); return; }

  const c = clients.find(x => x.id === clientId);
  const b = batches.find(x => x.id === batchId);
  if (!c || !b) return;

  // Only show categories this client has prices for AND batch has stock for
  const rows = [];
  Object.entries(c.categories || {}).forEach(([catId, cat]) => {
    const batchItem = b.items?.[catId];
    if (!batchItem || batchItem.qtyRemaining <= 0) return;
    rows.push({ catId, cat, batchItem });
  });

  if (!rows.length) {
    document.getElementById('sale-pack-rows').innerHTML = '<div style="color:var(--text3);font-size:13px;padding:12px 0">No matching pack types between this client and batch</div>';
    return;
  }

  const el = document.getElementById('sale-pack-rows');
  el.innerHTML = '';
  rows.forEach(({ catId, cat, batchItem }) => {
    const labelCost = labelCostPerPack(catId);
    const totalCost = batchItem.totalCostPerPack + labelCost;
    const profit    = cat.sellingPrice - totalCost;
    const row = document.createElement('div');
    row.className = 'pack-card';
    row.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">
        <div class="pack-card-title">${getCategoryName(catId)}</div>
        <div style="text-align:right;font-size:11px;color:var(--text2)">
          <div>Sell: <span style="color:var(--green);font-weight:700">${fmt(cat.sellingPrice)}</span>/pack</div>
          <div>Cost: <span style="font-weight:700">${fmt(totalCost)}</span>/pack</div>
          <div>Profit: <span style="color:${profit >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:700">${fmt(profit)}</span>/pack</div>
        </div>
      </div>
      <div class="pack-field">
        <label class="pack-field-label">Quantity (max ${batchItem.qtyRemaining} packs)</label>
        <input class="pack-input" type="number" min="0" max="${batchItem.qtyRemaining}"
          placeholder="0" id="sq_${catId}"
          data-selling="${cat.sellingPrice}"
          data-batch-cost="${batchItem.totalCostPerPack}"
          data-label-cost="${labelCost}"
          oninput="window.calcSaleTotal()"/>
      </div>
      <div style="font-size:11px;color:var(--text2);margin-top:6px">
        Batch cost: ${fmt(batchItem.totalCostPerPack)}/pack + Labels: ${fmt(labelCost)}/pack = <span style="color:var(--accent);font-weight:700">${fmt(totalCost)}/pack total</span>
      </div>`;
    el.appendChild(row);
  });
  calcSaleTotal();
}

// ── CALCULATE SALE TOTAL (live preview) ──────────────────────
export function calcSaleTotal() {
  let totalRevenue = 0, totalCost = 0, totalPacks = 0;
  document.querySelectorAll('#sale-pack-rows .pack-input').forEach(inp => {
    const qty    = Number(inp.value || 0);
    if (qty <= 0) return;
    const sell   = Number(inp.dataset.selling   || 0);
    const batch  = Number(inp.dataset.batchCost || 0);
    const labels = Number(inp.dataset.labelCost || 0);
    const cost   = batch + labels;
    totalRevenue += qty * sell;
    totalCost    += qty * cost;
    totalPacks   += qty;
  });
  document.getElementById('s-prev-rev').textContent    = fmt(totalRevenue);
  document.getElementById('s-prev-cost').textContent   = fmt(totalCost);
  document.getElementById('s-prev-profit').textContent = fmt(totalRevenue - totalCost);
}

function resetSaleCalc() {
  document.getElementById('s-prev-rev').textContent    = '₹0';
  document.getElementById('s-prev-cost').textContent   = '₹0';
  document.getElementById('s-prev-profit').textContent = '₹0';
}

export function togglePaidField() {
  const v = document.getElementById('s-pay-status').value;
  document.getElementById('s-paid-wrap').style.display = (v === 'partial' || v === 'pending') ? 'block' : 'none';
}

// ── SUBMIT SALE ───────────────────────────────────────────────
export async function submitSale() {
  const clientId = document.getElementById('s-client').value;
  const batchId  = document.getElementById('s-batch').value;
  const saleDate = document.getElementById('s-date').value;
  if (!clientId || !batchId || !saleDate) { toast('Fill client, batch and date', true); return; }

  const c = clients.find(x => x.id === clientId);
  const b = batches.find(x => x.id === batchId);

  const items = {};
  let totalRevenue = 0, totalCost = 0, totalPacks = 0;

  document.querySelectorAll('#sale-pack-rows .pack-input').forEach(inp => {
    const catId  = inp.id.replace('sq_', '');
    const qty    = Number(inp.value || 0);
    if (qty <= 0) return;
    const sell        = Number(inp.dataset.selling   || 0);
    const batchCost   = Number(inp.dataset.batchCost || 0);
    const labelCost   = Number(inp.dataset.labelCost || 0);
    const totalCostPP = batchCost + labelCost;
    const lineRev     = qty * sell;
    const lineCost    = qty * totalCostPP;
    const lineProfit  = lineRev - lineCost;
    items[catId] = {
      categoryId: catId, categoryName: getCategoryName(catId),
      qty, sellingPrice: sell, batchCostPerPack: batchCost,
      labelCostPerPack: labelCost, totalCostPerPack: totalCostPP,
      lineRevenue: lineRev, lineCost, lineProfit,
    };
    totalRevenue += lineRev;
    totalCost    += lineCost;
    totalPacks   += qty;
  });

  if (!totalPacks) { toast('Enter at least one pack quantity', true); return; }

  const grossProfit = totalRevenue - totalCost;
  const payStatus   = document.getElementById('s-pay-status').value;
  const amountPaid  = payStatus === 'paid' ? totalRevenue : Number(document.getElementById('s-paid')?.value || 0);
  const amountPending = totalRevenue - amountPaid;

  const sale = {
    clientId, clientName: c?.name || '',
    batchId, batchNo: b?.batchNo || '',
    saleDate, items, totalPacks,
    totalRevenue, totalCost, grossProfit,
    paymentStatus: payStatus, amountPaid, amountPending,
    createdAt: nowISO(), createdBy: currentUser.name,
    modifiedAt: nowISO(), modifiedBy: currentUser.name,
  };

  const btn = document.querySelector('#modal-sale .btn-primary');
  btn.textContent = 'Saving…'; btn.disabled = true;

  const r = await DB.push('sales', sale);

  // Update batch stock
  const batchUpdates = {};
  Object.entries(items).forEach(([catId, it]) => {
    const bItem = b?.items?.[catId];
    if (!bItem) return;
    batchUpdates[`batches/${batchId}/items/${catId}/qtyRemaining`] = Math.max(0, (bItem.qtyRemaining || 0) - it.qty);
    batchUpdates[`batches/${batchId}/items/${catId}/qtySold`]      = (bItem.qtySold || 0) + it.qty;
  });

  // Update label usage per client per category
  Object.entries(items).forEach(([catId, it]) => {
    const cat        = settings.packCategories.find(x => x.id === catId);
    const labelsUsed = it.qty * (cat?.bottlesPerPack || 0);
    const existing   = c?.labels?.[catId]?.labelsUsed || 0;
    batchUpdates[`clients/${clientId}/labels/${catId}/labelsUsed`] = existing + labelsUsed;
  });

  await DB.update('', batchUpdates);
  await auditLog('CREATE', 'Sales', r.key, null, `${c?.name} — ${fmt(totalRevenue)} — ${totalPacks} packs`);

  btn.textContent = 'Save Sale'; btn.disabled = false;
  document.getElementById('modal-sale').classList.remove('show');
  toast(`Sale saved! Revenue: ${fmt(totalRevenue)} · Profit: ${fmt(grossProfit)}`);

  // Reload data
  const [sd, bd, cd] = await Promise.all([DB.get('sales'), DB.get('batches'), DB.get('clients')]);
  sales   = objToArr(sd);
  const { batches: bRef } = await import('./batches.js');
  const { clients: cRef } = await import('./clients.js');
  // Re-load via main
  window.dispatchEvent(new CustomEvent('data-changed'));
  renderSales();
  updateSaleDot();
}

// ── SALE DETAIL ───────────────────────────────────────────────
export function openSaleDetail(saleId) {
  window._editSaleId = saleId;
  const s = sales.find(x => x.id === saleId);
  if (!s) return;
  const badge     = s.paymentStatus === 'paid' ? 'b-green' : s.paymentStatus === 'partial' ? 'b-amber' : 'b-red';
  const badgeText = s.paymentStatus === 'paid' ? 'Paid' : s.paymentStatus === 'partial' ? 'Partial' : 'Pending';

  let itemsHtml = Object.values(s.items || {}).map(it => `
    <div class="info-row">
      <span class="info-label">${it.categoryName} × ${it.qty}</span>
      <div style="text-align:right">
        <div style="font-weight:700;color:var(--text)">${fmt(it.lineRevenue)}</div>
        <div style="font-size:11px;color:var(--green)">Profit: ${fmt(it.lineProfit)}</div>
      </div>
    </div>`).join('');

  document.getElementById('sale-detail-content').innerHTML = `
    <div style="margin-bottom:14px">
      <div style="font-size:17px;font-weight:800;color:var(--text)">${s.clientName}</div>
      <div style="font-size:12px;color:var(--text2)">📅 ${s.saleDate} · Batch: ${s.batchNo} · ${s.totalPacks} packs</div>
    </div>
    <div class="card-sm" style="margin-bottom:12px">${itemsHtml}</div>
    <div class="info-row"><span class="info-label">Total Revenue</span><span class="info-val">${fmt(s.totalRevenue)}</span></div>
    <div class="info-row"><span class="info-label">Total Cost</span><span class="info-val">${fmt(s.totalCost)}</span></div>
    <div class="info-row"><span class="info-label">Gross Profit</span><span class="info-val" style="color:var(--green)">${fmt(s.grossProfit)}</span></div>
    <div class="info-row"><span class="info-label">Payment</span><span class="info-val"><span class="badge ${badge}">${badgeText}</span> ${fmt(s.amountPaid)} paid</span></div>
    <div class="info-row"><span class="info-label">Pending</span><span class="info-val" style="color:var(--red)">${fmt(s.amountPending)}</span></div>
    <div class="info-row"><span class="info-label">Entered by</span><span class="info-val">${s.createdBy} · ${new Date(s.createdAt).toLocaleDateString('en-IN')}</span></div>`;

  document.getElementById('modal-sale-detail').classList.add('show');
}

export async function editSalePayment() {
  const s      = sales.find(x => x.id === window._editSaleId);
  if (!s) return;
  const status = prompt(`Payment status?\nCurrent: ${s.paymentStatus}\nType: paid / partial / pending`);
  if (!['paid','partial','pending'].includes(status)) return;
  let paid = s.totalRevenue;
  if (status === 'partial') { const a = prompt('Amount paid (₹)?'); if (!a) return; paid = Number(a); }
  if (status === 'pending') paid = 0;
  const pending = s.totalRevenue - paid;
  await DB.update('sales/' + window._editSaleId, { paymentStatus: status, amountPaid: paid, amountPending: pending, modifiedAt: nowISO(), modifiedBy: currentUser.name });
  await auditLog('UPDATE', 'Sales', window._editSaleId, s.paymentStatus, status);
  toast('Payment updated!');
  document.getElementById('modal-sale-detail').classList.remove('show');
  const data = await DB.get('sales');
  sales = objToArr(data);
  renderSales();
}

export async function deleteSale() {
  const s = sales.find(x => x.id === window._editSaleId);
  await confirm2(`Delete this sale?`, `${s?.clientName} — ${fmt(s?.totalRevenue)} — Cannot be undone.`, async () => {
    await DB.remove('sales/' + window._editSaleId);
    await auditLog('DELETE', 'Sales', window._editSaleId, null, null);
    document.getElementById('modal-sale-detail').classList.remove('show');
    toast('Sale deleted');
    const data = await DB.get('sales');
    sales = objToArr(data);
    renderSales();
  });
}

export function updateSaleDot() {
  const hasPending = sales.some(s => s.paymentStatus !== 'paid' && Number(s.amountPending || 0) > 0);
  document.getElementById('sale-dot').classList.toggle('show', hasPending);
}

// Expose to window
window.openSaleDetail = openSaleDetail;
window.calcSaleTotal  = calcSaleTotal;
