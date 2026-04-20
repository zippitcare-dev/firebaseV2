// expenses.js
import { DB, objToArr, fmt, today, nowISO } from './firebase.js';
import { STATE } from './state.js';
import { toast, confirm2 } from './ui.js';

export async function loadExpenses() {
  const data = await DB.get('expenses');
  STATE.expenses = objToArr(data);
}

export function renderExpenses() {
  const period = document.querySelector('#exp-period-chips .chip-f.on')?.dataset.p||'month';
  const now = new Date();
  const curYear  = now.getFullYear();
  const curMonth = now.getMonth()+1;
  const prefix   = period==='month'?`${curYear}-${String(curMonth).padStart(2,'0')}`:period==='year'?`${curYear}`:'';

  const filtered = prefix?STATE.expenses.filter(e=>e.date?.startsWith(prefix)):STATE.expenses;
  const sorted   = [...filtered].sort((a,b)=>b.date>a.date?1:-1);
  const total    = sorted.reduce((s,e)=>s+Number(e.amount||0),0);

  document.getElementById('exp-period-total').textContent=fmt(total);
  document.getElementById('exp-period-label').textContent=period==='month'?'This Month':period==='year'?'This Year':'All Time';
  document.getElementById('exp-count').textContent=sorted.length+' Expenses';

  // Donut chart
  const catTotals={};
  sorted.forEach(e=>{catTotals[e.category]=(catTotals[e.category]||0)+Number(e.amount||0);});
  const cats=Object.keys(catTotals);
  const COLORS=['#6c63ff','#00c896','#ff4d6d','#ffaa00','#4da6ff','#ff7043','#26c6da','#ab47bc'];
  const prevChart=window._expChart;
  if(prevChart){prevChart.destroy();window._expChart=null;}
  const ctx=document.getElementById('chart-exp')?.getContext('2d');
  if(ctx&&cats.length){
    window._expChart=new Chart(ctx,{type:'doughnut',data:{labels:cats,datasets:[{data:cats.map(c=>catTotals[c]),backgroundColor:COLORS.slice(0,cats.length),borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:'#8888aa',font:{size:10},boxWidth:10}}}}});
  }

  const el=document.getElementById('exp-list');
  const icons={Vehicle:'🛵',Salary:'💼',Utilities:'💡',Packaging:'📦',Maintenance:'🔧',Other:'📌'};
  if(!sorted.length){el.innerHTML='<div class="empty"><div class="empty-icon">💸</div><div class="empty-text">No expenses</div><div class="empty-sub">Tap + to add</div></div>';return;}
  el.innerHTML='<div class="card">';
  sorted.forEach(e=>{
    el.innerHTML+=`<div class="li" onclick="window.openEditExp('${e.id}')" style="cursor:pointer">
      <div class="li-av" style="background:var(--amber);font-size:20px">${icons[e.category]||'💸'}</div>
      <div class="li-info"><div class="li-name">${e.reason||e.category}</div><div class="li-sub">${e.category} · ${e.date} · By ${e.createdBy||'—'}</div></div>
      <div class="li-right"><div class="li-amt" style="color:var(--red)">${fmt(e.amount)}</div></div>
    </div>`;
  });
  el.innerHTML+='</div>';

  document.querySelectorAll('#exp-period-chips .chip-f').forEach(ch=>{
    ch.onclick=()=>{document.querySelectorAll('#exp-period-chips .chip-f').forEach(x=>x.classList.remove('on'));ch.classList.add('on');renderExpenses();};
  });
}

export function openExpModal(editId=null) {
  window._editExpId=editId;
  const e=editId?STATE.expenses.find(x=>x.id===editId):null;
  document.getElementById('exp-modal-title').textContent=editId?'Edit Expense':'New Expense';
  document.getElementById('e-date').value=e?.date||today();
  document.getElementById('e-amount').value=e?.amount||'';
  document.getElementById('e-reason').value=e?.reason||'';
  const sel=document.getElementById('e-cat');
  sel.innerHTML=STATE.settings.expenseCategories.map(c=>`<option${e?.category===c?' selected':''}>${c}</option>`).join('');
  document.getElementById('modal-expense').classList.add('show');
}

export async function submitExpense() {
  const date  =document.getElementById('e-date').value;
  const amount=Number(document.getElementById('e-amount').value||0);
  const reason=document.getElementById('e-reason').value.trim();
  const cat   =document.getElementById('e-cat').value;
  if(!date||!amount||!reason){toast('Fill all fields',true);return;}
  const data={date,amount,category:cat,reason,createdAt:nowISO(),createdBy:STATE.user.name,modifiedAt:nowISO(),modifiedBy:STATE.user.name};
  const btn=document.querySelector('#modal-expense .btn-primary');
  btn.textContent='Saving…';btn.disabled=true;
  if(window._editExpId){await DB.update('expenses/'+window._editExpId,data);}
  else{await DB.push('expenses',data);}
  btn.textContent='Save Expense';btn.disabled=false;
  toast(window._editExpId?'Expense updated!':'Expense saved!');
  document.getElementById('modal-expense').classList.remove('show');
  await loadExpenses();
  renderExpenses();
}

export async function deleteExpense() {
  const ok=await confirm2('Delete this expense?','This cannot be undone.');
  if(!ok) return;
  await DB.remove('expenses/'+window._editExpId);
  document.getElementById('modal-expense').classList.remove('show');
  toast('Expense deleted');
  await loadExpenses();
  renderExpenses();
}

window.openEditExp=(id)=>{openExpModal(id);};
