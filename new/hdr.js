/* すべてのページの共通部分（DESIGN.md 7-1・7-6）
 *  ・ヘッダー（ロゴ・メニュー・検索・マイクラブ）。画面の上に貼りつく
 *  ・大会の切り替え（トップ：ボタン／大会記録：リンク。ほかのページには出さない）
 *  ・スマホの下のメニュー（トップ・日程・順位・マイクラブ・メニュー）
 *  ・メニュー（全部のページと大会）・検索（クラブ・選手・会場・大会）・マイクラブ（この端末に保存）
 *  ・フッター
 *  使い方：<body> のすぐあとに <script src="./hdr.js"></script> を置き、hslChrome('./results.html') のように呼ぶ。
 *    第2引数 {switch:'tabs'|'links'|false}：大会の切り替えの形（省略：大会記録のページだけ 'links'）
 *  ページ側で #menu・#nav にクリックの処理を付けないこと（ここで付ける） */
(function(){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const GNAV=[['./','トップ'],['./results.html?tab=schedule','日程・結果'],['./results.html?tab=standings','順位表'],['./#calendar','カレンダー'],['./history.html','歴代成績'],['./news.html','お知らせ'],['./about.html','連盟について']];
  const SHORT={TOP:'北海道リーグ',SD:'札幌・道央ブロック',DN:'道南ブロック',DT:'道東・道北ブロック',BF:'ブロックリーグ決勝大会',SC:'全国社会人 北海道予選',CC:'全国クラブ 北海道予選',HC:'北海道選手権（天皇杯）'};
  const KIND={TOP:'リーグ',SD:'ブロック',DN:'ブロック',DT:'ブロック',BF:'決勝大会',SC:'カップ',CC:'カップ',HC:'カップ'};
  const KCOL={TOP:'var(--ink)',SD:'var(--logo-g)',DN:'var(--logo-g)',DT:'var(--logo-g)',BF:'var(--logo-b)',SC:'var(--logo-y)',CC:'var(--logo-y)',HC:'var(--logo-y)'};
  const ORDER=['TOP','SD','DN','DT','BF','SC','CC','HC'];
  const code=id=>String(id||'').split('-').pop();
  /* 小さな絵（線のアイコン）。色は文字の色 */
  const I={
    home:'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    cal:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    table:'<path d="M5 6h14M5 12h14M5 18h14"/><circle cx="3" cy="6" r=".5"/><circle cx="3" cy="12" r=".5"/><circle cx="3" cy="18" r=".5"/>',
    star:'<path d="M12 4l2.5 5.2 5.5.8-4 3.9.9 5.6-4.9-2.6-4.9 2.6.9-5.6-4-3.9 5.5-.8z"/>',
    menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
    search:'<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>',
    close:'<path d="M6 6l12 12M18 6L6 18"/>'
  };
  const ico=(k,fill)=>'<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+I[k]+'</svg>';

  /* ---------- データ（検索・マイクラブの選択で使う。一度読んだら使い回す） ---------- */
  const MEMO={};
  const getJSON=f=>fetch('../results/data/'+f,{cache:'no-cache'}).then(r=>r.ok?r.json():Promise.reject(new Error('HTTP '+r.status)));
  const comps=()=>MEMO.c||(MEMO.c=getJSON('competitions.json').then(d=>(d.competitions||[]).filter(c=>/^\d{4}-/.test(c.id))).catch(()=>[]));
  const comp=id=>MEMO[id]||(MEMO[id]=getJSON(encodeURIComponent(id)+'.json').catch(()=>null));
  let EMB=null;
  const embs=()=>EMB||(EMB=fetch('./emblems/index.json',{cache:'no-cache'}).then(r=>r.ok?r.json():{}).catch(()=>({})));
  /* いちばん新しい年度（試合が入っている年度。トップの season.js と同じ考え方） */
  async function season(){
    const cs=await comps(),ys=[...new Set(cs.map(c=>c.id.slice(0,4)))].sort().reverse();
    for(const y of ys){const ds=await Promise.all(cs.filter(c=>c.id.startsWith(y+'-')).map(c=>comp(c.id)));if(ds.some(d=>d&&(d.matches||[]).length))return y}
    return ys[0]||'';
  }
  async function crestHTML(t,cls){
    const e=await embs(),f=e[t.name]||e[t.univ]||e[t.short]||e[t.id];
    const ch=[...String(t.short||t.name||'').replace(/^北海道/,'')].slice(0,2).join('');
    return f?'<span class="crest img '+(cls||'xs')+'"><img src="./emblems/'+encodeURIComponent(f)+'" alt="" loading="lazy"></span>':'<span class="crest '+(cls||'xs')+'">'+esc(ch)+'</span>';
  }

  /* ---------- マイクラブ（この端末だけに保存。名前・連絡先などは保存しない） ---------- */
  const MY_KEY='hsl.myclub';
  const my={
    get(){try{const v=JSON.parse(localStorage.getItem(MY_KEY)||'null');return v&&v.id?v:null}catch(e){return null}},
    set(t){try{if(t)localStorage.setItem(MY_KEY,JSON.stringify({id:t.id,name:t.name||'',short:t.short||t.name||''}));else localStorage.removeItem(MY_KEY)}catch(e){}
      document.dispatchEvent(new CustomEvent('hsl:myclub',{detail:my.get()}));paintMy()},
    is(id){const m=my.get();return !!(m&&id&&m.id===id)}
  };
  function paintMy(){
    const m=my.get();
    document.querySelectorAll('[data-my-label]').forEach(el=>{el.textContent=m?(m.short||m.name):'マイクラブ'});
    document.querySelectorAll('a[data-my-link]').forEach(a=>{a.href=m?'./team.html?team='+encodeURIComponent(m.id):'#myclub'});
    document.documentElement.classList.toggle('has-my',!!m);
  }

  /* ---------- 重ねて出す画面（メニュー・検索・マイクラブの選択） ---------- */
  let lastFocus=null;
  function openLayer(id){
    lastFocus=document.activeElement;
    const el=document.getElementById(id);if(!el)return;
    el.hidden=false;document.documentElement.classList.add('layer-open');
    requestAnimationFrame(()=>el.classList.add('on'));
    const f=el.querySelector('input,button,a');if(f)setTimeout(()=>f.focus(),30);
  }
  function closeLayer(el){
    el=el||document.querySelector('.layer.on');if(!el)return;
    el.classList.remove('on');el.hidden=true;document.documentElement.classList.remove('layer-open');
    if(lastFocus&&lastFocus.focus)lastFocus.focus();
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')closeLayer();
    if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'')){e.preventDefault();openSearch()}
  });

  /* ---------- 検索 ---------- */
  // ひらがな→カタカナ・全角→半角・空白や記号を無視して比べる
  // 名前によく出る旧字体・異体字（淺井・髙橋・齋藤・﨑・澤・濱 など）は、ふだんの字として比べる
  const VAR={'淺':'浅','髙':'高','﨑':'崎','嵜':'崎','邊':'辺','邉':'辺','齋':'斎','齊':'斉','澤':'沢','濱':'浜','廣':'広','國':'国','櫻':'桜','惠':'恵','德':'徳','藏':'蔵','眞':'真','冨':'富','栁':'柳','靜':'静','瀨':'瀬','彌':'弥','實':'実','條':'条','壽':'寿','與':'与','團':'団','會':'会'};
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60)).replace(/./g,c=>VAR[c]||c).replace(/[\s・･.\-‐ー_()（）]/g,'');
  let IDX=null;
  function buildIndex(onStep){
    if(IDX)return IDX;
    const ix={comps:[],clubs:new Map(),players:new Map(),venues:new Map(),done:false};
    IDX=ix;
    (async()=>{
      const cs=await comps(),y=await season();
      cs.forEach(c=>ix.comps.push({k:norm(c.name+(SHORT[code(c.id)]||'')),c}));
      const cur=cs.filter(c=>c.id.startsWith(y+'-')),past=cs.filter(c=>!c.id.startsWith(y+'-'));
      for(const list of [cur,past]){
        await Promise.all(list.map(async c=>{
          const d=await comp(c.id);if(!d)return;
          const yy=c.id.slice(0,4),now=yy===y;
          (d.matches||[]).forEach(m=>{
            [m.home,m.away].forEach(t=>{if(!t||!t.id)return;const o=ix.clubs.get(t.id);
              if(!o||o.y<yy)ix.clubs.set(t.id,{t,y:yy,comp:now?(SHORT[code(c.id)]||''):(o&&o.comp)||'',k:norm([t.name,t.short,t.univ].join(' '))})});
            if(now&&m.venue){const v=ix.venues.get(m.venue)||{name:m.venue,k:norm(m.venue),ms:[]};v.ms.push({c,m});ix.venues.set(m.venue,v)}
          });
          (d.playerStats||[]).forEach(st=>(st.players||[]).forEach(p=>{
            if(!p.name||!st.team)return;const key=st.team.id+'|'+norm(p.name),o=ix.players.get(key);
            if(!o||o.y<yy)ix.players.set(key,{name:p.name,t:st.team,y:yy,comp:c.id,no:p.no,k:norm(p.name)});
          }));
        }));
        onStep&&onStep();
      }
      ix.done=true;onStep&&onStep();
    })().catch(()=>{ix.done=true;onStep&&onStep()});
    return ix;
  }
  async function drawSearch(){
    const box=document.getElementById('srchList'),q=norm(document.getElementById('srchQ').value);
    if(!IDX)buildIndex(()=>drawSearch());
    if(!q){box.innerHTML='<p class="hint">クラブ名・選手名・会場・大会名で探せます。<br>名字だけでも探せます（淺・髙 などの字のちがいも気にしなくてだいじょうぶです）。</p>'+await myPick('検索しなくても、ここからマイクラブを選べます');return}
    const hit=(o)=>o.k.includes(q);
    const clubs=[...IDX.clubs.values()].filter(hit).sort((a,b)=>b.y.localeCompare(a.y)).slice(0,8);
    const players=[...IDX.players.values()].filter(hit).sort((a,b)=>b.y.localeCompare(a.y)||a.name.localeCompare(b.name,'ja')).slice(0,12);
    const venues=[...IDX.venues.values()].filter(hit).slice(0,4);
    const cs=IDX.comps.filter(hit).slice(0,6);
    const sec=(h,items)=>items.length?'<h3>'+h+'</h3><ul>'+items.join('')+'</ul>':'';
    const today=new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
    const clubRows=await Promise.all(clubs.map(async o=>'<li><a href="./team.html?team='+encodeURIComponent(o.t.id)+'">'+await crestHTML(o.t,'sm')+'<span><b>'+esc(o.t.name)+'</b><small>'+esc(o.comp||o.y+'年度まで')+'</small></span></a>'+
      '<button class="pin'+(my.is(o.t.id)?' on':'')+'" data-pin="'+esc(o.t.id)+'" aria-label="'+esc(o.t.short||o.t.name)+'をマイクラブにする" title="マイクラブにする">'+ico('star',my.is(o.t.id))+'</button></li>'));
    const playerRows=await Promise.all(players.map(async o=>'<li><a href="./player.html?comp='+encodeURIComponent(o.comp)+'&team='+encodeURIComponent(o.t.id)+'&name='+encodeURIComponent(o.name)+'">'+await crestHTML(o.t,'sm')+'<span><b>'+esc(o.name)+'</b><small>'+esc((o.t.short||o.t.name)+'・'+o.y+'年度'+(o.no?'・背番号'+o.no:''))+'</small></span></a></li>'));
    const venueRows=venues.map(v=>{const ms=v.ms.slice().sort((a,b)=>String(a.m.date).localeCompare(String(b.m.date)));
      const nx=ms.find(x=>!x.m.score&&(x.m.date||'')>=today),ls=[...ms].reverse().find(x=>x.m.score),x=nx||ls;
      const href=x?'./results.html?comp='+encodeURIComponent(x.c.id)+(x.m.score?'&match='+encodeURIComponent(x.m.matchId):'&tab=schedule'):'./results.html';
      return '<li><a href="'+href+'"><span class="vi" aria-hidden="true">📍</span><span><b>'+esc(v.name)+'</b><small>'+v.ms.length+'試合'+(x?'・'+(nx?'次：':'最近：')+esc(String(x.m.date||'').slice(5).replace('-','/')+' '+(x.m.home?x.m.home.short:'')+' vs '+(x.m.away?x.m.away.short:'')):'')+'</small></span></a></li>'});
    const compRows=cs.map(o=>'<li><a href="./results.html?comp='+encodeURIComponent(o.c.id)+'"><span class="vi" style="--k:'+(KCOL[code(o.c.id)]||'var(--ink)')+'" aria-hidden="true"><i></i></span><span><b>'+esc(o.c.name)+'</b><small>'+esc(KIND[code(o.c.id)]||'')+'</small></span></a></li>');
    const html=sec('クラブ',clubRows)+sec('選手',playerRows)+sec('会場',venueRows)+sec('大会',compRows);
    box.innerHTML=html||(IDX.done?'<p class="hint">「'+esc(document.getElementById('srchQ').value)+'」は見つかりませんでした。字をへらすか、別の書き方で探してください。</p>':'<p class="hint">読み込み中…</p>');
    if(!IDX.done&&html)box.insertAdjacentHTML('beforeend','<p class="hint">過去の年度を読み込み中…</p>');
  }
  function openSearch(){openLayer('srch');drawSearch()}

  /* ---------- マイクラブを選ぶ（いまの年度のクラブ） ---------- */
  async function myPick(title){
    const cs=await comps(),y=await season(),list=cs.filter(c=>c.id.startsWith(y+'-')).sort((a,b)=>ORDER.indexOf(code(a.id))-ORDER.indexOf(code(b.id)));
    const seen=new Set(),groups=[];
    for(const c of list){const d=await comp(c.id);if(!d)continue;const ts=[];
      (d.matches||[]).forEach(m=>[m.home,m.away].forEach(t=>{if(t&&t.id&&!seen.has(t.id)){seen.add(t.id);ts.push(t)}}));
      if(ts.length)groups.push({c,ts:ts.sort((a,b)=>String(a.short||a.name).localeCompare(String(b.short||b.name),'ja'))})}
    const m=my.get();
    const rows=await Promise.all(groups.map(async g=>'<h3>'+esc(SHORT[code(g.c.id)]||g.c.name)+'</h3><div class="picks">'+
      (await Promise.all(g.ts.map(async t=>'<button class="pick'+(m&&m.id===t.id?' on':'')+'" data-pin="'+esc(t.id)+'" aria-pressed="'+(m&&m.id===t.id)+'">'+await crestHTML(t,'sm')+'<span>'+esc(t.short||t.name)+'</span></button>'))).join('')+'</div>'));
    PICK_T={};groups.forEach(g=>g.ts.forEach(t=>PICK_T[t.id]=t));
    return '<div class="mypick"><p class="hint">'+esc(title||'応援しているクラブを選ぶと、トップにそのクラブの次の試合・結果・順位が出ます。この端末だけに保存されます。')+'</p>'+
      (m?'<p class="cur">いまのマイクラブ：<b>'+esc(m.name)+'</b> <button class="btn sm" data-unpin="1">外す</button></p>':'')+rows.join('')+'</div>';
  }
  let PICK_T={};
  async function openMyPick(){
    openLayer('mysheet');
    const b=document.getElementById('myBody');b.innerHTML='<p class="hint">読み込み中…</p>';b.innerHTML=await myPick();
  }
  async function pin(id){
    let t=PICK_T[id];
    if(!t&&IDX){const o=IDX.clubs.get(id);t=o&&o.t}
    if(!t)return;
    my.set(my.is(id)?null:t);
    const open=document.querySelector('.layer.on');
    if(open&&open.id==='srch')drawSearch();
    if(open&&open.id==='mysheet'){document.getElementById('myBody').innerHTML=await myPick()}
  }

  /* ---------- 組み立て ---------- */
  window.hslChrome=function(cur,opt){
    const here=cur||'',o=opt||{};
    const sw=o.switch!==undefined?o.switch:(/results\.html/.test(location.pathname)?'links':false);
    const isTab=k=>(k==='top'&&here==='./')||(k==='sch'&&/tab=schedule/.test(here))||(k==='std'&&/tab=standings/.test(here));
    document.body.insertAdjacentHTML('afterbegin',
      '<a class="skip" href="#main">本文へ</a>'+
      '<header class="hd"><div class="wrap hrow">'+
        '<a class="brand" href="./"><span class="lg"><img src="./img/hsl-logo.svg" alt="" width="28" height="32"></span><span><b>北海道サッカーリーグ</b><small>HOKKAIDO SOCCER LEAGUE</small></span></a>'+
        '<nav class="gnav" id="nav" aria-label="メニュー">'+GNAV.map(([h,t])=>'<a href="'+h+'"'+(here===h?' aria-current="page"':'')+'>'+t+'</a>').join('')+'</nav>'+
        '<div class="hact">'+
          '<button class="ibtn" id="srchBtn" aria-label="検索（/ キー）" title="検索（/ キー）">'+ico('search')+'</button>'+
          '<a class="mybtn" data-my-link href="#myclub" aria-label="マイクラブ">'+ico('star',true)+'<span data-my-label>マイクラブ</span></a>'+
        '</div>'+
      '</div></header>'+
      (sw?'<nav class="cswitch" aria-label="大会の切り替え"><div class="wrap"><div class="bar" id="cswitch"'+(sw==='tabs'?' role="tablist"':'')+'><span class="sk" style="width:240px;height:20px;margin:8px"></span></div></div></nav>':''));
    // フッター・下のメニュー・重ねて出す画面（すぐ入れて、読み終わったらいちばん下へ移す）
    const tail=document.createElement('div');tail.id='hslTail';
    tail.innerHTML=
      '<footer class="ft dk"><div class="tri" aria-hidden="true"></div><div class="wrap in">'+
        '<div class="fb"><a class="brand" href="./"><span class="lg"><img src="./img/hsl-logo.svg" alt="" width="28" height="32"></span><span><b>北海道サッカーリーグ</b><small>HOKKAIDO SOCCER LEAGUE</small></span></a>'+
          '<p>日程・結果・記録は、連盟の大会運営システムと公式記録から自動で反映しています。</p><p id="updated"></p></div>'+
        '<nav aria-label="試合と記録"><b>試合と記録</b><a href="./results.html?tab=schedule">日程・結果</a><a href="./results.html?tab=standings">順位表</a><a href="./#calendar">カレンダー</a><a href="./history.html">歴代成績</a><a href="./referees.html">審判の担当</a></nav>'+
        '<nav aria-label="連盟"><b>連盟</b><a href="./news.html">お知らせ</a><a href="./about.html">連盟について</a><a href="#search" data-open="srch">検索</a><a href="#myclub" data-open="my">マイクラブを選ぶ</a></nav>'+
      '</div></footer>'+
      '<nav class="tabbar" aria-label="よく使うページ">'+
        '<a href="./"'+(isTab('top')?' aria-current="page"':'')+'>'+ico('home')+'<span>トップ</span></a>'+
        '<a href="./results.html?tab=schedule"'+(isTab('sch')?' aria-current="page"':'')+'>'+ico('cal')+'<span>日程</span></a>'+
        '<a href="./results.html?tab=standings"'+(isTab('std')?' aria-current="page"':'')+'>'+ico('table')+'<span>順位</span></a>'+
        '<a data-my-link href="#myclub">'+ico('star',true)+'<span data-my-label>マイクラブ</span></a>'+
        '<button id="menuBtn" aria-controls="menu">'+ico('menu')+'<span>メニュー</span></button>'+
      '</nav>'+
      '<div class="layer sheet" id="menu" hidden role="dialog" aria-modal="true" aria-label="メニュー"><div class="lbg" data-close></div><div class="lin">'+
        '<div class="lh"><b>メニュー</b><button class="ibtn" data-close aria-label="閉じる">'+ico('close')+'</button></div>'+
        '<button class="sfield" data-open="srch">'+ico('search')+'<span>クラブ・選手・会場を探す</span></button>'+
        '<div class="mgrid">'+GNAV.concat([['./referees.html','審判の担当']]).map(([h,t])=>'<a href="'+h+'"'+(here===h?' aria-current="page"':'')+'>'+t+'</a>').join('')+'</div>'+
        '<h3>大会</h3><div class="mcomps" id="menuComps"></div>'+
        '<h3>マイクラブ</h3><button class="btn" data-open="my">'+ico('star',true)+'<span>マイクラブを選ぶ・変える</span></button>'+
      '</div></div>'+
      '<div class="layer srch" id="srch" hidden role="dialog" aria-modal="true" aria-label="検索"><div class="lbg" data-close></div><div class="lin">'+
        '<div class="sbar">'+ico('search')+'<input id="srchQ" type="search" placeholder="クラブ・選手・会場・大会" autocomplete="off" enterkeyhint="search" aria-label="検索することば"><button class="ibtn" data-close aria-label="閉じる">'+ico('close')+'</button></div>'+
        '<div class="slist" id="srchList" aria-live="polite"></div>'+
      '</div></div>'+
      '<div class="layer sheet" id="mysheet" hidden role="dialog" aria-modal="true" aria-label="マイクラブを選ぶ"><div class="lbg" data-close></div><div class="lin">'+
        '<div class="lh"><b>マイクラブを選ぶ</b><button class="ibtn" data-close aria-label="閉じる">'+ico('close')+'</button></div><div id="myBody"></div>'+
      '</div></div>';
    document.body.appendChild(tail);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>document.body.appendChild(tail));
    paintMy();

    // クリックの処理（まとめて）
    document.addEventListener('click',e=>{
      const t=e.target;
      if(t.closest('[data-close]')){closeLayer(t.closest('.layer'));return}
      const op=t.closest('[data-open]');if(op){e.preventDefault();const w=op.dataset.open;closeLayer();if(w==='srch')openSearch();else if(w==='my')openMyPick();return}
      if(t.closest('#srchBtn')){openSearch();return}
      if(t.closest('#menuBtn')){openLayer('menu');fillMenuComps();return}
      const ml=t.closest('a[data-my-link]');if(ml&&!my.get()){e.preventDefault();openMyPick();return}
      const p=t.closest('[data-pin]');if(p){e.preventDefault();pin(p.dataset.pin);return}
      if(t.closest('[data-unpin]')){my.set(null);openMyPick();return}
    });
    let tm=0;document.getElementById('srchQ').addEventListener('input',()=>{clearTimeout(tm);tm=setTimeout(drawSearch,120)});
    if(location.hash==='#search')setTimeout(openSearch,50);

    // 大会の切り替え（大会記録のページ：リンク。いちばん新しい年度、URL の comp があればその年度）
    if(sw==='links'){
      const cq=new URLSearchParams(location.search).get('comp')||'';
      comps().then(cs=>{
        if(!cs.length)return;
        const y=(cq&&cs.some(c=>c.id===cq)?cq:cs[0].id).slice(0,4);
        const list=cs.filter(c=>c.id.startsWith(y+'-')).sort((a,b)=>ORDER.indexOf(code(a.id))-ORDER.indexOf(code(b.id)));
        document.getElementById('cswitch').innerHTML=list.map((c,i)=>{const k=code(c.id);
          return (i&&KIND[k]!==KIND[code(list[i-1].id)]?'<span class="sep" aria-hidden="true"></span>':'')+
            '<a href="./results.html?comp='+encodeURIComponent(c.id)+'"'+(c.id===cq?' aria-current="true"':'')+' style="--k:'+(KCOL[k]||'var(--ink)')+'"><i aria-hidden="true"></i>'+esc(SHORT[k]||c.name)+'</a>'}).join('');
        const on=document.querySelector('#cswitch [aria-current=true]');if(on)on.scrollIntoView({block:'nearest',inline:'center'});
      });
    }
  };
  async function fillMenuComps(){
    const el=document.getElementById('menuComps');if(!el||el.dataset.done)return;el.dataset.done=1;
    const cs=await comps(),y=await season();
    el.innerHTML=cs.filter(c=>c.id.startsWith(y+'-')).sort((a,b)=>ORDER.indexOf(code(a.id))-ORDER.indexOf(code(b.id)))
      .map(c=>'<a href="./results.html?comp='+encodeURIComponent(c.id)+'" style="--k:'+(KCOL[code(c.id)]||'var(--ink)')+'"><i aria-hidden="true"></i>'+esc(SHORT[code(c.id)]||c.name)+'</a>').join('');
  }
  // ページから使う：マイクラブ（HSL.my.get / set / is）・選ぶ画面・検索・エンブレム
  window.HSL={my,openMyPick,openSearch,crestHTML};
})();
