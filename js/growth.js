(function (root) {
  'use strict';

  // The read-outs under the stock and home price inputs: what a year's growth and swings turn into over time.
  function $(id) { return document.getElementById(id); }
  function tenth(x) { return Math.round(x * 1000) / 10; }
  function pct(n) { return (n < 0 ? '−' : '') + Math.abs(n).toFixed(1) + '%'; }
  function whole(x) { var n = Math.round(x * 100); return (n < 0 ? '−' : n > 0 ? '+' : '') + Math.abs(n) + '%'; }
  function years(n) { return n + (n === 1 ? ' year' : ' years'); }
  function big(x) { return x >= 999500 ? '$' + (x / 1e6).toFixed(1) + 'M' : '$' + Math.round(x / 1000) + 'k'; }
  function dollars(x) { return '$' + (Math.round(x / 100) * 100).toLocaleString('en-US'); }

  // $1 of stocks after `years`, in today's dollars: the worst 1 in 10, the middle, and the best 1 in 10.
  // Uses the same spread as the odds: yearly swings, plus not knowing the true average.
  function spread(grow, vol, inflation, years) {
    var unsure = root.RentalRace.RISK.unsureStock;
    var sd = Math.sqrt(vol * vol * years + unsure * unsure * years * years);
    var mid = Math.pow((1 + grow) / (1 + inflation), years);
    return { low: mid * Math.exp(-1.2816 * sd), mid: mid, high: mid * Math.exp(1.2816 * sd) };
  }

  // One home's price after `years`, the same way: the area's swings, this house's own luck, and not knowing the trend.
  function homes(o) {
    var race = root.RentalRace;
    var risk = race.homeSwing(o.vol);
    var sd = Math.sqrt(race.homeSpread(risk, 0, o.years).variance + Math.pow(risk.unsureHome * o.years, 2));
    var mid = o.price * Math.pow((1 + o.grow) / (1 + o.inflation), o.years);
    var grow = tenth(o.grow);
    var up = tenth(o.inflation);
    $('home-typical').textContent = pct(grow);
    $('home-inflation').textContent = pct(-up);
    $('home-real').textContent = pct(grow - up);
    $('home-years').textContent = 'This home after ' + years(o.years) + ', in today\'s dollars';
    $('home-low').textContent = big(mid * Math.exp(-1.2816 * sd));
    $('home-mid').textContent = big(mid);
    $('home-high').textContent = big(mid * Math.exp(1.2816 * sd));
    root.Page.answer('prices', pct(grow) + ' typical, ±' + parseFloat((100 * o.vol).toFixed(1)) + '%');
  }

  // o: { mean, vol, drag, grow, years, spread }. `grow` is typical growth after swings and dividend tax.
  function stocks(o) {
    var mean = tenth(o.mean);
    var drag = tenth(o.drag || 0);
    var grow = tenth(o.grow);
    $('stock-mean').textContent = pct(mean);
    // By difference, so the rounded rows always add up.
    $('stock-lost').textContent = pct(-Math.max(0, mean - drag - grow));
    if ($('stock-drag')) $('stock-drag').textContent = pct(-drag);
    $('stock-grow').textContent = pct(grow);
    var swing = Math.round(o.vol * 100);
    $('stock-say').textContent = swing < 1 ? 'With no swings, every year is the average year.'
      : 'Fall ' + swing + '%, then rise ' + swing + '%, and you are down ' + (100 * o.vol * o.vol).toFixed(1)
        + '%. So bigger swings mean slower growth. About two years in three land between ' + whole(o.mean - o.vol) + ' and ' + whole(o.mean + o.vol) + '.';
    $('stock-years').textContent = '$10,000 after ' + years(o.years) + ', in today\'s dollars';
    $('stock-low').textContent = dollars(10000 * o.spread.low);
    $('stock-mid').textContent = dollars(10000 * o.spread.mid);
    $('stock-high').textContent = dollars(10000 * o.spread.high);
    root.Page.answer('stocks', parseFloat(mean.toFixed(1)) + '% average, ±' + parseFloat((100 * o.vol).toFixed(1)) + '%');
  }

  root.Growth = { spread: spread, stocks: stocks, homes: homes };
})(typeof globalThis !== 'undefined' ? globalThis : this);
