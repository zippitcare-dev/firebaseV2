// profit.js
import { fmt, getWeekDates, colorFor } from './firebase.js';
import { STATE } from './state.js';

const COLORS=['#6c63ff','#00c896','#ff4d6d','#ffaa00','#4da6ff','#ff7043'];

export function renderProfit() {
  const period  = document.querySelector('#pr-period-chips .chip-f.on')?.dataset.p||'month';
  const groupBy = document.querySelector('#pr-group-chips .chip-f.on')?.dataset.g||'client';
  const now     = new Date();
  const curYear = now.getFullYear();
  const curMonth= now.getMonth()+1;

  let salesToUse = [...STATE.sales];

  // Filter by period
  if(period==='week') {
    const weekDates=getWeekDates();
    salesToUse=salesToUse.filter(s=>weekDates.includes(s.saleDate));
  } else if(period==='month') {
    salesToUse=salesToUse.filter(s=>s.saleDate?.startsWith(`${curYear}-${String(curMonth).padStart(2,'0')}`));
  } else if(period==='year') {
    salesToUse=salesToUse.filter(s=>s.saleDate?.startsWith(`${curYear}`));
  }
  // 'all' = no filter

  // Totals
  const totalRev  =salesToUse.reduce((s,r)=>s+Number(r.totalRevenue||0),0);
  const totalGP   =salesToUse.reduce((s,r)=>s+Number(r.grossProfit||0),0);
  const totalExp  =STATE.expenses.filter(e=>{
    if(period==='week'){const wk=getWeekDates();return wk.includes(e.date);}
    if(period==='month') return e.date?.startsWith(`${curYear}-${String(curMonth).padStart(2,'0')}`);
    if(period==='year')  return e.date?.startsWith(`${curYear}`);
    return true;
  }).reduce((s,e)=>s+Number(e.amount||0),0);
  const netProfit =totalGP-totalExp;
  const margin    =totalRev>0?((totalGP/totalRev)*100).toFixed(1):0;

  document.getElementById('pr-rev').textContent    =fmt(totalRev);
  document.getElementById('pr-gp').textContent     =fmt(totalGP);
  document.getElementById('pr-np').textContent     =fmt(netProfit);
  document.getElementById('pr-margin').textContent =margin+'%';
  document.getElementById('pr-expenses').textContent=fmt(totalExp);

  // Group data
  const groups={};
  salesToUse.forEach(s=>{
    let keys=[];
    if(groupBy==='client') {
      keys=[s.clientId+'|'+(s.clientName||s.clientId)];
    } else if(groupBy==='category') {
      Object.entries(s.items||{}).forEach(([catId,it])=>{keys.push(catId+'|'+it.categoryName);});
    }
    keys.forEach(key=>{
      if(!groups[key]) groups[key]={label:key.split('|')[1],revenue:0,grossProfit:0,orders:0};
      if(groupBy==='client'){groups[key].revenue+=Number(s.totalRevenue||0);groups[key].grossProfit+=Number(s.grossProfit||0);groups[key].orders++;}
      else {
        const catId=key.split('|')[0];
        const it=s.items?.[catId];
        if(it){groups[key].revenue+=Number(it.lineRevenue||0);groups[key].grossProfit+=Number(it.lineProfit||0);groups[key].orders+=Number(it.qty||0);}
      }
    });
  });

  const list=Object.values(groups).sort((a,b)=>b.revenue-a.revenue);

  // Chart
  const prevChart=window._profitChart;
  if(prevChart){prevChart.destroy();window._profitChart=null;}
  const ctx=document.getElementById('chart-profit')?.getContext('2d');
  if(ctx&&list.length){
    window._profitChart=new Chart(ctx,{
      type:'bar',
      data:{
        labels:list.slice(0,6).map(g=>g.label),
        datasets:[
          {label:'Revenue',data:list.slice(0,6).map(g=>g.revenue),backgroundColor:'rgba(108,99,255,.75)',borderRadius:6},
          {label:'Gross Profit',data:list.slice(0,6).map(g=>g.grossProfit),backgroundColor:'rgba(0,200,150,.75)',borderRadius:6}
        ]
      },
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{color:'#8888aa',font:{size:11},boxWidth:10}}},scales:{x:{ticks:{color:'#8888aa',font:{size:10}},grid:{display:false}},y:{ticks:{color:'#8888aa',font:{size:10},callback:v=>v>=1000?(v/1000).toFixed(0)+'K':v},grid:{color:'rgba(255,255,255,.04)'}}}}
    });
  }

  // List
  const el=document.getElementById('profit-list');
  el.innerHTML='<div class="card">';
  list.forEach(g=>{
    const mg=g.revenue>0?((g.grossProfit/g.revenue)*100).toFixed(1):0;
    el.innerHTML+=`<div class="li">
      <div class="li-info">
        <div class="li-name">${g.label}</div>
        <div class="li-sub">${g.orders} ${groupBy==='client'?'orders':'packs'} · ${mg}% margin</div>
      </div>
      <div class="li-right">
        <div style="font-size:11px;color:var(--text2)">Rev: ${fmt(g.revenue)}</div>
        <div class="li-amt" style="color:var(--green)">${fmt(g.grossProfit)}</div>
      </div>
    </div>`;
  });
  el.innerHTML+='</div>';

  // Wire chip listeners every render
  document.querySelectorAll('#pr-period-chips .chip-f').forEach(ch=>{
    ch.onclick=()=>{document.querySelectorAll('#pr-period-chips .chip-f').forEach(x=>x.classList.remove('on'));ch.classList.add('on');renderProfit();};
  });
  document.querySelectorAll('#pr-group-chips .chip-f').forEach(ch=>{
    ch.onclick=()=>{document.querySelectorAll('#pr-group-chips .chip-f').forEach(x=>x.classList.remove('on'));ch.classList.add('on');renderProfit();};
  });
}
