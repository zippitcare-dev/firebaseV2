// ui.js — Shared UI utilities: toast, confirm, modal helpers
let toastTimer = null;

export function toast(msg, isErr=false) {
  if (!msg) return;
  const t = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  t.className = 'toast show' + (isErr?' toast-err':'');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>{ t.classList.remove('show'); }, 3000);
}

export function confirm2(title, msg) {
  return new Promise(resolve => {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-msg').textContent   = msg;
    const modal = document.getElementById('confirm-modal');
    modal.classList.add('show');
    window.__confirmResolve = (val) => { modal.classList.remove('show'); resolve(val); };
  });
}

export function openModal(id)  { document.getElementById(id)?.classList.add('show'); }
export function closeModal(id) { document.getElementById(id)?.classList.remove('show'); }

export function closeOnBackdrop() {
  document.querySelectorAll('.modal-bg').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) m.classList.remove('show'); });
  });
}

export function chipListener(containerSelector, onChange) {
  document.querySelectorAll(containerSelector+' .chip-f').forEach(ch => {
    ch.addEventListener('click', () => {
      document.querySelectorAll(containerSelector+' .chip-f').forEach(x=>x.classList.remove('on'));
      ch.classList.add('on');
      onChange(ch.dataset);
    });
  });
}

export function buildSelect(el, options) {
  // options: [{value, label}]
  if (!el) return;
  el.innerHTML = options.map(o=>`<option value="${o.value}">${o.label}</option>`).join('');
}
