/* 주식 타임머신 v5-c 시안 — 기록은 로그인한 Google 계정의 클라우드에만 저장
   - 로그인 전: 둘러보기와 「예시 데이터 보기」만. 예시는 메모리에만 있고, 로그인하는 순간 버려요.
   - 투자 저장, 포트폴리오 추가·수정·삭제, 기록 삭제·매도일 바꾸기, 전체 삭제는 로그인 안내 창으로 막아요.
   - 로그인 후: 그 계정의 클라우드 기록(users/{uid}/apps/stockTimeMachine/items)을 먼저 서버에서 받아 메모리에 올린 뒤에만 편집·저장할 수 있어요.
     받기 전에는 아무것도 올리지 않아서, 빈 상태가 클라우드를 덮어쓰지 않아요.
   - 기록은 기기(localStorage·sessionStorage·IndexedDB)에 사본을 남기지 않아요. 화면 설정(통화·테마 등)만 기기에 남아요.
   - 예전에 기기에 저장된 기록(stocktm.v1 의 games, stocktm.portfolios.v1)은 읽지도, 계정에 올리지도, 지우지도 않아요.
   - 로그아웃·계정 전환: 메모리 기록을 비워서 다른 계정과 섞이지 않게 해요. */
(function(){'use strict';
var KEY='stocktm.v1', PKEY='stocktm.portfolios.v1', P='stockTimeMachine.';
var $=function(s){return document.querySelector(s)};
var esc=function(x){return String(x==null?'':x).replace(/[<>&"]/g,function(c){return {'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]})};
function CS(){return window.CloudSync}
function auth(){var c=CS();return c&&c.authState?c.authState():{known:false,user:false,uid:''}}
function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}

var mode='boot', sample=false, t0=Date.now(), loadedUid='', loadingUid='', loadErr='', loadSeq=0;

/* ---------- 기기 저장소 보호: 기록은 절대 기기에 쓰지 않고, 예전 기기 기록은 지우지 않아요 ---------- */
(function(){
 var S=Storage.prototype.setItem, R=Storage.prototype.removeItem, C=Storage.prototype.clear;
 Storage.prototype.setItem=function(k,v){
  if(this===window.localStorage){
   if(k===PKEY)return;
   if(k===KEY){var prev=null;try{prev=JSON.parse(S===null?null:this.getItem(k)||'null')}catch(e){}
    try{var n=JSON.parse(v);if(prev&&'games' in prev)n.games=prev.games;else delete n.games;v=JSON.stringify(n)}catch(e){return}}
  }
  return S.call(this,k,v)};
 Storage.prototype.removeItem=function(k){if(this===window.localStorage&&(k===PKEY||k===KEY))return;return R.call(this,k)};
})();
function holdWrites(){return false}   // app.js 는 이제 기록을 기기에 쓰지 않아요 (설정만 저장)
window.STMGate={holdWrites:holdWrites,mode:function(){return mode},loadedUid:function(){return loadedUid}};

/* ---------- 포트폴리오 도우미 ---------- */
function curPF(){var s=window.STApp.get();return {v:1,cp:s.cp,pfs:s.pfs.map(function(p){return {id:p.id,title:p.title,u:p.u||0,games:p.games||[]}}),dels:s.dels||[]}}
function counts(j){var n=0;j.pfs.forEach(function(p){n+=(p.games||[]).length});
 var meaningful=j.pfs.filter(function(p){return (p.games||[]).length||p.id!=='p-main'||(p.title&&p.title!=='내 포트폴리오')}).length;
 return {games:n,pfs:n?Math.max(meaningful,1):meaningful}}
function blank(){sample=false;window.STApp.blank()}
function toast2(t){var e=document.createElement('div');e.className='toast';e.textContent=t;document.body.append(e);setTimeout(function(){e.remove()},2400)}

/* ---------- 예시 데이터 (가상, 게스트 둘러보기 전용, 메모리에만) ---------- */
function samplePF(){var now=Date.now();
 return {v:1,cp:'s-1',dels:[],pfs:[
  {id:'s-1',title:'예시 · 미국 기술주',u:now,games:[
   {id:'sg1',created:'2026-01-02T00:00:00.000Z',date:'2023-01-03',cur:'KRW',budget:10000000,picks:[{t:'NVDA',w:50},{t:'AAPL',w:30},{t:'MSFT',w:20}],sell:null},
   {id:'sg2',created:'2026-01-02T00:00:00.000Z',date:'2024-06-03',cur:'KRW',budget:5000000,picks:[{t:'AVGO',w:60},{t:'PLTR',w:40}],sell:'2025-12-01'}]},
  {id:'s-2',title:'예시 · 국내 반도체',u:now,games:[
   {id:'sg3',created:'2026-01-02T00:00:00.000Z',date:'2022-10-04',cur:'KRW',budget:3000000,picks:[{t:'005930.KS',w:50},{t:'000660.KS',w:50}],sell:null}]}]}}
function toggleSample(){if(mode!=='guest')return;
 if(sample){blank()}else{sample=true;window.STApp.set(samplePF())}
 banner()}

/* ---------- 안내 띠 ---------- */
function banner(){var b=$('#stmBar'),guest=mode==='guest',locked=mode==='locked';
 document.body.classList.toggle('stm-guest',guest);
 var warn=mode==='user'&&(loadErr||navigator.onLine===false);
 if(!guest&&!locked&&!warn){if(b)b.remove();return}
 if(!b){b=document.createElement('div');b.id='stmBar';b.className='stm-bar';b.setAttribute('role','status');var h=$('header.top');h.parentNode.insertBefore(b,h.nextSibling)}
 b.classList.toggle('warn',!!warn);
 if(locked){
  if(loadErr){b.innerHTML='<span class="stm-bt"><b>계정 기록을 불러오지 못했어요</b><small>연결을 확인하면 자동으로 다시 불러와요 · 불러오기 전에는 저장되지 않아요</small></span><button type="button" class="txt" id="stmRetry">다시 시도</button>';
   b.classList.add('warn');$('#stmRetry').onclick=function(){loadErr='';var a=auth();if(a.user)loadAccount(a.uid,true)}}
  else b.innerHTML='<span class="stm-bt"><b>계정 기록을 불러오는 중이에요</b><small>불러온 뒤에 저장할 수 있어요</small></span>';
  return}
 if(warn){b.innerHTML='<span class="stm-bt"><b>'+(navigator.onLine===false?'오프라인이에요 · 계정에 저장되지 않고 있어요':'계정에 저장하지 못했어요')+'</b><small>지금 바꾼 내용은 이 화면을 닫거나 새로고침하면 사라져요 · 연결되면 다시 저장해요</small></span>';return}
 b.innerHTML='<span class="stm-bt"><b>'+(sample?'예시 데이터로 둘러보는 중':'로그인 없이 둘러보는 중')+'</b><small>기록은 저장되지 않아요</small></span>'
  +'<button type="button" class="txt" id="stmSampleBtn" data-gc="guest-sample">'+(sample?'예시 숨기기':'예시 데이터 보기')+'</button>'
  +'<button type="button" class="txt stm-login" id="stmLoginBtn" data-gc="guest-login">로그인</button>';
 $('#stmSampleBtn').onclick=toggleSample;
 $('#stmLoginBtn').onclick=function(){openDrawer()}}

/* ---------- 대화 창 ---------- */
var G='<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
function dlg(html){var bg=$('#stmDlg');if(!bg){bg=document.createElement('div');bg.id='stmDlg';document.body.appendChild(bg)}
 bg.className='stm-dlg-bg';bg.innerHTML=html;bg.hidden=false;return bg}
function closeDlg(){var bg=$('#stmDlg');if(bg)bg.hidden=true}
function askLogin(){var locked=mode==='locked';
 var bg=dlg('<div class="stm-dlg" role="dialog" aria-modal="true" aria-labelledby="stmDlgT"><div class="stm-dlg-ic" aria-hidden="true">'+(locked?'☁️':'🔒')+'</div>'
  +(locked?(loadErr?'<h2 id="stmDlgT">계정 기록을 불러오지 못해<br>아직 저장할 수 없어요</h2><p>연결되면 자동으로 다시 불러올게요.</p>':'<h2 id="stmDlgT">계정 기록을 불러온 뒤에<br>할 수 있어요</h2><p>잠시만 기다려 주세요.</p>')+'<div class="stm-dlg-btns"><button type="button" class="stm-pri" data-a="no">확인</button></div>'
  :'<h2 id="stmDlgT">기록을 저장하려면<br>Google로 로그인해 주세요</h2><p>기록은 로그인한 Google 계정에만 저장되고,<br>아이폰·아이패드·PC에서 같이 볼 수 있어요.</p><div class="stm-dlg-btns"><button type="button" class="stm-g" data-a="in">'+G+'<span>Google로 로그인</span></button><button type="button" class="stm-later" data-a="no">계속 둘러보기</button></div>')+'</div>');
 var i=bg.querySelector('[data-a=in]');if(i)i.onclick=function(){closeDlg();closeDrawer();var c=CS();if(c&&c.login)c.login()};
 bg.querySelector('[data-a=no]').onclick=closeDlg;bg.onclick=function(e){if(e.target===bg)closeDlg()}}

/* ---------- 클라우드 → 메모리 ---------- */
function cloudToPF(M){var pfs=[],dels=[];
 M.forEach(function(v,k){try{if(k==='dels'){dels=Array.isArray(v)?v:JSON.parse(v)}else if(k.indexOf('pf:')===0){var p=typeof v==='string'?JSON.parse(v):v;if(p&&p.id)pfs.push({id:p.id,title:p.title||'내 포트폴리오',u:p.u||0,games:p.games||[]})}}catch(e){}});
 var dead=new Set(dels);pfs=pfs.filter(function(p){return !dead.has(p.id)});pfs.forEach(function(p){p.games=p.games.filter(function(g){return !dead.has(g.id)})});
 if(!pfs.length)pfs=[{id:'p-main',title:'내 포트폴리오',u:0,games:[]}];
 return {v:1,cp:pfs[0].id,pfs:pfs,dels:Array.from(dead)}}

async function loadAccount(uid,force){ // 계정 기록을 서버에서 받아 메모리에 올림. 성공 전에는 아무것도 올리지 않음
 if(!uid)return; if(loadingUid===uid&&!force)return;
 var seq=++loadSeq; loadingUid=uid; loadErr='';
 loadedUid=''; mode='locked'; blank(); banner(); renderAcct();
 try{CS().clearBase()}catch(e){}   // 지난번 맞춤 기준(지문)은 쓰지 않아요: 빈 메모리가 '지움'으로 해석되지 않게
 try{
  var M=await CS().fetchCloud();
  if(seq!==loadSeq||auth().uid!==uid){if(seq===loadSeq)loadingUid='';return}
  window.STApp.set(cloudToPF(M));
  try{CS().setBase(M)}catch(e){}
  loadedUid=uid; mode='user'; loadErr='';
 }catch(e){ if(seq!==loadSeq)return; if(auth().uid!==uid){loadingUid='';return} loadErr=(e&&(e.code||e.message))||String(e); mode='locked'; }
 loadingUid=''; banner(); renderAcct(); renderSync();
}
async function beforeLogin(u){ // cloudsync 가 클라우드 구독을 시작하기 전에 불러요
 if(u&&u.uid)await loadAccount(u.uid,true)}
function onSignedOut(){loadSeq++;loadingUid='';loadedUid='';loadErr='';blank();mode='guest';banner();renderAcct();renderSync()}
function wipeLocal(){blank()}   // 로그아웃: 메모리 기록만 비움 (기기 기록은 건드리지 않음)

/* ---------- 상태 따라가기 ---------- */
var retryT=0;
function tick(){var a=auth();
 if(a.user){
  if(a.mock){ if(mode!=='user'){blank();loadedUid=a.uid;mode='user';banner();renderAcct();renderSync()} return }   // 가짜 로그인(localhost 캡처용): 예시는 여기서 버려요
  if(loadedUid===a.uid){ if(mode!=='user'){mode='user';banner()} }
  else if(loadingUid!==a.uid&&!loadErr){loadAccount(a.uid)}
  else if(loadErr&&loadingUid!==a.uid&&navigator.onLine!==false&&Date.now()-retryT>8000){retryT=Date.now();loadAccount(a.uid,true)}
 }else if(a.known||navigator.onLine===false){
  if(mode!=='guest'){loadSeq++;loadedUid='';loadingUid='';loadErr='';blank();mode='guest';banner();renderAcct();renderSync()}
 }else if(Date.now()-t0>8000&&mode==='boot'){mode='guest';blank();banner()}
 bannerIfWarn()}
var lastWarn='';
function bannerIfWarn(){var w=mode+'|'+(mode==='user'&&(loadErr||navigator.onLine===false))+'|'+(mode==='locked'&&!!loadErr);if(w!==lastWarn){lastWarn=w;banner()}}
setInterval(tick,400);
addEventListener('online',function(){setTimeout(tick,100)});addEventListener('offline',function(){banner()});

/* ---------- 로그인 전 · 불러오기 전 데이터 동작 막기 ---------- */
var WRITE_SEL='[data-pm-edit],[data-pm-del],#pmSave,#pmDelOk,#go,[data-savepf],#pfAdd,#pfTitle,#delPf,#delG,#sellBtn,[data-se],#seIn,#allDel';
function blocked(){return mode!=='user'}
document.addEventListener('click',function(e){if(!blocked()||!e.target.closest)return;var t=e.target.closest(WRITE_SEL);if(!t)return;
 e.preventDefault();e.stopImmediatePropagation();askLogin()},true);
document.addEventListener('change',function(e){if(!blocked()||!e.target||!e.target.closest)return;var t=e.target.closest(WRITE_SEL);if(!t)return;
 e.stopImmediatePropagation();askLogin()},true);
document.addEventListener('focusin',function(e){if(!blocked()||!e.target)return;if(e.target.id==='pfTitle'){e.target.blur();askLogin()}},true);

/* ---------- 저장 실패 알림 ---------- */
var saveErrShown=false, wasPending=false;
function syncState(){var c=CS();try{return c&&c.status?c.status():{}}catch(e){return {}}}
setInterval(function(){if(mode!=='user'){saveErrShown=false;return}
 var st=syncState().state, ln=$('#csLine'), pend=ln&&!ln.hidden&&/올릴 기록/.test(ln.textContent);
 if((st==='err'||navigator.onLine===false)&&pend){if(!saveErrShown){saveErrShown=true;toast2('계정에 저장하지 못했어요 · 연결되면 다시 저장해요')}}
 else if(st==='ok')saveErrShown=false;
 bannerIfWarn();renderSync();},1000);

/* ---------- ☰ 설정 서랍 ---------- */
var opened=false;
function openDrawer(){var d=$('#stmDrawer'),b=$('#dwBg');if(!d)return;opened=true;b.hidden=false;d.hidden=false;
 requestAnimationFrame(function(){d.classList.add('in');b.classList.add('in')});$('#menuBtn').setAttribute('aria-expanded','true');
 var cs=$('#cloudSync');if(cs)cs.open=true;renderAcct();renderSync();noteData()}
function closeDrawer(){var d=$('#stmDrawer'),b=$('#dwBg');if(!d||!opened)return;opened=false;d.classList.remove('in');b.classList.remove('in');$('#menuBtn').setAttribute('aria-expanded','false');
 setTimeout(function(){if(!opened){d.hidden=true;b.hidden=true}},220)}
function renderAcct(){var box=$('#dwAcct');if(!box)return;var a=auth(),p=(CS()&&CS().profile&&CS().profile())||{};
 var key=JSON.stringify([mode,a.user,p,!!loadErr]);if(box.getAttribute('data-k')===key)return;box.setAttribute('data-k',key);
 if(a.user){var nm=p.name||(p.email||'').split('@')[0]||'내 계정';
  box.innerHTML='<div class="dw-prof"><span class="dw-av">'+esc([...nm][0].toUpperCase())+'</span><div><b>'+esc(nm)+'</b><small>'+esc(p.email||'')+'</small></div></div>'
   +'<p class="label small">'+(mode==='locked'?(loadErr?'계정 기록을 불러오지 못했어요.':'계정 기록을 불러오는 중이에요.'):'포트폴리오는 이 Google 계정에만 저장돼요.')+'</p>'}
 else{box.innerHTML='<p class="label">로그인하지 않았어요 · 둘러보기 중</p><button type="button" class="stm-g dw-g" id="dwLogin" data-gc="drawer-login">'+G+'<span>Google로 로그인</span></button><p class="label small">로그인하면 투자 기록을 저장할 수 있어요. 기록은 Google 계정별로 저장돼요.</p>';
  $('#dwLogin').onclick=function(){closeDrawer();var c=CS();if(c&&c.login)c.login()}}}
function renderSync(){var box=$('#dwSync');if(!box)return;var a=auth();
 var txt='',cls='',when='';
 if(!a.user){txt='로그인하면 계정 기록이 여기에 맞춰져요'}
 else if(mode==='locked'){txt=loadErr?'불러오지 못함 · 다시 시도하는 중':'불러오는 중';cls='wait'}
 else{var ln=$('#csLine');var t=ln&&!ln.hidden?ln.textContent.trim():'';
  if(navigator.onLine===false){txt='오프라인 · 계정에 저장되지 않고 있어요';cls='warn'}
  else if(syncState().state==='err'){txt='계정에 저장하지 못했어요 · 다시 시도해 주세요';cls='warn'}
  else if(/올릴 기록/.test(t)){txt='계정에 저장하는 중';cls='wait'}
  else {var m=t.match(/(\d\d:\d\d)/);txt='계정에 저장됨';when=m?m[1]:''}}
 var key=txt+cls+when;if(box.getAttribute('data-k')===key)return;box.setAttribute('data-k',key);
 box.innerHTML='<div class="dw-row dw-syncrow"><span><b class="dw-st '+cls+'">'+esc(txt)+'</b>'+(when?'<small>'+esc(when)+'</small>':'')+'</span>'
  +(a.user?'<span class="dw-syncbtns"><button type="button" class="txt" id="dwSyncNow" data-gc="sync-now"'+(mode!=='user'||navigator.onLine===false?' disabled':'')+'>지금 동기화</button><button type="button" class="txt sub" id="dwLogout" data-gc="logout">로그아웃</button></span>':'')+'</div>'
  +'<p class="label small">기록은 로그인한 Google 계정에만 저장돼요. 화면 설정(통화·테마 등)만 이 기기에 남아요.</p>';
 var s=$('#dwSyncNow');if(s)s.onclick=function(){var c=CS();if(mode==='locked'){loadErr='';loadAccount(a.uid,true);return}if(c&&c.sync)c.sync()};
 var o=$('#dwLogout');if(o)o.onclick=function(){var c=CS();closeDrawer();if(c&&c.logout)c.logout()}}
function noteData(){var n=$('#dwDataNote');if(n)n.textContent=mode==='user'?'':'로그인하면 전체 삭제를 쓸 수 있어요.'}

/* ---------- 데이터 관리 ---------- */
function bindData(){
 var ad=$('#allDel');if(ad)ad.onclick=function(){if(blocked())return askLogin();var c=counts(curPF());
  if(!confirm('계정의 포트폴리오를 모두 지울까요?\n포트폴리오 '+c.pfs+'개 · 투자 기록 '+c.games+'개가 지워지고, 다른 기기에서도 사라져요.'))return;
  if(!confirm('정말 모두 지울까요?\n지운 기록은 되돌릴 수 없어요.'))return;
  var cur=curPF(),dels=new Set(cur.dels||[]);cur.pfs.forEach(function(p){dels.add(p.id);(p.games||[]).forEach(function(g){dels.add(g.id)})});
  window.STApp.set({v:1,cp:'p-main',pfs:[{id:'p-main',title:'내 포트폴리오',u:Date.now(),games:[]}],dels:Array.from(dels)});
  try{dispatchEvent(new Event('stm-saved'))}catch(e){}
  toast2(navigator.onLine===false?'모든 포트폴리오를 지웠어요 · 오프라인이라 연결되면 계정에 반영돼요':'모든 포트폴리오를 지웠어요')};
 var mb=$('#menuBtn');if(mb)mb.onclick=openDrawer;
 var cb=$('#dwClose');if(cb)cb.onclick=closeDrawer;
 var bg=$('#dwBg');if(bg)bg.onclick=closeDrawer;
 var back=$('#toLoginBtn');if(back)back.onclick=function(){closeDrawer();var c=CS();if(c&&c.showStart)c.showStart();scrollTo(0,0)};
 document.addEventListener('keydown',function(e){if(e.key!=='Escape')return;var d=$('#stmDlg');if(d&&!d.hidden){closeDlg();return}closeDrawer()});
}
function boot(){bindData();blank();
 mode=(lsGet(P+'cloud.on')==='1')?'boot':'guest';
 banner();renderAcct();renderSync()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
window.STMGate.refresh=tick;window.STMGate.openDrawer=openDrawer;
window.STMGate._beforeLogin=beforeLogin;window.STMGate._onSignedOut=onSignedOut;window.STMGate._wipeLocal=wipeLocal;
})();
