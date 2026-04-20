// sales.js
import { DB, objToArr, fmt, today, nowISO, colorFor, initials } from './firebase.js';
import { STATE } from './state.js';
import { toast, confirm2 } from './ui.js';
import { getCatName, labelCostPerPack } from './settings.js';
import { isBatchSoldOut } from './batches.js';
import { getLabelsRemaining } from './clients.js';

export async function loadSales() {
  const data = await DB.get('sales');
  STATE.sales = objToArr(data);
}

// ── RENDER ───────────────────────────────────────────────────
export function renderSales() {
  const filter=document.querySelector('#sale-chips .chip-f.on')?.dataset.s||'';
  let list=filter?STATE.sales.filter(s=>s.paymentStatus===filter):[...STATE.sales];
  list.sort((a,b)=>b.saleDate>a.saleDate?1:-1);

  const rev =list.reduce((s,r)=>s+Number(r.totalRevenue||0),0);
  const pend=list.reduce((s,r)=>s+Number(r.amountPending||0),0);
  document.getElementById('sale-rev').textContent =fmt(rev);
  document.getElementById('sale-pend').textContent=fmt(pend);
  document.getElementById('sale-count').textContent=list.length+' Sales';

  const el=document.getElementById('sale-list');
  if(!list.length){
    el.innerHTML='<div class="empty"><div class="empty-icon">🧾</div><div class="empty-text">No sales yet</div><div class="empty-sub">Tap + to record a sale</div></div>';
    return;
  }
  el.innerHTML='<div class="card">';
  list.forEach(s=>{
    const badge=s.paymentStatus==='paid'?'b-green':s.paymentStatus==='partial'?'b-amber':'b-red';
    const badgeText=s.paymentStatus==='paid'?'Paid':s.paymentStatus==='partial'?'Partial':'Pending';
    el.innerHTML+=`<div class="li" onclick="window.openSaleDetail('${s.id}')" style="cursor:pointer">
      <div class="li-av" style="background:${colorFor(s.clientId||'x')}">${initials(s.clientName||'?')}</div>
      <div class="li-info">
        <div class="li-name">${s.clientName||s.clientId}</div>
        <div class="li-sub">${s.saleDate} · Batch: ${s.batchNo||'—'} · ${s.totalPacks||0} packs</div>
      </div>
      <div class="li-right">
        <div class="li-amt">${fmt(s.totalRevenue)}</div>
        <span class="badge ${badge}">${badgeText}</span>
      </div>
    </div>`;
  });
  el.innerHTML+='</div>';

  document.querySelectorAll('#sale-chips .chip-f').forEach(ch=>{
    ch.onclick=()=>{document.querySelectorAll('#sale-chips .chip-f').forEach(x=>x.classList.remove('on'));ch.classList.add('on');renderSales();};
  });
  updateSaleDot();
}

export function updateSaleDot() {
  const has=STATE.sales.some(s=>s.paymentStatus!=='paid'&&Number(s.amountPending||0)>0);
  document.getElementById('sale-dot').classList.toggle('show',has);
}

// ── OPEN SALE MODAL ───────────────────────────────────────────
export function openSaleModal() {
  // Clients
  const cSel=document.getElementById('s-client');
  cSel.innerHTML='<option value="">— Select client —</option>';
  STATE.clients.forEach(c=>cSel.innerHTML+=`<option value="${c.id}">${c.name}</option>`);

  // Only active batches
  const bSel=document.getElementById('s-batch');
  bSel.innerHTML='<option value="">— Select batch —</option>';
  [...STATE.batches].filter(b=>!b.deleted&&!isBatchSoldOut(b)).reverse().forEach(b=>{
    const rem=Object.values(b.items||{}).reduce((s,it)=>s+Number(it.qtyRemaining||0),0);
    bSel.innerHTML+=`<option value="${b.id}">${b.batchNo} (${rem} packs left)</option>`;
  });

  document.getElementById('s-date').value=today();
  document.getElementById('s-pay-status').value='paid';
  document.getElementById('s-paid-wrap').style.display='none';
  document.getElementById('sale-pack-rows').innerHTML='<div style="color:var(--text3);font-size:13px;padding:12px 0">Select client and batch to continue</div>';
  document.getElementById('s-enterer').textContent=STATE.user.name;
  document.getElementById('s-ts').textContent=new Date().toLocaleString('en-IN');
  resetSaleCalc();
  document.getElementById('modal-sale').classList.add('show');
}

export function loadSalePackRows() {
  const clientId=document.getElementById('s-client').value;
  const batchId =document.getElementById('s-batch').value;
  if(!clientId||!batchId){resetSaleCalc();return;}
  const c=STATE.clients.find(x=>x.id===clientId);
  const b=STATE.batches.find(x=>x.id===batchId);
  if(!c||!b) return;

  const rows=[];
  Object.entries(c.categories||{}).forEach(([catId,cat])=>{
    const bItem=b.items?.[catId];
    if(!bItem||Number(bItem.qtyRemaining||0)<=0) return;
    rows.push({catId,cat,bItem});
  });

  if(!rows.length){
    document.getElementById('sale-pack-rows').innerHTML='<div style="color:var(--text3);font-size:13px;padding:12px 0">No matching pack types between this client and batch</div>';
    return;
  }

  const el=document.getElementById('sale-pack-rows');
  el.innerHTML='';
  rows.forEach(({catId,cat,bItem})=>{
    const lblCost=labelCostPerPack(catId);
    const totalCost=Number(bItem.totalCostPerPack||0)+lblCost;
    const profit=cat.sellingPrice-totalCost;
    el.innerHTML+=`
      <div class="pack-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">
          <div style="font-size:14px;font-weight:700">${getCatName(catId)}</div>
          <div style="text-align:right;font-size:11px">
            <div>Sell: <span style="color:var(--green);font-weight:700">${fmt(cat.sellingPrice)}/pack</span></div>
            <div>Cost: <span style="font-weight:700">${fmt(totalCost)}/pack</span></div>
            <div style="color:${profit>=0?'var(--green)':'var(--red)'};font-weight:700">Profit: ${fmt(profit)}/pack</div>
          </div>
        </div>
        <label class="form-label">Qty (max ${bItem.qtyRemaining} packs)</label>
        <input class="pack-input" type="number" inputmode="numeric" min="0" max="${bItem.qtyRemaining}"
          placeholder="0" id="sq_${catId}"
          data-sell="${cat.sellingPrice}"
          data-bcost="${bItem.totalCostPerPack}"
          data-lcost="${lblCost}"
          oninput="window.calcSaleTotal()"/>
        <div style="font-size:11px;color:var(--text2);margin-top:6px">
          Batch: ${fmt(bItem.totalCostPerPack)}/pack + Labels: ${fmt(lblCost)}/pack = <span style="color:var(--accent);font-weight:700">${fmt(totalCost)}/pack</span>
        </div>
      </div>`;
  });
  calcSaleTotal();
}

export function calcSaleTotal() {
  let rev=0,cost=0,packs=0;
  document.querySelectorAll('#sale-pack-rows .pack-input').forEach(inp=>{
    const qty=Number(inp.value||0);if(!qty) return;
    rev  +=qty*Number(inp.dataset.sell||0);
    cost +=qty*(Number(inp.dataset.bcost||0)+Number(inp.dataset.lcost||0));
    packs+=qty;
  });
  document.getElementById('s-prev-rev').textContent   =fmt(rev);
  document.getElementById('s-prev-cost').textContent  =fmt(cost);
  document.getElementById('s-prev-profit').textContent=fmt(rev-cost);
}

function resetSaleCalc(){
  document.getElementById('s-prev-rev').textContent='₹0';
  document.getElementById('s-prev-cost').textContent='₹0';
  document.getElementById('s-prev-profit').textContent='₹0';
}

export function togglePaidField(){
  const v=document.getElementById('s-pay-status').value;
  document.getElementById('s-paid-wrap').style.display=(v==='partial'||v==='pending')?'block':'none';
}

// ── SUBMIT SALE ───────────────────────────────────────────────
export async function submitSale() {
  const clientId=document.getElementById('s-client').value;
  const batchId =document.getElementById('s-batch').value;
  const saleDate=document.getElementById('s-date').value;
  if(!clientId||!batchId||!saleDate){toast('Fill client, batch and date',true);return;}

  const c=STATE.clients.find(x=>x.id===clientId);
  const b=STATE.batches.find(x=>x.id===batchId);
  const items={};
  let totalRevenue=0,totalCost=0,totalPacks=0;

  document.querySelectorAll('#sale-pack-rows .pack-input').forEach(inp=>{
    const catId=inp.id.replace('sq_','');
    const qty=Number(inp.value||0);if(!qty) return;
    const sell =Number(inp.dataset.sell||0);
    const bcost=Number(inp.dataset.bcost||0);
    const lcost=Number(inp.dataset.lcost||0);
    const totalCostPP=bcost+lcost;
    const lineRev=qty*sell,lineCost=qty*totalCostPP;
    items[catId]={categoryId:catId,categoryName:getCatName(catId),qty,sellingPrice:sell,batchCostPerPack:bcost,labelCostPerPack:lcost,totalCostPerPack:totalCostPP,lineRevenue:lineRev,lineCost,lineProfit:lineRev-lineCost};
    totalRevenue+=lineRev;totalCost+=lineCost;totalPacks+=qty;
  });
  if(!totalPacks){toast('Enter at least one quantity',true);return;}

  const grossProfit=totalRevenue-totalCost;
  const payStatus=document.getElementById('s-pay-status').value;
  const amountPaid=payStatus==='paid'?totalRevenue:Number(document.getElementById('s-paid')?.value||0);
  const amountPending=totalRevenue-amountPaid;

  const sale={clientId,clientName:c?.name||'',batchId,batchNo:b?.batchNo||'',saleDate,items,totalPacks,totalRevenue,totalCost,grossProfit,paymentStatus:payStatus,amountPaid,amountPending,createdAt:nowISO(),createdBy:STATE.user.name,modifiedAt:nowISO(),modifiedBy:STATE.user.name};
  const btn=document.querySelector('#modal-sale .btn-primary');
  btn.textContent='Saving…';btn.disabled=true;
  const r=await DB.push('sales',sale);

  // Update batch stock + label usage
  const updates={};
  Object.entries(items).forEach(([catId,it])=>{
    const bItem=b?.items?.[catId];
    if(bItem){
      updates[`batches/${batchId}/items/${catId}/qtyRemaining`]=Math.max(0,(bItem.qtyRemaining||0)-it.qty);
      updates[`batches/${batchId}/items/${catId}/qtySold`]=(bItem.qtySold||0)+it.qty;
    }
    const cat=STATE.settings.packCategories.find(x=>x.id===catId);
    const labelsUsed=it.qty*(cat?.bottlesPerPack||0);
    const existingUsed=Number(c?.labels?.[catId]?.labelsUsed||0);
    updates[`clients/${clientId}/labels/${catId}/labelsUsed`]=existingUsed+labelsUsed;
  });
  await DB.multiUpdate(updates);

  btn.textContent='Save Sale';btn.disabled=false;
  document.getElementById('modal-sale').classList.remove('show');
  toast(`Sale saved! Revenue: ${fmt(totalRevenue)} · Profit: ${fmt(grossProfit)}`);
  window.dispatchEvent(new CustomEvent('data-changed'));
}

// ── SALE DETAIL ───────────────────────────────────────────────
export function openSaleDetail(saleId) {
  window._editSaleId=saleId;
  const s=STATE.sales.find(x=>x.id===saleId);if(!s) return;
  const badge=s.paymentStatus==='paid'?'b-green':s.paymentStatus==='partial'?'b-amber':'b-red';
  const bt=s.paymentStatus==='paid'?'Paid':s.paymentStatus==='partial'?'Partial':'Pending';
  const itemsHtml=Object.values(s.items||{}).map(it=>`
    <div class="info-row">
      <span class="info-label">${it.categoryName} × ${it.qty}</span>
      <div style="text-align:right">
        <div style="font-weight:700">${fmt(it.lineRevenue)}</div>
        <div style="font-size:11px;color:var(--green)">Profit: ${fmt(it.lineProfit)}</div>
      </div>
    </div>`).join('');

  document.getElementById('sale-detail-content').innerHTML=`
    <div style="margin-bottom:14px">
      <div style="font-size:17px;font-weight:800">${s.clientName}</div>
      <div style="font-size:12px;color:var(--text2)">📅 ${s.saleDate} · Batch: ${s.batchNo} · ${s.totalPacks} packs</div>
    </div>
    <div class="card-sm mb12">${itemsHtml}</div>
    <div class="info-row"><span class="info-label">Revenue</span><span class="info-val">${fmt(s.totalRevenue)}</span></div>
    <div class="info-row"><span class="info-label">Cost</span><span class="info-val">${fmt(s.totalCost)}</span></div>
    <div class="info-row"><span class="info-label">Gross Profit</span><span class="info-val" style="color:var(--green)">${fmt(s.grossProfit)}</span></div>
    <div class="info-row"><span class="info-label">Payment</span><span class="info-val"><span class="badge ${badge}">${bt}</span> ${fmt(s.amountPaid)} paid</span></div>
    <div class="info-row"><span class="info-label">Pending</span><span class="info-val" style="color:var(--red)">${fmt(s.amountPending)}</span></div>
    <div class="info-row" style="border:none"><span class="info-label">By</span><span class="info-val">${s.createdBy} · ${new Date(s.createdAt).toLocaleDateString('en-IN')}</span></div>`;
  document.getElementById('modal-sale-detail').classList.add('show');
}

export async function editSalePayment(){
  const s=STATE.sales.find(x=>x.id===window._editSaleId);if(!s) return;
  const status=prompt(`Status? (paid/partial/pending)\nCurrent: ${s.paymentStatus}`);
  if(!['paid','partial','pending'].includes(status)) return;
  let paid=s.totalRevenue;
  if(status==='partial'){const a=prompt('Amount paid (₹)?');if(!a) return;paid=Number(a);}
  if(status==='pending') paid=0;
  await DB.update('sales/'+window._editSaleId,{paymentStatus:status,amountPaid:paid,amountPending:s.totalRevenue-paid,modifiedAt:nowISO(),modifiedBy:STATE.user.name});
  toast('Payment updated!');
  document.getElementById('modal-sale-detail').classList.remove('show');
  window.dispatchEvent(new CustomEvent('data-changed'));
}

export async function deleteSale(){
  const s=STATE.sales.find(x=>x.id===window._editSaleId);if(!s) return;
  const ok=await confirm2(`Delete this sale?`,`${s.clientName} — ${fmt(s.totalRevenue)}`);
  if(!ok) return;
  await DB.remove('sales/'+window._editSaleId);
  document.getElementById('modal-sale-detail').classList.remove('show');
  toast('Sale deleted');
  window.dispatchEvent(new CustomEvent('data-changed'));
}

window.openSaleDetail=openSaleDetail;
window.calcSaleTotal=calcSaleTotal;
