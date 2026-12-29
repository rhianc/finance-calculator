(function (root) {
  'use strict';

  // The odds that buying beats renting, without simulating. Stocks and home prices are lognormal, and an
  // account fed by yearly deposits is close to lognormal too (Fenton, 1960: match the mean and variance of
  // the sum). So the two sides are two correlated bell curves, added up on a grid. How much things move is
  // RentalRace.RISK, the same as the rental page. test/odds.test.js checks this against full simulations.
  var GRID = 41;
  var REACH = 4;
  // Where home prices and rents both run faster or slower than forecast: three cases that stand in for the
  // whole bell curve (Gauss-Hermite).
  var CASES = [[-Math.sqrt(3), 1 / 6], [0, 2 / 3], [Math.sqrt(3), 1 / 6]];

  var nodes = [];
  (function () {
    var sum = 0;
    for (var i = 0; i < GRID; i++) {
      var z = -REACH + 2 * REACH * i / (GRID - 1);
      var w = Math.exp(-z * z / 2);
      nodes.push({ z: z, w: w });
      sum += w;
    }
    nodes.forEach(function (n) { n.w /= sum; });
  })();

  // Home price variance after T years, and how much of each stock year is still in it.
  function homeSpread(risk, vol, T) {
    var push = Math.sqrt(1 - risk.carry * risk.carry) * risk.common;
    var v = risk.metro * risk.metro * T + risk.house * risk.house;
    var link = [];
    for (var y = 0; y < T; y++) {
      var kept = push * (1 - Math.pow(risk.carry, T - y)) / (1 - risk.carry);
      v += kept * kept;
      link.push(vol * risk.stockLink * kept);
    }
    return { variance: v, link: link };
  }

  // Yearly deposits into one account, read back from the steady path.
  function deposits(points, key, monthly, years) {
    var out = [points[0][key]];
    for (var y = 0; y < years; y++) {
      var sum = 0;
      for (var m = y * 12; m < (y + 1) * 12; m++) sum += points[m + 1][key] - points[m][key] * monthly;
      out.push(sum);
    }
    return out;
  }

  // The lognormal with the same mean and variance as the account, and how it moves with the home.
  function match(flows, T, drift, vol, unsure, link) {
    var left = [];
    var mean = [];
    var j;
    var total = 0;
    var basis = 0;
    for (j = 0; j <= T; j++) {
      left.push(j === 0 ? T : T - j + 0.5);
      var c = Math.max(0, flows[j]);
      var v = vol * vol * left[j] + unsure * unsure * left[j] * left[j];
      mean.push(c * Math.exp(drift * left[j] + v / 2));
      total += mean[j];
      basis += c;
    }
    if (!(total > 0)) return null;
    var second = 0;
    var cov = 0;
    for (j = 0; j <= T; j++) {
      if (!mean[j]) continue;
      for (var i = 0; i <= T; i++) {
        second += mean[j] * mean[i] * Math.exp(vol * vol * Math.min(left[i], left[j]) + unsure * unsure * left[i] * left[j]);
      }
      var shared = 0;
      for (var y = 0; y < T; y++) shared += link[y] * Math.max(0, Math.min(1, y + 1 - (T - left[j])));
      cov += mean[j] / total * shared;
    }
    var s2 = Math.log(second / (total * total));
    return { mu: Math.log(total) - s2 / 2, sd: Math.sqrt(s2), cov: cov, basis: basis };
  }

  // Reads between grid points, so the answer moves smoothly.
  function quantile(sorted, q) {
    var run = 0;
    for (var i = 0; i < sorted.length; i++) {
      var here = run + sorted[i][1] / 2;
      if (here >= q) {
        if (!i) return sorted[0][0];
        var before = run - sorted[i - 1][1] / 2;
        return sorted[i - 1][0] + (sorted[i][0] - sorted[i - 1][0]) * (q - before) / (here - before);
      }
      run += sorted[i][1];
    }
    return sorted[sorted.length - 1][0];
  }

  function spread(list) {
    list.sort(function (a, b) { return a[0] - b[0]; });
    return { low: quantile(list, 0.1), mid: quantile(list, 0.5), high: quantile(list, 0.9) };
  }

  // Odds after each of `years`: { year, ahead, buy: {low, mid, high}, rent: {...}, buyValue, rentValue }.
  // Values are Kelly's measure, average log wealth as dollars, floored at `floor`.
  // options.homeFactor scales the home's price at the end; options.shelter keeps the stocks in a Roth or 401(k).
  function odds(raw, years, options) {
    var FM = root.FinanceModel;
    var risk = (options && options.risk) || root.RentalRace.RISK;
    var last = Math.max.apply(null, years);
    var input = FM.normalize(raw);
    var floor = Math.max(1000, input.rentMonth * 12);
    var keep = input.exit === 'keep';
    var exclusion = FM.RULES.gainExclusion[input.filingStatus];

    var shelter = !!(options && options.shelter);
    var fall = options && options.homeFactor > 0 ? options.homeFactor : 1;

    // `stock` marks a gain in a stock account, which owes nothing if the money is in a Roth or 401(k).
    function tax(gain, long, ix, stock) {
      if (keep || !(gain > 0) || (stock && shelter)) return 0;
      if (input.income == null) return gain * ((long ? input.ltcgRate : input.federalRate) + input.stateRate);
      return root.TaxRules.laterGainTax({ income: input.income, status: input.filingStatus, state: input.stateCode,
        city: input.cityName, longTerm: long }, 0, gain, ix);
    }

    var cases = CASES.map(function (c) {
      var tilt = c[0] * risk.unsureHome;
      var next = Object.assign({}, raw, { horizonYears: last, investmentDrag: shelter ? 0 : input.investmentDrag,
        homeAppreciation: (1 + input.homeAppreciation) * Math.exp(tilt) - 1, rentGrowth: (1 + input.rentGrowth) * Math.exp(tilt) - 1 });
      var steady = FM.project(next);
      var monthly = Math.pow(1 + steady.stockAnnual, 1 / 12);
      return { weight: c[1], points: steady.points, drift: 12 * Math.log(monthly),
        rent: deposits(steady.points, 'rentPortfolio', monthly, last), own: deposits(steady.points, 'taxPortfolio', monthly, last) };
    });

    return years.map(function (T) {
      var home = homeSpread(risk, input.stockVol, T);
      var sdH = Math.sqrt(home.variance);
      var real = Math.pow(1 + input.inflation, T);
      var long = T > 1;
      var ix = Math.pow(1 + input.inflation, T - 1);
      var free = T >= 2 ? exclusion : 0;
      var ahead = 0;
      var buy = [];
      var rent = [];
      var buyLog = 0;
      var rentLog = 0;
      cases.forEach(function (c) {
        var renter = match(c.rent, T, c.drift, input.stockVol, risk.unsureStock, home.link);
        var side = match(c.own, T, c.drift, input.stockVol, risk.unsureStock, home.link);
        var at = c.points[T * 12];
        var lead = renter || side;
        var rho = lead ? Math.max(-0.95, Math.min(0.95, lead.cov / (lead.sd * sdH))) : 0;
        var free2 = Math.sqrt(1 - rho * rho);
        // Stock accounts after tax, by how stocks did.
        var stocks = nodes.map(function (n) {
          var a = renter ? Math.exp(renter.mu + renter.sd * n.z) : 0;
          return { w: n.w, z: n.z, rent: (renter ? a - tax(a - renter.basis, long, ix, true) : 0) / real, side: side ? Math.exp(side.mu + side.sd * n.z) : 0 };
        });
        stocks.forEach(function (s) {
          rent.push([s.rent, s.w * c.weight]);
          rentLog += s.w * c.weight * Math.log(Math.max(floor, s.rent));
          s.sideTax = side ? tax(s.side - side.basis, long, ix, true) : 0;
        });
        nodes.forEach(function (n) {
          stocks.forEach(function (s) {
            var value = fall * at.home * Math.exp(sdH * (rho * s.z + free2 * n.z));
            var sold = keep ? value : value * (1 - input.sellingCostRate);
            var gain = Math.max(0, sold - input.price * (1 + input.closingCostRate) - free);
            var net = (sold - at.balance - tax(gain, long, ix, false) + s.side - s.sideTax) / real;
            var w = n.w * s.w * c.weight;
            if (net > s.rent) ahead += w;
            buy.push([net, w]);
            buyLog += w * Math.log(Math.max(floor, net));
          });
        });
      });
      return { year: T, ahead: ahead, buy: spread(buy), rent: spread(rent), buyValue: Math.exp(buyLog), rentValue: Math.exp(rentLog) };
    });
  }

  root.HomeOdds = { odds: odds };
})(typeof globalThis !== 'undefined' ? globalThis : this);
