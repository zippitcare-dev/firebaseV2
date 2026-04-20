// labels.js
import { DB, fmt, today, nowISO } from './firebase.js';
import { STATE } from './state.js';
import { toast, confirm2 } from './ui.js';
import { getCatName, getSheet } from './settings.js';
import { getLabelsRemaining, getPacksReady, getMinPacksReady, loadClients, renderClients } from './clients.js';
import { colorFor, initials } from './firebase.js';

export function renderLabels() {
  const sort = document.querySelector('#lbl-chips .chip-f.on')?.dataset.s||'alpha';

  let list = STATE.clients.filter(c=>c.active!==false && Object.keys(c.categories||{}).length>0);

  // Sort
  if(sort==='alpha')   list.sort((a,b)=>a.name.localeCompare(b.name));
  if(sort==='low')     list.sort((a,b)=>getMinPacksReady(a)-getMinPacksReady(b));
  if(sort==='high')    list.sort((a,b)=>getMinPacksReady(b)-getMinPacksReady(a));

  const el=document.getElementById('lbl-list');
  const threshold=STATE.settings.lowLabelAlertPacks||5;

  if(!list.length){
    el.innerHTML='<div class="empty"><div class="empty-icon">🏷️</div><div class="empty-text">No clients yet</div><div class="empty-sub">Add clients first</div></div>';
    return;
  }

  el.innerHTML='';
  list.forEach(c=>{
    const cats=Object.keys(c.categories||{});
    const card=document.createElement('div');
    card.className='card';

    let catHtml='';
    cats.forEach(catId=>{
      const remaining=getLabelsRemaining(c,catId);
      const ready=getPacksReady(c,catId);
      const total=Number(c.labels?.[catId]?.totalLabels||0);
      const pct=total>0?Math.min(100,(remaining/total)*100):0;
      const sheet=getSheet(catId);
      const isLow=ready<=threshold;
      catHtml+=`
        <div style="background:var(--surface2);border-radius:10px;padding:12px;margin-bottom:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <span style="font-size:13px;font-weight:700">${getCatName(catId)}</span>
            <span class="badge ${isLow?'b-red':ready<50?'b-amber':'b-green'}">${ready} packs ready${isLow?' ⚠️':''}</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:8px;font-size:11px;text-align:center">
            <div style="background:var(--surface);border-radius:7px;padding:6px">
              <div style="color:var(--text2)">Total Labels</div><div style="font-weight:800">${remaining}</div>
            </div>
            <div style="background:var(--surface);border-radius:7px;padding:6px">
              <div style="color:var(--text2)">Used</div><div style="font-weight:800;color:var(--accent)">${c.labels?.[catId]?.labelsUsed||0}</div>
            </div>
            <div style="background:var(--surface);border-radius:7px;padding:6px">
              <div style="color:var(--text2)">Wasted</div><div style="font-weight:800;color:var(--red)">${c.labels?.[catId]?.labelsWasted||0}</div>
            </div>
          </div>
          <div style="height:5px;background:var(--border);border-radius:99px;overflow:hidden;margin-bottom:8px">
            <div style="height:100%;width:${pct}%;background:${pct>50?'var(--green)':pct>20?'var(--amber)':'var(--red)'};border-radius:99px;transition:width .5s"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text2);margin-bottom:10px">
            <span>${c.labels?.[catId]?.sheetsAdded||0} sheets · ${sheet?sheet.labelsPerSheet:'?'} labels/sheet</span>
            <span>₹${sheet?sheet.pricePerSheet:'?'}/sheet</span>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn-sm" style="flex:1" onclick="window.openAddSheetModal('${c.id}','${catId}')">+ Add Sheets</button>
            <button class="btn-sm" style="flex:1;background:var(--red-d);color:var(--red);border:1px solid rgba(255,77,109,.2)" onclick="window.openLabelWastageModal('${c.id}','${catId}')">Mark Wastage</button>
          </div>
        </div>`;
    });

    card.innerHTML=`
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
        <div class="li-av" style="background:${colorFor(c.id)}">${initials(c.name)}</div>
        <div><div style="font-size:15px;font-weight:800">${c.name}</div><div style="font-size:12px;color:var(--text2)">📍${c.location||'—'}</div></div>
      </div>
      ${catHtml}`;
    el.appendChild(card);
  });
}

// ── ADD SHEETS MODAL ──────────────────────────────────────────
export function openAddSheetModal(clientId,catId) {
  window._sheetCliId=clientId;
  window._sheetCatId=catId;
  const c=STATE.clients.find(x=>x.id===clientId);
  const sheet=getSheet(catId);
  document.getElementById('sheet-cat-name').textContent=getCatName(catId);
  document.getElementById('sheet-client-name').textContent=c?.name||'';
  document.getElementById('sheet-info').textContent=sheet
    ?`${sheet.labelsPerSheet} labels/sheet · ₹${sheet.pricePerSheet}/sheet`
    :'No sheet configured in Settings for this category';
  document.getElementById('add-sheet-count').value='';
  document.getElementById('modal-add-sheets').classList.add('show');
}

export async function submitAddSheets() {
  const cliId=window._sheetCliId;
  const catId=window._sheetCatId;
  const count=Number(document.getElementById('add-sheet-count').value||0);
  if(!count||count<=0){toast('Enter sheet count',true);return;}
  const sheet=getSheet(catId);
  if(!sheet){toast('No label sheet configured for this category in Settings',true);return;}
  const c=STATE.clients.find(x=>x.id===cliId);
  const existing=c?.labels?.[catId]||{totalLabels:0,sheetsAdded:0,labelsUsed:0,labelsWasted:0};
  const newLabels=count*sheet.labelsPerSheet;
  const ok=await confirm2(`Add ${count} sheets?`,`This adds ${newLabels} labels for ${getCatName(catId)} — ${c?.name}`);
  if(!ok) return;
  await DB.update(`clients/${cliId}/labels/${catId}`,{
    totalLabels:(Number(existing.totalLabels||0))+newLabels,
    sheetsAdded:(Number(existing.sheetsAdded||0))+count,
    labelsUsed:Number(existing.labelsUsed||0),
    labelsWasted:Number(existing.labelsWasted||0),
  });
  toast(`Added ${newLabels} labels!`);
  document.getElementById('modal-add-sheets').classList.remove('show');
  await loadClients();
  renderLabels();
}

// ── LABEL WASTAGE ─────────────────────────────────────────────
export function openLabelWastageModal(clientId,catId) {
  window._lwCliId=clientId;
  window._lwCatId=catId;
  const c=STATE.clients.find(x=>x.id===clientId);
  const remaining=getLabelsRemaining(c,catId);
  document.getElementById('lw-cat-name').textContent=getCatName(catId);
  document.getElementById('lw-client-name').textContent=c?.name||'';
  document.getElementById('lw-remaining').textContent=remaining+' labels remaining';
  document.getElementById('lw-qty').value='';
  document.getElementById('lw-note').value='';
  document.getElementById('modal-label-wastage').classList.add('show');
}

export async function submitLabelWastage() {
  const cliId=window._lwCliId;
  const catId=window._lwCatId;
  const qty=Number(document.getElementById('lw-qty').value||0);
  const note=document.getElementById('lw-note').value.trim();
  if(!qty||!note){toast('Enter quantity and reason',true);return;}
  const c=STATE.clients.find(x=>x.id===cliId);
  const remaining=getLabelsRemaining(c,catId);
  if(qty>remaining){toast(`Only ${remaining} labels remaining`,true);return;}
  const ok=await confirm2(`Mark ${qty} labels as wastage?`,`Note: "${note}"`);
  if(!ok) return;
  const existing=c?.labels?.[catId]||{};
  await DB.update(`clients/${cliId}/labels/${catId}`,{labelsWasted:(Number(existing.labelsWasted||0))+qty});
  await DB.push('wastage',{type:'label',clientId:cliId,clientName:c?.name,categoryId:catId,qty,note,createdAt:nowISO(),createdBy:STATE.user.name});
  toast('Label wastage recorded');
  document.getElementById('modal-label-wastage').classList.remove('show');
  await loadClients();
  renderLabels();
}

window.openAddSheetModal=openAddSheetModal;
window.openLabelWastageModal=openLabelWastageModal;
