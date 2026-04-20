// dashboard.js
import { fmt, ym, getWeekDates, colorFor, initials } from './firebase.js';
import { STATE } from './state.js';
import { getPacksReady, getTotalLabels } from './clients.js';

let dashChart = null;

export function initMonthPicker() {
  const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const mSel=document.getElementById('dash-month');
  const ySel=document.getElementById('dash-year');
  if(!mSel||!ySel) return;
  const now=new Date();
  mSel.innerHTML='<option value="all">All Months</option>';
  months.forEach((m,i)=>{const o=document.createElement('option');o.value=i+1;o.textContent=m;if(i+1===now.getMonth()+1)o.selected=true;mSel.appendChild(o);});
  ySel.innerHTML='<option value="all">All Years</option>';
  for(let y=now.getFullYear();y>=now.getFullYear()-4;y--){const o=document.createElement('option');o.value=y;o.textContent=y;if(y===now.getFullYear())o.selected=true;ySel.appendChild(o);}
}

export function renderDashboard() {
  const mVal=document.getElementById('dash-month')?.value;
  const yVal=document.getElementById('dash-year')?.value;
  const now=new Date();

  // Filter sales
  let filtSales=[...STATE.sales];
  let filtExp  =[...STATE.expenses];
  let prefix='';

  if(yVal&&yVal!=='all'){
    filtSales=filtSales.filter(s=>s.saleDate?.startsWith(yVal));
    filtExp  =filtExp.filter(e=>e.date?.startsWith(yVal));
    if(mVal&&mVal!=='all'){
      prefix=ym(yVal,mVal);
      filtSales=filtSales.filter(s=>s.saleDate?.startsWith(prefix));
      filtExp  =filtExp.filter(e=>e.date?.startsWith(prefix));
    }
  }

  const revenue   =filtSales.reduce((s,r)=>s+Number(r.totalRevenue||0),0);
  const grossProfit=filtSales.reduce((s,r)=>s+Number(r.grossProfit||0),0);
  const expenses  =filtExp.reduce((s,e)=>s+Number(e.amount||0),0);
  const netProfit =grossProfit-expenses;
  const pending   =STATE.sales.filter(s=>s.paymentStatus!=='paid').reduce((s,r)=>s+Number(r.amountPending||0),0);

  document.getElementById('d-rev').textContent    =fmt(revenue);
  document.getElementById('d-gp').textContent     =fmt(grossProfit);
  document.getElementById('d-np').textContent     =fmt(netProfit);
  document.getElementById('d-pend').textContent   =fmt(pending);
  document.getElementById('d-exp').textContent    =fmt(expenses);
  document.getElementById('d-sales').textContent  =filtSales.length;

  renderTrend(filtSales, mVal, yVal, now);
  renderLabelAlerts();
  renderTopClients(filtSales);
}

function renderTrend(filtSales, mVal, yVal, now) {
  const trendView=document.querySelector('#trend-chips .chip-f.on')?.dataset.t||'week';
  let labels=[],revVals=[],profVals=[];

  if(trendView==='day'){
    // 24 hours of today
    const todayStr=now.toISOString().split('T')[0];
    const todaySales=filtSales.filter(s=>s.saleDate===todayStr);
    for(let h=0;h<24;h++){labels.push(h+':00');revVals.push(0);profVals.push(0);}
    // (sales don't have hour, so show total as bar at entry hour)
    todaySales.forEach(s=>{const h=new Date(s.createdAt||now).getHours();revVals[h]+=Number(s.totalRevenue||0);profVals[h]+=Number(s.grossProfit||0);});
  } else if(trendView==='week'){
    const dates=getWeekDates();
    const dayNames=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    dates.forEach((d,i)=>{
      labels.push(dayNames[i]);
      const ds=filtSales.filter(s=>s.saleDate===d);
      revVals.push(ds.reduce((s,r)=>s+Number(r.totalRevenue||0),0));
      profVals.push(ds.reduce((s,r)=>s+Number(r.grossProfit||0),0));
    });
  } else if(trendView==='month'){
    const y=yVal&&yVal!=='all'?Number(yVal):now.getFullYear();
    const m=mVal&&mVal!=='all'?Number(mVal):now.getMonth()+1;
    const days=new Date(y,m,0).getDate();
    for(let d=1;d<=days;d++){
      labels.push(d);
      const ds=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const s=filtSales.filter(x=>x.saleDate===ds);
      revVals.push(s.reduce((a,r)=>a+Number(r.totalRevenue||0),0));
      profVals.push(s.reduce((a,r)=>a+Number(r.grossProfit||0),0));
    }
  } else if(trendView==='year'){
    const y=yVal&&yVal!=='all'?Number(yVal):now.getFullYear();
    const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    months.forEach((mn,i)=>{
      labels.push(mn);
      const pfx=`${y}-${String(i+1).padStart(2,'0')}`;
      const s=filtSales.filter(x=>x.saleDate?.startsWith(pfx));
      revVals.push(s.reduce((a,r)=>a+Number(r.totalRevenue||0),0));
      profVals.push(s.reduce((a,r)=>a+Number(r.grossProfit||0),0));
    });
  }

  if(dashChart){dashChart.destroy();dashChart=null;}
  const ctx=document.getElementById('chart-dash')?.getContext('2d');
  if(!ctx) return;
  dashChart=new Chart(ctx,{
    type:'bar',
    data:{labels,datasets:[
      {label:'Revenue',data:revVals,backgroundColor:'rgba(108,99,255,.7)',borderRadius:4},
      {label:'Profit', data:profVals,backgroundColor:'rgba(0,200,150,.7)',borderRadius:4}
    ]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:'#8888aa',font:{size:10},boxWidth:10}}},scales:{x:{ticks:{color:'#8888aa',font:{size:9}},grid:{display:false}},y:{ticks:{color:'#8888aa',font:{size:9},callback:v=>v>=1000?(v/1000).toFixed(0)+'K':v},grid:{color:'rgba(255,255,255,.04)'}}}}
  });

  document.querySelectorAll('#trend-chips .chip-f').forEach(ch=>{
    ch.onclick=()=>{document.querySelectorAll('#trend-chips .chip-f').forEach(x=>x.classList.remove('on'));ch.classList.add('on');renderDashboard();};
  });
}

function renderLabelAlerts() {
  const threshold=STATE.settings.lowLabelAlertPacks||5;
  const low=[];
  STATE.clients.forEach(c=>{
    Object.keys(c.categories||{}).forEach(catId=>{
      const ready=getPacksReady(c,catId);
      if(ready<=threshold) low.push({client:c.name,cat:catId,ready});
    });
  });
  const el=document.getElementById('dash-label-alerts');
  if(!low.length){el.innerHTML='';return;}
  el.innerHTML=`
    <div style="background:var(--red-d);border:1px solid rgba(255,77,109,.2);border-radius:12px;padding:12px 14px;margin-bottom:12px">
      <div style="font-size:13px;font-weight:700;color:var(--red);margin-bottom:6px">⚠️ Low Labels Alert (≤${threshold} packs ready)</div>
      ${low.map(l=>`<div style="font-size:12px;color:var(--text2);padding:2px 0">${l.client} — ${l.cat}: <strong style="color:var(--red)">${l.ready} packs</strong></div>`).join('')}
    </div>`;
}

function renderTopClients(filtSales) {
  const cRevs={};
  filtSales.forEach(s=>{cRevs[s.clientId]=(cRevs[s.clientId]||0)+Number(s.totalRevenue||0);});
  const top=Object.entries(cRevs).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const el=document.getElementById('dash-clients');
  if(!top.length){el.innerHTML='<div class="empty" style="padding:20px"><div class="empty-text">No sales in this period</div></div>';return;}
  el.innerHTML='';
  top.forEach(([cid,rev])=>{
    const cl=STATE.clients.find(c=>c.id===cid);
    const name=cl?.name||cid;
    el.innerHTML+=`<div class="li">
      <div class="li-av" style="background:${colorFor(cid)}">${initials(name)}</div>
      <div class="li-info"><div class="li-name">${name}</div></div>
      <div class="li-right"><div class="li-amt">${fmt(rev)}</div></div>
    </div>`;
  });
}
