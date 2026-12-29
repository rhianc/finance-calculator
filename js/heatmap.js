(function (root) {
  'use strict';

  // The price-by-year map: which side is ahead at each price after each year, drawn on a plain canvas.
  // The two hues are the page's own, checked for color blindness, and each side is also labeled in place.
  var PAD = { left: 46, right: 10, top: 8, bottom: 24 };

  function theme() {
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    return dark
      ? { up: [63, 154, 114], down: [201, 113, 60], base: [24, 24, 22], ink: '#f7f4ef', muted: '#a39b92' }
      : { up: [31, 122, 85], down: [208, 118, 47], base: [255, 253, 248], ink: '#1f1a17', muted: '#6b625b' };
  }

  function compact(n) {
    var a = Math.abs(n);
    if (a >= 999500) return '$' + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    return a >= 1000 ? '$' + Math.round(a / 1000) + 'k' : '$' + Math.round(a);
  }

  function prices(center) {
    var low = Math.max(0, center - 600000);
    var high = low + 1200000;
    var list = [low];
    for (var p = Math.ceil((low + 1) / 50000) * 50000; p < high; p += 50000) list.push(p);
    return list.concat(high);
  }

  // `gaps(price)` gives how far ahead the green side is in each half year. Returns the map's data.
  function build(center, years, gaps) {
    var ys = prices(center);
    return { ys: ys, years: years, z: ys.map(function (price) { return gaps(Math.max(price, 1000)); }) };
  }

  // Bilinear, in grid units.
  function at(map, x, price) {
    var cols = map.z[0].length - 1;
    var i = 0;
    while (i < map.ys.length - 2 && map.ys[i + 1] < price) i++;
    var v = (price - map.ys[i]) / (map.ys[i + 1] - map.ys[i]);
    var t = Math.min(cols, Math.max(0, x / map.years * cols));
    var j = Math.min(cols - 1, Math.floor(t));
    var u = t - j;
    var a = map.z[i];
    var b = map.z[i + 1];
    return (a[j] * (1 - u) + a[j + 1] * u) * (1 - v) + (b[j] * (1 - u) + b[j + 1] * u) * v;
  }

  function draw(el, map, opts) {
    var w = el.clientWidth;
    var h = el.clientHeight;
    if (!w || !h) return;
    var state = el.$heat;
    if (!state) state = el.$heat = attach(el);
    state.map = map;
    state.opts = opts;
    var ink = theme();
    var low = map.ys[0];
    var high = map.ys[map.ys.length - 1];
    var pw = w - PAD.left - PAD.right;
    var ph = h - PAD.top - PAD.bottom;
    function X(year) { return PAD.left + year / map.years * pw; }
    function Y(price) { return PAD.top + (high - price) / (high - low) * ph; }
    state.year = function (x) { return Math.min(map.years, Math.max(0, (x - PAD.left) / pw * map.years)); };
    state.price = function (y) { return Math.min(high, Math.max(low, high - (y - PAD.top) / ph * (high - low))); };

    var most = 1;
    map.z.forEach(function (row) { row.forEach(function (gap) { most = Math.max(most, Math.abs(gap)); }); });

    // Colors, at half size and smoothed up.
    var cw = Math.max(2, Math.round(pw / 2));
    var ch = Math.max(2, Math.round(ph / 2));
    var small = state.small;
    small.width = cw;
    small.height = ch;
    var sg = small.getContext('2d');
    var image = sg.createImageData(cw, ch);
    var k = 0;
    for (var r = 0; r < ch; r++) {
      var price = high - (r + 0.5) / ch * (high - low);
      for (var c = 0; c < cw; c++) {
        var gap = at(map, (c + 0.5) / cw * map.years, price);
        // Steep near zero, so a modest lead still shows on a map whose far corner is worth millions.
        var mix = Math.min(0.88, 0.1 + 1.05 * Math.sqrt(Math.abs(gap) / most));
        var hue = gap >= 0 ? ink.up : ink.down;
        for (var n = 0; n < 3; n++) image.data[k++] = ink.base[n] + (hue[n] - ink.base[n]) * mix;
        image.data[k++] = 255;
      }
    }
    sg.putImageData(image, 0, 0);

    var dpr = Math.min(3, window.devicePixelRatio || 1);
    var canvas = state.canvas;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.save();
    g.beginPath();
    g.roundRect ? g.roundRect(PAD.left, PAD.top, pw, ph, 6) : g.rect(PAD.left, PAD.top, pw, ph);
    g.clip();
    g.imageSmoothingEnabled = true;
    g.drawImage(small, PAD.left, PAD.top, pw, ph);

    // Where the two tie, cell by cell.
    g.strokeStyle = ink.ink;
    g.lineWidth = 2.5;
    g.lineCap = 'round';
    g.beginPath();
    var cols = map.z[0].length - 1;
    for (var i = 0; i < map.ys.length - 1; i++) {
      for (var j = 0; j < cols; j++) {
        var q = [map.z[i][j], map.z[i][j + 1], map.z[i + 1][j + 1], map.z[i + 1][j]];
        var corner = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i + 1]];
        var hits = [];
        for (var s = 0; s < 4; s++) {
          var e = (s + 1) % 4;
          if ((q[s] > 0) === (q[e] > 0)) continue;
          var f = q[s] / (q[s] - q[e]);
          var y0 = map.ys[corner[s][1]];
          hits.push([X((corner[s][0] + f * (corner[e][0] - corner[s][0])) / cols * map.years), Y(y0 + f * (map.ys[corner[e][1]] - y0))]);
        }
        for (var p = 0; p + 1 < hits.length; p += 2) { g.moveTo(hits[p][0], hits[p][1]); g.lineTo(hits[p + 1][0], hits[p + 1][1]); }
      }
    }
    g.stroke();

    var font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';
    function words(text, x, y, align) {
      g.font = font;
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 3.5;
      g.strokeStyle = 'rgb(' + ink.base.join(',') + ')';
      g.strokeText(text, x, y);
      g.fillStyle = ink.ink;
      g.fillText(text, x, y);
    }
    var lines = [{ price: opts.price, text: opts.mine + ' ' + compact(opts.price), dash: [7, 5] }];
    if (opts.typical > low && opts.typical < high && Math.abs(Y(opts.typical) - Y(opts.price)) > 5) {
      lines.push({ price: opts.typical, text: 'Typical here ' + compact(opts.typical), dash: [2, 4] });
    }
    lines.sort(function (a, b) { return b.price - a.price; });
    g.strokeStyle = ink.ink;
    lines.forEach(function (line) {
      g.lineWidth = 1.5;
      g.setLineDash(line.dash);
      g.beginPath();
      g.moveTo(PAD.left, Y(line.price));
      g.lineTo(PAD.left + pw, Y(line.price));
      g.stroke();
    });
    g.setLineDash([]);
    lines.forEach(function (line, index) {
      var y = Y(line.price);
      var above = index === 0 ? y - 10 > PAD.top + 6 : y + 16 > PAD.top + ph;
      words(line.text, PAD.left + pw - 6, y + (above ? -10 : 11), 'right');
    });

    // Name each side in the roomiest part of its own color.
    [[1, opts.up], [-1, opts.down]].forEach(function (side) {
      var best = null;
      var half = 46;
      for (var x = PAD.left + half + 6; x <= PAD.left + pw - half - 6; x += 12) {
        for (var y = PAD.top + 12; y <= PAD.top + ph - 12; y += 8) {
          var room = Math.min(y - PAD.top, PAD.top + ph - y);
          lines.forEach(function (line) {
            var d = Math.abs(y - Y(line.price));
            // The right end of a line also carries its label.
            room = Math.min(room, x + half > PAD.left + pw - 130 ? d - 14 : d);
          });
          for (var dx = -half; dx <= half && room > 11; dx += half / 2) {
            for (var dy = -12; dy <= 12; dy += 12) {
              if ((at(map, state.year(x + dx), state.price(y + dy)) >= 0) !== (side[0] > 0)) room = 0;
            }
          }
          if (room > 11 && (!best || room > best.room)) best = { x: x, y: y, room: room };
        }
      }
      if (best) words(side[1], best.x, best.y, 'center');
    });
    g.restore();

    g.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
    g.fillStyle = ink.muted;
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    for (var tick = Math.ceil(low / 200000) * 200000; tick <= high; tick += 200000) {
      var ty = Y(tick);
      if (ty > PAD.top + 4 && ty < PAD.top + ph + 1) g.fillText(tick ? compact(tick) : '$0', PAD.left - 6, ty);
    }
    g.textBaseline = 'top';
    var step = map.years > 20 ? 5 : map.years > 8 ? 2 : 1;
    for (var yr = 0; yr <= map.years; yr += step) {
      g.textAlign = yr === 0 ? 'left' : yr + step > map.years ? 'right' : 'center';
      g.fillText(yr === 0 ? 'Today' : yr + step > map.years ? yr + ' yr' : String(yr), X(yr), PAD.top + ph + 7);
    }
  }

  function attach(el) {
    el.replaceChildren();
    var state = { canvas: document.createElement('canvas'), small: document.createElement('canvas'), tip: document.createElement('div') };
    state.tip.className = 'heat-tip';
    state.tip.hidden = true;
    el.append(state.canvas, state.tip);
    function hide() { state.tip.hidden = true; }
    function show(event) {
      var box = el.getBoundingClientRect();
      var x = event.clientX - box.left;
      var y = event.clientY - box.top;
      var year = Math.round(state.year(x) * 2) / 2;
      var price = Math.round(state.price(y) / 5000) * 5000;
      var gap = at(state.map, year, price);
      state.tip.textContent = compact(price) + ' home, ' + year + (year === 1 ? ' year: ' : ' years: ') + (gap >= 0 ? state.opts.up : state.opts.down).toLowerCase() + ' by ' + compact(gap);
      state.tip.hidden = false;
      var wide = state.tip.offsetWidth;
      state.tip.style.left = Math.max(0, Math.min(box.width - wide, x - wide / 2)) + 'px';
      state.tip.style.top = (y > 44 ? y - 40 : y + 18) + 'px';
    }
    el.addEventListener('pointermove', function (event) { if (event.pointerType === 'mouse') show(event); });
    el.addEventListener('click', show);
    el.addEventListener('pointerleave', function (event) { if (event.pointerType === 'mouse') hide(); });
    document.addEventListener('pointerdown', function (event) { if (!el.contains(event.target)) hide(); }, true);
    if (window.ResizeObserver) {
      var last = el.clientWidth + 'x' + el.clientHeight;
      new ResizeObserver(function () {
        var now = el.clientWidth + 'x' + el.clientHeight;
        if (now === last || !state.map) return;
        last = now;
        draw(el, state.map, state.opts);
      }).observe(el);
    }
    return state;
  }

  root.Heatmap = { build: build, draw: draw };
})(typeof globalThis !== 'undefined' ? globalThis : this);
