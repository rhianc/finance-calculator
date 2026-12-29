// Editable numbers beside the sliders.
(function (root) {
  'use strict';

  function parse(kind, text) {
    var raw = String(text == null ? '' : text).trim().replace(/[$,%\s]/g, '');
    if (!raw) return null;
    var mult = 1;
    if (/m$/i.test(raw)) {
      mult = 1000000;
      raw = raw.slice(0, -1);
    } else if (/k$/i.test(raw)) {
      mult = 1000;
      raw = raw.slice(0, -1);
    }
    var n = parseFloat(raw);
    if (!isFinite(n)) return null;
    n *= mult;
    var suffixed = /[km]$/i.test(String(text).trim().replace(/[$,%\s]/g, ''));
    if (kind === 'k' && !suffixed && Math.abs(n) < 10000) n *= 1000;
    return n;
  }

  function editString(kind, value) {
    if (kind === 'k') {
      var thousands = Math.round(value / 100) / 10;
      return String(thousands).replace(/\.0$/, '');
    }
    if (kind === 'usd') return String(Math.round(value));
    var rounded = Math.round(value * 100) / 100;
    return String(rounded);
  }

  function bind(opts) {
    root.document.querySelectorAll('.knob-num').forEach(function (el) {
      if (el.readOnly) return;
      el.addEventListener('input', function (event) { event.stopPropagation(); });
      el.addEventListener('change', function (event) { event.stopPropagation(); });
      el.addEventListener('focus', function () {
        var slider = root.document.getElementById(el.getAttribute('data-for'));
        if (!slider) return;
        el.value = editString(el.getAttribute('data-kind'), parseFloat(slider.value));
        setTimeout(function () {
          if (document.activeElement === el) el.select();
        }, 0);
      });
      el.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') el.blur();
      });
      el.addEventListener('blur', function () {
        var id = el.getAttribute('data-for');
        var n = parse(el.getAttribute('data-kind'), el.value);
        if (n != null && opts.commit) opts.commit(id, n);
        // Focus is still here during blur, so paint after it leaves.
        if (opts.paint) setTimeout(function () { opts.paint(id); }, 0);
      });
    });
    // A tap on a dial is not a focus change, so commit the open number first.
    root.document.addEventListener('pointerdown', function (event) {
      var active = root.document.activeElement;
      if (!active || !active.classList || !active.classList.contains('knob-num')) return;
      if (event.target === active) return;
      active.blur();
    }, true);
  }

  // Sliders. A mouse sets the value at once. A finger has to move sideways or tap, so swiping up or down over a
  // slider scrolls the page and leaves the number alone. The browser cancels the touch when it starts to scroll.
  var SIDEWAYS = 6;

  function sliders(host) {
    host.querySelectorAll('.vrange').forEach(function (box) {
      var el = box.querySelector('input[type="range"]');
      if (!el) return;
      var held = null;

      function set(event) {
        var rect = box.getBoundingClientRect();
        var pad = 14;
        var t = Math.min(1, Math.max(0, (event.clientX - rect.left - pad) / Math.max(1, rect.width - pad * 2)));
        var min = parseFloat(el.min);
        var max = parseFloat(el.max);
        var step = parseFloat(el.step) || 1;
        var v = Math.min(max, Math.max(min, min + Math.round(t * (max - min) / step) * step));
        v = String(Math.round(v * 1000) / 1000);
        if (v === el.value) return;
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      function commit() { el.dispatchEvent(new Event('change', { bubbles: true })); }

      box.addEventListener('pointerdown', function (event) {
        if (held || (event.pointerType === 'mouse' && event.button !== 0)) return;
        held = { id: event.pointerId, x: event.clientX, moving: event.pointerType === 'mouse' };
        if (!held.moving) return;
        box.setPointerCapture(event.pointerId);
        set(event);
      });
      box.addEventListener('pointermove', function (event) {
        if (!held || held.id !== event.pointerId) return;
        if (!held.moving) {
          if (Math.abs(event.clientX - held.x) < SIDEWAYS) return;
          held.moving = true;
          box.setPointerCapture(event.pointerId);
        }
        set(event);
      });
      box.addEventListener('pointerup', function (event) {
        if (!held || held.id !== event.pointerId) return;
        held = null;
        set(event);
        commit();
      });
      box.addEventListener('pointercancel', function (event) {
        if (!held || held.id !== event.pointerId) return;
        var moved = held.moving;
        held = null;
        if (moved) commit();
      });
    });
  }

  root.KnobNums = { bind: bind, parse: parse, sliders: sliders };
})(typeof globalThis !== 'undefined' ? globalThis : this);
