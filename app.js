/* 주식 타임머신 — 기기 안에만 저장 (localStorage 'stocktm.v1') */
const KEY = 'stocktm.v1';
const $ = s => document.querySelector(s);
let DATA, D, S, BY = {};
let st = load();
let draft = { yearsAgo: 3, date: null, budget: null, sel: {}, q: '', sellMode:'hold', sellDate:null, sellCal:false };
let rankPeriod = '1Y';

function load(){
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.games) return v; } catch(e){}
  return { v:1, cur:'KRW', theme:'dark', budget:{KRW:10000000, USD:10000}, games:[], cg:null, tab:'tm' };
}
let hiddenGames = []; // 데이터에 없는 종목이 든 기록: 화면에서만 숨기고 저장은 그대로 유지
function save(){ localStorage.setItem(KEY, JSON.stringify({...st, games:[...st.games, ...hiddenGames]})); }

/* ---------- 데이터 도우미 ---------- */
const last = () => D.length - 1;
function idxOn(date){ // 그 날짜 또는 그 이후 첫 거래일
  let lo=0, hi=D.length-1; if (date > D[hi]) return hi;
  while (lo<hi){ const m=(lo+hi)>>1; if (D[m] < date) lo=m+1; else hi=m; } return lo;
}
const px = (s,i) => i >= s.i0 ? s.p[i - s.i0] : null;
const fx = i => DATA.usdkrw[i];
const toCur = (usd,i) => st.cur === 'KRW' ? usd * fx(i) : usd;
function yearsAgoDate(y){ const d=new Date(D[last()]); d.setFullYear(d.getFullYear()-y); return d.toISOString().slice(0,10); }
function monthsAgoIdx(m){ const d=new Date(D[last()]); d.setMonth(d.getMonth()-m); return idxOn(d.toISOString().slice(0,10)); }

/* ---------- 표시 형식 ---------- */
function money(v, cur = st.cur){
  if (v == null || isNaN(v)) return '–';
  if (cur === 'KRW') return Math.round(v).toLocaleString('ko-KR') + '원';
  return '$' + v.toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
}
function signMoney(v){ return (v>0?'+':v<0?'−':'') + money(Math.abs(v)); }
const cls = v => v > 0.00001 ? 'up' : v < -0.00001 ? 'down' : 'flat';
function pct(v){ if (v == null || isNaN(v)) return '–'; const a = Math.abs(v).toFixed(2);
  return (v > 0.00001 ? '▲ ' : v < -0.00001 ? '▼ ' : '') + a + '%'; }
const kDate = s => { const [y,m,d] = s.split('-'); return `${y}.${m}.${d}`; };
function toast(t){ const e=document.createElement('div'); e.className='toast'; e.textContent=t; document.body.append(e); setTimeout(()=>e.remove(),1800); }

/* ---------- 게임 계산 ---------- */
function endIdx(g){ // 매도일이 있으면 그 날(또는 이후 첫 거래일), 없으면 최근 종가
  if (!g.sell) return last();
  const e = idxOn(g.sell); return Math.max(e, idxOn(g.date));
}
function calc(g){
  const b = idxOn(g.date), e = endIdx(g), closed = !!g.sell && e < last();
  const budUSD = g.cur === 'KRW' ? g.budget / fx(b) : g.budget;
  const tot = g.picks.reduce((a,p)=>a+p.w,0);
  const hold = g.picks.map(p => { const s = BY[p.t]; const amt = budUSD * p.w / tot;
    return { s, amt, sh: amt / px(s,b) }; });
  const val = i => hold.reduce((a,h)=>a + h.sh * px(h.s,i), 0);
  const costDisp = st.cur === 'KRW' ? budUSD * fx(b) : budUSD;
  const endUSD = val(e);
  const nowDisp = toCur(endUSD, e);
  // 원화 수익 분해: 주가로 번 돈 = 달러 수익 × 매수일 환율, 환율로 번 돈 = 나머지
  const stockPnl = (endUSD - budUSD) * fx(b);
  const fxPnl = endUSD * (fx(e) - fx(b));
  return { b, e, closed, budUSD, hold, val, costDisp, nowDisp, endUSD, stockPnl, fxPnl, ret:(nowDisp/costDisp-1)*100 };
}

/* ---------- 차트 (SVG, 외부 라이브러리 없음) ---------- */
let CHART = null;
function chart(series, base, idxs){
  const n = series.length, step = Math.max(1, Math.floor(n/220));
  const keep = series.map((_,i)=>i).filter(i=>i%step===0 || i===n-1);
  const pts = keep.map(i=>series[i]);
  const mn = Math.min(...pts, base), mx = Math.max(...pts, base), W=340, H=170, pad=6;
  const x = i => i/(pts.length-1||1)*W, y = v => H-pad-(v-mn)/(mx-mn||1)*(H-2*pad);
  CHART = { pts, xs: pts.map((_,i)=>x(i)), ys: pts.map(y), idxs: keep.map(i=>idxs[i]), base, W, H };
  const up = pts[pts.length-1] >= base, col = up ? 'var(--up)' : 'var(--down)';
  const d = pts.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)).join('');
  return `<div class="chart-wrap" id="chartWrap">
   <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <line x1="0" x2="${W}" y1="${y(base)}" y2="${y(base)}" stroke="var(--line)" stroke-dasharray="4 4"/>
    <path d="${d} L${W},${H} L0,${H}Z" fill="${col}" opacity=".08"/>
    <path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    <line id="tipLine" class="tip-line" y1="0" y2="${H}" visibility="hidden"/>
    <circle id="tipDot" r="4.5" class="tip-dot" visibility="hidden"/></svg>
   <div class="tip" id="tip" hidden></div>
  </div>`;
}
function bindChart(){
  const w = $('#chartWrap'); if (!w || !CHART) return;
  const svg = w.querySelector('svg');
  const show = ev => {
    const r = svg.getBoundingClientRect(), cx = (ev.touches ? ev.touches[0].clientX : ev.clientX);
    const vx = Math.max(0, Math.min(CHART.W, (cx - r.left) / r.width * CHART.W));
    let k = 0; for (let i=1;i<CHART.xs.length;i++) if (Math.abs(CHART.xs[i]-vx) < Math.abs(CHART.xs[k]-vx)) k = i;
    const di = CHART.idxs[k], v = CHART.pts[k], ret = (v / CHART.base - 1) * 100;
    const ln = $('#tipLine'), dot = $('#tipDot'), tip = $('#tip');
    ln.setAttribute('x1', CHART.xs[k]); ln.setAttribute('x2', CHART.xs[k]); ln.removeAttribute('visibility');
    dot.setAttribute('cx', CHART.xs[k]); dot.setAttribute('cy', CHART.ys[k]); dot.removeAttribute('visibility');
    tip.hidden = false;
    tip.innerHTML = `<b class="num">${kDate(D[di])}</b><span class="num">${money(v)}</span><span class="num ${cls(ret)}">${signMoney(v - CHART.base)} (${pct(ret)})</span>`;
    const left = CHART.xs[k] / CHART.W * r.width, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(r.width - tw, left - tw/2)) + 'px';
  };
  const hide = () => { $('#tip').hidden = true; $('#tipLine').setAttribute('visibility','hidden'); $('#tipDot').setAttribute('visibility','hidden'); };
  w.addEventListener('pointerdown', ev => { show(ev); try{ w.setPointerCapture(ev.pointerId); }catch(e){} });
  w.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse' || ev.buttons || w.hasPointerCapture?.(ev.pointerId)) show(ev); });
  w.addEventListener('pointerup', ev => { if (ev.pointerType !== 'mouse') {} });
  w.addEventListener('mouseleave', hide);
  w._showTip = show;
}
/* ---------- 화면 1: 타임머신 투자 ---------- */
function vTM(){
  const quick = [1,3,5,10];
  const date = draft.date || yearsAgoDate(draft.yearsAgo);
  const bi = idxOn(date);
  const sellI = draftSellIdx(bi);
  const bud = st.budget[st.cur];
  const selT = Object.keys(draft.sel);
  const q = draft.q.trim().toLowerCase();
  const list = S.filter(s => !q || s.ko.toLowerCase().includes(q) || s.n.toLowerCase().includes(q) || s.t.toLowerCase().includes(q));
  const totW = selT.reduce((a,t)=>a+(+draft.sel[t]||0),0);
  return `
  <h2>과거로 돌아가 투자해 볼까요?</h2>
  <p class="lead">시가총액 Top 50 중에서 골라, 그때 샀다면 지금 얼마일지 알려드려요.</p>
  <div class="card"><div class="step">1단계</div><h3>언제로 갈까요?</h3>
    <div class="chips">${quick.map(y=>`<button class="chip ${!draft.date&&draft.yearsAgo===y?'on':''}" data-y="${y}">${y}년 전</button>`).join('')}
      <button class="chip ${draft.date?'on':''}" id="pickCal">날짜 직접 고르기</button></div>
    ${draft.date!==null?`<input type="date" class="datein" id="dateIn" min="${D[0]}" max="${D[last()-1]}" value="${draft.date}">`:''}
    <div class="dategrid num"><span class="nw">매수일</span><span class="dv nw"><b class="num">${kDate(D[bi])}</b> · 그때 환율 <span class="num">${fx(bi).toFixed(0)}원/$</span></div>
  </div>
  <div class="card"><div class="step">2단계 · 선택</div><h3>언제 팔까요?</h3>
    <div class="chips"><button class="chip ${draft.sellMode==='hold'?'on':''}" data-sm="hold">계속 보유 (지금)</button>
      ${[['1m','1개월 뒤'],['3m','3개월 뒤'],['6m','6개월 뒤']].map(([k,l])=>{ const ok=addMonths(D[bi], +k[0]) <= D[last()];
        return `<button class="chip ${draft.sellMode===k?'on':''} ${ok?'':'dis'}" data-sm="${ok?k:''}">${l}</button>`; }).join('')}
      <button class="chip ${draft.sellMode==='cal'?'on':''}" data-sm="cal">날짜 직접 고르기</button></div>
    ${draft.sellMode==='cal'?`<input type="date" class="datein" id="sellIn" min="${D[Math.min(bi+1,last())]}" max="${D[last()]}" value="${draft.sellDate||''}">`:''}
    <div class="dategrid num">${sellI!=null?`<span class="nw">매도일</span><span class="dv nw"><b class="num">${kDate(D[sellI])}</b> · 그때 환율 <span class="num">${fx(sellI).toFixed(0)}원/$</span></span>`:'<span class="nw">비워 두면 <b>지금까지 보유</b>한 걸로 계산해요</span><span></span>'}</div>
  </div>
  <div class="card"><div class="step">3단계</div><h3>얼마를 넣을까요? <button class="txt sub" id="budReset">기본값</button></h3>
    <div class="money-in">${st.cur==='USD'?'<span>$</span>':''}<input id="budIn" class="num" inputmode="numeric" value="${bud.toLocaleString(st.cur==='KRW'?'ko-KR':'en-US')}">${st.cur==='KRW'?'<span>원</span>':''}</div>
    <div class="label" style="margin-top:8px">상단 ₩ / $ 로 예산 통화를 바꿀 수 있어요</div>
  </div>
  <div class="card"><div class="step">4단계</div><h3>어떤 종목을 살까요? <span class="label num">${selT.length}개 선택</span></h3>
    <input class="search" id="q" placeholder="종목 검색 (예: 삼성, 애플, NVDA)" value="${draft.q}">
    ${selT.length?`<div class="label" style="margin:4px 2px 6px">비중(%) 합계 <b class="num ${Math.abs(totW-100)<0.5?'':'down'}">${totW.toFixed(0)}%</b> · <button class="txt" id="eq">똑같이 나누기</button></div>`:''}
    ${list.map(s=>{ const p = px(s,bi), ok = p!=null, on = s.t in draft.sel;
      const r = ok ? (px(s,last())/p-1)*100 : null;
      const amt = on && totW ? bud*(+draft.sel[s.t]||0)/totW : null;
      return `<div class="row ${ok?'':'dis'} ${on?'sel':''}" data-t="${ok?s.t:''}">
        <div class="check"></div><div class="rk num">${s.rank}</div>
        <div class="nm"><b>${s.ko}</b><small>${ok ? (on ? money(amt)+' 매수' : s.t) : '이 날짜엔 상장 전이에요'}</small></div>
        ${on?`<input class="w-in num" data-w="${s.t}" inputmode="numeric" value="${draft.sel[s.t]}">`:
          `<div class="rt num ${cls(r)}">${ok?pct(r):''}<small>${ok?'그때부터 지금':''}</small></div>`}
      </div>`; }).join('')}
  </div>
  <button class="cta num" id="go" ${selT.length&&totW>0?'':'disabled'}>${selT.length?(sellI!=null?`<span class="nw">${kDate(D[bi])} 매수 → ${kDate(D[sellI])} 매도</span><span class="nw"> · ${selT.length}종목 투자하기</span>`:`${kDate(D[bi])}에 ${selT.length}종목 투자하기`):'종목을 골라 주세요'}</button>`;
}
function bindTM(){
  document.querySelectorAll('[data-y]').forEach(b=>b.onclick=()=>{draft.yearsAgo=+b.dataset.y; draft.date=null; render();});
  document.querySelectorAll('[data-sm]').forEach(b=>b.onclick=()=>{ if(!b.dataset.sm) return; draft.sellMode=b.dataset.sm;
    if (draft.sellMode==='cal' && !draft.sellDate) { const bi=idxOn(draft.date||yearsAgoDate(draft.yearsAgo)); draft.sellDate=D[Math.min(idxOn(addMonths(D[bi],1)),last())]; }
    render(); });
  const si=$('#sellIn'); if(si) si.onchange=()=>{ if(si.value){draft.sellDate=si.value; render();} };
  $('#pickCal').onclick=()=>{ draft.date = draft.date || yearsAgoDate(draft.yearsAgo); render(); };
  const di=$('#dateIn'); if(di) di.onchange=()=>{ if(di.value){draft.date=di.value; render();} };
  $('#budIn').onchange=e=>{ const v=+e.target.value.replace(/[^\d.]/g,''); if(v>0){ st.budget[st.cur]=v; save(); } render(); };
  $('#budReset').onclick=()=>{ st.budget={KRW:10000000,USD:10000}; save(); render(); };
  const q=$('#q'); q.oninput=()=>{ draft.q=q.value; const pos=q.selectionStart; render(); const n=$('#q'); n.focus(); n.setSelectionRange(pos,pos); };
  document.querySelectorAll('.row[data-t]').forEach(r=>r.onclick=e=>{
    if(e.target.matches('input')||!r.dataset.t) return; const t=r.dataset.t;
    if(t in draft.sel) delete draft.sel[t]; else draft.sel[t]=0; equalize(); render(); });
  document.querySelectorAll('[data-w]').forEach(i=>{ i.onclick=e=>e.stopPropagation();
    i.onchange=()=>{ draft.sel[i.dataset.w]=Math.max(0,+i.value||0); render(); }; });
  const eq=$('#eq'); if(eq) eq.onclick=()=>{equalize(); render();};
  const go=$('#go'); if(go) go.onclick=invest;
}
function addMonths(ds, m){ const d=new Date(ds); d.setMonth(d.getMonth()+m); return d.toISOString().slice(0,10); }
function draftSellIdx(bi){
  let ds = null;
  if (['1m','3m','6m'].includes(draft.sellMode)) ds = addMonths(D[bi], +draft.sellMode[0]);
  else if (draft.sellMode === 'cal' && draft.sellDate) ds = draft.sellDate;
  if (!ds || ds > D[last()]) return null;
  const i = idxOn(ds); return i > bi ? i : null;
}
function equalize(){ const k=Object.keys(draft.sel); k.forEach(t=>draft.sel[t]=+(100/k.length).toFixed(1)); }
function invest(){
  const bi = idxOn(draft.date || yearsAgoDate(draft.yearsAgo));
  const picks = Object.entries(draft.sel).filter(([,w])=>w>0).map(([t,w])=>({t,w:+w}));
  const sei = draftSellIdx(bi);
  const g = { id:'g'+Date.now(), created:new Date().toISOString(), date:D[bi], cur:st.cur, budget:st.budget[st.cur], picks, sell: sei!=null ? D[sei] : null };
  st.games.unshift(g); st.cg=g.id; st.tab='pf'; draft.sel={}; save(); render(); toast('타임머신 투자를 저장했어요');
}

/* ---------- 화면 2: 내 포트폴리오 ---------- */
let sellEdit = null; // 기록의 매도일 바꾸기 패널
function endWord(c){ return c.closed ? `${kDate(D[c.e])} 매도했다면` : '지금'; }
function vPF(){
  if(!st.games.length) return `<h2>내 포트폴리오</h2><div class="card empty">아직 투자한 기록이 없어요.<br><button class="txt big" data-go="tm">타임머신 투자하러 가기</button></div>`;
  const g = st.games.find(x=>x.id===st.cg) || st.games[0]; st.cg=g.id;
  const c = calc(g), L=last();
  const ser=[], idxs=[]; for(let i=c.b;i<=c.e;i++){ ser.push(toCur(c.val(i), i)); idxs.push(i); }
  const pnl = c.nowDisp - c.costDisp;
  const rows = c.hold.map(h=>{ const cost=st.cur==='KRW'?h.amt*fx(c.b):h.amt; const now=toCur(h.sh*px(h.s,c.e),c.e);
    return {h,cost,now,r:(now/cost-1)*100}; }).sort((a,b)=>b.r-a.r);
  const fxCard = st.cur==='KRW' ? `<div class="card"><h3>수익을 나눠 보면</h3>
    <div class="kv"><span>주가로 번 돈</span><span class="num ${cls(c.stockPnl)}"><b>${signMoney(c.stockPnl)}</b></span></div>
    <div class="kv"><span>환율로 번 돈</span><span class="num ${cls(c.fxPnl)}"><b>${signMoney(c.fxPnl)}</b></span></div>
    <div class="kv total"><span>합계</span><span class="num ${cls(pnl)}"><b>${signMoney(pnl)}</b></span></div>
    <div class="kv"><span>환율 (매수일 → ${c.closed?'매도일':'현재'})</span><span class="num">1달러 = ${fx(c.b).toFixed(0)}원 → ${fx(c.e).toFixed(0)}원</span></div>
    <div class="label small">주가로 번 돈 = 달러 수익 × 매수일 환율 · 환율로 번 돈 = 나머지</div>
  </div>` : '';
  const se = sellEdit===g.id ? `<div class="sell-edit">
      <div class="chips"><button class="chip ${!g.sell?'on':''}" data-se="hold">계속 보유 (지금)</button>
        <input type="date" class="datein" id="seIn" min="${D[Math.min(c.b+1,L)]}" max="${D[L]}" value="${g.sell||D[c.e]}"></div></div>` : '';
  return `<h2>내 포트폴리오</h2>
  <div class="games">${st.games.map((x,i)=>`<button class="chip ${x.id===g.id?'on':''}" data-g="${x.id}">${kDate(x.date).slice(2)}${x.sell?' → '+kDate(x.sell).slice(2):''} · ${x.picks.length}종목</button>`).join('')}</div>
  <div class="card">
    <div class="label">${kDate(g.date)}에 ${money(c.costDisp)} 투자${c.closed?`하고 <span class="nw">${kDate(D[c.e])}에 팔았다면</span>`:'<span class="nw">했다면 지금</span>'}</div>
    <div class="big-val num">${money(c.nowDisp)}</div>
    <div class="chg num ${cls(pnl)}">${signMoney(pnl)} (${pct(c.ret)})</div>
    ${chart(ser, c.costDisp, idxs)}
    <div class="chart-axis num"><span>${kDate(D[c.b])}</span><span>${kDate(D[c.e])}${c.closed?' 매도':''}</span></div>
    <div class="label small" style="text-align:center;margin-top:6px">차트를 누르거나 손가락으로 밀면 그날 값이 보여요</div>
  </div>
  ${fxCard}
  <div class="card"><h3>종목별 수익률 <span class="label">${c.closed?'매도일 기준':'현재 기준'}</span></h3>
    ${rows.map(x=>`<div class="row"><div class="nm"><b>${x.h.s.ko}</b><small class="num">${money(x.cost)} → ${money(x.now)}</small></div>
      <div class="rt num ${cls(x.r)}">${pct(x.r)}<small>${signMoney(x.now-x.cost)}</small></div></div>`).join('')}
  </div>
  <div class="card">
    <div class="kv"><span>매수일</span><span class="num">${kDate(D[c.b])}</span></div>
    <div class="kv"><span>매도일</span><span class="num">${c.closed?kDate(D[c.e]):'계속 보유 중'} <button class="txt" id="sellBtn">바꾸기</button></span></div>
    ${se}
    <div class="kv"><span>기준</span><span>배당 재투자·분할 반영 종가</span></div>
    <div style="text-align:right;margin-top:6px"><button class="txt sub" id="delG">이 기록 지우기</button></div>
  </div>`;
}
function bindPF(){
  bindChart();
  document.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{st.cg=b.dataset.g; sellEdit=null; save(); render();});
  const sb=$('#sellBtn'); if(sb) sb.onclick=()=>{ sellEdit = sellEdit ? null : st.cg; render(); };
  document.querySelectorAll('[data-se]').forEach(b=>b.onclick=()=>{ const g=st.games.find(x=>x.id===st.cg); g.sell=null; save(); render(); });
  const se=$('#seIn'); if(se) se.onchange=()=>{ const g=st.games.find(x=>x.id===st.cg); const c=calc(g);
    const i=idxOn(se.value); g.sell = (se.value && i>c.b && i<last()) ? D[i] : null; save(); render(); };
  const d=$('#delG'); if(d) d.onclick=()=>{ if(confirm('이 투자 기록을 지울까요?')){ st.games=st.games.filter(x=>x.id!==st.cg); st.cg=null; save(); render(); } };
}

/* ---------- 화면 3: 매일 업데이트 ---------- */
function vToday(){
  const L=last(), list=S.filter(s=>s.d1!=null).slice().sort((a,b)=>b.d1-a.d1);
  const upN=list.filter(s=>s.d1>0).length, dnN=list.filter(s=>s.d1<0).length;
  const avg=list.reduce((a,s)=>a+s.d1,0)/list.length;
  let mine='';
  if(st.games.length){ mine = st.games.slice(0,3).map(g=>{ const c=calc(g);
      if (c.closed) return `<div class="row"><div class="nm"><b>${kDate(g.date)} 투자</b><small>${g.picks.length}종목 · ${kDate(D[c.e])} 매도</small></div><div class="rt num ${cls(c.ret)}">${pct(c.ret)}<small>매도 시 수익률</small></div></div>`;
      const a=toCur(c.val(L-1),L-1), b=c.nowDisp, r=(b/a-1)*100;
      return `<div class="row"><div class="nm"><b>${kDate(g.date)} 투자</b><small>${g.picks.length}종목</small></div><div class="rt num ${cls(r)}">${pct(r)}<small>${signMoney(b-a)}</small></div></div>`;}).join('');
    mine = `<div class="card"><h3>내 포트폴리오 하루 변화</h3>${mine}</div>`; }
  return `<h2>오늘의 Top 50</h2>
  <p class="lead">가장 최근 종가 <b class="num">${kDate(D[L])}</b> 기준 · 매일 자동으로 갱신돼요</p>
  <div class="card"><div class="kv"><span>오른 종목 / 내린 종목</span><span class="num"><b class="up">${upN}</b> / <b class="down">${dnN}</b></span></div>
    <div class="kv"><span>Top 50 평균 등락</span><span class="num ${cls(avg)}"><b>${pct(avg)}</b></span></div>
    <div class="kv"><span>원/달러 환율</span><span class="num">${fx(L).toFixed(2)}원</span></div></div>
  ${mine}
  <div class="card"><h3>하루 등락률 <span class="label">현지 통화 기준</span></h3>
  ${list.map(s=>`<div class="row"><div class="rk num">${s.rank}</div><div class="nm"><b>${s.ko}</b><small class="num">${money(toCur(s.p[s.p.length-1],L))}</small></div>
    <div class="rt num ${cls(s.d1)}">${pct(s.d1)}<small>${kDate(s.ld).slice(5)}</small></div></div>`).join('')}</div>`;
}

/* ---------- 화면 4: 랭킹·비교 ---------- */
function vRank(){
  const P={ '1M':['1개월',1], '3M':['3개월',3], '1Y':['1년',12], '3Y':['3년',36], '5Y':['5년',60] };
  const L=last(), b=monthsAgoIdx(P[rankPeriod][1]);
  const rows=S.map(s=>{ const p0=px(s,b); if(p0==null) return {s,r:null};
      return {s, r:(toCur(px(s,L),L)/toCur(p0,b)-1)*100}; });
  const ok=rows.filter(x=>x.r!=null).sort((a,b)=>b.r-a.r), na=rows.filter(x=>x.r==null);
  const mx=Math.max(...ok.map(x=>Math.abs(x.r)),1);
  let games='';
  if(st.games.length){ games=`<div class="card"><h3>내 게임 순위</h3>${st.games.map(g=>({g,c:calc(g)})).sort((a,b)=>b.c.ret-a.c.ret).map((x,i)=>
    `<div class="row"><div class="rk num">${i+1}</div><div class="nm"><b>${kDate(x.g.date)} 투자</b><small>${x.g.picks.map(p=>BY[p.t].ko).slice(0,3).join(', ')}${x.g.picks.length>3?' 외':''}</small></div><div class="rt num ${cls(x.c.ret)}">${pct(x.c.ret)}</div></div>`).join('')}</div>`; }
  return `<h2>랭킹·비교</h2>
  <p class="lead">${P[rankPeriod][0]} 전(${kDate(D[b])})에 샀다면 · ${st.cur==='KRW'?'원화 기준(환율 포함)':'달러 기준'}</p>
  <div class="chips" style="margin:0 0 10px">${Object.entries(P).map(([k,v])=>`<button class="chip ${k===rankPeriod?'on':''}" data-p="${k}">${v[0]}</button>`).join('')}</div>
  ${games}
  <div class="card"><h3>종목 수익률 순위</h3>
  ${ok.map((x,i)=>`<div class="row"><div class="rk num">${i+1}</div><div class="nm"><b>${x.s.ko}</b>
     <div class="bar" style="width:${Math.abs(x.r)/mx*100}%;background:var(--${x.r>=0?'up':'down'});opacity:.55"></div></div>
     <div class="rt num ${cls(x.r)}">${pct(x.r)}</div></div>`).join('')}
  ${na.length?`<div class="label" style="margin-top:10px">데이터 부족(상장 전): ${na.map(x=>x.s.ko).join(', ')}</div>`:''}</div>`;
}

/* ---------- 공통 ---------- */
function render(){
  document.documentElement.dataset.theme=st.theme;
  $('#themeBtn').textContent = st.theme==='dark' ? '화이트' : '다크';
  document.querySelectorAll('#curSeg button').forEach(b=>b.classList.toggle('on', b.dataset.cur===st.cur));
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on', b.dataset.tab===st.tab));
  const V={tm:[vTM,bindTM], pf:[vPF,bindPF], today:[vToday,()=>{}], rank:[vRank,()=>document.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{rankPeriod=b.dataset.p; render();})]}[st.tab];
  $('#view').innerHTML=V[0](); V[1]();
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{st.tab=b.dataset.go; save(); render();});
}
document.querySelectorAll('#curSeg button').forEach(b=>b.onclick=()=>{st.cur=b.dataset.cur; save(); render();});
$('#themeBtn').onclick=()=>{ st.theme = st.theme==='dark'?'light':'dark'; save(); render(); };
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{ st.tab=b.dataset.tab; save(); scrollTo(0,0); render(); });

fetch('data/top50.json',{cache:'no-cache'}).then(r=>r.json()).then(j=>{
  DATA=j; D=j.d; j.s.forEach(s=>BY[s.t]=s); S=j.s.filter(s=>s.rank!=null);
  hiddenGames = st.games.filter(g=>!g.picks.every(p=>BY[p.t]));
  st.games = st.games.filter(g=>g.picks.every(p=>BY[p.t]));
  $('#asof').textContent = '최근 종가 '+kDate(D[last()]);
  render();
}).catch(()=>{ $('#view').innerHTML='<div class="card empty">데이터를 불러오지 못했어요.<br>잠시 뒤 다시 열어 주세요.</div>'; });
