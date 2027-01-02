'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const LS={fav:'hsw2-fav',srs:'hsw2-srs',days:'hsw2-days',theme:'hsw2-theme',dictCache:'hsw2-dict-cache',fontScale:'hsw2-font-scale',skin:'hsw2-skin'};
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
let WORDS=[],BY_KEY=new Map(),BY_WORD=new Map(),BOOKS=[];
// 唯一键：124 个词跨册/单元重复（如 extent 在必修一U1 与必修二U5 释义不同），
// 不能只用词字符串作键，否则各单元都会显示最后一条释义、进度/生词本互相覆盖。
const entryKey=(book,unit,word)=>`${book}|${unit}|${word}`;
const keyOf=w=>w.key||entryKey(w.book,w.unit,w.w);
const dictKey=word=>`词典||${word}`; // 词典查到的词表外词
function unitEntries(book,unit){return unit.words.map(w=>BY_KEY.get(entryKey(book.name,unit.name,w))).filter(Boolean)}
function migrateLegacy(){ // 旧版 fav/srs 以词字符串为键，迁移到唯一键（重复词展开到每个出现处，保留原进度）
  let changed=false;
  const expand=word=>(BY_WORD.get(String(word).toLowerCase())||[]).map(keyOf);
  const nf=new Set();
  for(const k of fav){if(k.includes('|'))nf.add(k);else{changed=true;const ks=expand(k);ks.length?ks.forEach(x=>nf.add(x)):nf.add(dictKey(k))}}
  fav=nf;
  const ns={};
  for(const [k,v] of Object.entries(srs)){
    if(k.includes('|')){ns[k]=v;continue}
    changed=true;const ks=expand(k);
    if(ks.length)ks.forEach(x=>{if(!ns[x])ns[x]={...v}});else ns[dictKey(k)]=v;
  }
  srs=ns;
  if(changed)persist();
}
let fav=new Set(load(LS.fav,[]));
let srs=load(LS.srs,{}); // 唯一键 book|unit|word -> {level, due(yyyy-mm-dd), seen}
const INTERVALS=[1,2,4,7,15,30]; // 艾宾浩斯复习间隔（天），level 0..5，6=掌握
const todayStr=(offset=0)=>{const d=new Date();d.setDate(d.getDate()+offset);return d.toISOString().slice(0,10)};
let curUnit=null,deck=[],cardIdx=0,session={done:0,yes:0,mid:0,no:0},deckLabel='';
let dictDeck=[],dictIdx=0,dictScore={ok:0,total:0};

function applyTheme(t){document.documentElement.dataset.theme=t;$('#themeBtn').textContent=t==='dark'?'☀️':'🌙';save(LS.theme,t)}
applyTheme(load(LS.theme,'light'));
$('#themeBtn').onclick=()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
let fontScale=Math.min(1.4,Math.max(.85,Number(load(LS.fontScale,1))||1));
function applyFontScale(){document.documentElement.style.setProperty('--word-scale',fontScale);save(LS.fontScale,fontScale);
  $$('[data-font="minus"]').forEach(b=>b.disabled=fontScale<=.86);
  $$('[data-font="plus"]').forEach(b=>b.disabled=fontScale>=1.39);}
$$('[data-font]').forEach(b=>b.onclick=()=>{
  if(b.dataset.font==='minus')fontScale=Math.max(.85,+(fontScale-.1).toFixed(2));
  else if(b.dataset.font==='plus')fontScale=Math.min(1.4,+(fontScale+.1).toFixed(2));
  else fontScale=1;
  applyFontScale();toast('字体 '+Math.round(fontScale*100)+'%');
});
applyFontScale();

/* 三种主题风格：每个角色对应一种主题，切换整站配色 + hero 角色 */
const SKINS={
  cream:{asset:'girl-wordcard',name:'奶油金',bubble:'陪你背完 7 册呀 ✦',alt:'单词卡少女主题角色'},
  star:{asset:'girl-starbook',name:'星空蓝紫',bubble:'星空下背词，也很浪漫 ✦',alt:'星空书少女主题角色'},
  mint:{asset:'girl-trophy',name:'薄荷清新',bubble:'背完这一册，奖杯是你的 ✦',alt:'奖杯少女主题角色'}
};
function assetUrl(key){return (window.HW_ASSETS&&window.HW_ASSETS[key])||('assets/'+key+'.webp')}
function applySkin(name,announce){
  if(!SKINS[name])name='cream';
  document.documentElement.dataset.skin=name;save(LS.skin,name);
  const sk=SKINS[name],url=assetUrl(sk.asset);
  const hero=$('#heroMascot');if(hero){hero.src=url;hero.alt=sk.alt}
  const bubble=$('#mascotBubble');if(bubble)bubble.textContent=sk.bubble;
  $$('.theme-mascot-img').forEach(im=>{im.src=url;im.alt=sk.alt});
  $$('[data-skin-btn]').forEach(b=>{const on=b.dataset.skinBtn===name;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on?'true':'false')});
  if(announce)toast('已切换「'+sk.name+'」主题');
}
$$('[data-skin-btn]').forEach(b=>b.onclick=()=>applySkin(b.dataset.skinBtn,true));
applySkin(load(LS.skin,'cream'));
function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;requestAnimationFrame(()=>t.classList.add('show'));clearTimeout(t._h);t._h=setTimeout(()=>{t.classList.remove('show');setTimeout(()=>t.hidden=true,300)},1900)}
let enVoice=null,curAudio=null,speakSeq=0;
function pickVoice(){try{const vs=speechSynthesis.getVoices();enVoice=vs.find(v=>/^en[-_]US/i.test(v.lang)&&/google|samantha|zira|aria/i.test(v.name))||vs.find(v=>/^en[-_]US/i.test(v.lang))||vs.find(v=>/^en/i.test(v.lang))||null}catch{}}
try{pickVoice();speechSynthesis.onvoiceschanged=pickVoice}catch{}
/* 发音提速：真人音频直链（有道美音）+ 预加载缓存 + 按下即播。
   旧版全靠 TTS：首次合成/选声慢、语速又慢。音频文件只有几 KB，
   预加载命中时点下即出声；未命中时与 TTS 竞速，音频 700ms 内没出声就先用 TTS 兜底。 */
const audioCache=new Map(); // 清洗后词 -> HTMLAudioElement（已预加载）
function speakText(w){return String(w).replace(/[’‘]/g,"'")
  .replace(/\([^)]*\)/g,' ').replace(/\.\.\./g,' ')
  .split('/')[0].replace(/\b(sb|sth)\b/gi,' ')
  .replace(/[^A-Za-z' -]/g,' ').replace(/\s+/g,' ').trim()}
const audioUrlFor=t=>'https://dict.youdao.com/dictvoice?audio='+encodeURIComponent(t)+'&type=2';
function preloadAudio(w){
  const t=speakText(w);if(!t||audioCache.has(t))return audioCache.get(t);
  if(audioCache.size>160){const k=audioCache.keys().next().value;audioCache.delete(k)} // 防无限涨
  const a=new Audio();a.preload='auto';a.src=audioUrlFor(t);
  audioCache.set(t,a);return a;
}
function preloadMany(words,delay=0){ // 分批预加载，避免一口气几百个请求
  [...new Set((words||[]).map(x=>typeof x==='string'?x:x?.w).filter(Boolean))].slice(0,40)
    .forEach((w,i)=>setTimeout(()=>preloadAudio(w),delay+i*60));
}
function stopSpeak(){
  try{speechSynthesis.cancel()}catch{}
  if(curAudio){try{curAudio.pause();curAudio.currentTime=0}catch{}curAudio=null}
}
function ttsSpeak(t){
  try{
    const u=new SpeechSynthesisUtterance(t);u.lang='en-US';u.rate=1.1;u.pitch=1;
    if(enVoice)u.voice=enVoice;
    speechSynthesis.speak(u);
  }catch{toast('当前浏览器不支持发音')}
}
function speak(w,audioUrl){
  const t=speakText(w);if(!t)return;
  const seq=++speakSeq;stopSpeak(); // 连点直接切换，不排队
  const a=audioUrl?Object.assign(new Audio(audioUrl),{preload:'auto'}):preloadAudio(t);
  curAudio=a;a.playbackRate=1.12; // 真人音频再提一点速
  try{a.currentTime=0}catch{}
  let started=false;
  a.onplaying=()=>{started=true};
  const fallback=setTimeout(()=>{ // 音频迟迟不出声（弱网/接口慢）→ TTS 兜底，不干等
    if(seq===speakSeq&&!started){try{a.pause()}catch{}if(curAudio===a)curAudio=null;ttsSpeak(t)}
  },700);
  a.addEventListener('playing',()=>clearTimeout(fallback),{once:true});
  a.addEventListener('loadedmetadata',()=>{ // 有道对个别短语返回120B空音频，时长异常就切TTS
    if(seq===speakSeq&&a.duration&&a.duration<0.25){clearTimeout(fallback);try{a.pause()}catch{}ttsSpeak(t)}
  },{once:true});
  a.play().catch(()=>{clearTimeout(fallback);if(seq===speakSeq)ttsSpeak(t)});
}
/* 按下即播（不等 click 抬起）+ 悬停/触摸预取：列表、闪卡、默写、词典发音按钮统一走这里 */
document.addEventListener('pointerdown',e=>{
  const b=e.target.closest('[data-act="speak"],#flashSpeak,#dictSpeak,.dict-speak-btn,#dictSpeakOnly');
  if(!b)return;
  e.preventDefault();e.stopPropagation();
  if(b.id==='flashSpeak'){deck[cardIdx]&&speak(deck[cardIdx].w)}
  else if(b.id==='dictSpeak'){dictDeck[dictIdx]&&speak(dictDeck[dictIdx].w)}
  else if(b.classList.contains('dict-speak-btn'))speak(b.dataset.word,b.dataset.audio||undefined);
  else if(b.id==='dictSpeakOnly')speak(b.dataset.word||'');
  else{const tr=b.closest('tr');if(tr)speak(tr.dataset.w)}
  b._spokeAt=Date.now();
},true);
document.addEventListener('click',e=>{ // 吞掉 pointerdown 已播过的那次 click，防重播；键盘回车(detail=0)照常走原 handler
  const b=e.target.closest?.('[data-act="speak"],#flashSpeak,#dictSpeak,.dict-speak-btn,#dictSpeakOnly');
  if(b&&e.detail>0&&Date.now()-(b._spokeAt||0)<600){e.preventDefault();e.stopPropagation()}
},true);
document.addEventListener('pointerover',e=>{
  const b=e.target.closest?.('[data-act="speak"]');if(!b)return;
  const tr=b.closest('tr');if(tr)preloadAudio(tr.dataset.w);
},{passive:true});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function showView(name){
  $$('.view').forEach(v=>v.classList.toggle('active',v.id==='view-'+name));
  $$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  window.scrollTo({top:0,behavior:'smooth'});
  if(name==='home')renderHome();
  if(name==='fav')renderFav();
  if(name==='stats')renderStats();
}
$$('.nav-btn').forEach(b=>b.onclick=()=>showView(b.dataset.view));
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g)showView(g.dataset.go);const vg=e.target.closest('[data-view-go]');if(vg)showView(vg.dataset.viewGo)});

function persist(){save(LS.fav,[...fav]);save(LS.srs,srs);$('#favBadge').textContent=fav.size}
function markToday(){const days=load(LS.days,[]);if(!days.includes(todayStr())){days.push(todayStr());save(LS.days,days)}}
function stateOf(w){const s=srs[typeof w==='string'?w:keyOf(w)];if(!s)return'new';return s.level>=6?'mastered':'learning'}
function dueWords(){const t=todayStr();return WORDS.filter(w=>{const s=srs[keyOf(w)];return s&&s.level<6&&s.due<=t})}
function newWords(n){return WORDS.filter(w=>!srs[keyOf(w)]).slice(0,n)}
function learnedCount(){return WORDS.filter(w=>srs[keyOf(w)]).length}
function masteredCount(){return WORDS.filter(w=>stateOf(w)==='mastered').length}

/* 首页 */
function renderHome(){
  const due=dueWords(),fresh=newWords(20);
  const learned=learnedCount(),mastered=masteredCount();
  $('#todayDesc').textContent=`待复习 ${due.length} 词 · 新词 ${fresh.length} 词 · 已学 ${learned} / ${WORDS.length}，掌握 ${mastered}`;
  $('#todayBar').style.width=(WORDS.length?mastered/WORDS.length*100:0)+'%';
  const days=new Set(load(LS.days,[]));let streak=0,d=new Date();
  if(!days.has(todayStr()))d.setDate(d.getDate()-1);
  while(days.has(d.toISOString().slice(0,10))){streak++;d.setDate(d.getDate()-1)}
  $('#streakText').textContent=streak?`🔥 已连续打卡 ${streak} 天`:'今天背一组，开始打卡';
  $('#bookGrid').innerHTML=BOOKS.map((book,bi)=>{
    const total=book.units.reduce((a,u)=>a+u.words.length,0);
    const done=book.units.reduce((a,u)=>a+unitEntries(book,u).filter(w=>stateOf(w)==='mastered').length,0);
    return `<article class="book-card" style="animation-delay:${bi*0.06}s">
      <h3 class="font-display">${esc(book.name)}</h3>
      <p class="book-meta">3 个单元 · ${total} 词 · 已掌握 ${done}</p>
      ${book.units.map((u,ui)=>{
        const ud=unitEntries(book,u).filter(w=>stateOf(w)==='mastered').length;
        return `<button class="unit-btn" data-book="${bi}" data-unit="${ui}">
          <span><span class="u-name">${esc(u.name)}</span>${u.title?`<span class="u-title">${esc(u.title)}</span>`:''}</span>
          <span class="u-prog">${ud}/${u.words.length}</span></button>`}).join('')}
      <div class="progress-track book-progress"><div class="progress-bar" style="width:${total?done/total*100:0}%"></div></div>
    </article>`}).join('');
  $$('.unit-btn').forEach(b=>b.onclick=()=>openUnit(+b.dataset.book,+b.dataset.unit));
}
$('#startToday').onclick=()=>{
  const pool=[...dueWords(),...newWords(20)];
  if(!pool.length)return toast('今天的任务都完成了 🎉');
  startCards(pool.sort(()=>Math.random()-.5),'今日任务');
};
$('#homeSearch').addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.value.trim()){showView('dict');$('#dictSearch').value=e.target.value.trim();lookup(e.target.value.trim())}
});

/* 单元 */
function openUnit(bi,ui){
  const book=BOOKS[bi],unit=book.units[ui];curUnit={book,unit};
  $('#unitCrumb').textContent=`${book.name} · ${unit.name}`;
  $('#unitTitle').textContent=`${unit.name}${unit.title?' · '+unit.title:''}`;
  const entries=unitEntries(book,unit);
  $('#unitMeta').textContent=`${book.name} · ${unit.words.length} 词 · 已掌握 ${entries.filter(w=>stateOf(w)==='mastered').length}`;
  $('#sectionChips').innerHTML=['全部',...unit.sections].map((s,i)=>`<button class="chip${i===0?' active':''}" data-section="${esc(s)}">${esc(s)}</button>`).join('');
  $$('#sectionChips .chip').forEach(c=>c.onclick=()=>{
    $$('#sectionChips .chip').forEach(x=>x.classList.toggle('active',x===c));
    const list=c.dataset.section==='全部'?entries:entries.filter(w=>w.section===c.dataset.section);
    $('#unitTbody').innerHTML=list.map(rowHtml).join('');
  });
  $('#unitTbody').innerHTML=entries.map(rowHtml).join('');
  preloadMany(entries.slice(0,40)); // 进单元就预加载前40词音频，点音标即出声
  showView('unit');
}
function rowHtml(w){
  if(!w)return'';
  const st=stateOf(w),k=keyOf(w);
  const tag=st==='mastered'?'<span class="state-tag mastered">已掌握</span>':st==='learning'?'<span class="state-tag learning">复习中</span>':'';
  return `<tr class="${st==='mastered'?'mastered':''}" data-w="${esc(w.w)}" data-key="${esc(k)}">
    <td class="w-word">${esc(w.w)}${tag}<span class="w-src">${esc(w.book)} · ${esc(w.unit)}${w.section?' · '+esc(w.section):''}</span></td>
    <td class="w-phon">${w.p?'/'+esc(w.p)+'/':''}</td>
    <td class="w-tr">${esc(w.t)}</td>
    <td><div class="row-actions">
      <button class="mini-btn" data-act="speak" title="发音">🔊</button>
      <button class="mini-btn ${fav.has(k)?'faved':''}" data-act="fav" title="收藏">${fav.has(k)?'★':'☆'}</button>
    </div></td></tr>`;
}
function onRow(e){
  const btn=e.target.closest('[data-act]');if(!btn)return;
  const tr=btn.closest('tr'),w=tr.dataset.w,k=tr.dataset.key;
  if(btn.dataset.act==='speak')speak(w);
  if(btn.dataset.act==='fav'){fav.has(k)?fav.delete(k):fav.add(k);toast(fav.has(k)?'已收藏 '+w:'已移出生词本');persist();renderFav();
    if(curUnit&&$('#view-unit').classList.contains('active'))openUnitKeepSection()}
}
$('#unitTbody').onclick=onRow;$('#favTbody').onclick=onRow;
function openUnitKeepSection(){
  const bi=BOOKS.indexOf(curUnit.book),ui=curUnit.book.units.indexOf(curUnit.unit);
  const sec=$('#sectionChips .chip.active')?.dataset.section;
  openUnit(bi,ui);
  if(sec&&sec!=='全部')$$('#sectionChips .chip').find(c=>c.dataset.section===sec)?.click();
}
$('#unitFlash').onclick=()=>curUnit&&startCards(unitEntries(curUnit.book,curUnit.unit),`${curUnit.book.name} ${curUnit.unit.name}`);
$('#unitDictation').onclick=()=>curUnit&&startDictation(unitEntries(curUnit.book,curUnit.unit));

/* 闪卡 + SRS */
function startCards(pool,label){
  deck=[...pool];cardIdx=0;session={done:0,yes:0,mid:0,no:0};deckLabel=label;
  $('#cardCrumb').textContent=label;showView('cards');showCard();
}
function showCard(){
  const card=$('#flashCard');card.classList.remove('flipped','slide-out');
  const w=deck[cardIdx];
  if(!w){$('#flashWord').textContent='🎉';$('#flashPhon').textContent='这一组背完了';$('#flashTr').textContent='';$('#cardCounter').textContent='';return}
  $('#flashWord').textContent=w.w;$('#flashPhon').textContent=w.p?`/${w.p}/`:'';
  $('#flashWordBack').textContent=w.w;$('#flashTr').textContent=w.t;
  const s=srs[keyOf(w)];
  $('#flashNext').textContent=`${w.book} · ${w.unit}${w.section?' · '+w.section:''} · `+(s?`复习等级 ${Math.min(s.level,6)}/6 · 下次复习 ${s.due}`:'新词');
  $('#cardCounter').textContent=`${deckLabel} · 第 ${cardIdx+1} / ${deck.length} 张`;
  $('#cardBar').style.width=(cardIdx/deck.length*100)+'%';
  preloadMany(deck.slice(cardIdx,cardIdx+4)); // 当前+下3张闪卡音频预加载
  $('#sessionInfo').textContent=session.done?`本轮 ${session.done} 张：认识 ${session.yes} · 模糊 ${session.mid} · 不认识 ${session.no}`:'';
}
function grade(g){ // 0不认识 1模糊 2认识
  const w=deck[cardIdx];if(!w)return;
  const k=keyOf(w),s=srs[k]||{level:0,due:todayStr(),seen:0};
  if(g===2)s.level=Math.min(6,s.level+1);
  else if(g===1)s.level=Math.max(0,s.level);
  else{s.level=0;fav.add(k)}
  s.due=todayStr(s.level>=6?999:INTERVALS[Math.min(s.level,5)]);
  if(g===0)s.due=todayStr(1);
  s.seen=(s.seen||0)+1;srs[k]=s;
  session.done++;session[['no','mid','yes'][g]]++;
  markToday();persist();
  $('#flashCard').classList.add('slide-out');
  setTimeout(()=>{cardIdx++;if(cardIdx>=deck.length){toast(`背完了：认识 ${session.yes} · 模糊 ${session.mid} · 不认识 ${session.no}`);showView('home')}else showCard()},270);
}
$('#flashCard').onclick=e=>{if(e.target.id!=='flashSpeak')$('#flashCard').classList.toggle('flipped')};
$('#flashSpeak').onclick=e=>{e.stopPropagation();deck[cardIdx]&&speak(deck[cardIdx].w)};
$('#gradeNo').onclick=()=>grade(0);$('#gradeMid').onclick=()=>grade(1);$('#gradeYes').onclick=()=>grade(2);
$('#exitCards').onclick=()=>showView('home');
let touchX=null;
$('#flashCard').addEventListener('touchstart',e=>touchX=e.touches[0].clientX,{passive:true});
$('#flashCard').addEventListener('touchend',e=>{
  if(touchX===null)return;const dx=e.changedTouches[0].clientX-touchX;touchX=null;
  if(dx>70)grade(2);else if(dx<-70)grade(0);
},{passive:true});
document.addEventListener('keydown',e=>{
  if(!$('#view-cards').classList.contains('active')||e.target.matches('input,select'))return;
  if(e.code==='Space'){e.preventDefault();$('#flashCard').classList.toggle('flipped')}
  if(e.key==='ArrowRight')grade(2);
  if(e.key==='ArrowDown')grade(1);
  if(e.key==='ArrowLeft')grade(0);
});

/* 默写 */
function startDictation(pool){
  dictDeck=[...pool].sort(()=>Math.random()-.5).slice(0,20);dictIdx=0;dictScore={ok:0,total:0};
  showView('dictation');showDict();
}
function showDict(){
  const w=dictDeck[dictIdx];
  if(!w){$('#dictTr').textContent=`默写完成：${dictScore.ok}/${dictScore.total} 正确 🎉`;$('#dictPhon').textContent='';$('#dictCounter').textContent='';return}
  $('#dictCounter').textContent=`第 ${dictIdx+1} / ${dictDeck.length} 个 · 已对 ${dictScore.ok}`;
  $('#dictTr').textContent=w.t;$('#dictPhon').textContent=w.p?`/${w.p}/`:'';
  const inp=$('#dictInput');inp.value='';inp.className='';inp.disabled=false;inp.focus();
  $('#dictFeedback').textContent='';$('#dictNext').hidden=true;
  preloadMany(dictDeck.slice(dictIdx,dictIdx+3));
}
function checkDict(){
  const w=dictDeck[dictIdx];if(!w)return;
  const inp=$('#dictInput'),val=inp.value.trim().toLowerCase();
  dictScore.total++;
  if(val===w.w){dictScore.ok++;inp.className='correct';$('#dictFeedback').textContent='✓ 正确';$('#dictFeedback').style.color='var(--ok)'}
  else{inp.className='wrong';$('#dictFeedback').textContent=`✗ 正确答案：${w.w}`;$('#dictFeedback').style.color='var(--no)';fav.add(keyOf(w));persist()}
  inp.disabled=true;$('#dictNext').hidden=false;markToday();
}
$('#dictCheck').onclick=checkDict;
$('#dictInput').addEventListener('keydown',e=>{if(e.key==='Enter')$('#dictNext').hidden?checkDict():$('#dictNext').click()});
$('#dictNext').onclick=()=>{dictIdx++;showDict()};
$('#dictSpeak').onclick=()=>dictDeck[dictIdx]&&speak(dictDeck[dictIdx].w);

/* 生词本 */
function renderFav(){
  const list=WORDS.filter(w=>fav.has(keyOf(w)));
  $('#favTbody').innerHTML=list.map(rowHtml).join('');
  $('#favEmpty').hidden=list.length>0;
}
$('#favFlash').onclick=()=>{const list=WORDS.filter(w=>fav.has(keyOf(w)));list.length?startCards(list.sort(()=>Math.random()-.5),'生词本复习'):toast('生词本是空的')};
$('#exportFav').onclick=()=>{
  const text=WORDS.filter(w=>fav.has(keyOf(w))).map(w=>`${w.w}\t/${w.p}/\t${w.t}\t${w.book} ${w.unit}`).join('\n');
  text?navigator.clipboard?.writeText(text).then(()=>toast('已复制到剪贴板'),()=>toast('复制失败')):toast('生词本是空的');
};
$('#clearFav').onclick=()=>{if(fav.size&&confirm('清空生词本？')){fav.clear();persist();renderFav()}};

/* 进度 */
function renderStats(){
  const learned=learnedCount(),mastered=masteredCount();
  const days=load(LS.days,[]);
  $('#statGrid').innerHTML=[
    [WORDS.length,'总词数'],[learned,'已学'],[mastered,'已掌握'],[dueWords().length,'今日待复习'],
    [fav.size,'生词本'],[days.length,'累计打卡天']
  ].map(([n,l])=>`<div class="stat-card"><div class="stat-num">${n}</div><div class="stat-label">${l}</div></div>`).join('');
  $('#schedule').innerHTML=Array.from({length:7},(_,i)=>{
    const date=todayStr(i);
    const n=Object.entries(srs).filter(([k,s])=>BY_KEY.has(k)&&s.level<6&&(i===0?s.due<=date:s.due===date)).length;
    return `<div class="sched-day${i===0?' today':''}"><span class="muted">${i===0?'今天':date.slice(5)}</span><b>${n}</b><span class="muted">词待复习</span></div>`}).join('');
  const set=new Set(days);
  $('#calendar').innerHTML=Array.from({length:28},(_,i)=>{
    const date=todayStr(i-27);
    return `<div class="cal-day${set.has(date)?' done':''}${i===27?' today':''}" title="${date}"></div>`}).join('');
}

/* 词典：本地优先，API 兜底 */
async function lookup(qRaw){
  const q=qRaw.trim().toLowerCase();if(!q)return;
  const box=$('#dictResult');
  const exact=BY_WORD.get(q)||[];
  const localList=exact.length?exact:WORDS.filter(w=>w.t.includes(qRaw.trim())).slice(0,10);
  if(localList.length){
    box.innerHTML=localList.map(w=>entryHtml({word:w.w,phonetic:w.p,zh:w.t,
      src:`本地词库 · ${w.book} ${w.unit}${w.section?' · '+w.section:''}`,meanings:[]},keyOf(w))).join('');
    bindEntries(box);preloadMany(localList);return;
  }
  const cache=load(LS.dictCache,{});
  if(cache[q]){box.innerHTML=entryHtml(cache[q],dictKey(q));bindEntries(box);return}
  box.innerHTML='<p class="muted">本地词库没有，正在查在线词典…</p>';
  try{
    const res=await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(q));
    if(!res.ok)throw new Error(res.status);
    const data=await res.json();const e=data[0];
    const phonetic=(e.phonetics||[]).find(p=>p.text)?.text?.replace(/\//g,'')||'';
    const audio=(e.phonetics||[]).find(p=>p.audio)?.audio||'';
    let zh='';
    try{ // Google Translate 公开端点（免 key），失败再试 MyMemory
      const tr=await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q='+encodeURIComponent(q));
      const tj=await tr.json();zh=(tj?.[0]||[]).map(x=>x[0]).join('');
    }catch{}
    if(!zh||zh.toLowerCase()===q){
      try{
        const tr=await fetch('https://api.mymemory.translated.net/get?q='+encodeURIComponent(q)+'&langpair=en|zh-CN');
        const tj=await tr.json();zh=tj?.responseData?.translatedText||'';
        if(/MYMEMORY WARNING/i.test(zh))zh='';
      }catch{zh=''}
    }
    if(zh.toLowerCase()===q)zh='';
    const entry={word:e.word,phonetic,audio,zh,src:'在线词典',
      meanings:(e.meanings||[]).slice(0,4).map(m=>({pos:m.partOfSpeech,
        defs:(m.definitions||[]).slice(0,3).map(d=>({def:d.definition,ex:d.example||''}))}))};
    cache[q]=entry;save(LS.dictCache,cache);
    box.innerHTML=entryHtml(entry,dictKey(q));bindEntries(box);
  }catch{
    box.innerHTML=`<div class="dict-entry"><h3>${esc(q)}</h3>
      <p class="zh">本地词库没有这个词，在线词典也没查到（可能拼写有误或网络/API 暂时不可用）。</p>
      <p><button class="btn small ghost" id="dictSpeakOnly" data-word="${esc(q)}">🔊 听发音</button>
      <button class="btn small" id="dictAddOnly">☆ 加入生词本</button></p></div>`;
    $('#dictSpeakOnly').onclick=()=>speak(q);
    $('#dictAddOnly').onclick=()=>{fav.add(dictKey(q));persist();toast('已加入生词本')};
  }
}
function entryHtml(e,favKey){
  return `<div class="dict-entry">
    <h3>${esc(e.word)}</h3>${e.phonetic?`<span class="phon">/${esc(e.phonetic)}/</span>`:''}
    <span class="src">${esc(e.src)}</span>
    ${e.zh?`<p class="zh">${esc(e.zh)}</p>`:''}
    ${(e.meanings||[]).map(m=>`<p class="pos">${esc(m.pos)}</p><ul>${
      m.defs.map(d=>`<li>${esc(d.def)}${d.ex?`<br><span class="example">“${esc(d.ex)}”</span>`:''}</li>`).join('')}</ul>`).join('')}
    <p><button class="btn small ghost dict-speak-btn" data-word="${esc(e.word)}" data-audio="${esc(e.audio||'')}">🔊 发音</button>
    <button class="btn small dict-add-btn" data-key="${esc(favKey)}" data-word="${esc(e.word)}">${fav.has(favKey)?'★ 已在生词本':'☆ 加入生词本'}</button></p>
  </div>`;
}
function bindEntries(box){
  box.querySelectorAll('.dict-speak-btn').forEach(b=>b.onclick=()=>speak(b.dataset.word,b.dataset.audio||undefined));
  box.querySelectorAll('.dict-add-btn').forEach(b=>b.onclick=()=>{
    const k=b.dataset.key;
    fav.has(k)?fav.delete(k):fav.add(k);persist();
    b.textContent=fav.has(k)?'★ 已在生词本':'☆ 加入生词本';
    toast(fav.has(k)?'已加入生词本':'已移出生词本');
  });
}
let dictTimer;
$('#dictSearch').addEventListener('input',e=>{
  clearTimeout(dictTimer);
  const v=e.target.value.trim();if(!v){$('#dictResult').innerHTML='';return}
  dictTimer=setTimeout(()=>lookup(v),450);
});
$('#dictSearch').addEventListener('keydown',e=>{if(e.key==='Enter')lookup(e.target.value)});

/* 初始化 */
Promise.all([
  fetch('data/words.json').then(r=>r.json()),
  fetch('data/books.json').then(r=>r.json())
]).then(([words,booksData])=>{
  WORDS=words.map(w=>({...w,key:entryKey(w.book,w.unit,w.w)}));
  BY_KEY=new Map(WORDS.map(w=>[w.key,w]));
  BY_WORD=new Map();
  for(const w of WORDS){const k=w.w.toLowerCase();if(!BY_WORD.has(k))BY_WORD.set(k,[]);BY_WORD.get(k).push(w)}
  BOOKS=booksData.books;
  migrateLegacy();
  $('#totalCount').textContent=WORDS.length;
  persist();renderHome();
}).catch(()=>{$('#todayDesc').textContent='词表加载失败，请用本地服务器打开（不要直接双击文件）'});
