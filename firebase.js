// firebase.js — Firebase initialization and database helpers

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {
  getDatabase, ref, set, get, push, update, remove, onValue, query, orderByChild
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';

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

// ── DB HELPERS ────────────────────────────────────────────────
export const DB = {
  set:    (path, val)  => set(ref(db, path), val),
  get:    (path)       => get(ref(db, path)).then(s => s.val()),
  push:   (path, val)  => push(ref(db, path), val),
  update: (path, val)  => update(ref(db, path), val),
  remove: (path)       => remove(ref(db, path)),
  listen: (path, cb)   => onValue(ref(db, path), s => cb(s.val())),
};

// ── UTILITY ───────────────────────────────────────────────────
// Convert Firebase object {key: val, ...} to array [{id:key, ...val}]
export function objToArr(data) {
  if (!data) return [];
  return Object.entries(data).map(([id, v]) => ({ id, ...v }));
}

// Simple PIN hash — consistent and reliable
export function hashPin(pin) {
  return 'PIN_' + String(pin);
}

// Format currency
export const fmt = n => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// Today's date as YYYY-MM-DD
export const today = () => new Date().toISOString().split('T')[0];

// Year-Month string e.g. "2024-04"
export const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

// Consistent color from string
const PALETTE = ['#6c63ff','#00c896','#ff4d6d','#ffaa00','#4da6ff','#ff7043','#26c6da','#ab47bc'];
export function colorFor(str) {
  let h = 0;
  for (const c of String(str)) h = ((h << 5) - h) + c.charCodeAt(0);
  return PALETTE[Math.abs(h) % PALETTE.length];
}

// Get initials from name
export const initials = name => String(name).split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);

// Timestamp string
export const nowISO = () => new Date().toISOString();
