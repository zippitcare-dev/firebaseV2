// users.js — User management and login logic
import { DB, objToArr, hashPin, colorFor, initials, nowISO } from './firebase.js';
import { toast, showPage, setupRoles } from './app.js';
import { auditLog } from './audit.js';

export let currentUser = null;
export let allUsers    = [];

let selectedUser = null;
let pinBuffer    = '';

// ── LOAD USERS ────────────────────────────────────────────────
export async function loadUsers() {
  const data = await DB.get('users');
  if (data) {
    allUsers = objToArr(data).filter(u => u.active !== false);
    // Auto-fix: if old hash format detected, clear and re-seed
    const hasOldHash = allUsers.some(u => u.pin && u.pin.startsWith('H'));
    if (hasOldHash) {
      await DB.set('users', null);
      await seedOwner();
      return;
    }
  } else {
    await seedOwner();
  }
  buildUserGrid();
}

async function seedOwner() {
  await DB.set('users/USR001', {
    name: 'Owner', initials: 'OW', role: 'owner',
    pin: hashPin('1234'), color: '#6c63ff', active: true, createdAt: nowISO()
  });
  allUsers = [{ id: 'USR001', name: 'Owner', initials: 'OW', role: 'owner', pin: hashPin('1234'), color: '#6c63ff', active: true }];
  buildUserGrid();
}

// ── BUILD USER GRID ───────────────────────────────────────────
function buildUserGrid() {
  const grid = document.getElementById('user-grid');
  grid.innerHTML = '';
  allUsers.forEach(u => {
    const btn = document.createElement('button');
    btn.className = 'user-btn';
    btn.innerHTML = `
      <div class="user-av" style="background:${u.color || colorFor(u.name)}">${u.initials || initials(u.name)}</div>
      <div class="user-nm">${u.name}</div>
      <div class="user-role">${u.role}</div>`;
    btn.onclick = () => selectUser(u, btn);
    grid.appendChild(btn);
  });
}

function selectUser(u, btn) {
  selectedUser = u;
  document.querySelectorAll('.user-btn').forEach(b => b.classList.remove('sel'));
  btn.classList.add('sel');
  setTimeout(() => {
    document.getElementById('step-user').style.display = 'none';
    document.getElementById('step-pin').style.display  = 'block';
    document.getElementById('ls2').classList.add('on');
    document.getElementById('pin-for').textContent = `PIN for ${u.name}`;
    pinBuffer = '';
    updatePinDots();
    updateGoBtn();
    document.getElementById('pin-err').textContent = '';
  }, 180);
}

export function goStep1() {
  document.getElementById('step-user').style.display = 'block';
  document.getElementById('step-pin').style.display  = 'none';
  document.getElementById('ls2').classList.remove('on');
  pinBuffer = '';
  updatePinDots();
  updateGoBtn();
}

// ── NUMPAD ────────────────────────────────────────────────────
export function buildNumpad() {
  const grid = document.getElementById('numpad');
  grid.innerHTML = '';
  [1,2,3,4,5,6,7,8,9,'',0,'⌫'].forEach(k => {
    const btn = document.createElement('div');
    btn.className = 'num-key' + (k === '⌫' ? ' del' : '');
    btn.textContent = k;
    if (k === '') { btn.style.visibility = 'hidden'; grid.appendChild(btn); return; }
    btn.onclick = () => {
      if (k === '⌫') { pinBuffer = pinBuffer.slice(0, -1); }
      else if (pinBuffer.length < 4) { pinBuffer += String(k); }
      updatePinDots();
      updateGoBtn();
      document.getElementById('pin-err').textContent = '';
    };
    grid.appendChild(btn);
  });
}

function updatePinDots() {
  for (let i = 0; i < 4; i++)
    document.getElementById('pd' + i).classList.toggle('on', i < pinBuffer.length);
}

function updateGoBtn() {
  const btn = document.getElementById('go-btn');
  btn.classList.toggle('ready', pinBuffer.length === 4);
}

// ── CHECK PIN ─────────────────────────────────────────────────
export async function checkPin() {
  if (pinBuffer.length !== 4) return;
  if (hashPin(pinBuffer) === selectedUser.pin) {
    currentUser = selectedUser;
    document.getElementById('pin-err').textContent = '';
    window.dispatchEvent(new CustomEvent('login-success', { detail: currentUser }));
  } else {
    document.getElementById('pin-err').textContent = 'Incorrect PIN. Try again.';
    document.getElementById('step-pin').classList.add('shake');
    setTimeout(() => document.getElementById('step-pin').classList.remove('shake'), 350);
    pinBuffer = '';
    updatePinDots();
    updateGoBtn();
  }
}

// ── USERS MODAL ───────────────────────────────────────────────
export async function openUsersModal() {
  await loadUsers();
  const el = document.getElementById('users-list');
  el.innerHTML = '';
  allUsers.forEach(u => {
    el.innerHTML += `
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div class="user-av" style="background:${u.color || colorFor(u.name)};width:38px;height:38px;font-size:13px">${u.initials || initials(u.name)}</div>
        <div style="flex:1">
          <div style="font-size:14px;font-weight:700;color:var(--text)">${u.name}</div>
          <span class="role-${u.role}">${u.role}</span>
        </div>
        ${u.id !== currentUser.id
          ? `<button onclick="window.removeUser('${u.id}','${u.name}')" class="btn-danger" style="padding:6px 12px;font-size:12px">Remove</button>`
          : '<span style="font-size:11px;color:var(--text3)">You</span>'}
      </div>`;
  });
  document.getElementById('modal-users').classList.add('show');
}

export async function addUser() {
  const name = document.getElementById('nu-name').value.trim();
  const ini  = document.getElementById('nu-init').value.trim().toUpperCase();
  const role = document.getElementById('nu-role').value;
  const pin  = document.getElementById('nu-pin').value;
  if (!name || !ini || pin.length !== 4) { toast('Fill all fields. PIN must be 4 digits.', true); return; }
  const id    = 'USR' + Date.now();
  const color = ['#6c63ff','#00c896','#ff4d6d','#ffaa00','#4da6ff'][Math.floor(Math.random() * 5)];
  await DB.set('users/' + id, { name, initials: ini, role, pin: hashPin(pin), color, active: true, createdAt: nowISO() });
  await auditLog('CREATE', 'Users', id, null, `${name} / ${role}`);
  toast('User added!');
  document.getElementById('nu-name').value = '';
  document.getElementById('nu-pin').value  = '';
  await openUsersModal();
}

export async function removeUser(id, name) {
  if (!confirm(`Remove ${name} from the app?`)) return;
  await DB.update('users/' + id, { active: false });
  await auditLog('DELETE', 'Users', id, name, null);
  toast('User removed');
  await openUsersModal();
}

// Expose to window for inline onclick handlers
window.removeUser = removeUser;
