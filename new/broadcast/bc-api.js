/* 配信：管理システム（Apps Script）とのやりとり。overlay.html・control.html の両方で使う
   ・URL の ?api= があればそこへ（手元の試験用）。なければ本番の Webアプリ
   ・読むのは GET（fetch。だめなら JSONP）、操作は POST（本文は JSON の文字。合言葉は本文に入れる） */
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  var DEFAULT_API = 'https://script.google.com/macros/s/AKfycbyI3D4g0run3xLc1NGRmXsgTj53ddx3zd8zTVNBe5WVUorCHEDIb0uwCmekPGkGYp0/exec';
  var API = q.get('api') || DEFAULT_API;
  function url(params) { return API + (API.indexOf('?') >= 0 ? '&' : '?') + new URLSearchParams(params).toString(); }
  function jsonp(u) {
    return new Promise(function (ok, ng) {
      var cb = '__bc' + Math.random().toString(36).slice(2), s = document.createElement('script');
      var t = setTimeout(function () { done(); ng(new Error('timeout')); }, 8000);
      function done() { clearTimeout(t); try { delete window[cb]; } catch (e) { window[cb] = undefined; } s.remove(); }
      window[cb] = function (d) { done(); ok(d); };
      s.onerror = function () { done(); ng(new Error('load')); };
      s.src = u + '&callback=' + cb;
      document.head.appendChild(s);
    });
  }
  function get(params) {
    var u = url(params);
    return fetch(u, { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return jsonp(u); });
  }
  function post(params, body) {
    return fetch(url(params), { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' } })
      .then(function (r) { return r.json(); });
  }
  window.BCAPI = { API: API, q: q, get: get, post: post };
})();
