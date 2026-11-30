/* 試合詳細のページ：生配信（YouTube・Veo など）を埋め込み、上に配信グラフィック（スコアバグ・テロップ）を重ねる
   ・管理システムの ?api=bcpub（配信のリンクが登録された試合だけ。見るだけ）を3秒ごとに読む
   ・表示は「配信の遅れ」の秒数だけ遅らせる（映像は実際より遅れて映るため）。見る人が ±5秒 で合わせられる
   ・プレーヤーは書き換えない場所に置く（ページの再描画で映像が止まらないように）
   ・全画面は、映像とテロップをいっしょに（YouTube 自身の全画面ボタンでは、テロップが消えるため使わない） */
(function () {
  'use strict';
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
  var EMBASE = BASE + '../emblems/';
  var cur = null; // { mid, el, R, timer, delay, on }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var assets = null;
  function loadAssets() {
    if (assets) return Promise.resolve(assets);
    return Promise.all([
      fetch(EMBASE + 'index.json').then(function (r) { return r.json(); }).catch(function () { return {}; }),
      fetch(BASE + '../team-colors.json').then(function (r) { return r.json(); }).catch(function () { return {}; })
    ]).then(function (x) { assets = { emblems: x[0] || {}, colors: (x[1] && x[1].colors) || {} }; return assets; });
  }
  function css() {
    if (document.getElementById('bcLiveCss')) return;
    var l = document.createElement('link'); l.id = 'bcLiveCss'; l.rel = 'stylesheet'; l.href = BASE + 'bc.css?v=20261130b'; document.head.appendChild(l);
    var f = document.createElement('link'); f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:ital,wght@0,700;0,800;1,800&display=swap'; document.head.appendChild(f);
    var s = document.createElement('style');
    s.textContent = '.bcv{margin:16px 0 8px}.bcv .box{position:relative;aspect-ratio:16/9;background:#000;border-radius:var(--r-card,12px);overflow:hidden}' +
      '.bcv iframe{position:absolute;inset:0;width:100%;height:100%;border:0}.bcv .ov{position:absolute;inset:0;pointer-events:none;overflow:hidden}' +
      '.bcv .ov .bcStage{font-family:"Noto Sans JP",sans-serif}.bcv.off .ov{display:none}' +
      '.bcv .bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px;font-size:13px}.bcv .bar b{font:800 13px/1 var(--num,sans-serif);letter-spacing:.1em;color:#fff;background:var(--red-bg,#d62f3b);padding:4px 8px;border-radius:4px}' +
      '.bcv .bar button{border:1px solid var(--line,#dde3e9);background:var(--card,#fff);border-radius:999px;min-height:36px;padding:0 12px;font:inherit;font-weight:700;cursor:pointer;color:inherit}' +
      '.bcv .bar .dl{color:var(--muted,#5c6773)}.bcv .bar .sp{flex:1}.bcv .open{font-size:12px;color:var(--link,#1d6fa5)}' +
      '.bcv:fullscreen{background:#000;display:flex;flex-direction:column;justify-content:center;margin:0}.bcv:fullscreen .box{border-radius:0;max-height:100vh;width:min(100vw,177.78vh);margin:0 auto}.bcv:fullscreen .bar{display:none}';
    document.head.appendChild(s);
  }
  /* 埋め込みのURL：YouTube（watch・youtu.be・live・embed）は埋め込み用に直す。ほかはそのまま（Veo は「埋め込み用」のリンクを入れる） */
  function embedUrl(u) {
    var m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(u || '');
    if (m) return 'https://www.youtube.com/embed/' + m[1] + '?autoplay=1&mute=1&playsinline=1&rel=0&fs=0';
    return u;
  }
  function fit() {
    if (!cur) return;
    var box = cur.el.querySelector('.box'), st = cur.el.querySelector('.bcStage');
    var k = box.clientWidth / 1920; st.style.transform = 'scale(' + k + ')';
  }
  function poll() {
    if (!cur || document.hidden) return;
    var c = cur;
    BCAPI.get({ api: 'bcpub', match: c.mid }).then(function (v) {
      if (cur !== c || !v || !v.ok || !v.stream) return;
      if (!c.info) { c.info = v.info; c.R.setInfo(v.info, assets); }
      c.R.setView(v);
    }).catch(function () {});
  }
  function setDelay(c, sec) {
    c.delay = Math.max(0, Math.min(120, sec)); c.R.setDelay(c.delay * 1000);
    var d = c.el.querySelector('.dl'); if (d) d.textContent = 'テロップの遅れ ' + c.delay + '秒';
    try { localStorage.setItem('hsl.bcDelay.' + c.mid, String(c.delay)); } catch (e) {}
  }
  function close() {
    if (!cur) return;
    clearInterval(cur.timer); cancelAnimationFrame(cur.raf); cur.el.remove(); cur = null;
  }
  /* 開く：before の前に置く（before は書き換えられる中身。プレーヤーはその外） */
  function open(mid, before) {
    if (cur && cur.mid === mid) return;
    close();
    if (!mid || !before || typeof BCAPI === 'undefined') return;
    var token = {};
    cur = token;
    BCAPI.get({ api: 'bcpub', match: mid }).then(function (v) {
      if (cur !== token || !v || !v.ok || !v.stream || !v.stream.url) { if (cur === token) cur = null; return; }
      css();
      return loadAssets().then(function () {
        if (cur !== token) return;
        var el = document.createElement('section'); el.className = 'bcv'; el.setAttribute('aria-label', '生配信');
        var src = embedUrl(v.stream.url);
        el.innerHTML = '<div class="box"><iframe src="' + esc(src) + '" title="生配信" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="ov"><div class="bcStage"></div></div></div>' +
          '<div class="bar"><b>LIVE</b><button type="button" class="tg">テロップを消す</button><button type="button" class="m5">−5秒</button><span class="dl"></span><button type="button" class="p5">＋5秒</button><span class="sp"></span>' +
          '<button type="button" class="fs">全画面</button><a class="open" href="' + esc(v.stream.url) + '" target="_blank" rel="noopener">配信のページを開く ↗</a></div>';
        before.parentNode.insertBefore(el, before);
        var R = BCR.create(el.querySelector('.bcStage'), { emblemBase: EMBASE });
        var c = { mid: mid, el: el, R: R, info: v.info, delay: 0 };
        cur = c;
        R.setInfo(v.info, assets);
        var saved = null; try { saved = localStorage.getItem('hsl.bcDelay.' + mid); } catch (e) {}
        setDelay(c, saved != null ? Number(saved) : Number(v.stream.delay || 0));
        R.setView(v);
        el.querySelector('.tg').onclick = function () { var off = el.classList.toggle('off'); this.textContent = off ? 'テロップを出す' : 'テロップを消す'; };
        el.querySelector('.m5').onclick = function () { setDelay(c, c.delay - 5); };
        el.querySelector('.p5').onclick = function () { setDelay(c, c.delay + 5); };
        el.querySelector('.fs').onclick = function () { (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el); };
        fit(); addEventListener('resize', fit); document.addEventListener('fullscreenchange', function () { setTimeout(fit, 50); });
        if (window.ResizeObserver) new ResizeObserver(fit).observe(el.querySelector('.box'));
        c.timer = setInterval(poll, 3000);
        (function frame() { if (cur !== c) return; try { R.tick(); } catch (e) {} c.raf = requestAnimationFrame(frame); })();
      });
    }).catch(function () { if (cur === token) cur = null; });
  }
  window.HSL_BC = { open: open, close: close, embedUrl: embedUrl };
})();
