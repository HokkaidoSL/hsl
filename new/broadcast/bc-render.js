/* 配信グラフィックの部品（OverlayRenderer）。overlay.html（OBS）と操作画面のプレビューで同じものを使う
   部品：Scorebug・MatchClock・AdditionalTime・RedCardIndicator・GoalAnimation・GoalScorer・Yellow/Red/SecondYellow・
         Substitution・MatchStatus（KO/HT/SH/FT）・MatchPreview・Lineup・Stats・MatchEvents・HalfTimeScreen・FullTimeScreen
   ・時計は「開始時刻」から、その瞬間に計算する（通信が切れても進む）。サーバーとの時刻のずれ（skew）を足す
   ・演出は状態の中のキュー（start・dur）どおり。今の時刻にあたるものだけ出し、途中から見たときは途中から出す
   ・スコアの数字は、ゴールの演出が戻る 2.50秒までは前のスコア（BROADCAST_SOURCE 10-9） */
(function () {
  'use strict';
  var GOAL_TL = { expand: [0, 0.35], show: [0.20, 0.60], hide: [2.20, 2.50], retract: [2.50, 2.85] }; // 秒（2.85秒の中の割合で使う）
  var EVK = { goal: 1, scorer: 1, yellow: 1, red: 1, second: 1, sub: 1 }, MSK = { KO: 1, HT: 1, SH: 1, FT: 1 };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function ink(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff';
    var n = parseInt(m[1], 16), L = [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return (0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2]) > 0.42 ? '#151719' : '#FFFFFF';
  }
  var mmss = function (s) { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  function create(stage, opt) {
    opt = opt || {};
    var I = null, V = null, skew = 0, delay = 0, A = { emblems: {}, colors: {} };
    var live = {}; // いま出している演出の要素（キューID → 要素）
    var bigKey = '', bigV = -1, bigEl = null, bigStart = 0;
    stage.innerHTML =
      '<div class="bcBug off"><div class="bcClock bcNum"><span>00:00</span></div><div class="bcTeam h"><span></span></div>' +
      '<div class="bcScore bcNum"><span>0</span><i>-</i><span>0</span></div><div class="bcTeam a"><span></span></div></div>' +
      '<div class="bcAdd bcNum bcHide"></div><div class="bcReds h"></div><div class="bcReds a"></div><div class="bcTest bcHide">TEST</div>';
    var $ = function (s) { return stage.querySelector(s); };
    var bug = $('.bcBug'), clockEl = $('.bcClock span'), sc = stage.querySelectorAll('.bcScore span'), tH = $('.bcTeam.h'), tA = $('.bcTeam.a');
    var addEl = $('.bcAdd'), redH = $('.bcReds.h'), redA = $('.bcReds.a'), testEl = $('.bcTest');
    var setText = function (el, t) { if (el.textContent !== String(t)) el.textContent = t; };

    /* チーム：色（管理システム → team-colors.json → 予備）、エンブレム（new/emblems/index.json） */
    function team(side) {
      var t = (I && I[side]) || {}, c = t.color || A.colors[t.id] || '#5b6b7c';
      var file = A.emblems[t.club] || A.emblems[t.name] || A.emblems[t.short] || '';
      return { id: t.id, name: t.name || '', short: t.short || t.name || '', color: c, ink: ink(c), emblem: file ? (opt.emblemBase || '../emblems/') + file : '' };
    }
    function player(side, pid) { return ((I && I.players && I.players[side]) || []).filter(function (p) { return String(p.pid) === String(pid); })[0] || null; }
    function fit(el, max, min) {
      var s = el.firstElementChild || el, f = max; el.style.fontSize = f + 'px';
      while (f > min && s.scrollWidth > el.clientWidth - 24) { f -= 1; el.style.fontSize = f + 'px'; }
    }
    /* エンブレム。登録がないとき：ゴールの帯は略称で代わりに（10-4）、ほかの場所は出さない（名前がとなりにあるため） */
    function emblemHTML(t, cls, noAlt) { if (!t.emblem && noAlt) return ''; return t.emblem ? '<img class="' + (cls || '') + '" src="' + esc(t.emblem) + '" alt="" onerror="this.replaceWith(Object.assign(document.createElement(\'b\'),{textContent:' + esc(JSON.stringify(t.short.slice(0, 3))) + '}))">' : '<b>' + esc(t.short.slice(0, 3)) + '</b>'; }

    function setInfo(info, assets) {
      I = info; if (assets) A = assets;
      var h = team('home'), a = team('away');
      tH.style.setProperty('--c', h.color); tA.style.setProperty('--c', a.color);
      tH.firstElementChild.textContent = h.short; tA.firstElementChild.textContent = a.short;
      fit(tH, 28, 16); fit(tA, 28, 16);
      testEl.classList.toggle('bcHide', !info.test);
      bigV = -1;
    }
    /* delay：生配信の映像は実際より遅れて映るので、その分だけ表示を遅らせる（試合詳細のページ用。OBS は 0） */
    function setView(v) { if (!v || !v.ok) return; V = v; skew = v.now - Date.now() - delay; }
    function setDelay(ms) { if (V) skew += delay - ms; delay = ms; }

    function clockState(now) {
      var st = V.st, c = st.clock;
      if (!c.half) return { text: '00:00', add: '' };
      if (st.phase === 'HALF_TIME') return { text: 'HT', add: '' };
      if (st.phase === 'FULL_TIME') return { text: 'FT', add: '' };
      var base = c.half === 2 ? st.halfLen : 0, end = c.stoppedAt || c.pausedAt || now;
      var el = Math.max(base, base + (end - c.startAt) / 1000 + (c.adj || 0)), lim = c.half * st.halfLen;
      return { text: mmss(Math.min(el, lim)), add: el > lim ? '+' + mmss(el - lim) : '' };
    }
    function activeCues(now) { return V.st.cues.filter(function (q) { return q.dur > 0 && q.start <= now && now < q.start + q.dur; }); }

    /* ── 演出：要素を作り、Web Animations で「途中から」でも同じ時刻に合わせる ── */
    function animate(el, frames, dur, startAt, now) { try { return el.animate(frames, { duration: dur, delay: -(now - startAt), fill: 'both', easing: 'linear' }); } catch (e) { return null; } }
    function goalEl(q, now) {
      var t = team(q.data.team || 'home'), el = document.createElement('div');
      el.className = 'bcGoal'; el.style.setProperty('--c', t.color); el.style.setProperty('--ink2', t.ink);
      el.innerHTML = '<div class="row"><span class="em">' + emblemHTML(t) + '</span><span class="tx">GOAL!!</span></div><i class="sweep"></i>';
      bug.appendChild(el);
      var D = q.dur, k = function (s) { return Math.min(1, s * 1000 / D * (D / 2850)); }; // 2.85秒の時刻を、長さに合わせた割合に
      animate(el, [{ offset: 0, clipPath: 'inset(0 100% 0 0)' }, { offset: k(0.35), clipPath: 'inset(0 0% 0 0)' }, { offset: k(2.50), clipPath: 'inset(0 0% 0 0)' }, { offset: 1, clipPath: 'inset(0 100% 0 0)' }], D, q.start, now);
      animate(el.querySelector('.row'), [{ offset: 0, opacity: 0, transform: 'translateX(-28px)' }, { offset: k(0.20), opacity: 0, transform: 'translateX(-28px)' }, { offset: k(0.60), opacity: 1, transform: 'translateX(0)' },
        { offset: k(2.20), opacity: 1, transform: 'translateX(0)' }, { offset: k(2.50), opacity: 0, transform: 'translateX(18px)' }, { offset: 1, opacity: 0, transform: 'translateX(18px)' }], D, q.start, now);
      animate(el.querySelector('.sweep'), [{ offset: 0, transform: 'translateX(0)' }, { offset: k(0.60), transform: 'translateX(0)' }, { offset: k(1.40), transform: 'translateX(640px)' }, { offset: 1, transform: 'translateX(640px)' }], D, q.start, now);
      return el;
    }
    function evEl(q, now) {
      var d = q.data || {}, side = d.team || 'home', t = team(side), pt = team(d.playerTeam || side), el = document.createElement('div');
      var head = { scorer: d.kind === 'og' ? 'OWN GOAL' : d.kind === 'pk' ? 'GOAL（PK）' : 'GOAL', yellow: 'YELLOW CARD', red: 'RED CARD', second: 'SECOND YELLOW CARD', sub: 'SUBSTITUTION' }[q.kind] || '';
      var topBg = { scorer: t.color, yellow: 'var(--bc-yellow)', red: 'var(--bc-red)', second: 'var(--bc-red)', sub: t.color }[q.kind];
      var topInk = { scorer: t.ink, yellow: '#151719', red: '#fff', second: '#fff', sub: t.ink }[q.kind];
      var icon = { scorer: '<i class="ball"></i>', yellow: '<i class="bcCard y"></i>', red: '<i class="bcCard r"></i>', second: '<span class="bcCard2"><i class="bcCard y"></i><i class="bcCard r"></i></span>' }[q.kind] || '';
      el.className = 'bcEv ' + q.kind;
      el.style.setProperty('--tc', topBg); el.style.setProperty('--tci', topInk); el.style.setProperty('--c', pt.color);
      var top = '<div class="top"><span>' + esc(head) + (q.kind === 'sub' ? '　' + esc(t.name) : '') + '</span><span class="tm bcNum">' + esc(d.label || '') + '</span></div>';
      if (q.kind === 'sub') {
        el.innerHTML = top + '<div class="bot"><div class="ln"><span class="ar in">▲ IN</span><span class="no bcNum">' + esc(d.no2) + '</span><b>' + esc(d.name2) + '</b></div>' +
          '<div class="ln"><span class="ar out">▼ OUT</span><span class="no bcNum">' + esc(d.no) + '</span><b>' + esc(d.name) + '</b></div></div>';
      } else {
        el.innerHTML = top + '<div class="bot"><span class="ic">' + icon + '</span><span class="no bcNum">' + esc(d.no || '') + '</span><span class="who"><small>' + esc(pt.name) + (d.kind === 'og' ? '（オウンゴール）' : '') + '</small><b>' + esc(d.name || '') + '</b></span></div>';
      }
      stage.appendChild(el);
      var D = q.dur, a = Math.min(0.45, 300 / D);
      animate(el, [{ offset: 0, clipPath: 'inset(0 0 100% 0)' }, { offset: a, clipPath: 'inset(0 0 0% 0)' }, { offset: 1 - a, clipPath: 'inset(0 0 0% 0)' }, { offset: 1, clipPath: 'inset(0 0 100% 0)' }], D, q.start, now);
      return el;
    }
    function scorersHTML(upToHalf) {
      var out = { home: [], away: [] };
      V.st.events.filter(function (e) { return e.type === 'goal' && e.status !== 'cancelled' && (!upToHalf || e.half <= upToHalf); })
        .sort(function (x, y) { return x.half - y.half || x.sec - y.sec; }).forEach(function (e) {
          var side = e.kind === 'og' ? (e.team === 'home' ? 'away' : 'home') : e.team, p = player(side, e.pid);
          out[e.team].push(esc(p ? p.name : '') + ' ' + esc(e.label) + (e.kind === 'pk' ? '（PK）' : e.kind === 'og' ? '（OG）' : ''));
        });
      return out;
    }
    function msEl(q, now) {
      var h = team('home'), a = team('away'), s = (q.data && q.data.score) || V.d.score, el = document.createElement('div');
      var title = { KO: 'KICK OFF', HT: 'HALF TIME', SH: 'SECOND HALF', FT: 'FULL TIME' }[q.kind];
      var gl = (q.kind === 'HT' || q.kind === 'FT') ? scorersHTML(q.kind === 'HT' ? 1 : 0) : null;
      el.className = 'bcMs'; el.style.setProperty('--hc', h.color); el.style.setProperty('--ac', a.color);
      el.innerHTML = '<div class="hd"><span>' + esc(I.match.comp) + '　' + esc(I.match.round) + '</span><b>' + title + '</b></div>' +
        '<div class="mid"><div class="tm h"><span>' + esc(h.name) + '</span>' + emblemHTML(h, '', 1) + '</div><div class="sc bcNum">' + s.home + '<i>-</i>' + s.away + '</div><div class="tm a"><span>' + esc(a.name) + '</span>' + emblemHTML(a, '', 1) + '</div></div>' +
        (gl && (gl.home.length || gl.away.length) ? '<div class="gl"><div class="h">' + gl.home.join('<br>') + '</div><div></div><div>' + gl.away.join('<br>') + '</div></div>' : '');
      stage.appendChild(el);
      var D = q.dur, b = Math.min(0.45, 400 / D);
      animate(el, [{ offset: 0, transform: 'translateY(140%)', opacity: 0 }, { offset: b, transform: 'translateY(0)', opacity: 1 }, { offset: 1 - b, transform: 'translateY(0)', opacity: 1 }, { offset: 1, transform: 'translateY(140%)', opacity: 0 }], D, q.start, now);
      return el;
    }

    /* ── 大きな画面（ハーフタイム・試合終了・試合前） ── */
    function statsOf(mode) { return mode === 'HT' ? V.stats['1'] : V.stats.all; }
    function screens(big) {
      var has = { stats: true, events: V.st.events.some(function (e) { return e.status !== 'cancelled' && (big.mode !== 'HT' || e.half === 1); }),
        lineups: ((I.players || {}).home || []).length + ((I.players || {}).away || []).length > 0, wait: true, final: true, preview: true };
      return (big.order || []).filter(function (k) { return has[k]; });
    }
    function bigNow(now) {
      var big = V.st.show.big; if (!big || now < big.startAt) return null;
      var list = screens(big); if (!list.length) return null;
      if (big.fixed && list.indexOf(big.fixed) >= 0) return { key: big.fixed, mode: big.mode, list: list, i: list.indexOf(big.fixed), start: big.startAt };
      if (big.fixed) return null;
      var dur = list.map(function (k) { return (V.st.dur[k === 'final' ? 'stats' : k === 'preview' ? 'lineups' : k] || 10) * 1000; });
      var total = dur.reduce(function (x, y) { return x + y; }, 0), t = (now - big.startAt) % total, i = 0, acc = 0;
      if (!big.auto) return { key: list[0], mode: big.mode, list: list, i: 0, start: big.startAt };
      while (i < list.length - 1 && t >= acc + dur[i]) { acc += dur[i]; i++; }
      return { key: list[i], mode: big.mode, list: list, i: i, start: now - (t - acc) };
    }
    function vsHTML(score) {
      var h = team('home'), a = team('away');
      return '<div class="vs"><div class="t h"><span>' + esc(h.name) + '</span>' + emblemHTML(h, '', 1) + '</div><div class="s bcNum">' + (score ? score.home + '<i>-</i>' + score.away : 'VS') + '</div><div class="t a"><span>' + esc(a.name) + '</span>' + emblemHTML(a, '', 1) + '</div></div>';
    }
    var STAT_ROWS = [['shots', 'SHOTS'], ['sot', 'SHOTS ON TARGET'], ['ck', 'CORNER KICKS'], ['fk', 'FREE KICKS'], ['fouls', 'FOULS'], ['offside', 'OFFSIDES'], ['saves', 'SAVES'], ['poss', 'POSSESSION %'], ['pass', 'PASS ACCURACY %'], ['yellow', 'YELLOW CARDS'], ['red', 'RED CARDS']];
    function bigHTML(b, now) {
      var h = team('home'), a = team('away'), m = I.match, score = V.d.score;
      var dots = b.list.length > 1 ? '<div class="dots">' + b.list.map(function (k, i) { return '<i class="' + (i === b.i ? 'on' : '') + '"></i>'; }).join('') + '</div>' : '';
      var ttl = function (t, sub) { return '<div class="band"></div>' + dots + '<div class="ttl"><b>' + t + '</b><span>' + esc(sub || (m.comp + '　' + m.round)) + '</span></div>'; };
      if (b.key === 'stats') {
        var S = statsOf(b.mode), rows = STAT_ROWS.filter(function (r) { return S.home[r[0]] != null && S.away[r[0]] != null; });
        return ttl(b.mode === 'HT' ? 'HALF TIME STATS' : 'FULL TIME STATS') + vsHTML(score) + '<div class="body">' + rows.map(function (r) {
          var x = Number(S.home[r[0]]), y = Number(S.away[r[0]]), tot = x + y;
          var bar = tot > 0 ? '<i style="flex:' + x + ';background:' + h.color + '"></i><i style="flex:' + y + ';background:' + a.color + '"></i>' : '<i class="n"></i>';
          return '<div class="bcStat"><span class="v bcNum">' + x + '</span><div class="c"><span>' + r[1] + '</span><div class="bar">' + bar + '</div></div><span class="v bcNum">' + y + '</span></div>';
        }).join('') + '</div>';
      }
      if (b.key === 'events') {
        var ev = V.st.events.filter(function (e) { return e.status !== 'cancelled' && (b.mode !== 'HT' || e.half === 1); }).sort(function (x, y) { return x.half - y.half || x.sec - y.sec; });
        var per = 9, pages = Math.max(1, Math.ceil(ev.length / per)), pg = Math.floor((now - b.start) / 5000) % pages;
        var icon = function (e) { return e.type === 'goal' ? '<i class="ball" style="display:inline-block;width:24px;height:24px;border-radius:50%;background:#fff"></i>' : e.type === 'yellow' ? '<i class="bcCard y" style="width:16px;height:22px"></i>' : e.type === 'red' ? '<i class="bcCard r" style="width:16px;height:22px"></i>' : e.type === 'second' ? '<span class="bcCard2" style="transform:scale(.75)"><i class="bcCard y"></i><i class="bcCard r"></i></span>' : '<span style="color:var(--bc-in);font:700 20px var(--font-bc)">⇅</span>'; };
        var line = function (e) {
          var side = e.type === 'goal' && e.kind === 'og' ? (e.team === 'home' ? 'away' : 'home') : e.team, p = player(side, e.pid), p2 = player(side, e.pid2);
          var who = e.type === 'sub' ? '<span class="n">' + esc(p2 ? p2.no : '') + '</span><b>' + esc(p2 ? p2.name : '') + '</b><span class="n">↔ ' + esc(p ? p.no : '') + '</span>' : '<span class="n">' + esc(p ? p.no : '') + '</span><b>' + esc(p ? p.name : '') + (e.kind === 'og' ? '（OG）' : e.kind === 'pk' ? '（PK）' : '') + '</b>';
          var cell = icon(e) + who;
          return '<div class="h">' + (e.team === 'home' ? cell : '') + '</div><div class="m">' + esc(e.label) + '</div><div>' + (e.team === 'away' ? cell : '') + '</div>';
        };
        return ttl('MATCH EVENTS') + vsHTML(score) + '<div class="body"><div class="bcList">' + ev.slice(pg * per, pg * per + per).map(line).join('') + '</div></div>';
      }
      if (b.key === 'lineups') {
        var col = function (side) {
          var t = team(side), ps = (I.players || {})[side] || [], act = V.st.events.filter(function (e) { return e.status !== 'cancelled'; });
          var mark = function (p) {
            var s = '';
            act.forEach(function (e) {
              var es = e.type === 'goal' && e.kind === 'og' ? (e.team === 'home' ? 'away' : 'home') : e.team;
              if (es !== side) return;
              if (e.type === 'goal' && e.pid === p.pid) s += '<i class="ball" style="display:inline-block;width:16px;height:16px;border-radius:50%;background:#fff"></i>';
              if (e.type === 'yellow' && e.pid === p.pid) s += '<i class="mini" style="background:var(--bc-yellow)"></i>';
              if ((e.type === 'red' || e.type === 'second') && e.pid === p.pid) s += '<i class="mini" style="background:var(--bc-red)"></i>';
              if (e.type === 'sub' && e.pid === p.pid) s += '<span style="color:var(--bc-out)">▼' + esc(e.label) + '</span>';
              if (e.type === 'sub' && e.pid2 === p.pid) s += '<span style="color:var(--bc-in)">▲' + esc(e.label) + '</span>';
            });
            return s;
          };
          var li = function (p) { return '<li><span class="n bcNum">' + esc(p.no) + '</span><span class="p">' + esc(p.pos) + '</span><span>' + esc(p.name) + (p.cap ? ' (C)' : '') + '</span><span class="ic">' + mark(p) + '</span></li>'; };
          var st = ps.filter(function (p) { return p.starter; }), bn = ps.filter(function (p) { return !p.starter; });
          return '<div style="--c:' + t.color + '"><h4>' + emblemHTML(t, '', 1) + esc(t.name) + '</h4><ul>' + (st.length ? st : ps).map(li).join('') + '</ul>' +
            (st.length && bn.length ? '<div class="sb">SUBSTITUTES</div><ul>' + bn.map(li).join('') + '</ul>' : '') + '</div>';
        };
        return ttl(b.mode === 'PRE' ? 'STARTING LINEUPS' : 'CURRENT LINEUPS') + '<div class="body"><div class="bcLu">' + col('home') + col('away') + '</div></div>';
      }
      if (b.key === 'wait') return ttl('HALF TIME') + vsHTML(score) + '<div class="wait"><b>SECOND HALF COMING UP</b></div>';
      if (b.key === 'final') {
        var gl = scorersHTML(0);
        return ttl('FINAL RESULT') + vsHTML(score) + '<div class="body"><div class="bcList">' + (gl.home.length || gl.away.length ? '<div class="h">' + gl.home.join('<br>') + '</div><div class="m">GOALS</div><div>' + gl.away.join('<br>') + '</div>' : '') + '</div></div>';
      }
      if (b.key === 'preview') {
        return ttl('MATCH PREVIEW', m.comp) + vsHTML(null) + '<div class="meta">' + [m.round, m.date && m.date.replace(/-/g, '.'), m.kickoff && 'KICK OFF ' + m.kickoff, m.venue].filter(Boolean).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</div>';
      }
      return '';
    }

    /* ── 毎フレーム（時計・演出の出し入れ） ── */
    function tick() {
      if (!V || !I) return;
      var now = Date.now() + skew, st = V.st, show = st.show;
      stage.style.visibility = show.hideAll ? 'hidden' : '';
      var act = activeCues(now), ms = act.filter(function (q) { return MSK[q.kind]; })[0];
      var bigB = ms && (ms.kind === 'HT' || ms.kind === 'FT') ? null : bigNow(now);
      var bugOn = show.bug && !bigB && !(ms && (ms.kind === 'HT' || ms.kind === 'FT')) && st.phase !== 'PRE_MATCH';
      bug.classList.toggle('off', !bugOn);
      // 時計・追加の経過
      var c = clockState(now); setText(clockEl, c.text);
      var addOn = bugOn && !!c.add; addEl.classList.toggle('bcHide', !addOn); if (c.add) setText(addEl, c.add);
      // スコア：まだ明かしていないゴールがあれば、その前のスコア
      var pend = st.cues.filter(function (q) { return q.kind === 'goal' && q.dur > 0 && q.start + q.dur * (2500 / 2850) > now; }).sort(function (x, y) { return x.start - y.start; })[0];
      var s = pend ? pend.data.scoreBefore : V.d.score;
      setText(sc[0], s.home); setText(sc[1], s.away);
      // 退場（常時表示）
      var redsHTML = function (n) { var o = ''; for (var i = 0; i < n; i++) o += '<i></i>'; return o; };
      [[redH, V.d.reds.home], [redA, V.d.reds.away]].forEach(function (x) { var hh = bugOn ? redsHTML(x[1]) : ''; if (x[0].innerHTML !== hh) x[0].innerHTML = hh; });
      var below = addOn || (bugOn && (V.d.reds.home || V.d.reds.away));
      var evTop = (48 + 64 + (below ? 46 : 8)) + 'px';
      // 演出の出し入れ
      var want = {};
      act.forEach(function (q) {
        if (q.kind === 'goal' && !bugOn) return;
        if (EVK[q.kind] && q.kind !== 'goal' && (bigB || (ms && (ms.kind === 'HT' || ms.kind === 'FT')))) return; // 大きな画面の上には出さない
        want[q.id] = q;
      });
      Object.keys(live).forEach(function (id) { if (!want[id]) { live[id].remove(); delete live[id]; } });
      Object.keys(want).forEach(function (id) {
        var q = want[id];
        if (!live[id]) live[id] = q.kind === 'goal' ? goalEl(q, now) : EVK[q.kind] ? evEl(q, now) : msEl(q, now);
        if (EVK[q.kind] && q.kind !== 'goal') live[id].style.top = evTop;
      });
      // 大きな画面
      var key = bigB ? bigB.mode + ':' + bigB.key + ':' + (bigB.key === 'events' ? Math.floor((now - bigB.start) / 5000) : '') : '';
      if (!bigB) { if (bigEl) { bigEl.remove(); bigEl = null; bigKey = ''; } }
      else if (key !== bigKey || V.v !== bigV) {
        var fresh = key !== bigKey;
        if (!bigEl) { bigEl = document.createElement('div'); bigEl.className = 'bcBig'; stage.appendChild(bigEl); }
        bigEl.innerHTML = bigHTML(bigB, now); bigKey = key; bigV = V.v;
        if (fresh) { try { bigEl.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' }); } catch (e) {} }
      }
    }
    return { setInfo: setInfo, setView: setView, setDelay: setDelay, tick: tick, team: team, now: function () { return Date.now() + skew; } };
  }
  /* 1920×1080 を画面の大きさに合わせて縮める（OBS は 1920×1080 なので等倍） */
  function fitStage(stage) {
    var f = function () { var k = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = 'scale(' + k + ')'; };
    f(); addEventListener('resize', f);
  }
  window.BCR = { create: create, fitStage: fitStage, ink: ink, mmss: mmss };
})();
