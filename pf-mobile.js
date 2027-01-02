/* 주식 타임머신 — 모바일(<700px) 「내 포트폴리오」: 세로 목록 + 검색 + 정렬·필터,
   줄을 누르면 상세 바텀시트, 시트 안에서 수정(수정 시트)·삭제(확인 시트).
   700px 이상에서는 아무것도 바꾸지 않아요. */
(function(){
'use strict';
const mq = matchMedia('(max-width:699px)');
const active = () => mq.matches && st.tab === 'pf';

let ui = { q:'', sort:'new', filter:'all', sheet:null, edit:null, del:null, pick:false, pq:'', psort:'recent', rename:false };
const USED = {}; // 이 화면에서 포트폴리오를 고른 시각 (최근 사용순)

const names = g => g.picks.map(p => BY[p.t] ? BY[p.t].ko : p.t);
const nameText = g => { const n = names(g); return n.length > 2 ? n.slice(0,2).join(', ') + ' 외 ' + (n.length-2) : n.join(', '); };
function info(g){ const c = calc(g); const pnl = c.nowDisp - c.costDisp; return { g, c, pnl, r:c.ret }; }

function summary(GL){
  let cost=0, now=0; GL.forEach(g=>{ const c=calc(g); cost+=c.costDisp; now+=c.nowDisp; });
  const pnl = now-cost, r = cost ? (now/cost-1)*100 : 0;
  const closed = GL.filter(g=>calc(g).closed).length;
  return { cost, now, pnl, r, closed, hold: GL.length-closed };
}

function rowHTML(x){
  const g = x.g;
  return '<div class="pm-item">' +
    '<button type="button" class="pm-row" data-pm-row="' + g.id + '">' +
      '<span class="pm-main"><b class="num">' + kDate(g.date) + ' 투자' + (x.c.closed ? ' <em class="pm-tag">매도</em>' : '') + '</b>' +
      '<small>' + esc(nameText(g)) + (x.c.closed ? ' · ' + kDate(D[x.c.e]) + ' 매도' : '') + '</small></span>' +
      '<span class="pm-rt num ' + cls(x.r) + '">' + pct(x.r) + '<small class="num">' + money(x.c.nowDisp) + '</small></span>' +
      '<span class="pm-chev" aria-hidden="true">›</span>' +
    '</button></div>';
}

function holdingsHTML(x){
  const c = x.c;
  const rows = c.hold.map(h=>{ const cost=st.cur==='KRW'?h.amt*fx(c.b):h.amt; const now=toCur(h.sh*px(h.s,c.e),c.e);
    return {h,cost,now,r:(now/cost-1)*100}; }).sort((a,b)=>b.r-a.r);
  return rows.map(y=>'<div class="row"><div class="nm"><b>' + y.h.s.ko + '</b><small class="num">' + money(y.cost) + ' → ' + money(y.now) + '</small></div>' +
    '<div class="rt num ' + cls(y.r) + '">' + pct(y.r) + '<small>' + signMoney(y.now-y.cost) + '</small></div></div>').join('');
}
function fxHTML(x){
  if (st.cur!=='KRW') return '';
  const c = x.c;
  return '<div class="pm-fx"><div class="kv"><span>주가로 번 돈</span><span class="num ' + cls(c.stockPnl) + '"><b>' + signMoney(c.stockPnl) + '</b></span></div>' +
    '<div class="kv"><span>환율로 번 돈</span><span class="num ' + cls(c.fxPnl) + '"><b>' + signMoney(c.fxPnl) + '</b></span></div>' +
    '<div class="kv"><span>환율 (매수일 → ' + (c.closed?'매도일':'현재') + ')</span><span class="num">1달러 = ' + fx(c.b).toFixed(0) + '원 → ' + fx(c.e).toFixed(0) + '원</span></div></div>';
}
function detailBody(x, withChart){
  const c = x.c, g = x.g;
  let ch = '';
  if (withChart){ const ser=[], idxs=[]; for(let i=c.b;i<=c.e;i++){ ser.push(toCur(c.val(i), i)); idxs.push(i); }
    ch = chart(ser, c.costDisp, idxs) + '<div class="chart-axis num"><span>' + kDate(D[c.b]) + '</span><span>' + kDate(D[c.e]) + (c.closed?' 매도':'') + '</span></div>'; }
  return '<div class="label">' + kDate(g.date) + '에 ' + money(c.costDisp) + ' 투자' + (c.closed ? '하고 ' + kDate(D[c.e]) + '에 팔았다면' : '했다면 지금') + '</div>' +
    '<div class="big-val num">' + money(c.nowDisp) + '</div>' +
    '<div class="chg num ' + cls(x.pnl) + '">' + signMoney(x.pnl) + ' (' + pct(c.ret) + ')</div>' + ch +
    fxHTML(x) +
    '<h4 class="pm-h4">종목별 수익률 <span class="label">' + (c.closed?'매도일 기준':'현재 기준') + '</span></h4>' + holdingsHTML(x) +
    '<div class="kv pm-kv"><span>매수일</span><span class="num">' + kDate(D[c.b]) + '</span></div>' +
    '<div class="kv"><span>매도일</span><span class="num">' + (c.closed ? kDate(D[c.e]) : '계속 보유 중') + '</span></div>';
}
function actionsHTML(id){
  return '<div class="pm-actions"><button type="button" class="txt pm-act" data-pm-edit="' + id + '">수정</button>' +
    '<button type="button" class="txt pm-act danger" data-pm-del="' + id + '">삭제</button></div>';
}

function headHTML(pf){
  const title = ui.rename
    ? '<div class="pf-titlebox pp-rename"><input class="pf-title" id="pfTitle" maxlength="24" value="' + esc(pf.title) + '" aria-label="포트폴리오 제목 수정" enterkeyhint="done"><span class="pf-pen">입력 후 완료</span></div>'
    : '';
  const bar = '<div class="pf-tabs pp-bar"><div class="pp-selrow">' +
    '<button type="button" class="pp-sel" id="ppSel" aria-haspopup="dialog" aria-expanded="' + (ui.pick?'true':'false') + '"><span class="pp-name">' + esc(pf.title) + '</span><span class="pp-caret" aria-hidden="true">▾</span></button>' +
    '<span class="pp-count num">포트폴리오 ' + PF.pfs.length + '개</span>' +
    '<button type="button" class="txt pp-renamebtn" id="ppRename">제목 수정</button></div>' + title +
    '<div class="pp-sync" id="ppSync" aria-live="polite"></div></div>';
  return '<div class="h2row"><h2>내 포트폴리오</h2><button class="txt nw" id="pfAdd" data-gc="pf-add">＋ 새 포트폴리오</button></div>' + bar;
}
const delPfHTML = () => PF.pfs.length>1 ? '<div style="text-align:right;margin:2px 0 8px"><button class="txt sub" id="delPf" data-gc="pf-delete">이 포트폴리오 삭제</button></div>' : '';

function sorted(GL){
  let L = GL.map(info);
  {
    const q = ui.q.trim().toLowerCase();
    if (q) L = L.filter(x => names(x.g).some(n=>n.toLowerCase().includes(q)) || x.g.picks.some(p=>p.t.toLowerCase().includes(q)) || kDate(x.g.date).includes(q));
    if (ui.filter==='up') L = L.filter(x=>x.r>0);
    if (ui.filter==='down') L = L.filter(x=>x.r<0);
    if (ui.filter==='hold') L = L.filter(x=>!x.c.closed);
    if (ui.filter==='closed') L = L.filter(x=>x.c.closed);
    const S = { new:(a,b)=>b.g.date.localeCompare(a.g.date), old:(a,b)=>a.g.date.localeCompare(b.g.date),
      ret:(a,b)=>b.r-a.r, retAsc:(a,b)=>a.r-b.r, val:(a,b)=>b.c.nowDisp-a.c.nowDisp };
    L.sort(S[ui.sort] || S.new);
  }
  return L;
}

function view(){
  const GL = games(), pf = curPf();
  const head = headHTML(pf);
  if (!GL.length) return head + '<div class="card empty">이 포트폴리오엔 아직 투자한 기록이 없어요.<br><button class="txt big" data-go="tm">타임머신 투자하러 가기</button></div>' + delPfHTML();
  const s = summary(GL);
  const top = '<div class="card pm-sum"><div class="pm-sumgrid">' +
      '<div><span class="label">투자 원금</span><b class="num">' + money(s.cost) + '</b></div>' +
      '<div><span class="label">평가금액</span><b class="num">' + money(s.now) + '</b></div>' +
      '<div><span class="label">총 수익</span><b class="num ' + cls(s.pnl) + '">' + signMoney(s.pnl) + '</b></div>' +
      '<div><span class="label">수익률</span><b class="num ' + cls(s.r) + '">' + pct(s.r) + '</b></div></div>' +
      '<div class="label small">투자 기록 ' + GL.length + '건 · 보유 중 ' + s.hold + '건 · 매도 ' + s.closed + '건</div></div>';
  const so = [['new','최신순'],['old','오래된순'],['ret','수익률 높은순'],['retAsc','수익률 낮은순'],['val','평가금액순']];
    const fi = [['all','전체'],['up','수익'],['down','손실'],['hold','보유 중'],['closed','매도']];
  const tools = '<div class="pm-tools"><input class="search pm-search" id="pmSearch" type="search" placeholder="종목 이름이나 날짜로 찾기" value="' + esc(ui.q) + '" aria-label="기록 찾기">' +
      '<div class="pm-chips" role="group" aria-label="정렬">' + so.map(([k,t])=>'<button type="button" class="chip ' + (ui.sort===k?'on':'') + '" data-pm-sort="' + k + '">' + t + '</button>').join('') + '</div>' +
      '<div class="pm-chips" role="group" aria-label="필터">' + fi.map(([k,t])=>'<button type="button" class="chip pm-f ' + (ui.filter===k?'on':'') + '" data-pm-filter="' + k + '">' + t + '</button>').join('') + '</div></div>';
  const L = sorted(GL);
  let list = '';
  if (!L.length) list = '<div class="card empty">조건에 맞는 기록이 없어요.</div>';
  else {
    list = '<div class="pm-count label">' + (L.length!==GL.length ? L.length + '건 표시 · 전체 ' + GL.length + '건' : '투자 기록 ' + GL.length + '건') + ' · 줄을 누르면 자세히 볼 수 있어요</div>' +
      '<div class="card pm-list">' + L.map(x=>rowHTML(x)).join('') + '</div>';
  }
  return head + top + tools + list + delPfHTML() + overlayHTML();
}

/* ---------- 포트폴리오 선택 시트 ---------- */
function pfStats(p){
  const G = p.games || [];
  let cost=0, now=0; G.forEach(g=>{ const c=calc(g); cost+=c.costDisp; now+=c.nowDisp; });
  return { n:G.length, now, r: cost ? (now/cost-1)*100 : null, used: Math.max(p.u||0, USED[p.id]||0) };
}
function pickerHTML(){
  const cur = curPf();
  let L = PF.pfs.map((p,i)=>({ p, i, s: pfStats(p) }));
  const q = ui.pq.trim().toLowerCase();
  if (q) L = L.filter(x => String(x.p.title||'').toLowerCase().includes(q));
  const S = { recent:(a,b)=>b.s.used-a.s.used || a.i-b.i, name:(a,b)=>String(a.p.title).localeCompare(String(b.p.title),'ko',{numeric:true}),
    ret:(a,b)=>(b.s.r==null?-Infinity:b.s.r)-(a.s.r==null?-Infinity:a.s.r), val:(a,b)=>b.s.now-a.s.now };
  L.sort(S[ui.psort] || S.recent);
  const so = [['recent','최근 사용순'],['name','이름순'],['ret','수익률순'],['val','평가금액순']];
  return '<div class="pm-bg" data-pp-close></div><div class="pm-sheet pp-sheet" role="dialog" aria-modal="true" aria-label="포트폴리오 선택"><div class="pm-grip"></div>' +
    '<div class="pm-shead"><h3>포트폴리오 선택 <span class="label num">' + PF.pfs.length + '개</span></h3><button type="button" class="txt sub" data-pp-close>닫기</button></div>' +
    '<input class="search pm-search" id="ppSearch" type="search" placeholder="포트폴리오 이름으로 찾기" value="' + esc(ui.pq) + '" aria-label="포트폴리오 찾기">' +
    '<div class="pm-chips" role="group" aria-label="정렬">' + so.map(([k,t])=>'<button type="button" class="chip ' + (ui.psort===k?'on':'') + '" data-pp-sort="' + k + '">' + t + '</button>').join('') + '</div>' +
    '<div class="pm-sbody pp-list">' + (L.length ? L.map(x=>'<button type="button" class="pp-row' + (x.p.id===cur.id?' on':'') + '" data-pp-id="' + x.p.id + '">' +
      '<span class="pp-check" aria-hidden="true">' + (x.p.id===cur.id?'✓':'') + '</span>' +
      '<span class="pm-main"><b>' + esc(x.p.title) + '</b><small class="num">투자 기록 ' + x.s.n + '건</small></span>' +
      '<span class="pm-rt num ' + (x.s.r==null?'flat':cls(x.s.r)) + '">' + (x.s.r==null?'–':pct(x.s.r)) + '<small class="num">' + (x.s.n?money(x.s.now):'–') + '</small></span>' +
      '</button>').join('') : '<div class="empty">이름에 맞는 포트폴리오가 없어요.</div>') + '</div>' +
    '<div class="pp-foot"><button type="button" class="txt" id="ppAdd" data-gc="pf-add">＋ 새 포트폴리오</button></div></div>';
}

/* ---------- 바텀시트 ---------- */
function overlayHTML(){
  if (ui.pick) return pickerHTML();
  const find = id => games().find(g=>g.id===id);
  if (ui.del){ const g = find(ui.del); if (!g) { ui.del=null; } else { const x = info(g);
    return '<div class="pm-bg" data-pm-close></div><div class="pm-sheet pm-confirm" role="dialog" aria-modal="true" aria-label="기록 삭제 확인"><div class="pm-grip"></div>' +
      '<h3>이 투자 기록을 지울까요?</h3><div class="pm-delcard"><b class="num">' + kDate(g.date) + ' 투자</b><small>' + esc(names(g).join(', ')) + '</small>' +
      '<div class="num ' + cls(x.r) + '">' + money(x.c.nowDisp) + ' · ' + pct(x.r) + '</div></div>' +
      '<p class="label">지우면 되돌릴 수 없어요.</p>' +
      '<div class="pm-btns"><button type="button" class="txt pm-big" data-pm-close>취소</button><button type="button" class="txt pm-big danger" id="pmDelOk">삭제</button></div></div>'; } }
  if (ui.edit){ const g = find(ui.edit.id); if (!g) ui.edit=null; else return editHTML(g); }
  if (ui.sheet){ const g = find(ui.sheet); if (!g) ui.sheet=null; else { const x = info(g);
    return '<div class="pm-bg" data-pm-close></div><div class="pm-sheet" role="dialog" aria-modal="true" aria-label="투자 기록 상세"><div class="pm-grip"></div>' +
      '<div class="pm-shead"><h3 class="num">' + kDate(g.date) + ' 투자</h3><button type="button" class="txt sub" data-pm-close>닫기</button></div>' +
      '<div class="pm-sbody">' + detailBody(x, true) + '</div>' + actionsHTML(g.id) + '</div>'; } }
  return '';
}
function editHTML(g){
  const e = ui.edit, L = last();
  const picks = e.picks;
  const tot = picks.reduce((a,p)=>a+(+p.w||0),0);
  return '<div class="pm-bg" data-pm-close></div><div class="pm-sheet pm-edit" role="dialog" aria-modal="true" aria-label="투자 기록 수정"><div class="pm-grip"></div>' +
    '<div class="pm-shead"><h3>투자 기록 수정</h3><button type="button" class="txt sub" data-pm-close>취소</button></div>' +
    '<div class="pm-sbody">' +
    '<label class="pm-lab" for="pmDate">매수일</label><input type="date" class="datein pm-in" id="pmDate" min="' + D[0] + '" max="' + D[L-1] + '" value="' + e.date + '">' +
    '<label class="pm-lab" for="pmBudget">투자 금액 (' + (e.cur==='KRW'?'원':'달러') + ')</label><div class="money-in pm-money"><input id="pmBudget" inputmode="decimal" value="' + Number(e.budget).toLocaleString('en-US') + '"><span>' + (e.cur==='KRW'?'원':'$') + '</span></div>' +
    '<div class="label small">매수일 기준 금액이에요. 원화로 저장한 기록은 그날 환율로 계산돼요.</div>' +
    '<span class="pm-lab">매도일</span><div class="pm-sell"><button type="button" class="chip ' + (!e.sell?'on':'') + '" id="pmHold">계속 보유</button>' +
      '<input type="date" class="datein pm-in" id="pmSell" min="' + e.date + '" max="' + D[L] + '" value="' + (e.sell||'') + '" aria-label="매도 날짜"></div>' +
    '<span class="pm-lab">종목과 비중</span><div class="pm-picks">' + picks.map((p,i)=>'<div class="pm-pick"><span>' + esc(BY[p.t]?BY[p.t].ko:p.t) + '</span>' +
      '<span class="pm-w"><input class="w-in pm-win" inputmode="decimal" data-pm-w="' + i + '" value="' + p.w + '" aria-label="비중"><small class="num">' + (tot? Math.round((+p.w||0)/tot*100) : 0) + '%</small></span>' +
      (picks.length>1 ? '<button type="button" class="txt sub pm-rm" data-pm-rm="' + i + '">빼기</button>' : '') + '</div>').join('') + '</div>' +
    (e.err ? '<p class="pm-err" role="alert">' + esc(e.err) + '</p>' : '') +
    '</div><div class="pm-btns"><button type="button" class="txt pm-big" data-pm-close>취소</button><button type="button" class="txt pm-big" id="pmSave">저장</button></div></div>';
}

function lockScroll(on){ document.body.classList.toggle('pm-locked', !!on); }
function rerender(keepScroll){
  const y = scrollY; render(); if (keepScroll) scrollTo(0, y);
  lockScroll(!!(ui.sheet || ui.edit || ui.del || ui.pick));
}

function bind(){
  if (!active()) return;
  bindPfBar();
  bindPicker();
  placeSync();
  document.querySelectorAll('[data-pm-row]').forEach(b=>b.onclick=()=>{ const id=b.dataset.pmRow;
    ui.sheet = id; st.cg = id; rerender(true); });
  document.querySelectorAll('[data-pm-sort]').forEach(b=>b.onclick=()=>{ ui.sort=b.dataset.pmSort; rerender(true); });
  document.querySelectorAll('[data-pm-filter]').forEach(b=>b.onclick=()=>{ ui.filter=b.dataset.pmFilter; rerender(true); });
  const s = $('#pmSearch'); if (s) s.oninput = ()=>{ ui.q = s.value; const pos = s.selectionStart; rerender(true); const n=$('#pmSearch'); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos);}catch(e){} } };
  document.querySelectorAll('[data-pm-edit]').forEach(b=>b.onclick=()=>{ const g = games().find(x=>x.id===b.dataset.pmEdit); if(!g) return;
    ui.edit = { id:g.id, date:g.date, budget:g.budget, cur:g.cur||'KRW', sell:g.sell||null, picks:g.picks.map(p=>({t:p.t,w:p.w})), err:'' }; rerender(true); });
  document.querySelectorAll('[data-pm-del]').forEach(b=>b.onclick=()=>{ ui.del = b.dataset.pmDel; rerender(true); });
  document.querySelectorAll('[data-pm-close]').forEach(b=>b.onclick=()=>{ if (ui.del) ui.del=null; else if (ui.edit) ui.edit=null; else ui.sheet=null; rerender(true); });
  const dok = $('#pmDelOk'); if (dok) dok.onclick=()=>{ const p=curPf(); const id=ui.del; p.games=p.games.filter(x=>x.id!==id); p.u=Date.now(); PF.dels.push(id);
    if (ui.sheet===id) ui.sheet=null; ui.del=null; if (st.cg===id) st.cg=null; save(); rerender(true); toast('투자 기록을 지웠어요'); };
  if (ui.edit) bindEdit();
  bindChart();
}
function bindPicker(){
  const sel=$('#ppSel'); if (sel) sel.onclick=()=>{ ui.pick=true; ui.pq=''; rerender(true); };
  const rn=$('#ppRename'); if (rn) rn.onclick=()=>{ ui.rename=true; rerender(true); const t=$('#pfTitle'); if(t){ t.focus(); t.select(); } };
  const t=$('#pfTitle'); if (t && ui.rename){ const done=t.onchange; t.onchange=()=>{ ui.rename=false; done && done(); }; t.onblur=()=>{ if (ui.rename){ ui.rename=false; setTimeout(()=>rerender(true),0); } }; }
  document.querySelectorAll('[data-pp-close]').forEach(b=>b.onclick=()=>{ ui.pick=false; rerender(true); });
  document.querySelectorAll('[data-pp-sort]').forEach(b=>b.onclick=()=>{ ui.psort=b.dataset.ppSort; rerender(true); });
  document.querySelectorAll('[data-pp-id]').forEach(b=>b.onclick=()=>{ const id=b.dataset.ppId; ui.pick=false;
    if (id!==PF.cp){ PF.cp=id; st.cg=null; sellEdit=null; ui.sheet=null; USED[id]=Date.now(); save(); }
    rerender(true); });
  const had=$('#pfAdd'); if (had){ const prev=had.onclick; had.onclick=e=>{ ui.rename=true; prev && prev(e); const t=$('#pfTitle'); if(t){ t.focus(); t.select(); } }; }
  const ad=$('#ppAdd'); if (ad) ad.onclick=()=>{ ui.pick=false; const a=$('#pfAdd'); if (a) a.click(); ui.rename=true; rerender(true); const t=$('#pfTitle'); if(t){ t.focus(); t.select(); } };
  const ps=$('#ppSearch'); if (ps) ps.oninput=()=>{ ui.pq=ps.value; const pos=ps.selectionStart; rerender(true); const n=$('#ppSearch'); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos);}catch(e){} } };
}

/* ---------- 동기화 상태 줄: 떠 있는 줄이 내용을 가리지 않게, 모바일에서는 선택 줄 아래에 넣어요 ---------- */
let syncObs = null;
function syncText(){ const ln=document.getElementById('csLine'); return ln && !ln.hidden ? { t:ln.textContent, c:ln.className } : null; }
function placeSync(){
  const mobile = mq.matches;
  document.body.classList.toggle('pp-sync-inline', mobile);
  let slot = $('#ppSync');
  if (!mobile){ if (slot && !slot.closest('.pp-bar')) slot.remove(); document.body.classList.remove('pp-sync-inline'); return; }
  if (!slot && mobile){ const f=document.querySelector('footer.note'); if (f){ slot=document.createElement('div'); slot.id='ppSync'; f.parentNode.insertBefore(slot, f); } }
  if (!slot) return;
  const st_ = syncText();
  slot.textContent = st_ ? st_.t : '';
  slot.className = 'pp-sync' + (st_ && /\bwait\b/.test(st_.c) ? ' wait' : '') + (st_ && /\bwarn\b/.test(st_.c) ? ' warn' : '');
  slot.hidden = !st_;
  const ln = document.getElementById('csLine');
  if (ln && !syncObs){ syncObs = new MutationObserver(()=>{ const s=$('#ppSync'); if (!s) return; const x=syncText();
      s.textContent = x ? x.t : ''; s.hidden = !x;
      s.className = 'pp-sync' + (x && /\bwait\b/.test(x.c) ? ' wait' : '') + (x && /\bwarn\b/.test(x.c) ? ' warn' : ''); });
    syncObs.observe(ln, { childList:true, characterData:true, subtree:true, attributes:true }); }
}
function syncEdit(){
  const e = ui.edit; if (!e) return;
  const d=$('#pmDate'); if (d && d.value) e.date = d.value;
  const b=$('#pmBudget'); if (b){ const v=+b.value.replace(/[^\d.]/g,''); if (v>0) e.budget=v; }
  const sl=$('#pmSell'); if (sl) e.sell = sl.value || null;
  document.querySelectorAll('[data-pm-w]').forEach(i=>{ e.picks[+i.dataset.pmW].w = +i.value || 0; });
}
function bindEdit(){
  const e = ui.edit;
  ['#pmDate','#pmBudget','#pmSell'].forEach(q=>{ const el=$(q); if(el) el.onchange=()=>{ syncEdit(); }; });
  const h=$('#pmHold'); if (h) h.onclick=()=>{ syncEdit(); e.sell=null; rerender(true); };
  document.querySelectorAll('[data-pm-rm]').forEach(b=>b.onclick=()=>{ syncEdit(); e.picks.splice(+b.dataset.pmRm,1); rerender(true); });
  document.querySelectorAll('[data-pm-w]').forEach(i=>i.onchange=()=>{ syncEdit(); rerender(true); });
  const sv=$('#pmSave'); if (sv) sv.onclick=()=>{ syncEdit();
    if (!e.picks.length || e.picks.every(p=>!(+p.w>0))){ e.err='비중을 하나 이상 넣어 주세요.'; return rerender(true); }
    const bi = idxOn(e.date);
    if (e.picks.some(p=>!BY[p.t] || px(BY[p.t], bi)==null)){ e.err='고른 매수일에 아직 상장 전인 종목이 있어요.'; return rerender(true); }
    const g = games().find(x=>x.id===e.id); if (!g) { ui.edit=null; return rerender(true); }
    g.date = D[bi]; g.budget = e.budget;
    let sell = null; if (e.sell){ const si = idxOn(e.sell); if (si>bi && si<last()) sell = D[si]; }
    g.sell = sell; g.picks = e.picks.filter(p=>+p.w>0).map(p=>({t:p.t,w:+p.w}));
    g.u = Date.now(); curPf().u = g.u; ui.edit=null; save(); rerender(true); toast('투자 기록을 수정했어요'); };
}

/* render 가로채기: 모바일 + 포트폴리오 탭에서만 */
const _render = render;
render = function(){
  if (!active() || !D){ document.body.classList.remove('pm-locked'); ui.pick=false; _render(); placeSync(); return; }
  document.documentElement.dataset.theme=st.theme;
  $('#themeBtn').textContent = st.theme==='dark' ? '화이트' : '다크';
  document.querySelectorAll('#curSeg button').forEach(b=>b.classList.toggle('on', b.dataset.cur===st.cur));
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on', b.dataset.tab===st.tab));
  const AV=$('#acctView'); if(AV)AV.hidden=true; $('#view').hidden=false;
  $('#view').innerHTML = view(); bind();
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{st.tab=b.dataset.go; save(); render();});
};
let wasM = mq.matches;
addEventListener('resize', ()=>{ if (mq.matches!==wasM){ wasM = mq.matches; ui.sheet=ui.edit=ui.del=null; ui.pick=false; if (D) render(); } });
document.addEventListener('keydown', e=>{ if (e.key==='Escape' && ui.pick){ ui.pick=false; rerender(true); return; } if (e.key==='Escape' && (ui.sheet||ui.edit||ui.del)){ if (ui.del) ui.del=null; else if (ui.edit) ui.edit=null; else ui.sheet=null; rerender(true); } });
if (D) render();
})();
