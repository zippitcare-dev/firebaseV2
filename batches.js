// batches.js
import { DB, objToArr, fmt, today, nowISO } from './firebase.js';
import { STATE } from './state.js';
import { toast, confirm2 } from './ui.js';
import { getCatName, labelCostPerPack } from './settings.js';

export async function loadBatches() {
  const data = await DB.get('batches');
  STATE.batches = objToArr(data);
}

// ── HELPERS ──────────────────────────────────────────────────
export function isBatchSoldOut(b) {
  const items = Object.values(b.items||{});
  if(!items.length) return false;
  return items.every(it=>Number(it.qtyRemaining||0)<=0);
}
export function hasSales(batchId) {
  return STATE.sales.some(s=>s.batchId===batchId);
}

// ── RENDER ───────────────────────────────────────────────────
export function renderInventory() {
  const filter = document.querySelector('#inv-filter-chips .chip-f.on')?.dataset.f||'active';

  let list = STATE.batches.filter(b=>{
    if(b.deleted) return false;
    const so = isBatchSoldOut(b);
    if(filter==='active')  return !so;
    if(filter==='soldout') return so;
    return true; // all
  });

  // Summary stats per category for filtered list
  const catTotals = {};
  list.forEach(b=>{
    Object.entries(b.items||{}).forEach(([catId,it])=>{
      if(!catTotals[catId]) catTotals[catId]={name:getCatName(catId),qty:0};
      catTotals[catId].qty += Number(it.qtyRemaining||0);
    });
  });

  document.getElementById('inv-batch-count').textContent = list.length;

  // Category summary
  const summaryEl = document.getElementById('inv-cat-summary');
  const catEntries = Object.entries(catTotals).filter(([,v])=>v.qty>0);
  if(catEntries.length) {
    summaryEl.innerHTML = catEntries.map(([catId,v])=>`
      <div class="stat" style="padding:10px 12px">
        <div class="stat-val" style="font-size:16px;${v.qty<20?'color:var(--red)':''}">${v.qty}</div>
        <div class="stat-label">${v.name}${v.qty<20?' ⚠️':''}</div>
      </div>`).join('');
  } else {
    summaryEl.innerHTML='<div style="color:var(--text3);font-size:13px;padding:8px 0">No packs in this filter</div>';
  }

  const el = document.getElementById('inv-list');
  if(!list.length){
    el.innerHTML='<div class="empty"><div class="empty-icon">📦</div><div class="empty-text">No batches</div><div class="empty-sub">Tap + to add your first batch</div></div>';
    return;
  }
  el.innerHTML='';
  [...list].sort((a,b)=>b.createdAt>a.createdAt?1:-1).forEach(b=>{
    const so = isBatchSoldOut(b);
    const items = Object.values(b.items||{});
    const totalBought    = items.reduce((s,it)=>s+Number(it.qtyBought||0),0);
    const totalRemaining = items.reduce((s,it)=>s+Number(it.qtyRemaining||0),0);
    const card = document.createElement('div');
    card.className='card';
    card.style.cursor='pointer';
    card.onclick=()=>openBatchDetail(b.id);
    card.innerHTML=`
      <div class="card-header">
        <div>
          <div style="font-size:16px;font-weight:800">${b.batchNo}</div>
          <div style="font-size:12px;color:var(--text2)">📅 ${b.purchaseDate} · By ${b.createdBy||'—'}</div>
        </div>
        <span class="badge ${so?'b-red':'b-green'}">${so?'Sold Out':'Active'}</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        ${items.map(it=>`
          <div style="background:var(--surface2);border-radius:8px;padding:7px 10px;font-size:12px">
            <div style="color:var(--text2)">${getCatName(it.categoryId)}</div>
            <div style="font-weight:800;color:${Number(it.qtyRemaining||0)<20?'var(--red)':'var(--text)'}">${it.qtyRemaining||0} left</div>
            <div style="font-size:10px;color:var(--accent)">${fmt(it.totalCostPerPack||0)}/pack</div>
          </div>`).join('')}
      </div>
      <div style="font-size:11px;color:var(--text3)">Delivery: ${fmt(b.deliveryCharge||0)} · ${totalBought} bought · ${totalRemaining} remaining</div>`;
    el.appendChild(card);
  });
}

// ── BATCH DETAIL MODAL ────────────────────────────────────────
export function openBatchDetail(batchId) {
  const b = STATE.batches.find(x=>x.id===batchId);
  if(!b) return;
  window._detailBatchId = batchId;
  const items = Object.values(b.items||{});
  const so = isBatchSoldOut(b);
  const canDelete = !hasSales(batchId);

  document.getElementById('bd-title').textContent = b.batchNo;
  document.getElementById('bd-sub').textContent   = `${b.purchaseDate} · By ${b.createdBy||'—'}`;

  let html='';
  items.forEach(it=>{
    html+=`<div class="info-row">
      <span class="info-label">${getCatName(it.categoryId)}</span>
      <div style="text-align:right">
        <div style="font-weight:700">${it.qtyRemaining||0} remaining / ${it.qtyBought||0} bought</div>
        <div style="font-size:11px;color:var(--text2)">Sold:${it.qtySold||0} · Wasted:${it.qtyWasted||0} · ${fmt(it.totalCostPerPack||0)}/pack</div>
      </div>
    </div>`;
  });
  html+=`<div class="info-row"><span class="info-label">Delivery Charge</span><span class="info-val">${fmt(b.deliveryCharge||0)}</span></div>`;
  html+=`<div class="info-row" style="border:none"><span class="info-label">Notes</span><span class="info-val">${b.notes||'—'}</span></div>`;
  document.getElementById('bd-items').innerHTML=html;

  // Wastage button
  document.getElementById('bd-wastage-btn').style.display = so?'none':'block';
  // Sold out toggle
  const soBtn = document.getElementById('bd-soldout-btn');
  soBtn.textContent = so?'Mark Active':'Mark Sold Out';
  // Delete button
  const delBtn = document.getElementById('bd-delete-btn');
  delBtn.style.display = canDelete?'block':'none';
  if(!canDelete) {
    document.getElementById('bd-no-delete-msg').style.display='block';
  } else {
    document.getElementById('bd-no-delete-msg').style.display='none';
  }

  document.getElementById('modal-batch-detail').classList.add('show');
}

export async function toggleBatchSoldOut() {
  const b = STATE.batches.find(x=>x.id===window._detailBatchId);
  if(!b) return;
  const so = isBatchSoldOut(b);
  if(!so) {
    // Mark all remaining as 0
    const updates={};
    Object.keys(b.items||{}).forEach(catId=>{
      updates[`batches/${b.id}/items/${catId}/qtyRemaining`]=0;
    });
    await DB.multiUpdate(updates);
    toast('Batch marked as Sold Out');
  } else {
    // Restore remaining = bought - sold - wasted
    const updates={};
    Object.entries(b.items||{}).forEach(([catId,it])=>{
      const rem = Math.max(0, Number(it.qtyBought||0)-Number(it.qtySold||0)-Number(it.qtyWasted||0));
      updates[`batches/${b.id}/items/${catId}/qtyRemaining`]=rem;
    });
    await DB.multiUpdate(updates);
    toast('Batch marked as Active');
  }
  document.getElementById('modal-batch-detail').classList.remove('show');
  await loadBatches();
  renderInventory();
}

export async function deleteBatch() {
  const b = STATE.batches.find(x=>x.id===window._detailBatchId);
  if(!b) return;
  const note = document.getElementById('bd-delete-note').value.trim();
  if(!note){toast('Enter a reason to delete',true);return;}
  const ok = await confirm2(`Delete batch ${b.batchNo}?`,`Reason: "${note}"\nThis cannot be undone.`);
  if(!ok) return;
  await DB.update('batches/'+b.id,{deleted:true,deletedNote:note,deletedAt:nowISO(),deletedBy:STATE.user.name});
  toast('Batch deleted');
  document.getElementById('modal-batch-detail').classList.remove('show');
  await loadBatches();
  renderInventory();
}

// ── ADD BATCH MODAL ───────────────────────────────────────────
export function openBatchModal() {
  document.getElementById('b-no').value='';
  document.getElementById('b-date').value=today();
  document.getElementById('b-delivery').value='';
  document.getElementById('b-notes').value='';
  buildBatchRows();
  document.getElementById('modal-batch').classList.add('show');
}

function buildBatchRows(){
  const el = document.getElementById('batch-item-rows');
  el.innerHTML='';
  STATE.settings.packCategories.forEach(cat=>{
    el.innerHTML+=`
      <div class="pack-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <span style="font-size:14px;font-weight:700">${cat.model} ${cat.size}</span>
          <span style="font-size:11px;color:var(--text2)">${cat.bottlesPerPack} bottles/pack</span>
        </div>
        <div class="form-row" style="gap:10px">
          <div>
            <label class="form-label">Qty (packs)</label>
            <input class="pack-input" type="number" inputmode="numeric" id="bq_${cat.id}" placeholder="0" oninput="window.calcBatchPreview()"/>
          </div>
          <div>
            <label class="form-label">Buy cost/pack (₹)</label>
            <input class="pack-input" type="number" inputmode="numeric" id="bc_${cat.id}" placeholder="0" oninput="window.calcBatchPreview()"/>
          </div>
        </div>
        <div style="font-size:11px;color:var(--green);margin-top:6px;font-weight:600" id="bprev_${cat.id}"></div>
      </div>`;
  });
}

export function calcBatchPreview() {
  const delivery = Number(document.getElementById('b-delivery')?.value||0);
  let totalPacks = 0;
  STATE.settings.packCategories.forEach(c=>{ totalPacks+=Number(document.getElementById('bq_'+c.id)?.value||0); });
  const dpb = totalPacks>0?delivery/totalPacks:0;
  STATE.settings.packCategories.forEach(c=>{
    const qty  = Number(document.getElementById('bq_'+c.id)?.value||0);
    const cost = Number(document.getElementById('bc_'+c.id)?.value||0);
    const prev = document.getElementById('bprev_'+c.id);
    if(prev && qty>0 && cost>0) prev.textContent=`Cost/pack: ${fmt(cost)} + delivery ${fmt(dpb)} = ${fmt(cost+dpb)}`;
    else if(prev) prev.textContent='';
  });
}

export async function submitBatch() {
  const batchNo  = document.getElementById('b-no').value.trim();
  const date     = document.getElementById('b-date').value;
  const delivery = Number(document.getElementById('b-delivery').value||0);
  const notes    = document.getElementById('b-notes').value;
  if(!batchNo||!date){toast('Fill batch number and date',true);return;}

  let totalPacks=0;
  const items={};
  STATE.settings.packCategories.forEach(c=>{
    const qty  = Number(document.getElementById('bq_'+c.id)?.value||0);
    const cost = Number(document.getElementById('bc_'+c.id)?.value||0);
    if(qty>0) { totalPacks+=qty; items[c.id]={categoryId:c.id,qtyBought:qty,buyingCostPerPack:cost,qtySold:0,qtyWasted:0,qtyRemaining:qty,deliveryShare:0,totalCostPerPack:0}; }
  });
  if(!totalPacks){toast('Add at least one pack type',true);return;}

  const dpb=totalPacks>0?delivery/totalPacks:0;
  Object.keys(items).forEach(catId=>{
    items[catId].deliveryShare    = dpb;
    items[catId].totalCostPerPack = items[catId].buyingCostPerPack+dpb;
  });

  const btn=document.querySelector('#modal-batch .btn-primary');
  btn.textContent='Saving…';btn.disabled=true;

  const batch={batchNo,purchaseDate:date,deliveryCharge:delivery,totalPacks,items,notes,deleted:false,createdAt:nowISO(),createdBy:STATE.user.name,modifiedAt:nowISO(),modifiedBy:STATE.user.name};
  const r=await DB.push('batches',batch);
  toast('Batch saved!');
  btn.textContent='Save Batch';btn.disabled=false;
  document.getElementById('modal-batch').classList.remove('show');
  await loadBatches();
  renderInventory();
}

// ── BATCH WASTAGE ─────────────────────────────────────────────
export function openBatchWastageModal(batchId) {
  const b=STATE.batches.find(x=>x.id===batchId)||STATE.batches.find(x=>x.id===window._detailBatchId);
  if(!b) return;
  window._wasteBatchId=b.id;
  const sel=document.getElementById('w-cat');
  sel.innerHTML='<option value="">— Pack type —</option>'+
    Object.values(b.items||{}).filter(it=>Number(it.qtyRemaining||0)>0).map(it=>
      `<option value="${it.categoryId}">${getCatName(it.categoryId)} (${it.qtyRemaining} remaining)</option>`
    ).join('');
  document.getElementById('w-qty').value='';
  document.getElementById('w-note').value='';
  document.getElementById('modal-batch-detail').classList.remove('show');
  document.getElementById('modal-wastage').classList.add('show');
}

export async function submitBatchWastage() {
  const catId=document.getElementById('w-cat').value;
  const qty  =Number(document.getElementById('w-qty').value||0);
  const note =document.getElementById('w-note').value.trim();
  if(!catId||!qty||!note){toast('Fill all fields',true);return;}
  const b=STATE.batches.find(x=>x.id===window._wasteBatchId);
  const it=b?.items?.[catId];
  if(!it||qty>Number(it.qtyRemaining||0)){toast(`Only ${it?.qtyRemaining||0} remaining`,true);return;}
  const ok=await confirm2(`Mark ${qty} packs as wastage?`,`Batch: ${b.batchNo}\nNote: "${note}"`);
  if(!ok) return;
  await DB.multiUpdate({
    [`batches/${b.id}/items/${catId}/qtyRemaining`]:Number(it.qtyRemaining)-qty,
    [`batches/${b.id}/items/${catId}/qtyWasted`]:(Number(it.qtyWasted||0))+qty,
  });
  await DB.push('wastage',{type:'pack',batchId:b.id,batchNo:b.batchNo,categoryId:catId,qty,note,cost:it.totalCostPerPack*qty,createdAt:nowISO(),createdBy:STATE.user.name});
  toast('Wastage recorded');
  document.getElementById('modal-wastage').classList.remove('show');
  await loadBatches();
  renderInventory();
}

window.calcBatchPreview=calcBatchPreview;
