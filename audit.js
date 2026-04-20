// audit.js — Audit log
import { DB, objToArr, nowISO } from './firebase.js';
import { currentUser } from './users.js';

export async function auditLog(action, section, id, oldVal, newVal) {
  const detail = newVal ? String(newVal).slice(0, 100)
    : oldVal ? 'Was: ' + String(oldVal).slice(0, 60) : '';
  await DB.push('audit', {
    action, section, recordId: id || '',
    detail, user: currentUser?.name || 'system',
    timestamp: nowISO(),
  });
}

export async function openAuditModal() {
  document.getElementById('modal-audit').classList.add('show');
  const el = document.getElementById('audit-list');
  el.innerHTML = '<div class="skel" style="height:50px;margin-bottom:8px"></div><div class="skel" style="height:50px"></div>';
  const data = await DB.get('audit');
  const rows = objToArr(data).sort((a, b) => b.timestamp > a.timestamp ? 1 : -1).slice(0, 60);
  if (!rows.length) {
    el.innerHTML = '<div class="empty"><div class="empty-icon">📋</div><div class="empty-text">No audit records yet</div></div>';
    return;
  }
  const cls = { CREATE: 'a-create', UPDATE: 'a-update', DELETE: 'a-delete' };
  el.innerHTML = rows.map(r => `
    <div class="audit-row">
      <span class="audit-action ${cls[r.action] || 'a-update'}">${r.action}</span>
      <div style="font-size:13px;font-weight:700;color:var(--text)">${r.section} · <span style="color:var(--text2);font-weight:400">${r.user}</span></div>
      <div style="font-size:11px;color:var(--text3)">${new Date(r.timestamp).toLocaleString('en-IN')}</div>
      ${r.detail ? `<div style="font-size:11px;color:var(--text2);margin-top:2px">${r.detail}</div>` : ''}
    </div>`).join('');
}
