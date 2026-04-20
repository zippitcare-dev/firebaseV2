// clients.js
import { DB, objToArr, fmt, today, nowISO, colorFor, initials } from './firebase.js';
import { STATE } from './state.js';
import { toast, confirm2 } from './ui.js';
import { getCatName, getSheet, labelCostPerPack } from './settings.js';

export async function loadClients() {
  const data = await DB.get('clients');
  STATE.clients = objToArr(data).filter(c=>c.active!==false);
}

// ── LABEL CALC HELPERS ────────────────────────────────────────
export function getLabelsRemaining(client,catId) {
  const l=client.labels?.[catId]||{};
  return Math.max(0,Number(l.totalLabels||0)-Number(l.labelsUsed||0)-Number(l.labelsWasted||0));
}
export function getPacksReady(client,catId) {
  const cat=STATE.settings.packCategories.find(x=>x.id===catId);
  if(!cat||!cat.bottlesPerPack) return 0;
  return Math.floor(getLabelsRemaining(client,catId)/cat.bottlesPerPack);
}
export function getMinPacksReady(client) {
  const cats=Object.keys(client.categories||{});
  if(!cats.length) return 0;
  return Math.min(...cats.map(catId=>getPacksReady(client,catId)));
}
export function getTotalLabels(client) {
  return Object.keys(client.labels||{}).reduce((s,catId)=>s+getLabelsRemaining(client,catId),0);
}

// ── RENDER CLIENTS ────────────────────────────────────────────
export function renderClients() {
  const filter = document.querySelector('#cli-chips .chip-f.on')?.dataset.f||'all';
  const sort   = document.getElementById('cli-sort')?.value||'recent';
  const search = (document.getElementById('cli-search')?.value||'').toLowerCase();

  let list = STATE.clients.filter(c=>{
    if(search && !c.name?.toLowerCase().includes(search) && !c.location?.toLowerCase().includes(search)) return false;
    if(filter==='pending'){
      const hasPending=STATE.sales.some(s=>s.clientId===c.id&&s.paymentStatus!=='paid'&&Number(s.amountPending||0)>0);
      if(!hasPending) return false;
    }
    return true;
  });

  if(sort==='alpha')  list.sort((a,b)=>a.name.localeCompare(b.name));
  // default: recent (already ordered by createdAt desc from DB push order)

  document.getElementById('cli-count').textContent=list.length+' Clients';
  const el=document.getElementById('cli-list');

  if(!list.length){
    el.innerHTML='<div class="empty"><div class="empty-icon">👥</div><div class="empty-text">No clients yet</div><div class="empty-sub">Tap + to add your first client</div></div>';
    return;
  }

  if(filter==='pending') {
    // Pending view — show client with total pending
    el.innerHTML='<div class="card">';
    list.forEach(c=>{
      const pending=STATE.sales.filter(s=>s.clientId===c.id&&s.paymentStatus!=='paid').reduce((s,r)=>s+Number(r.amountPending||0),0);
      el.innerHTML+=`<div class="li" onclick="window.openClientDetail('${c.id}')" style="cursor:pointer">
        <div class="li-av" style="background:${colorFor(c.id)}">${initials(c.name)}</div>
        <div class="li-info"><div class="li-name">${c.name}</div><div class="li-sub">📍${c.location||'—'}</div></div>
        <div class="li-right"><div class="li-amt" style="color:var(--red)">${fmt(pending)}</div><div style="font-size:10px;color:var(--text2)">pending</div></div>
      </div>`;
    });
    el.innerHTML+='</div>';
  } else {
    el.innerHTML='<div class="card">';
    list.forEach(c=>{
      const orderCount=STATE.sales.filter(s=>s.clientId===c.id).length;
      el.innerHTML+=`<div class="li" onclick="window.openClientDetail('${c.id}')" style="cursor:pointer">
        <div class="li-av" style="background:${colorFor(c.id)}">${initials(c.name)}</div>
        <div class="li-info"><div class="li-name">${c.name}</div><div class="li-sub">📍${c.location||'—'} · 📞${c.phone||'—'} · ${orderCount} orders</div></div>
        <div class="li-right"><span class="badge b-purple">${Object.keys(c.categories||{}).length} packs</span></div>
      </div>`;
    });
    el.innerHTML+='</div>';
  }
}

// ── ADD/EDIT CLIENT ───────────────────────────────────────────
export function openClientModal(editId=null) {
  window._editCliId=editId;
  const c=editId?STATE.clients.find(x=>x.id===editId):null;
  document.getElementById('cli-modal-title').textContent=editId?'Edit Client':'New Client';
  document.getElementById('c-name').value=c?.name||'';
  document.getElementById('c-loc').value=c?.location||'';
  document.getElementById('c-phone').value=c?.phone||'';
  document.getElementById('c-notes').value=c?.notes||'';
  buildClientPriceRows(c);
  document.getElementById('modal-cli-detail').classList.remove('show');
  document.getElementById('modal-client').classList.add('show');
}

function buildClientPriceRows(c=null) {
  const el=document.getElementById('cli-price-rows');
  el.innerHTML='';
  STATE.settings.packCategories.forEach(cat=>{
    const existing=c?.categories?.[cat.id]?.sellingPrice||'';
    el.innerHTML+=`
      <div class="pack-card">
        <div style="font-size:14px;font-weight:700;margin-bottom:8px">${cat.model} ${cat.size}</div>
        <label class="form-label">Selling Price / Pack (₹)</label>
        <input class="pack-input" type="number" inputmode="numeric" id="csp_${cat.id}" placeholder="0 = skip this category" value="${existing}"/>
      </div>`;
  });
}

export async function submitClient() {
  const name  = document.getElementById('c-name').value.trim();
  const loc   = document.getElementById('c-loc').value.trim();
  const phone = document.getElementById('c-phone').value.trim();
  if(!name){toast('Client name is required',true);return;}
  if(!loc) {toast('Location is required',true);return;}
  if(!phone){toast('Phone number is required',true);return;}

  const categories={};
  let hasPrices=false;
  STATE.settings.packCategories.forEach(cat=>{
    const price=Number(document.getElementById('csp_'+cat.id)?.value||0);
    if(price>0){categories[cat.id]={sellingPrice:price,priceHistory:[]};hasPrices=true;}
  });
  if(!hasPrices){toast('Set at least one selling price',true);return;}

  // Build initial labels structure (0 labels by default)
  const existingLabels = window._editCliId?STATE.clients.find(x=>x.id===window._editCliId)?.labels||{}:{};
  const labels={...existingLabels};
  Object.keys(categories).forEach(catId=>{
    if(!labels[catId]) labels[catId]={totalLabels:0,sheetsAdded:0,labelsUsed:0,labelsWasted:0};
  });

  const data={name,location:loc,phone,notes:document.getElementById('c-notes').value,categories,labels,active:true,createdAt:nowISO(),createdBy:STATE.user.name,modifiedAt:nowISO(),modifiedBy:STATE.user.name};
  const btn=document.querySelector('#modal-client .btn-primary');
  btn.textContent='Saving…';btn.disabled=true;
  if(window._editCliId){
    await DB.update('clients/'+window._editCliId,data);
    toast('Client updated!');
  } else {
    await DB.push('clients',data);
    toast('Client added!');
  }
  btn.textContent='Save Client';btn.disabled=false;
  document.getElementById('modal-client').classList.remove('show');
  await loadClients();
  renderClients();
}

// ── CLIENT DETAIL ─────────────────────────────────────────────
export function openClientDetail(clientId) {
  window._editCliId=clientId;
  const c=STATE.clients.find(x=>x.id===clientId);
  if(!c) return;
  document.getElementById('cdet-av').textContent=initials(c.name);
  document.getElementById('cdet-av').style.background=colorFor(c.id);
  document.getElementById('cdet-name').textContent=c.name;
  document.getElementById('cdet-sub').textContent=`📍${c.location||'—'} · 📞${c.phone||'—'}`;

  let priceHtml='';
  Object.entries(c.categories||{}).forEach(([catId,cat])=>{
    priceHtml+=`<div class="info-row"><span class="info-label">${getCatName(catId)}</span><span class="info-val">${fmt(cat.sellingPrice)}/pack</span></div>`;
  });
  document.getElementById('cdet-prices').innerHTML=priceHtml||'<div style="color:var(--text3);font-size:13px">No prices</div>';

  // Orders summary
  const cSales=STATE.sales.filter(s=>s.clientId===clientId);
  const totalRev=cSales.reduce((s,r)=>s+Number(r.totalRevenue||0),0);
  const pending=cSales.filter(s=>s.paymentStatus!=='paid').reduce((s,r)=>s+Number(r.amountPending||0),0);
  document.getElementById('cdet-orders').innerHTML=`
    <div class="info-row"><span class="info-label">Total Orders</span><span class="info-val">${cSales.length}</span></div>
    <div class="info-row"><span class="info-label">Total Revenue</span><span class="info-val">${fmt(totalRev)}</span></div>
    <div class="info-row" style="border:none"><span class="info-label">Pending Amount</span><span class="info-val" style="color:var(--red)">${fmt(pending)}</span></div>`;

  // Price update select
  const opts=Object.keys(c.categories||{}).map(catId=>`<option value="${catId}">${getCatName(catId)}</option>`).join('');
  document.getElementById('cdet-cat-sel').innerHTML=opts;
  document.getElementById('cdet-new-price').value='';

  document.getElementById('modal-cli-detail').classList.add('show');
}

export async function submitPriceUpdate() {
  const cliId   = window._editCliId;
  const catId   = document.getElementById('cdet-cat-sel').value;
  const newPrice= Number(document.getElementById('cdet-new-price').value);
  if(!newPrice){toast('Enter new price',true);return;}
  const c=STATE.clients.find(x=>x.id===cliId);
  const oldPrice=c?.categories?.[catId]?.sellingPrice||0;
  const history=[...(c?.categories?.[catId]?.priceHistory||[]),{oldPrice,newPrice,date:today(),changedBy:STATE.user.name}];
  await DB.update(`clients/${cliId}/categories/${catId}`,{sellingPrice:newPrice,priceHistory:history});
  toast('Price updated!');
  await loadClients();
  openClientDetail(cliId);
}

export async function deleteClientConfirm() {
  const c=STATE.clients.find(x=>x.id===window._editCliId);
  const ok=await confirm2(`Delete ${c?.name}?`,'All client data will be removed.');
  if(!ok) return;
  await DB.update('clients/'+window._editCliId,{active:false});
  document.getElementById('modal-cli-detail').classList.remove('show');
  toast('Client deleted');
  await loadClients();
  renderClients();
}

window.openClientDetail=openClientDetail;
