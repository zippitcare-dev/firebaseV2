// audit.js
import { DB, objToArr, nowISO } from './firebase.js';
import { STATE } from './state.js';

export async function auditLog(action,section,id,oldVal,newVal) {
  await DB.push('audit',{action,section,recordId:id||'',detail:String(newVal||oldVal||'').slice(0,100),user:STATE.user?.name||'system',timestamp:nowISO()});
}

export async function openAuditModal() {
  document.getElementById('modal-audit').classList.add('show');
  const el=document.getElementById('audit-list');
  el.innerHTML='<div class="skel" style="height:50px;margin-bottom:8px;border-radius:8px"></div>';
  const data=await DB.get('audit');
  const rows=objToArr(data).sort((a,b)=>b.timestamp>a.timestamp?1:-1).slice(0,60);
  if(!rows.length){el.innerHTML='<div class="empty"><div class="empty-icon">📋</div><div class="empty-text">No records yet</div></div>';return;}
  const cls={CREATE:'a-create',UPDATE:'a-update',DELETE:'a-delete'};
  el.innerHTML=rows.map(r=>`
    <div style="padding:10px 0;border-bottom:1px solid var(--border)">
      <span style="display:inline-block;font-size:10px;font-weight:700;padding:2px 8px;border-radius:99px;margin-bottom:4px" class="${cls[r.action]||'a-update'}">${r.action}</span>
      <div style="font-size:13px;font-weight:700">${r.section} · <span style="color:var(--text2);font-weight:400">${r.user}</span></div>
      <div style="font-size:11px;color:var(--text3)">${new Date(r.timestamp).toLocaleString('en-IN')}</div>
      ${r.detail?`<div style="font-size:11px;color:var(--text2);margin-top:2px">${r.detail}</div>`:''}
    </div>`).join('');
}
