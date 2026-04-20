// payments.js
import { DB, objToArr, fmt, today, nowISO, colorFor, initials } from './firebase.js';
import { STATE } from './state.js';
import { toast, confirm2 } from './ui.js';

export async function loadPayments() {
  const data = await DB.get('payments');
  STATE.payments = objToArr(data);
}

export function renderPayments() {
  // Build pending summary per client
  const clientMap = {};
  STATE.sales.filter(s=>s.paymentStatus!=='paid'&&Number(s.amountPending||0)>0).forEach(s=>{
    if(!clientMap[s.clientId]){
      const cl=STATE.clients.find(c=>c.id===s.clientId);
      clientMap[s.clientId]={clientId:s.clientId,name:cl?.name||s.clientId,total:0,orders:[]};
    }
    clientMap[s.clientId].total+=Number(s.amountPending||0);
    clientMap[s.clientId].orders.push(s);
  });

  const list=Object.values(clientMap).sort((a,b)=>b.total-a.total);
  const grand=list.reduce((s,c)=>s+c.total,0);
  document.getElementById('pay-grand').textContent=fmt(grand);
  document.getElementById('pay-client-count').textContent=list.length;

  const el=document.getElementById('pay-list');
  if(!list.length){
    el.innerHTML='<div class="empty"><div class="empty-icon">✅</div><div class="empty-text">All payments cleared!</div></div>';
    return;
  }
  el.innerHTML='';
  list.forEach(c=>{
    const card=document.createElement('div');
    card.className='card';
    const sortedOrders=c.orders.sort((a,b)=>a.saleDate>b.saleDate?1:-1);
    card.innerHTML=`
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
        <div class="li-av" style="background:${colorFor(c.clientId)}">${initials(c.name)}</div>
        <div style="flex:1">
          <div style="font-size:15px;font-weight:800">${c.name}</div>
          <div style="font-size:12px;color:var(--text2)">${c.orders.length} orders pending</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:18px;font-weight:800;color:var(--red)">${fmt(c.total)}</div>
          <button class="btn-sm" style="margin-top:4px" onclick="window.openPayModal('${c.clientId}')">Collect</button>
        </div>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:10px">
        ${sortedOrders.slice(0,4).map(o=>`
          <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border);font-size:12px">
            <span style="color:var(--text2)">${o.saleDate} · ${o.batchNo}</span>
            <span class="badge ${o.paymentStatus==='pending'?'b-red':'b-amber'}">${fmt(o.amountPending)} due</span>
          </div>`).join('')}
        ${sortedOrders.length>4?`<div style="text-align:center;font-size:11px;color:var(--text3);padding:6px">+${sortedOrders.length-4} more</div>`:''}
      </div>`;
    el.appendChild(card);
  });
}

// ── COLLECT PAYMENT MODAL ─────────────────────────────────────
export function openPayModal(clientId) {
  const pending=STATE.sales.filter(s=>s.clientId===clientId&&s.paymentStatus!=='paid'&&Number(s.amountPending||0)>0).sort((a,b)=>a.saleDate>b.saleDate?1:-1);
  window._payCliId=clientId;
  window._payOrders=pending;
  const cl=STATE.clients.find(c=>c.id===clientId);
  document.getElementById('pay-modal-client').textContent='Collect — '+(cl?.name||clientId);
  document.getElementById('pay-outstanding').textContent=fmt(pending.reduce((s,o)=>s+Number(o.amountPending||0),0));
  document.getElementById('pay-order-count2').textContent=pending.length+' orders';
  document.getElementById('pay-amt').value='';
  document.getElementById('pay-date').value=today();
  document.getElementById('pay-notes').value='';
  document.getElementById('pay-preview-wrap').style.display='none';
  document.getElementById('modal-payment').classList.add('show');
}

export function previewPayment() {
  let amt=Number(document.getElementById('pay-amt').value||0);
  if(amt<=0){document.getElementById('pay-preview-wrap').style.display='none';return;}
  document.getElementById('pay-preview-wrap').style.display='block';
  let rem=amt,html='';
  window._payOrders.forEach(o=>{
    const pend=Number(o.amountPending||0);
    if(rem>=pend){html+=`<div class="pay-row"><span>${o.saleDate} (${fmt(o.totalRevenue)})</span><span class="badge b-green">Fully Paid</span></div>`;rem-=pend;}
    else if(rem>0){html+=`<div class="pay-row"><span>${o.saleDate} (${fmt(o.totalRevenue)})</span><span class="badge b-amber">${fmt(rem)} paid · ${fmt(pend-rem)} due</span></div>`;rem=0;}
    else{html+=`<div class="pay-row"><span style="opacity:.5">${o.saleDate} (${fmt(o.totalRevenue)})</span><span class="badge b-red">Pending</span></div>`;}
  });
  document.getElementById('pay-preview-rows').innerHTML=html;
  const total=window._payOrders.reduce((s,o)=>s+Number(o.amountPending||0),0);
  document.getElementById('pay-still').textContent=fmt(Math.max(0,total-amt));
}

export async function submitPayment() {
  const amt =Number(document.getElementById('pay-amt').value||0);
  const date=document.getElementById('pay-date').value;
  if(!amt||!date){toast('Enter amount and date',true);return;}
  let rem=amt;
  const updates={};
  window._payOrders.forEach(o=>{
    if(rem<=0) return;
    const pend=Number(o.amountPending||0),paid=Number(o.amountPaid||0);
    const paying=Math.min(rem,pend);rem-=paying;
    const newPaid=paid+paying,newPend=pend-paying;
    const newStatus=newPend<=0?'paid':'partial';
    updates[`sales/${o.id}/paymentStatus`]=newStatus;
    updates[`sales/${o.id}/amountPaid`]=newPaid;
    updates[`sales/${o.id}/amountPending`]=newPend;
    updates[`sales/${o.id}/modifiedAt`]=nowISO();
    updates[`sales/${o.id}/modifiedBy`]=STATE.user.name;
  });
  await DB.push('payments',{clientId:window._payCliId,date,amount:amt,notes:document.getElementById('pay-notes').value,createdAt:nowISO(),createdBy:STATE.user.name});
  await DB.multiUpdate(updates);
  toast('Payment recorded!');
  document.getElementById('modal-payment').classList.remove('show');
  window.dispatchEvent(new CustomEvent('data-changed'));
}

window.openPayModal=openPayModal;
