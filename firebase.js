// firebase.js
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getDatabase, ref, set, get, push, update, remove, onValue } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';

const firebaseConfig = {
  apiKey: "AIzaSyACqoSLpl15ndUBdfcNTuy27BwEtShJxIo",
  authDomain: "zippit-de50e.firebaseapp.com",
  databaseURL: "https://zippit-de50e-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "zippit-de50e",
  storageBucket: "zippit-de50e.firebasestorage.app",
  messagingSenderId: "724261382532",
  appId: "1:724261382532:web:4ebb0aa9c4c84eb4e755d1"
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getDatabase(firebaseApp);

export const DB = {
  set:    (path, val) => set(ref(db, path), val),
  get:    (path)      => get(ref(db, path)).then(s => s.val()),
  push:   (path, val) => push(ref(db, path), val),
  update: (path, val) => update(ref(db, path), val),
  remove: (path)      => remove(ref(db, path)),
  listen: (path, cb)  => onValue(ref(db, path), s => cb(s.val())),
  multiUpdate: (updates) => update(ref(db, ''), updates),
};

export function objToArr(data) {
  if (!data || typeof data !== 'object') return [];
  return Object.entries(data).map(([id, v]) => ({ id, ...v }));
}

export const hashPin = pin => 'PIN_' + String(pin);
export const fmt     = n   => '₹' + (Number(n)||0).toLocaleString('en-IN',{maximumFractionDigits:2});
export const today   = ()  => new Date().toISOString().split('T')[0];
export const nowISO  = ()  => new Date().toISOString();
export const ym      = (y,m) => `${y}-${String(m).padStart(2,'0')}`;

const PALETTE = ['#6c63ff','#00c896','#ff4d6d','#ffaa00','#4da6ff','#ff7043','#26c6da','#ab47bc','#e91e8c','#00bcd4'];
export function colorFor(str) {
  let h = 0;
  for (const c of String(str||'x')) h = ((h<<5)-h)+c.charCodeAt(0);
  return PALETTE[Math.abs(h) % PALETTE.length];
}
export const initials = name => String(name||'?').trim().split(/\s+/).map(w=>w[0]).join('').toUpperCase().slice(0,2);

export function getWeekDates() {
  const now = new Date();
  const day = now.getDay();
  const mon = new Date(now); mon.setDate(now.getDate()-((day+6)%7));
  const dates = [];
  for(let i=0;i<7;i++){const d=new Date(mon);d.setDate(mon.getDate()+i);dates.push(d.toISOString().split('T')[0]);}
  return dates;
}
