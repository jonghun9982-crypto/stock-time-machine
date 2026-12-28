/* 주식 타임머신 클라우드 백업 연결 (선택) — 공용 모듈 cloudsync.js + 어댑터 (Work Reporter wr-cloud.js와 같은 방식)
   클라우드 위치: Firestore users/{uid}/apps/stockTimeMachine/items/{문서}  (규칙 초안 firestore.rules 의 'stockTimeMachine' 허용 목록과 같음)
   문서 하나 = 항목 하나 {k, d(JSON 글자), u(서버 시각)}
     · 'pf:<포트폴리오 id>'  = 포트폴리오 하나 {id, title, u, games[]}  ← 포트폴리오마다 문서 하나
     · 'dels'                = 지운 포트폴리오·기록 id 목록 (다른 기기의 옛 기록이 되살아나지 않게)
   이 기기에만: 화면 설정(통화·테마·예산·선택한 포트폴리오·탭), 분석 제외 설정
   v5-c: 기록은 로그인한 계정의 클라우드에만 저장하고, 로그인하지 않으면 저장하지 않아요. */
(function(){'use strict';
if(!window.CloudSync||!window.STApp)return;
var DELS='dels', PFK='pf:';
function J(v){return JSON.stringify(v)}
function read(){var s=window.STApp.get(),m=new Map();
 (s.pfs||[]).forEach(function(p){m.set(PFK+p.id,J({id:p.id,title:p.title,u:p.u||0,games:p.games||[]}))});
 if((s.dels||[]).length)m.set(DELS,J(Array.from(new Set(s.dels)).sort()));
 return Promise.resolve(m)}
function write(M){var cur=window.STApp.get(),got=new Map(),dels=[];
 M.forEach(function(v,k){try{ if(k===DELS){dels=Array.isArray(v)?v:JSON.parse(v)} else if(k.indexOf(PFK)===0){var p=typeof v==='string'?JSON.parse(v):v;if(p&&p.id)got.set(p.id,p)} }catch(e){}});
 var dead=new Set(dels), pfs=[];
 (cur.pfs||[]).forEach(function(p){ if(dead.has(p.id))return; var n=got.get(p.id); if(n)pfs.push({id:p.id,title:n.title,u:n.u||0,games:(n.games||[]).filter(function(g){return !dead.has(g.id)})}); got.delete(p.id) });
 got.forEach(function(n,id){ if(!dead.has(id))pfs.push({id:id,title:n.title,u:n.u||0,games:(n.games||[]).filter(function(g){return !dead.has(g.id)})}) });
 if(!pfs.length)pfs=[{id:'p-main',title:'내 포트폴리오',u:0,games:[]}];
 window.STApp.set({v:1,cp:cur.cp,pfs:pfs,dels:Array.from(dead)});
 return Promise.resolve()}
/* 양쪽이 다 바뀐 항목: dels 는 합집합. 포트폴리오는 기록을 id 기준으로 합치고(같은 id면 u가 늦은 쪽),
   제목은 수정 시각(u)이 늦은 쪽 (같으면 이 기기). 새 기기에서 처음 로그인해도 클라우드 기록이 사라지지 않아요. */
function resolve(k,l,c){
 if(k===DELS){try{return J(Array.from(new Set(JSON.parse(l).concat(JSON.parse(c)))).sort())}catch(e){return l}}
 try{var a=JSON.parse(l),b=JSON.parse(c),by=new Map(),order=[];
  (a.games||[]).concat(b.games||[]).forEach(function(g){if(!g||!g.id)return;var o=by.get(g.id);if(!o){by.set(g.id,g);order.push(g.id)}else if((g.u||0)>(o.u||0))by.set(g.id,g)});
  var w=(b.u||0)>(a.u||0)?b:a;
  return J({id:a.id,title:w.title,u:Math.max(a.u||0,b.u||0),games:order.map(function(id){return by.get(id)})})}catch(e){return l}}
var down=false,lastTouch=0;
addEventListener('pointerdown',function(){down=true;lastTouch=Date.now()},true);
addEventListener('pointerup',function(){down=false;lastTouch=Date.now()},true);
addEventListener('pointercancel',function(){down=false},true);
function typing(){var a=document.activeElement;return !!(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&!(a.closest&&a.closest('.cs')))}
addEventListener('stm-saved',function(){try{CloudSync.changed()}catch(e){}});
CloudSync.init({loginToRecord:true,cloudOnly:true,
 canSync:function(){var g=window.STMGate,a=window.CloudSync&&CloudSync.authState?CloudSync.authState():null;return !!(g&&g.mode()==='user'&&g.loadedUid&&a&&a.user&&a.uid&&g.loadedUid()===a.uid)},
 beforeLogin:function(u){return window.STMGate&&STMGate._beforeLogin?STMGate._beforeLogin(u):null},
 onSignedOut:function(){if(window.STMGate&&STMGate._onSignedOut)STMGate._onSignedOut()},
 wipeLocal:function(){if(window.STMGate&&STMGate._wipeLocal)STMGate._wipeLocal()},
 app:'stockTimeMachine',title:'주식 타임머신',
 what:'포트폴리오 기록',   // 공용 문구가 '…이'를 붙여서 받침 있는 말로
 note:'포트폴리오(제목·투자 기록)는 로그인한 Google 계정에만 저장돼요.',
 theme:{bg:'var(--card2)',fg:'var(--text)',sub:'var(--sub)',line:'var(--line)',accent:'var(--accent)',acfg:'#fff'},
 start:{title:'주식 타임머신',icon:'icons/icon-192.png',
  lead:'과거로 돌아가 투자했다면 <b>지금 얼마일지</b> 알아봐요.',
  theme:{bg:'var(--bg)',fg:'var(--text)',sub:'var(--sub)',line:'var(--line)',ac:'var(--accent)',acfg:'#fff',btn:'#fff',btnfg:'#1f1f1f',bd:'1px solid #dadce0',r:'999px'}},
 mount:function(){return document.getElementById('cloudMount')},
 canApply:function(){return !down&&Date.now()-lastTouch>1500&&!typing()},
 read:read,write:write,resolve:resolve});

/* ---------- 시작 로그인 화면: 공용 cloudsync.js 의 start 기능 사용 ----------
   기억: stockTimeMachine.cloud.skip = '1' (「로그인 없이 쓰기」 또는 기존 사용자). 설정 「로그인 화면 다시 보기」로 다시 띄워요. */
(function(){
 var back=document.getElementById('toLoginBtn');
 if(back)back.onclick=function(){try{localStorage.removeItem('stockTimeMachine.cloud.skip')}catch(e){}
  window.CloudSync.render(); scrollTo(0,0)};
})();
})();
