/* Google Analytics 4 — 화면 방문과 버튼 사용 횟수만 센다. 기록 내용·입력값·금액·이름·건강 수치는 보내지 않는다. */
(function(){'use strict';
var ID='G-WT5F35VESC',APP='stock-time-machine',K='ga_optout';
try{if(/[?&]me=1(?:&|$)/.test(location.search))localStorage.setItem(K,'1')}catch(e){}
var off=false;try{off=localStorage.getItem(K)==='1'}catch(e){}
if(off)window['ga-disable-'+ID]=true;
window.dataLayer=window.dataLayer||[];
function gtag(){window.dataLayer.push(arguments)}
window.gtag=window.gtag||gtag;
/* 이름이 정해진 횟수 이벤트만 보낸다 (name: 소문자·숫자·_ 만) */
window.gaEvent=function(name,params){if(off||window['ga-disable-'+ID])return;if(!/^[a-z0-9_]{1,40}$/.test(name))return;
 var p={};if(params)for(var k in params){var v=params[k];if(/^[a-z0-9_\-]{1,40}$/.test(String(v)))p[k]=String(v)}
 try{gtag('event',name,p)}catch(e){}};
if(!off){
 gtag('js',new Date());
 gtag('config',ID,{anonymize_ip:true,allow_google_signals:false,allow_ad_personalization_signals:false,page_title:APP,page_location:location.origin+location.pathname,page_referrer:''});
 var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+ID;(document.head||document.documentElement).appendChild(s);
}
function bind(){var c=document.getElementById('gaOpt');if(!c)return;c.checked=off;
 c.addEventListener('change',function(){try{if(c.checked){localStorage.setItem(K,'1');off=true;window['ga-disable-'+ID]=true}else{localStorage.removeItem(K);off=false;window['ga-disable-'+ID]=false}}catch(e){}})}
window.gaBind=bind;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
/* 버튼 누름: data-gc 이름만 (예: tab-sleep, pulse-save, video-12). 탭 이동은 화면 조회로도 센다. */
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-gc]');if(!b||b.disabled)return;var n=b.getAttribute('data-gc');
 window.gaEvent('button_tap',{button:n});if(/^tab-/.test(n))window.gaEvent('screen_view',{screen_name:n})},true);
})();
