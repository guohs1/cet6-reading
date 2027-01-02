/* 陪伴小狐狸 fox.js —— 独立文件，只监听页面事件，不改 app.js */
(function(){
'use strict';
var LINES=['陪你背完 7 册呀 ✦','摸摸头，今天也要加油！','背 20 个词，就奖励自己休息一下～','记不住没关系，多见几次就熟啦','你刚才的样子超认真！','尾巴摇摇，单词记牢牢～','要不要来一轮闪卡？我陪你！','生词本里的词，我们一起消灭它！','艾宾浩斯说：今天复习，明天更牢','嘻嘻，被你发现啦'];
var SHY=['哎呀……别一直戳我啦 >///<','脸、脸红了啦……','再戳我要打滚了哦！'];
var PRAISE=['认识啦！太棒了 ✦','就是这个感觉，继续！','尾巴为你摇起来了！','稳稳拿下这一词！'];
var COMFORT=['没关系，这个词我陪你多看两遍','不认识不丢人，进生词本慢慢磨','深呼吸，下一个一定行','我记下来啦，复习时再见它'];
var MID=['有点印象就是好兆头～','模糊的词最值得多看一眼'];
var root=document.getElementById('foxCompanion');
if(!root)return;
root.innerHTML=
'<div class="fox-bubble" id="foxBubble" role="status"></div><span class="fox-zzz">z Z</span>'+
'<div class="fox-stage" role="img" aria-label="陪伴小狐狸，点一点有反应">'+
['idle','happy','shy','roll','sleep'].map(function(s){return '<img class="fox-img fox-'+s+(s==='idle'?' active':'')+'" src="'+((window.HW_ASSETS&&window.HW_ASSETS['fox-'+s])||('assets/fox-'+s+'.webp'))+'" alt="" draggable="false">';}).join('')+
'</div>';
var foxState='idle',stateTimer=null;
function setState(s,ms){foxState=s;root.querySelectorAll('.fox-img').forEach(function(im){im.classList.toggle('active',im.classList.contains('fox-'+s));});
 clearTimeout(stateTimer);if(ms)stateTimer=setTimeout(function(){if(!root.classList.contains('sleeping'))setState('idle');},ms);}
var bubble=root.querySelector('#foxBubble');
var bubbleTimer=null,clicks=[],idleTimer=null,words=null;
function pick(a){return a[Math.floor(Math.random()*a.length)];}
function say(html,ms){bubble.innerHTML=html;bubble.classList.add('show');clearTimeout(bubbleTimer);bubbleTimer=setTimeout(function(){bubble.classList.remove('show');},ms||3400);}
function particles(chars,n){for(var i=0;i<(n||7);i++){var s=document.createElement('span');s.className='fox-particle';s.textContent=pick(chars);s.style.setProperty('--dx',(Math.random()*76-38)+'px');s.style.animationDelay=(Math.random()*.18)+'s';root.appendChild(s);setTimeout(function(el){el.remove();},1300,s);}}
function act(cls){root.classList.remove('act-jump','act-spin','act-roll','act-shy','act-happy','act-sad');void root.offsetWidth;root.classList.add(cls);setTimeout(function(){root.classList.remove(cls);},900);var m={'act-jump':'happy','act-happy':'happy','act-spin':'happy','act-shy':'shy','act-roll':'roll','act-sad':'shy'};if(m[cls])setState(m[cls],1100);}
function wake(){if(root.classList.contains('sleeping'))setState('idle');root.classList.remove('sleeping');clearTimeout(idleTimer);idleTimer=setTimeout(function(){root.classList.add('sleeping');setState('sleep');say('呼……我先眯一会儿，背词叫我哦',2600);},45000);}
function loadWords(){if(words)return Promise.resolve(words);return fetch('data/words.json').then(function(r){return r.json();}).then(function(d){words=Array.isArray(d)?d:(d.words||[]);return words;}).catch(function(){return null;});}
function quiz(){loadWords().then(function(ws){if(!ws||ws.length<3){say(pick(LINES));return;}
 var w=pick(ws),word=w.w||w.word,mean=(w.t||w.meaning||w.translation||'').split(/[；;，,]/)[0];
 if(!word||!mean){say(pick(LINES));return;}
 var opts=[word];while(opts.length<3){var o=pick(ws),ow=o.w||o.word;if(ow&&opts.indexOf(ow)<0)opts.push(ow);}
 opts.sort(function(){return Math.random()-.5;});
 say('小考一下：「'+mean+'」是哪个词？<div class="fox-quiz-opts">'+opts.map(function(o){return '<button data-fox-opt="'+o+'">'+o+'</button>';}).join('')+'</div>',9000);
 bubble.querySelectorAll('[data-fox-opt]').forEach(function(b){b.onclick=function(ev){ev.stopPropagation();wake();
   if(b.dataset.foxOpt===word){act('act-happy');particles(['✦','★','♥'],9);say('答对啦！'+word+' 就是「'+mean+'」✦');}
   else{act('act-sad');say('差一点～正确答案是 '+word+'（'+mean+'），记住它哦');}};});
});}
function onTap(){wake();var now=Date.now();clicks=clicks.filter(function(t){return now-t<2600;});clicks.push(now);
 if(clicks.length>=6){act('act-roll');particles(['♥','✿','✦'],10);say('好啦好啦，我打滚给你看～陪你背词最重要！');clicks=[];}
 else if(clicks.length>=3){act('act-shy');particles(['♥','♥','✦'],7);say(pick(SHY));}
 else if(Math.random()<.28){act('act-spin');particles(['✦','★'],7);quiz();}
 else{act(Math.random()<.5?'act-jump':'act-happy');particles(['♥','✦','★','✿'],7);say(pick(LINES));}}
/* 拖拽 + 点击区分 */
var drag=null;
root.addEventListener('pointerdown',function(e){drag={x:e.clientX,y:e.clientY,left:root.offsetLeft,top:root.offsetTop,moved:false};root.setPointerCapture(e.pointerId);});
root.addEventListener('pointermove',function(e){if(!drag)return;var dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(Math.abs(dx)+Math.abs(dy)>7){drag.moved=true;root.classList.add('dragging');wake();
  root.style.left=Math.max(0,Math.min(innerWidth-root.offsetWidth,drag.left+dx))+'px';
  root.style.top=Math.max(0,Math.min(innerHeight-root.offsetHeight,drag.top+dy))+'px';
  root.style.right='auto';root.style.bottom='auto';}});
root.addEventListener('pointerup',function(){root.classList.remove('dragging');if(drag&&!drag.moved)onTap();drag=null;});
root.addEventListener('pointercancel',function(){drag=null;root.classList.remove('dragging');});
/* 背词评分联动 */
function gradeReact(g){wake();if(g===2){act('act-happy');particles(['✦','★','♥'],8);say(pick(PRAISE),2400);}
 else if(g===0){act('act-sad');say(pick(COMFORT),3000);}
 else{act('act-jump');say(pick(MID),2400);}}
document.addEventListener('click',function(e){var id=e.target&&e.target.id;
 if(id==='gradeYes')gradeReact(2);else if(id==='gradeNo')gradeReact(0);else if(id==='gradeMid')gradeReact(1);},true);
document.addEventListener('keydown',function(e){var v=document.getElementById('view-cards');
 if(!v||!v.classList.contains('active'))return;
 if(e.key==='ArrowRight')gradeReact(2);else if(e.key==='ArrowLeft')gradeReact(0);else if(e.key==='ArrowDown')gradeReact(1);});
['pointerdown','keydown','scroll'].forEach(function(ev){document.addEventListener(ev,function(){if(!root.classList.contains('sleeping'))wake();},{passive:true});});

/* 待机小动作循环：明显但不抢内容，睡觉/拖拽/互动时暂停 */
var idleActs=['idle-hop','idle-stretch','idle-spin','idle-sway'];
function idleLoop(){
 setTimeout(function(){
  var busy=root.classList.contains('sleeping')||root.classList.contains('dragging')||/act-/.test(root.className)||foxState!=='idle';
  if(!busy){
   var cls=pick(idleActs);
   root.classList.add(cls);
   if(cls==='idle-hop'||cls==='idle-spin')particles(['✦','★'],3);
   setTimeout(function(){root.classList.remove(cls);},1300);
  }
  idleLoop();
 },3600+Math.random()*2600);
}
idleLoop();
wake();setTimeout(function(){say('我是陪背小狐狸，点点我试试 ✦',3600);particles(['✦','★'],5);},900);
window.__fox={say:say,act:act,quiz:quiz,tap:onTap,gradeReact:gradeReact,setState:setState,state:function(){return foxState;}};
})();
