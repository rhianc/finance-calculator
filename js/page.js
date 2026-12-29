(function (root) {
  'use strict';

  // Shared by the pages: rows that open, the one-line answer beside each, and libraries fetched only when used.
  var CHART = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';
  var KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/';
  var loading = {};
  var drawers = {};

  function $(id) { return document.getElementById(id); }

  function script(src) {
    if (!loading[src]) loading[src] = new Promise(function (done, fail) {
      var el = document.createElement('script');
      el.src = src;
      el.onload = done;
      el.onerror = function () { delete loading[src]; el.remove(); fail(new Error('Could not load ' + src)); };
      document.head.appendChild(el);
    });
    return loading[src];
  }

  // Runs `draw` once Chart.js is here. Offline, the numbers still show and the chart stays blank.
  function chart(draw) {
    if (typeof Chart !== 'undefined') draw();
    else script(CHART).then(draw, function () {});
  }

  function isOpen(id) { return !!($(id) && $(id).open); }

  // `draw` runs when the row opens. The page calls it again, through `redraw`, when the numbers change.
  function onOpen(id, draw) {
    drawers[id] = draw;
    $(id).addEventListener('toggle', function () { if ($(id).open) draw(); });
  }

  function redraw() { Object.keys(drawers).forEach(function (id) { if (isOpen(id)) drawers[id](); }); }

  function answer(id, text, tone) {
    var el = $(id + '-a');
    el.textContent = text;
    el.className = 'a' + (tone ? ' ' + tone : '');
  }

  function bar(id, slices) {
    $(id).replaceChildren.apply($(id), slices.map(function (slice) {
      var part = document.createElement('span');
      part.style.flexGrow = slice.value;
      part.style.background = slice.color;
      part.title = slice.label;
      return part;
    }));
  }

  // Numbers the page fills in itself. A link carries only the ones you changed.
  var filled = {};
  var plain = function (el) { return el.value.replace(/,/g, ''); };
  var links = {
    start: function (ids) { ids.forEach(function (id) { filled[id] = plain($(id)); }); },
    look: function () { var now = {}; Object.keys(filled).forEach(function (id) { now[id] = plain($(id)); }); return now; },
    // After an edit to `typed`, anything else that moved was filled in again by the page.
    settle: function (before, typed) {
      Object.keys(filled).forEach(function (id) { if (id !== typed && plain($(id)) !== before[id]) filled[id] = plain($(id)); });
    },
    write: function (params) {
      Object.keys(filled).forEach(function (id) {
        var now = plain($(id));
        if (now !== '' && now !== filled[id] && (isNaN(now) || Number(now) !== Number(filled[id]))) params.set(id, now);
      });
    },
    read: function (money) {
      var q = new URLSearchParams(location.search);
      if (q.get('share') !== '1') return;
      Object.keys(filled).forEach(function (id) {
        var el = $(id);
        if (!q.has(id)) return;
        if (el.tagName === 'SELECT') {
          if ([].some.call(el.options, function (o) { return o.value === q.get(id); })) el.value = q.get(id);
        } else if (q.get(id) !== '' && isFinite(Number(q.get(id)))) {
          if (money.indexOf(id) !== -1) el.value = Number(q.get(id)).toLocaleString('en-US');
          else el.value = String(Number(q.get(id)));
        }
      });
    }
  };

  // Links such as <a href="#carry"> open the row they point at.
  document.addEventListener('click', function (event) {
    var link = event.target.closest ? event.target.closest('a[href^="#"]') : null;
    var row = link && $(link.getAttribute('href').slice(1));
    if (!row || row.tagName !== 'DETAILS') return;
    event.preventDefault();
    row.open = true;
    row.scrollIntoView({ block: 'start' });
  });

  var formulas = $('formulas');
  if (formulas) formulas.addEventListener('toggle', function once() {
    if (!formulas.open) return;
    formulas.removeEventListener('toggle', once);
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = KATEX + 'katex.min.css';
    document.head.appendChild(css);
    script(KATEX + 'katex.min.js').then(function () { return script(KATEX + 'contrib/auto-render.min.js'); }).then(function () {
      root.renderMathInElement(formulas, {
        delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
        throwOnError: false
      });
    }).catch(function () {});
  });

  root.Page = { chart: chart, isOpen: isOpen, onOpen: onOpen, redraw: redraw, answer: answer, bar: bar, links: links };
})(typeof globalThis !== 'undefined' ? globalThis : this);
