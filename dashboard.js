// dashboard.js — Dashboard rendering
import { fmt, ym, colorFor, initials } from './firebase.js';
import { sales } from './sales.js';
import { clients } from './clients.js';
import { getTotalLabelsRemaining, getTotalPacksReady } from './clients.js';

let dashChart = null;

export function initMonthPicker() {
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const mSel = document.getElementById('dash-month');
  const ySel = document.getElementById('dash-year');
  const now  = new Date();
  months.forEach((m, i) => {
    const o = document.createElement('option');
    o.value = i + 1; o.textContent = m;
    if (i + 1 === now.getMonth() + 1) o.selected = true;
    mSel.appendChild(o);
  });
  for (let y = now.getFullYear(); y >= now.getFullYear() - 3; y--) {
    const o = document.createElement('option');
    o.value = y; o.textContent = y;
    if (y === now.getFullYear()) o.selected = true;
    ySel.appendChild(o);
  }
}

export function renderDashboard(expenses = []) {
  const year   = Number(document.getElementById('dash-year')?.value  || new Date().getFullYear());
  const month  = Number(document.getElementById('dash-month')?.value || (new Date().getMonth() + 1));
  const prefix = ym(year, month);

  const monthSales = sales.filter(s => s.saleDate?.startsWith(prefix));
  const monthExp   = expenses.filter(e => e.date?.startsWith(prefix));

  const revenue     = monthSales.reduce((s, r) => s + Number(r.totalRevenue  || 0), 0);
  const grossProfit = monthSales.reduce((s, r) => s + Number(r.grossProfit   || 0), 0);
  const expTotal    = monthExp.reduce((s, e)   => s + Number(e.amount        || 0), 0);
  const netProfit   = grossProfit - expTotal;
  const pending     = sales.filter(s => s.paymentStatus !== 'paid').reduce((s, r) => s + Number(r.amountPending || 0), 0);

  document.getElementById('d-rev').textContent  = fmt(revenue);
  document.getElementById('d-gp').textContent   = fmt(grossProfit);
  document.getElementById('d-np').textContent   = fmt(netProfit);
  document.getElementById('d-pend').textContent = fmt(pending);
  document.getElementById('d-exp').textContent  = fmt(expTotal);
  document.getElementById('d-sales').textContent = monthSales.length;

  renderDashChart(year, month, monthSales);
  renderLabelAlerts();
  renderTopClients(monthSales);
}

function renderDashChart(year, month, monthSales) {
  const labels = [], vals = [];
  const daysInMonth = new Date(year, month, 0).getDate();
  for (let d = 1; d <= Math.min(daysInMonth, 14); d++) {
    const ds = `${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    labels.push(d);
    vals.push(monthSales.filter(s => s.saleDate === ds).reduce((s, r) => s + Number(r.totalRevenue || 0), 0));
  }

  if (dashChart) { dashChart.destroy(); dashChart = null; }
  const ctx = document.getElementById('chart-dash')?.getContext('2d');
  if (!ctx) return;
  dashChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: vals, borderColor: '#6c63ff',
        backgroundColor: 'rgba(108,99,255,.1)',
        fill: true, tension: .4,
        pointBackgroundColor: '#6c63ff', pointRadius: 3,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#8888aa', font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { color: '#8888aa', font: { size: 10 }, callback: v => v >= 1000 ? (v/1000).toFixed(0)+'K' : v }, grid: { color: 'rgba(255,255,255,.04)' } }
      }
    }
  });
}

function renderLabelAlerts() {
  const lowClients = clients.filter(c => getTotalLabelsRemaining(c) < 100);
  const el = document.getElementById('dash-label-alerts');
  if (!lowClients.length) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <div style="background:var(--red-d);border:1px solid rgba(255,77,109,.2);border-radius:var(--r12);padding:12px 14px;margin-bottom:12px">
      <div style="font-size:13px;font-weight:700;color:var(--red);margin-bottom:6px">⚠️ Low Labels Alert</div>
      ${lowClients.map(c => `<div style="font-size:12px;color:var(--text2);padding:3px 0">${c.name} — ${getTotalLabelsRemaining(c)} labels, ${getTotalPacksReady(c)} packs ready</div>`).join('')}
    </div>`;
}

function renderTopClients(monthSales) {
  const cRevs = {};
  monthSales.forEach(s => { cRevs[s.clientId] = (cRevs[s.clientId] || 0) + Number(s.totalRevenue || 0); });
  const top = Object.entries(cRevs).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const el  = document.getElementById('dash-clients');
  if (!top.length) {
    el.innerHTML = '<div class="empty" style="padding:20px"><div class="empty-text">No sales this period</div></div>';
    return;
  }
  el.innerHTML = '';
  top.forEach(([cid, rev]) => {
    const cl = clients.find(c => c.id === cid);
    const name = cl?.name || cid;
    el.innerHTML += `
      <div class="li">
        <div class="li-av" style="background:${colorFor(cid)}">${initials(name)}</div>
        <div class="li-info">
          <div class="li-name">${name}</div>
          <div class="li-sub">${getTotalPacksReady(cl || {})} packs ready · ${getTotalLabelsRemaining(cl || {})} labels</div>
        </div>
        <div class="li-right"><div class="li-amt">${fmt(rev)}</div></div>
      </div>`;
  });
}
