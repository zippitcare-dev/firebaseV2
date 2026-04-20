// users.js
import { DB, objToArr, hashPin, colorFor, initials, nowISO } from './firebase.js';
import { STATE } from './state.js';
import { toast } from './ui.js';

let selectedUser = null;
let pinBuf = '';

export async function loadUsers() {
  const data = await DB.get('users');
  if (data) {
    STATE.users = objToArr(data).filter(u=>u.active!==false);
    const hasOld = STATE.users.some(u=>u.pin&&u.pin.startsWith('H'));
    if (hasOld) { await DB.set('users',null); await seedOwner(); return; }
  } else {
    await seedOwner();
  }
  buildUserGrid();
}

async function seedOwner() {
  await DB.set('users/USR001',{name:'Owner',initials:'OW',role:'owner',pin:hashPin('1234'),color:'#6c63ff',active:true,createdAt:nowISO()});
  STATE.users = [{id:'USR001',name:'Owner',initials:'OW',role:'owner',pin:hashPin('1234'),color:'#6c63ff',active:true}];
  buildUserGrid();
}

export function buildUserGrid() {
  const g = document.getElementById('user-grid');
  if(!g) return;
  g.innerHTML = '';
  STATE.users.forEach(u=>{
    const btn = document.createElement('button');
    btn.className = 'user-btn';
    btn.innerHTML = `<div class="user-av" style="background:${u.color||colorFor(u.name)}">${u.initials||initials(u.name)}</div><div class="user-nm">${u.name}</div><div class="user-role">${u.role}</div>`;
    btn.onclick = ()=>selectUser(u,btn);
    g.appendChild(btn);
  });
}

function selectUser(u,btn) {
  selectedUser = u;
  document.querySelectorAll('.user-btn').forEach(b=>b.classList.remove('sel'));
  btn.classList.add('sel');
  setTimeout(()=>{
    document.getElementById('step-user').style.display='none';
    document.getElementById('step-pin').style.display='block';
    document.getElementById('ls2').classList.add('on');
    document.getElementById('pin-for').textContent=`PIN for ${u.name}`;
    pinBuf=''; updatePinUI();
  },180);
}

export function goStep1() {
  document.getElementById('step-user').style.display='block';
  document.getElementById('step-pin').style.display='none';
  document.getElementById('ls2').classList.remove('on');
  pinBuf=''; updatePinUI();
}

export function buildNumpad() {
  const g = document.getElementById('numpad');
  if(!g) return;
  g.innerHTML='';
  [1,2,3,4,5,6,7,8,9,'',0,'⌫'].forEach(k=>{
    const d = document.createElement('div');
    d.className='num-key'+(k==='⌫'?' del':'');
    d.textContent = k;
    if(k===''){d.style.visibility='hidden';g.appendChild(d);return;}
    d.onclick=()=>{
      if(k==='⌫') pinBuf=pinBuf.slice(0,-1);
      else if(pinBuf.length<4) pinBuf+=String(k);
      updatePinUI();
      document.getElementById('pin-err').textContent='';
    };
    g.appendChild(d);
  });
}

function updatePinUI() {
  for(let i=0;i<4;i++) document.getElementById('pd'+i)?.classList.toggle('on',i<pinBuf.length);
  const btn = document.getElementById('go-btn');
  if(btn) btn.classList.toggle('ready',pinBuf.length===4);
}

export async function checkPin() {
  if(pinBuf.length!==4) return;
  if(hashPin(pinBuf)===selectedUser.pin) {
    STATE.user = selectedUser;
    window.dispatchEvent(new CustomEvent('login-success',{detail:selectedUser}));
  } else {
    document.getElementById('pin-err').textContent='Incorrect PIN. Try again.';
    document.getElementById('step-pin').classList.add('shake');
    setTimeout(()=>document.getElementById('step-pin').classList.remove('shake'),350);
    pinBuf=''; updatePinUI();
  }
}

export async function openUsersModal() {
  await loadUsers();
  document.getElementById('users-list').innerHTML = STATE.users.map(u=>`
    <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
      <div class="user-av" style="background:${u.color||colorFor(u.name)};width:38px;height:38px;font-size:13px">${u.initials||initials(u.name)}</div>
      <div style="flex:1"><div style="font-size:14px;font-weight:700">${u.name}</div><span class="role-${u.role}">${u.role}</span></div>
      ${u.id!==STATE.user.id?`<button class="btn-danger" style="padding:5px 10px;font-size:11px" onclick="window.removeUser('${u.id}','${u.name}')">Remove</button>`:'<span style="font-size:11px;color:var(--text3)">You</span>'}
    </div>`).join('');
  document.getElementById('modal-users').classList.add('show');
}

export async function addUser() {
  const name=document.getElementById('nu-name').value.trim();
  const ini =document.getElementById('nu-init').value.trim().toUpperCase();
  const role=document.getElementById('nu-role').value;
  const pin =document.getElementById('nu-pin').value;
  if(!name||!ini||pin.length!==4){toast('Fill all fields. PIN must be 4 digits.',true);return;}
  const id='USR'+Date.now();
  const colors=['#6c63ff','#00c896','#ff4d6d','#ffaa00','#4da6ff'];
  const color=colors[Math.floor(Math.random()*colors.length)];
  await DB.set('users/'+id,{name,initials:ini,role,pin:hashPin(pin),color,active:true,createdAt:nowISO()});
  toast('User added!');
  document.getElementById('nu-name').value='';
  document.getElementById('nu-pin').value='';
  await openUsersModal();
}

export async function removeUser(id,name) {
  if(!confirm(`Remove ${name}?`)) return;
  await DB.update('users/'+id,{active:false});
  toast('User removed');
  await openUsersModal();
}

window.removeUser = removeUser;
