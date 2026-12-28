/* 클라우드 백업·동기화 (선택 기능) — v1
   - 로그인하지 않으면 지금처럼 이 기기에만 저장돼요. 이 파일이 안 불러와져도 앱은 그대로 작동해요.
   - Google로 로그인하면 내 계정 칸(Firestore users/{내 uid}/apps/{앱}/items/{문서})에만 백업돼요.
     규칙상 본인만 읽고 쓸 수 있어요. 문서 = {k: 항목 이름, d: 항목 내용(JSON 글자), u: 서버 시각}
   - 합치기: 마지막으로 맞춘 상태(지문만 기기에 저장)와 비교하는 3방향 합치기.
     한쪽만 바뀐 것은 그쪽을 따르고, 양쪽이 다 바뀌면 이 기기 쪽을 따라요. 지운 것도 따라가요.
     한 번에 클라우드 항목을 절반 넘게(5개 이상) 지우게 되면 먼저 물어봐요.
   - Google Analytics로는 아무 내용도 보내지 않아요 (이 파일은 gtag를 부르지 않아요).
   사용: CloudSync.init({app, title, what, read, write, mount, theme, ...}) — 각 앱의 *-cloud.js 참고 */
(function(){'use strict';
var SDK='https://www.gstatic.com/firebasejs/10.12.5/';
/* 공개용 Firebase 웹 설정 (비밀 아님 · 도메인 제한 + 본인 전용 규칙으로 보호) — 주식 타임머신 전용 프로젝트 */
var CFG={apiKey:"AIzaSyA2D9tJVRWUzEWxCMT0tGf8Yn7svzAszmM",authDomain:"stock-time-machine-app.firebaseapp.com",projectId:"stock-time-machine-app",storageBucket:"stock-time-machine-app.firebasestorage.app",messagingSenderId:"211450291925",appId:"1:211450291925:web:f50d11e5b8ad6db598245c"};

function h53(s,seed){var h1=0xdeadbeef^(seed||0),h2=0x41c6ce57^(seed||0);for(var i=0,ch;i<s.length;i++){ch=s.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677)}
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return (4294967296*(2097151&h2)+(h1>>>0)).toString(36)}
var fp=function(s){return h53(s,0)+h53(s,7)};           // 내용 지문 (합치기 비교용)
var docId=function(k){return 'i_'+h53(k,1)+h53(k,2)};     // 문서 이름 (항목 이름에서 만듦, '/' 등 안전)

/* 3방향 합치기: B = 지난번 맞춘 상태의 지문(Map k→fp), L/C = 이 기기/클라우드 (Map k→JSON 글자) */
function merge3(B,L,C,resolve){var M=new Map(),keys=new Set();L.forEach(function(_,k){keys.add(k)});C.forEach(function(_,k){keys.add(k)});
 keys.forEach(function(k){var l=L.get(k),c=C.get(k),b=B.get(k);
  if(l!=null&&c!=null){if(l===c)M.set(k,l);else if(b!=null&&fp(l)===b)M.set(k,c);else if(b!=null&&fp(c)===b)M.set(k,l);else M.set(k,resolve?resolve(k,l,c,b==null):l)}
  else if(l!=null){if(!(b!=null&&fp(l)===b))M.set(k,l)}      // 클라우드에서 지웠고 여기선 안 바뀜 → 지움
  else{if(!(b!=null&&fp(c)===b))M.set(k,c)}});               // 여기서 지웠고 클라우드는 안 바뀜 → 지움
 return M}

var O=null,F=null,auth=null,db=null,user=null,cloud=null,unsub=null,mock=false,ready=false;
var pendN=0,pendT=0,deferT=0,lastOk=false,pullWait=false;
var authKnown=false,busy=false,running=false,again=false,err='',online=navigator.onLine!==false,signing=false,timer=0,applying=false,count=0,loading=null,remoteNote=false;
var K=function(s){return O.app+'.cloud.'+s};
var ls={get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}},del:function(k){try{localStorage.removeItem(k)}catch(e){}}};
/* v5-d: 동기화 기준(base)은 메모리에만 둬요. 기기에 남은 예전 기준은 쓰지 않고 지워요. */
var baseMem=null;
function baseGet(){return baseMem&&user&&baseMem.uid===user.uid?new Map(baseMem.h):null}
function baseSet(M){var h=new Map();M.forEach(function(v,k){h.set(k,fp(v))});baseMem={uid:user.uid,h:h}}
function baseClear(){baseMem=null;try{ls.del(K('base'))}catch(e){}}
function sameUid(uid){return !!(user&&uid&&user.uid===uid)}
var haltSync=false;
var isIOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
var standalone=(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true;

/* ---------- Firebase 불러오기 (처음 패널을 열 때 또는 예전에 로그인했을 때만) ---------- */
function load(){if(loading)return loading;
 loading=Promise.all([import(SDK+'firebase-app.js'),import(SDK+'firebase-auth.js'),import(SDK+'firebase-firestore.js')]).then(function(m){
  var A=m[0],Au=m[1],Fs=m[2];F={a:A,au:Au,fs:Fs};
  var app=A.getApps().length?A.getApp():A.initializeApp(CFG);
  auth=Au.initializeAuth(app,{persistence:[Au.indexedDBLocalPersistence,Au.browserLocalPersistence],popupRedirectResolver:Au.browserPopupRedirectResolver});
  db=Fs.getFirestore(app);
  Au.getRedirectResult(auth).catch(function(e){err=e.code||String(e);render()});
  Au.onAuthStateChanged(auth,function(u){if(mock)return;var was=user;user=u;ready=true;authKnown=true;signing=false;
   if(u){err='';haltSync=false;ls.set(K('on'),'1');if(!was||was.uid!==u.uid){stop();clearTimeout(timer);again=false;baseClear();   // v5-d: 계정이 바뀌면 이전 구독을 바로 끊어요
    var uid=u.uid;
    if(O.loginToRecord&&O.beforeLogin){Promise.resolve().then(function(){return O.beforeLogin(u)}).catch(function(){}).then(function(){if(sameUid(uid)&&!haltSync)listen()})}   // 불러온 뒤에도 같은 계정일 때만 구독
    else listen()}}else{stop();clearTimeout(timer);again=false;baseClear();if(was&&O.loginToRecord&&O.onSignedOut){try{O.onSignedOut()}catch(e){}}}render()});
 }).catch(function(e){loading=null;err='not-loaded';ready=true;render()});
 return loading}
function stop(){if(unsub){unsub();unsub=null}cloud=null;count=0}
function col(){return F.fs.collection(db,'users',user.uid,'apps',O.app,'items')}

/* ---------- 로그인 · 로그아웃 ---------- */
function login(){err='';if(!F){if(!online){err='auth/network-request-failed';render();return}signing=true;render();load().then(function(){signing=false;render()});return}
 var p=new F.au.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});
 var pr=F.au.signInWithPopup(auth,p);signing=true;render();   // 팝업은 누른 직후 바로 (iPhone 팝업 차단 방지)
 pr.then(function(){signing=false;render()}).catch(function(e){var c=e.code||String(e);
  if(c==='auth/operation-not-supported-in-environment'||c==='auth/popup-blocked'){F.au.signInWithRedirect(auth,p).catch(function(e2){signing=false;err=e2.code||String(e2);render()});return}
  signing=false;if(!/popup-closed|cancelled-popup/.test(c))err=c;render()})}
async function logout(opt){opt=opt||{};var ask=opt.confirm!==false;
 if(O.loginToRecord){   // v5: 기록은 계정에 있고, 로그아웃하면 기기 사본을 비우고 시작 화면으로
  if(ask&&!confirm('로그아웃할까요?\n기록은 계정에 안전하게 보관되고, 로그아웃하면 로그인 화면부터 다시 시작해요.'))return;
  if(mock){mock=false;render();return}
  if(user){var uid0=user.uid;
   try{while(running)await new Promise(function(r){setTimeout(r,40)})}catch(e){}
   if(online&&sameUid(uid0)){try{await sync({force:true})}catch(e){}}
   try{while(running)await new Promise(function(r){setTimeout(r,40)})}catch(e){}
   if(!sameUid(uid0))return;
   var pn=0;try{pn=await pendingN_()}catch(e){}
   if((!online||err||pn>0)&&!confirm('아직 클라우드에 올리지 못한 기록이 있을 수 있어요.\n지금 로그아웃하면 올리지 못한 기록은 사라져요.\n\n그래도 로그아웃할까요?'))return}
  haltSync=true;clearTimeout(timer);clearTimeout(deferT);again=false;   // v5-d: 비우기 전에 저장이 다시 돌지 않게
  stop();if(O.wipeLocal){try{O.wipeLocal()}catch(e){}}
  baseClear();ls.del(K('on'));ls.del(K('last'));ls.del(K('skip'));
  if(F&&auth)F.au.signOut(auth).catch(function(e){err=e.code||String(e)}).then(render);else render();
  return}
 if(ask&&!confirm('로그아웃할까요?\n로그아웃해도 이 기기의 기록은 지워지지 않아요.'))return;
 if(mock){mock=false;render();return}
 stop();baseClear();ls.del(K('on'));ls.del(K('last'));ls.set(K('skip'),'1');
 F.au.signOut(auth).catch(function(e){err=e.code||String(e)}).then(render)}

/* ---------- 동기화 ---------- */
function listen(){stop();var first=true;var uid=user&&user.uid;var ref=col();
 unsub=F.fs.onSnapshot(ref,{includeMetadataChanges:true},function(s){if(!sameUid(uid)||haltSync)return;var m=new Map();s.forEach(function(d){var v=d.data();if(v&&typeof v.k==='string'&&typeof v.d==='string')m.set(v.k,v.d)});
  var remote=!first&&s.docChanges().some(function(c){return !c.doc.metadata.hasPendingWrites});
  cloud=m;count=m.size;var fromCache=!!(s.metadata&&s.metadata.fromCache);
  if(fromCache){if(navigator.onLine===false)pullWait=true;pendSoon();render();return}   // v5-d: 캐시 응답으로는 맞추지 않음. includeMetadataChanges 로 내용이 같아도 서버 응답을 받아요
  if(first){first=false;sync()}
  else if(!running)schedule(400);pendSoon();render()},
 function(e){err=e.code||String(e);render()})}
function schedule(ms){clearTimeout(timer);timer=setTimeout(function(){sync()},ms==null?1200:ms)}
function sameMap(a,b){if(a.size!==b.size)return false;var ok=true;a.forEach(function(v,k){if(ok&&b.get(k)!==v)ok=false});return ok}
async function sync(opt){opt=opt||{};if(haltSync||!user||!cloud||mock)return;if(O.cloudOnly&&O.canSync&&!O.canSync())return;   // v5-c: 계정 기록을 불러오기 전에는 올리지 않음
 if(running){again=true;return}
 var uid=user.uid, ref=col();
 var defer=!!(O.canApply&&!O.canApply());   // v21: 입력·편집 중이면 올리기는 하고, 받은 내용을 화면에 넣는 것만 미뤄요
 running=true;busy=true;err='';render();
 try{
  var inS=O.inScope||function(){return true};   // 이 기기에서 맞추지 않는 항목은 건드리지 않음 (예: 거래 내역 백업을 끈 기기)
  var Lraw=await O.read();if(!sameUid(uid)||haltSync)return;
  var L=new Map();Lraw.forEach(function(v,k){if(inS(k))L.set(k,typeof v==='string'?v:JSON.stringify(v))});
  var C=new Map();cloud.forEach(function(v,k){if(inS(k))C.set(k,v)});
  var B=baseGet();if(B)B.forEach(function(_,k){if(!inS(k))B.delete(k)});
  var M=merge3(B||new Map(),L,C,O.resolve);
  var gone=[];C.forEach(function(_,k){if(!M.has(k))gone.push(k)});
  if(B&&!opt.force&&gone.length>=5&&gone.length>C.size*0.5){
   if(!confirm('이 기기에서 지운 항목 '+gone.length+'개를 클라우드에서도 지울까요?\n\n[취소]를 누르면 클라우드에 남은 기록을 이 기기로 다시 가져와요.')){M=merge3(new Map(),L,C,O.resolve);gone=[]}}
  var lost=[];L.forEach(function(_,k){if(!M.has(k))lost.push(k)});
  if(B&&!opt.force&&lost.length>=5&&lost.length>L.size*0.5){
   if(!confirm('다른 기기에서 '+lost.length+'개 항목이 지워졌어요. 이 기기에서도 지울까요?\n\n[취소]를 누르면 이 기기의 기록을 클라우드에 다시 올려요.')){M=merge3(new Map(),L,C,O.resolve);gone=[]}}
  if(!sameMap(M,L)&&defer){   // 화면 반영은 입력이 끝난 뒤에 (그동안 받은 내용은 클라우드에 그대로 있어요)
   var Mv=new Map(B||[]);M.forEach(function(v,k){if(L.has(k))Mv.set(k,L.get(k))});   // 지난 기준에 이 기기 항목만 갱신 (받은 항목·이 기기에서 지운 항목은 나중에 반영)
   var opsD=[];L.forEach(function(v,k){if(C.get(k)!==v&&(!C.has(k)||(B&&B.get(k)!==fp(v)&&B.get(k)===fp(C.get(k)))))opsD.push(['set',k,v])});   // 이 기기에서 바뀐 것만 올림 (다른 기기가 고친 내용은 덮지 않음)
   for(var j=0;j<opsD.length;j+=400){if(!sameUid(uid)||haltSync)return;var bd=F.fs.writeBatch(db);opsD.slice(j,j+400).forEach(function(o){bd.set(F.fs.doc(ref,docId(o[1])),{k:o[1],d:o[2],u:F.fs.serverTimestamp()})});await bd.commit()}
   baseSet(Mv);deferLater();pendSoon()}
  else{
  if(!sameMap(M,L)){var obj=new Map();M.forEach(function(v,k){var pv;try{pv=JSON.parse(v)}catch(e){pv=v}obj.set(k,pv)})   // v21: 날짜 메모처럼 글자 그대로 저장된 값(JSON 아님)도 받아요
  if(!sameUid(uid)||haltSync)return;
  applying=true;try{await O.write(obj,{fromLogin:!B})}finally{applying=false}
  if(!sameUid(uid)||haltSync)return}
  var ops=[];M.forEach(function(v,k){if(C.get(k)!==v)ops.push(['set',k,v])});gone.forEach(function(k){ops.push(['del',k])});
  for(var i=0;i<ops.length;i+=400){if(!sameUid(uid)||haltSync)return;var b=F.fs.writeBatch(db);ops.slice(i,i+400).forEach(function(o){var r=F.fs.doc(ref,docId(o[1]));
    if(o[0]==='set')b.set(r,{k:o[1],d:o[2],u:F.fs.serverTimestamp()});else b.delete(r)});await b.commit()}
  if(!sameUid(uid)||haltSync)return;baseSet(M);lastOk=true;if(O.onSynced){try{O.onSynced()}catch(e){}}if(online&&!pullWait)ls.set(K('last'),new Date().toISOString());   // v21: 클라우드와 실제로 맞춰졌을 때만 '마지막 동기화' 기록
  }
 }catch(e){err=e.code||e.message||String(e);lastOk=false}
 finally{running=false;pendSoon();busy=false;render();if(again&&!haltSync&&sameUid(uid)){again=false;schedule(300)}else again=false}}
function changed(){if(haltSync||applying||!user||mock)return;if(O.cloudOnly&&O.canSync&&!O.canSync())return;schedule();pendSoon()}
 /* v21: 입력 중이라 미뤄 둔 화면 반영을 입력이 끝나면 다시 맞춰요 */
 function deferLater(){clearTimeout(deferT);deferT=setTimeout(function(){if(O.canApply&&!O.canApply()){deferLater();return}sync()},1500)}
 /* v21: '올릴 기록' 수 = 클라우드와 내용이 다른 이 기기 항목 + 이 기기에서 지운 항목 */
 function pendSoon(){clearTimeout(pendT);pendT=setTimeout(pendCalc,250)}
 async function pendingN_(){if(!user||mock)return 0;var Lr=await O.read(),n=0;Lr.forEach(function(v,k){var sv=typeof v==='string'?v:JSON.stringify(v);if(!cloud||cloud.get(k)!==sv)n++});return n}
 async function pendCalc(){if(!user||mock){pendN=0;lineRender();return}
  try{var inS=O.inScope||function(){return true};var Lr=await O.read(),B=baseGet(),n=0;
   var seen={};Lr.forEach(function(v,k){if(!inS(k))return;seen[k]=1;var sv=typeof v==='string'?v:JSON.stringify(v);if(!cloud||cloud.get(k)!==sv)n++});
   if(cloud&&B)B.forEach(function(_,k){if(inS(k)&&!seen[k]&&cloud.has(k))n++});
   pendN=n}catch(e){}
  lineRender()}
 function lineRender(){var ln=document.getElementById('csLine');var u=mock&&mock.user||user;
  if(!u){if(ln)ln.hidden=true;return}
  if(!ln){ln=document.createElement('div');ln.id='csLine';ln.className='cs-line';if(O.lineBottom)ln.style.bottom=O.lineBottom;ln.setAttribute('role','status');ln.setAttribute('aria-live','polite');document.body.appendChild(ln)}
  var cls='',tx='';
  if(mock&&mock.line){cls=mock.line[0];tx=mock.line[1]}
  else if(!online||err){cls='warn';tx=O.cloudOnly?'⚠ 연결 안 됨 · 계정에 저장되지 않고 있어요':'⚠ 연결 안 됨 · 이 기기에 보관 중'}
  else if(pendN>0||!cloud){cls='wait';tx='● 올릴 기록 '+pendN+'개'}
  else{var last=ls.get(K('last'));var tm=last?new Date(last).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}):'';tx='✓ '+(tm?tm+' ':'')+'동기화됨'}
  ln.className='cs-line'+(cls?' '+cls:'');if(ln.textContent!==tx)ln.textContent=tx;ln.hidden=false}
 /* v21: 앱을 닫거나 다른 앱으로 넘어갈 때 바로 올리기 */
 function flush(){if(!user||mock)return;clearTimeout(timer);sync()}
/* 이 기기 기록을 다 지울 때: 클라우드는 그대로 두고 이 기기만 로그아웃 */
function forget(){stop();baseClear();ls.del(K('on'));ls.del(K('last'));if(F&&auth)return F.au.signOut(auth).catch(function(){});return Promise.resolve()}
/* 클라우드에서 이름이 prefix로 시작하는 항목만 지우기 (예: 거래 내역 백업 끄기) */
async function purge(prefix){if(!user||!cloud)return 0;var ks=[];cloud.forEach(function(_,k){if(k.indexOf(prefix)===0)ks.push(k)});
 for(var i=0;i<ks.length;i+=400){var b=F.fs.writeBatch(db);ks.slice(i,i+400).forEach(function(k){b.delete(F.fs.doc(col(),docId(k)))});await b.commit()}
 if(baseMem&&baseMem.h){ks.forEach(function(k){baseMem.h.delete(k)})}
 return ks.length}

/* ---------- 화면 ---------- */
var esc=function(x){return String(x==null?'':x).replace(/[<>&"]/g,function(c){return {'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]})};
function state(){if(mock&&mock.state)return mock.state;var u=mock&&mock.user||user;if(!u)return (signing?'busy':!online?'off':err?'err':'login');if(!online)return'off';if(err)return'err';if(busy||!cloud)return'busy';return'ok'}
var STX={ok:'백업됨',busy:'맞추는 중',off:'오프라인',login:'꺼짐',err:'오류'};
function hint(e){if(!online||/network|unavailable|not-loaded/.test(e))return '인터넷 연결을 확인하고 다시 시도해 주세요. '+(O.cloudOnly?'아직 계정에 저장되지 않은 변경은 화면을 닫으면 사라질 수 있어요.':'기록은 이 기기에 그대로 있어요.');
 if(standalone&&isIOS&&/popup|redirect|operation-not-supported/.test(e))return '홈 화면 앱에서는 Google 로그인이 막힐 수 있어요. Safari에서 이 주소를 열어 로그인해 주세요.';
 if(/popup-blocked/.test(e))return '팝업이 막혔어요. 버튼을 한 번 더 눌러 주세요.';
 if(/unauthorized-domain/.test(e))return '이 주소에서는 아직 로그인할 수 없어요.';
 if(/permission-denied/.test(e))return '클라우드 칸에 들어가지 못했어요. 로그아웃 후 다시 로그인해 주세요.';
 if(/resource-exhausted|quota/.test(e))return '오늘 클라우드 사용량이 많아요. 내일 다시 맞춰져요.'+(O.cloudOnly?'아직 계정에 저장되지 않은 변경은 화면을 닫으면 사라질 수 있어요.':' 기록은 이 기기에 그대로 있어요.');
 return '잠시 후 다시 시도해 주세요.'+(O.cloudOnly?'아직 계정에 저장되지 않은 변경은 화면을 닫으면 사라질 수 있어요.':' 기록은 이 기기에 그대로 있어요.')}
function when(iso){if(!iso)return '-';var d=new Date(iso),n=new Date(),day=function(x){return new Date(x.getFullYear(),x.getMonth(),x.getDate())},dd=Math.round((day(n)-day(d))/864e5);
 var tm=d.toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'});return dd===0?'오늘 '+tm:dd===1?'어제 '+tm:(d.getMonth()+1)+'월 '+d.getDate()+'일'}
var G='<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
function css(){if(document.getElementById('csStyle'))return;var t=O.theme||{};var s=document.createElement('style');s.id='csStyle';
 s.textContent='.cs{--cs-bg:'+(t.bg||'#161a22')+';--cs-fg:'+(t.fg||'#eef1f6')+';--cs-sub:'+(t.sub||'#9aa3b2')+';--cs-line:'+(t.line||'#2a3140')+';--cs-ac:'+(t.accent||'#5b8cff')+';--cs-acfg:'+(t.acfg||'#fff')+';--cs-on:'+(t.on||t.accent||'#5b8cff')+';--cs-off:'+(t.off||t.line||'#2a3140')+';--cs-btn:'+(t.btn||'#fff')+';--cs-btnfg:'+(t.btnfg||'#1f1f1f')+';'
 +'background:var(--cs-bg);color:var(--cs-fg);border:1px solid var(--cs-line);border-radius:14px;margin:12px 0;font:inherit;text-align:left}'
 +'.cs>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;min-height:48px;font-weight:600;font-size:15px}.cs>summary::-webkit-details-marker{display:none}'
 +'.cs .cs-pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;border:1px solid var(--cs-line);color:var(--cs-sub);white-space:nowrap}'
 +'.cs .cs-pill i{width:8px;height:8px;border-radius:50%;background:currentColor;display:inline-block}.cs .st-ok{color:#2fb171}.cs .st-busy i{border-radius:2px;animation:cssp 1s linear infinite}.cs .st-err{color:#e5534b}.cs .st-err i{border-radius:0;transform:rotate(45deg)}.cs .st-off i{background:transparent;border:2px solid currentColor;width:6px;height:6px}@keyframes cssp{to{transform:rotate(360deg)}}'
 +'.cs .cs-b{padding:0 14px 14px}.cs p{margin:8px 0 0;font-size:13px;line-height:1.55;color:var(--cs-sub)}.cs .cs-lead{color:var(--cs-fg);font-size:14px}'
 +'.cs .cs-g{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:46px;margin-top:12px;border-radius:999px;border:1px solid #dadce0;background:var(--cs-btn);color:var(--cs-btnfg);font:inherit;font-size:15px;font-weight:600;cursor:pointer}'
 +'.cs .cs-prof{display:flex;align-items:center;gap:10px;margin-top:4px}.cs .cs-av{width:36px;height:36px;border-radius:50%;background:var(--cs-ac);color:var(--cs-acfg);display:grid;place-items:center;font-weight:700;overflow:hidden;flex:none}.cs .cs-av img{width:100%;height:100%;object-fit:cover}'
 +'.cs .cs-nm{font-weight:600;font-size:14px}.cs .cs-em{font-size:12px;color:var(--cs-sub);word-break:break-all}'
 +'.cs .cs-kv{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}.cs .cs-kv div{border:1px solid var(--cs-line);border-radius:10px;padding:8px 10px}.cs .cs-kv small{display:block;font-size:11px;color:var(--cs-sub)}.cs .cs-kv b{font-size:14px}'
 +'.cs .cs-row{display:flex;gap:8px;margin-top:12px}.cs .cs-btn{flex:1;min-height:42px;border-radius:10px;border:1px solid var(--cs-line);background:transparent;color:var(--cs-fg);font:inherit;font-size:14px;font-weight:600;cursor:pointer}.cs .cs-btn.pri{background:var(--cs-ac);border-color:var(--cs-ac);color:var(--cs-acfg)}.cs .cs-btn:disabled{opacity:.5}'
 +'.cs .cs-err{color:#e5534b}.cs .cs-opt{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--cs-line)}.cs .cs-opt b{display:block;font-size:14px}.cs .cs-opt small{display:block;font-size:12px;color:var(--cs-sub);line-height:1.45}'
 +'.cs .cs-opt input{appearance:none;-webkit-appearance:none;flex:none;width:50px;height:30px;border-radius:15px;background:var(--cs-off);position:relative;margin:0;border:0;cursor:pointer}.cs .cs-opt input::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .2s}.cs .cs-opt input:checked{background:var(--cs-on)}.cs .cs-opt input:checked::after{transform:translateX(20px)}'
 +'.cs-bar{position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:9999;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;background:#1f2633;color:#fff;font-size:14px;box-shadow:0 6px 20px #0005}.cs-bar button{min-height:36px;padding:0 12px;border-radius:8px;border:0;background:#5b8cff;color:#fff;font:inherit;font-weight:600}'
 +'.cs.cs-compact{display:block;background:none;border:0;margin:0}.cs.cs-compact>summary{padding:0;min-height:24px;white-space:nowrap;font-size:12px;font-weight:400;color:var(--cs-sub);gap:6px;justify-content:flex-start}.cs.cs-compact>summary>span:first-child{text-decoration:underline}.cs.cs-compact .cs-pill{padding:1px 7px;font-size:11px}'
 +'.cs-line{position:fixed;left:0;right:0;bottom:calc(74px + env(safe-area-inset-bottom));z-index:6;text-align:center;font:500 12px/1.4 system-ui,-apple-system,sans-serif;color:#8B95A8;pointer-events:none;padding:2px 8px}.cs-line.wait,.cs-line.warn{color:#E0A030}.cs-line[hidden]{display:none}'
  +'.cs.cs-compact .cs-b{position:fixed;left:12px;right:12px;top:100px;z-index:60;max-width:420px;top:128px;background:var(--cs-bg);border:1px solid var(--cs-line);border-radius:12px;padding:14px;box-shadow:0 0 0 1px #1b19140f,0 8px 24px #1b19141f}';
 document.head.appendChild(s)}

/* ---------- 시작 로그인 화면 (Smokes·맥박 노트와 같은 흐름) ----------
   처음 열 때(로그인 안 했고 「로그인 없이 쓰기」도 안 눌렀을 때)만 나와요. 고른 뒤에는 다시 안 나와요.
   「로그인 없이 쓰기」는 이 기기에 기억되고, 나중에 클라우드 백업 칸에서 로그인할 수 있어요. */
var startEl=null;
function startCss(){if(document.getElementById('csStartStyle'))return;var s=document.createElement('style');s.id='csStartStyle';
 s.textContent='.cs-start{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px calc(24px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(24px + env(safe-area-inset-left));background:var(--ss-bg);color:var(--ss-fg);font-family:inherit;text-align:center;overflow:auto}.cs-start[hidden]{display:none}'
 +'.cs-start .ss-box{width:100%;max-width:340px;display:flex;flex-direction:column;align-items:center}'
 +'.cs-start .ss-ic{width:88px;height:88px;border-radius:22px;object-fit:cover;display:grid;place-items:center;background:var(--ss-ic,transparent);font-size:44px}'
 +'.cs-start h1{font-size:28px;font-weight:800;margin:16px 0 0;letter-spacing:-.02em;color:var(--ss-fg)}.cs-start .ss-lead{margin:10px 0 0;font-size:15px;line-height:1.6;color:var(--ss-sub);word-break:keep-all}.cs-start .ss-lead b{color:var(--ss-fg)}'
 +'.cs-start ul{list-style:none;margin:18px 0 0;padding:0;width:100%;text-align:left}.cs-start li{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.5;color:var(--ss-fg);padding:5px 0}.cs-start li i{flex:none;width:22px;height:22px;border-radius:50%;background:var(--ss-ac);color:var(--ss-acfg);font:700 12px/22px system-ui;font-style:normal;text-align:center}'
 +'.cs-start .ss-g{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:52px;margin-top:26px;border-radius:'+'var(--ss-r)'+';border:var(--ss-bd);background:var(--ss-btn);color:var(--ss-btnfg);font:inherit;font-size:16px;font-weight:700;cursor:pointer;box-shadow:var(--ss-sh)}.cs-start .ss-g:disabled{opacity:.6}'
 +'.cs-start .ss-skip{margin-top:10px;min-height:48px;width:100%;border-radius:var(--ss-r);border:1px solid var(--ss-line);background:transparent;color:var(--ss-fg);font:inherit;font-size:15px;font-weight:600;cursor:pointer}'
 +'.cs-start .ss-note{margin:14px 0 0;font-size:12.5px;line-height:1.55;color:var(--ss-sub);word-break:keep-all}.cs-start .ss-err{margin:12px 0 0;font-size:13px;line-height:1.5;color:#e5534b}.cs-start .ss-wait{margin-top:26px;font-size:15px;color:var(--ss-sub)}';
 document.head.appendChild(s)}
function startWant(){if(!O||!O.start||mock||user)return false;if(ls.get(K('skip'))==='1')return false;
 if(ls.get(K('on'))==='1')return authKnown;   // 예전에 로그인한 기기: 로그인 상태를 확인한 뒤에만 (오프라인이면 그대로 앱)
 return true}
function startSkip(){ls.set(K('skip'),'1');render()}
function startRender(){var want=startWant();
 if(!want){if(startEl)startEl.hidden=true;return}
 startCss();var t=(O.start.theme||{});
 if(!startEl||!document.body.contains(startEl)){startEl=document.createElement('div');startEl.id='csStart';startEl.className='cs-start';startEl.setAttribute('role','dialog');startEl.setAttribute('aria-modal','true');startEl.setAttribute('aria-labelledby','csStartT');
  var st=startEl.style;[['bg','#0e1117'],['fg','#fff'],['sub','#9aa3b2'],['line','#2a3140'],['ac','#5b8cff'],['acfg','#fff'],['btn','#fff'],['btnfg','#1f1f1f'],['bd','1px solid #dadce0'],['r','999px'],['sh','none'],['ic','transparent']].forEach(function(d){st.setProperty('--ss-'+d[0],t[d[0]]||d[1])});
  document.body.appendChild(startEl)}
 var o=O.start,wait=signing,e=(!signing&&err)?err:'';
 var h='<div class="ss-box">'+(o.icon?'<img class="ss-ic" src="'+esc(o.icon)+'" alt="">':'<div class="ss-ic" aria-hidden="true">'+(o.mark||'')+'</div>')
  +'<h1 id="csStartT">'+esc(o.title||O.title)+'</h1><p class="ss-lead">'+(o.lead||'')+'</p>'
  +(o.feats&&o.feats.length?'<ul>'+o.feats.map(function(f,i){return '<li><i>'+(i+1)+'</i><span>'+f+'</span></li>'}).join('')+'</ul>':'')
  +(e?'<p class="ss-err" role="alert">'+esc(hint(e))+'</p>':'')
  +(wait?'<p class="ss-wait">로그인 중…</p>':'<button type="button" class="ss-g" data-ss="in"'+(!F&&online&&!err?' disabled':'')+'>'+G+'<span>'+(!F&&online&&!err?'준비 중…':(e?'Google로 다시 시도':'Google로 로그인'))+'</span></button>')
  +'<button type="button" class="ss-skip" data-ss="skip">'+(O.loginToRecord?'로그인 없이 둘러보기':'로그인 없이 쓰기')+'</button>'
  +'<p class="ss-note">'+(O.loginToRecord?'로그인하지 않아도 <b>둘러보기</b>와 <b>예시 데이터 보기</b>는 할 수 있어요. <b>투자 저장</b>과 포트폴리오 관리는 로그인한 뒤에 할 수 있고, 기록은 내 계정에 안전하게 보관돼요.':'로그인은 선택이에요. 로그인하지 않아도 모든 기능을 쓸 수 있고, 기록은 이 기기에 저장돼요. 나중에 「클라우드 백업」에서 로그인할 수 있어요.')+(standalone&&isIOS?' 홈 화면 앱에서는 Google 로그인이 막힐 수 있어요. 그럴 땐 Safari에서 이 주소를 열어 로그인해 주세요.':'')+'</p></div>';
 if(startEl.getAttribute('data-h')!==h){startEl.innerHTML=h;startEl.setAttribute('data-h',h)}
 startEl.hidden=false;
 startEl.querySelectorAll('[data-ss]').forEach(function(b){b.onclick=b.getAttribute('data-ss')==='in'?function(){if(!F){err='';loading=null;render();load().then(render);return}login()}:startSkip})}
var el=null;
function panel(){var p=O.mount&&O.mount();if(!p)return null;
 if(!el||!document.body.contains(el)){el=document.createElement('details');el.className='cs'+(O.compact?' cs-compact':'');el.id='cloudSync';
  if(ls.get(K('open'))==='1')el.open=true;
  el.addEventListener('toggle',function(){ls.set(K('open'),el.open?'1':'');if(el.open&&!F&&online)load().then(render)});
  if(O.place)O.place(p,el);else p.appendChild(el)}
 return el}
function render(){if(!O)return;css();startRender();var e=panel();if(!e)return;var st=state(),u=mock&&mock.user||user,last=mock&&mock.last||ls.get(K('last')),n=mock&&mock.count!=null?mock.count:count;
 var h='<summary><span>'+(O.compact?'클라우드 백업':'☁️ 클라우드 백업')+'</span><span class="cs-pill st-'+st+'" aria-label="상태: '+STX[st]+'"><i aria-hidden="true"></i>'+STX[st]+'</span></summary><div class="cs-b">';
 if(!u){h+='<p class="cs-lead">Google로 로그인하면 '+esc(O.what)+'이 <b>내 계정 칸</b>에만 백업돼요. 아이폰·아이패드·PC에서 같은 기록을 볼 수 있어요.</p>'
   +((mock&&mock.err)||(err&&!signing)?'<p class="cs-err" role="alert">'+esc(hint((mock&&mock.err)||err))+'</p>':'')
   +(signing?'<p>로그인 중…</p>':'<button type="button" class="cs-g" data-cs="in">'+G+'<span>Google로 계속하기</span></button>')
   +(O.loginToRecord?'<p>로그인하면 투자 기록을 저장할 수 있어요. 기록은 <b>내 계정</b>에 보관되고, 다른 사람은 볼 수 없어요.</p>':'<p>로그인하지 않아도 지금처럼 <b>이 기기에만</b> 저장돼요. 다른 사람은 내 백업을 볼 수 없어요.</p>');}
 else{var nm=u.displayName||(u.email||'').split('@')[0]||'?';
  h+='<div class="cs-prof"><span class="cs-av">'+(u.photoURL?'<img src="'+esc(u.photoURL)+'" alt="" referrerpolicy="no-referrer">':esc([...nm][0].toUpperCase()))+'</span><div><div class="cs-nm">'+esc(nm)+'</div><div class="cs-em">'+esc(u.email||'')+'</div></div></div>'
   +(st==='err'?'<p class="cs-err" role="alert">'+esc(hint((mock&&mock.err)||err))+'</p>':'')
   +'<div class="cs-kv"><div><small>마지막 동기화</small><b>'+esc(st==='busy'&&!last?'맞추는 중…':when(last))+'</b></div><div><small>백업된 항목</small><b>'+n+'개</b></div></div>'
   +(O.extra?O.extra(u):'')
   +'<div class="cs-row"><button type="button" class="cs-btn pri" data-cs="now"'+(st==='busy'||st==='off'?' disabled':'')+'>'+(st==='err'?'다시 시도':'지금 동기화')+'</button><button type="button" class="cs-btn" data-cs="out">로그아웃</button></div>'
   +'<p>'+esc(O.note||'')+(O.loginToRecord?' 로그아웃하면 화면의 기록은 비워지고, 기록은 계정에 남아요.':' 로그아웃해도 이 기기의 기록은 지워지지 않아요.')+'</p>';}
 h+='</div>';
 var wasOpen=e.open;e.innerHTML=h;e.open=wasOpen;
 e.querySelectorAll('[data-cs]').forEach(function(b){var a=b.getAttribute('data-cs');b.onclick=a==='in'?login:a==='out'?logout:function(){err='';if(mock)return;if(!cloud&&user)listen();else sync()}});
 if(O.bind)O.bind(e);lineRender()}
function showBar(msg,btn,fn){var b=document.getElementById('csBar');if(!b){b=document.createElement('div');b.id='csBar';b.className='cs-bar';b.setAttribute('role','status');document.body.appendChild(b)}
 b.innerHTML='<span>'+esc(msg)+'</span><button type="button">'+esc(btn)+'</button>';b.querySelector('button').onclick=function(){b.remove();fn()}}

window.CloudSync={
 init:function(o){O=o;baseClear();css();
  var go=function(){render();var mo=new MutationObserver(function(){if(O.mount&&O.mount()&&(!el||!document.body.contains(el)))render()});mo.observe(document.body,{childList:true,subtree:true});
   if((ls.get(K('on'))==='1'||(O.start&&ls.get(K('skip'))!=='1'))&&online)load().then(render)};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go()},
 changed:changed,sync:function(o){return sync(o)},forget:forget,purge:purge,render:render,showBar:showBar,
 status:function(){return {state:state(),user:!!user,count:count}},
 /* v5 */
 login:function(){login()}, logout:function(o){return logout(o||{})},
 authState:function(){var u=mock&&mock.user||user;return {known:ready||!!mock,user:!!u,uid:u?(u.uid||'mock'):'',signing:signing,mock:!!mock}},
 profile:function(){var u=mock&&mock.user||user;return u?{name:u.displayName||'',email:u.email||'',photo:u.photoURL||''}:null},
 showStart:function(){ls.del(K('skip'));render()},
 fetchCloud:function(){if(!user||!F)return Promise.reject(new Error('unavailable'));if(!online)return Promise.reject(new Error('unavailable'));
  return new Promise(function(res,rej){var t=setTimeout(function(){rej(new Error('unavailable'))},15000);
   (F.fs.getDocsFromServer?F.fs.getDocsFromServer(col()):F.fs.getDocs(col())).then(function(s){clearTimeout(t);var m=new Map();s.forEach(function(d){var v=d.data();if(v&&typeof v.k==='string'&&typeof v.d==='string')m.set(v.k,v.d)});res(m)},function(e){clearTimeout(t);rej(e)})})},
 setBase:function(M){if(user)baseSet(M)},
 clearBase:function(){baseClear()},
 _merge3:merge3,_fp:fp
};
addEventListener('online',function(){online=true;pullWait=false;if(O&&!F&&(ls.get(K('on'))==='1'||(O.start&&ls.get(K('skip'))!=='1'))){err='';loading=null;load().then(render)}render();if(user)schedule(500)});addEventListener('offline',function(){online=false;render();lineRender()});
document.addEventListener('visibilitychange',function(){if(!user)return;if(document.hidden)flush();else schedule(300)});   // v21: 숨겨질 때 올리고, 다시 보이면 바로 받아오기
addEventListener('pagehide',flush);
addEventListener('focusout',function(){if(user&&!mock)pendSoon()});
/* 화면 캡처·테스트용 가짜 로그인: localhost에서만 (실제 사이트에서는 없음) */
if(/^(localhost|127\.0\.0\.1)$/.test(location.hostname))window.CloudSync._mock=function(m){mock=m||false;ready=true;render()};
})();
