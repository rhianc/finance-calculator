(function (root) {
  'use strict';

  // Mortgage rates that wander, and a loan that is refinanced when they fall far enough.
  //
  // The 30-year rate starts at yours and drifts around it: nobody can forecast it, so it is as likely to rise as
  // to fall. A year moves it 0.75 points, five years 1.5, ten years 1.8 (root mean square). Freddie Mac's yearly
  // averages from 1990 to 2026 moved 0.72, 1.6, and 2.2, the last two partly a slide of 0.1 a year that is left
  // out here. From 1971, the 1980s included, they moved 1.0, 2.7, and 3.6.
  // It never goes under 2.5%; the record low was 2.65%, in January 2021.
  var SPEC = { move: 0.0075, keep: 0.93, floor: 0.025 };
  // Refinance when three years of lower interest pay back the cost. A lender wants some equity, and no one
  // bothers once little is owed. Rates are looked at once a year.
  var RULE = { payback: 3, maxLoan: 0.95, minLeft: 0.3 };
  var PATHS = 200;

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function normal(rand) {
    return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  }

  // One rate per year, the first being today's.
  function path(draw, start, years) {
    var out = [start];
    var off = 0;
    for (var y = 1; y < years; y++) {
      off = SPEC.keep * off + SPEC.move * draw();
      out.push(Math.max(Math.min(start, SPEC.floor), start + off));
    }
    return out;
  }

  // Rates that move once, by `shift`, at the start of `year` (1 is the first year), and stay there.
  function step(start, years, shift, year) {
    var out = [];
    for (var y = 0; y < years; y++) out.push(Math.max(0.001, start + (y >= Math.max(1, year - 1) ? shift : 0)));
    return out;
  }

  function worthIt(old, now, cost) { return now < old - 1e-9 && (old - now) * RULE.payback >= cost; }

  function payment(rate, years) {
    var n = Math.round(years * 12);
    if (n <= 0) return 0;
    var r = rate / 12;
    if (r === 0) return 1 / n;
    var f = Math.pow(1 + r, n);
    return r * f / (f - 1);
  }

  // A $1 loan, month by month, refinanced along `rates` into a fresh loan of the same length.
  // `cover(y)` is the home's value per dollar first borrowed. The cost is paid in cash.
  function loan(rates, o, into) {
    var months = o.months;
    var out = into || { start: new Float64Array(months + 1), interest: new Float64Array(months), principal: new Float64Array(months), cost: new Float64Array(months) };
    var add = o.weight == null ? 1 : o.weight;
    var rate = rates[0];
    var pay = payment(rate, o.years);
    var term = Math.round(o.years * 12);
    var end = term;
    var left = 1;
    var count = 0;
    var first = null;
    for (var m = 0; m < months; m++) {
      var y = m / 12;
      if (m && m % 12 === 0 && left > RULE.minLeft && worthIt(rate, rates[y], o.cost) && (!o.cover || left <= RULE.maxLoan * o.cover(y))) {
        rate = rates[y];
        pay = left * payment(rate, o.years);
        end = m + term;
        out.cost[m] += add * left * o.cost;
        count += 1;
        if (first == null) first = y;
      }
      out.start[m] += add * left;
      if (left > 0 && m < end) {
        var interest = left * rate / 12;
        var principal = Math.min(left, Math.max(0, pay - interest));
        out.interest[m] += add * interest;
        out.principal[m] += add * principal;
        left -= principal;
        if (left < 1e-9) left = 0;
      }
    }
    out.start[months] += add * left;
    out.count = count;
    out.first = first;
    return out;
  }

  var saved = {};
  var savedCount = 0;

  // The average loan over many rate paths, which stands in for all of them. It works because a refinance is
  // small next to what homes and stocks do. test/odds.test.js checks it against refinancing market by market.
  // o: { rate, years, months, cost, ltv, growth, shift, year }. `shift` replaces the random paths with one move.
  function average(o) {
    var years = Math.max(1, Math.ceil(o.months / 12));
    var growth = Math.round((o.growth || 0) * 100) / 100;
    var ltv = Math.round(o.ltv * 50) / 50;
    var key = [o.rate.toFixed(5), o.years, o.months, o.cost.toFixed(4), ltv, growth, o.shift || 0, o.shift ? o.year : 0].join('|');
    if (saved[key]) return saved[key];
    if (++savedCount > 400) { saved = {}; savedCount = 1; }
    var sum = { start: new Float64Array(o.months + 1), interest: new Float64Array(o.months), principal: new Float64Array(o.months), cost: new Float64Array(o.months) };
    var done = 0;
    var firsts = [];
    if (o.shift) {
      loan(step(o.rate, years, o.shift, o.year), { years: o.years, months: o.months, cost: o.cost }, sum);
      if (sum.count) { done = 1; firsts.push(sum.first); }
    } else {
      var risk = (root.RentalRace && root.RentalRace.RISK) || { common: 0.072, metro: 0.046 };
      var wobble = Math.sqrt(risk.common * risk.common + risk.metro * risk.metro);
      for (var i = 0; i < PATHS; i++) {
        var rand = rng(9173 + (i >> 1) * 7919);
        var side = i % 2 ? -1 : 1;
        var draw = function () { return side * normal(rand); };
        var rates = path(draw, o.rate, years);
        var worth = [1 / ltv];
        for (var y = 1; y < years; y++) worth.push(worth[y - 1] * Math.exp(Math.log(1 + growth) + wobble * draw()));
        loan(rates, { years: o.years, months: o.months, cost: o.cost, weight: 1 / PATHS, cover: function (at) { return worth[at]; } }, sum);
        if (sum.count) { done += 1 / PATHS; firsts.push(sum.first); }
      }
    }
    firsts.sort(function (a, b) { return a - b; });
    sum.share = done;
    // The year it usually happens, counting the first year as 1.
    sum.typical = firsts.length ? firsts[Math.floor(firsts.length / 2)] + 1 : null;
    saved[key] = sum;
    return sum;
  }

  root.Rates = { SPEC: SPEC, RULE: RULE, path: path, step: step, loan: loan, average: average, worthIt: worthIt, normal: normal, rng: rng };
})(typeof globalThis !== 'undefined' ? globalThis : this);
