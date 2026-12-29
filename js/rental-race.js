(function (root) {
  'use strict';

  // The same money, two ways. One person puts starting cash and monthly savings into stocks. The other
  // buys rentals with it, and can borrow against the equity in them to buy more. Many simulated markets.
  //
  // How much things move, and why:
  // Home prices: Case-Shiller, 19 metros with full history, January 1991 to January 2026. The part every
  // metro shares moved 7.2% a year (31% over ten years, which a year-to-year carryover of 0.35 matches) and
  // had a 0.38 correlation with the S&P 500. A metro's own part moved 4.6% a year.
  // One house: 10% at resale, once, however long it is held. With the two above, that makes the house's own
  // luck about 60% of the variance after one year and small after ten, the pattern in Giacoletti (Review of
  // Financial Studies, 2021).
  // Rent drift, vacancy, and repair sizes are assumptions; they average to the page's own rates.
  // Losing your job: 3% of years, 12% in a year when stocks fall 15% or homes fall 5%. Six months with no
  // savings going in and living costs coming out, on both sides of the race. An assumption.
  // Eviction: 3% of homes a year, four months of rent and $5,000 (published estimates run $3,500 to $10,000
  // in all). The rate is an assumption.
  // Lenders stop making new loans in the year after homes fall 5% nationally, as they did after 2007.
  var RISK = { stock: 1, common: 0.072, carry: 0.35, stockLink: 0.4, metro: 0.046, house: 0.10, rent: 0.015,
    layoff: 0.03, layoffBad: 0.12, evict: 0.03,
    // Nobody knows the true long-run averages. Each market draws its own: stocks 1.5 points a year either
    // side of the forecast (one standard deviation), homes and rents 0.75. An assumption. Without it, sizing
    // a bet for growth treats a guess as a fact and bets too much.
    unsureStock: 0.015, unsureHome: 0.0075 };
  // The two together, a whole area's prices: 8.5% a year. Typing another number stretches both alike.
  var HOME_SWING = 0.085;

  function homeSwing(vol) {
    if (typeof vol !== 'number' || !(vol >= 0) || vol === HOME_SWING) return RISK;
    var k = vol / HOME_SWING;
    return Object.assign({}, RISK, { common: RISK.common * k, metro: RISK.metro * k });
  }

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

  var MONTHS_OUT = 6;
  var EVICT_RENT = 4;
  var EVICT_COST = 5000;
  // A 2008-style run: national home prices from January 2007 (Case-Shiller) and the S&P 500 from 2008.
  var CRASH_HOMES = [-0.064, -0.127, -0.029, -0.041, -0.035];
  var CRASH_STOCKS = [-0.37, 0.265, 0.151, 0.021, 0.16];
  var TURNOVER = 1 / 3;    // Chance a tenant leaves in a year; vacancy lands on those years.
  var BIG_REPAIR = 0.1;    // Chance of a big repair in a year; half of maintenance is spent on those.
  var RENT_COUNTED = 0.75; // Lenders count three quarters of the rent.
  var CONVENTIONAL = 10;   // Fannie Mae's most financed properties for one investor.
  var BUYS_PER_YEAR = 2;
  var REFI_LTV = 0.75;     // The most a lender refinances on a rental.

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

  function num(v, fallback) {
    return typeof v === 'number' && isFinite(v) ? v : fallback;
  }

  function settings(raw) {
    var o = raw || {};
    return {
      startCash: Math.max(0, num(o.startCash, 150000)),
      saveMonth: Math.max(0, num(o.saveMonth, 3000)),
      maxHomes: Math.max(1, Math.min(50, Math.round(num(o.maxHomes, 10)))),
      metros: Math.max(1, Math.min(10, Math.round(num(o.metros, 1)))),
      reserveMonths: Math.max(0, num(o.reserveMonths, 6)),
      equityLtv: Math.max(0, Math.min(0.8, num(o.equityLtv, 0.75))),
      lenderRoom: Math.max(0, num(o.lenderRoom, 0.15)),
      lateRate: num(o.lateRate, 0.005),
      scaleManagement: Math.max(0, num(o.scaleManagement, 0.02)),
      scaleRepairs: Math.max(0, num(o.scaleRepairs, 0.1)),
      marginRate: Math.max(0, num(o.marginRate, 0.053)),
      marginFloor: Math.max(0.25, Math.min(0.5, num(o.marginFloor, 0.30))),
      sims: Math.max(1, Math.round(num(o.sims, 300))),
      seed: num(o.seed, 7),
      mirror: o.mirror !== false,
      livingMonth: Math.max(0, num(o.livingMonth, 7000)),
      // The most property to hold per dollar of net worth. This is the bet size.
      exposure: o.exposure == null ? Infinity : Math.max(0, num(o.exposure, Infinity)),
      shelterMonth: Math.max(0, num(o.shelterMonth, 0)),
      // One thing going wrong on purpose: { crash, layoff, insurance, tenant, bill } name the year it hits.
      shock: o.shock || {},
      risk: o.risk || RISK
    };
  }

  // One market: stocks by the month, each metro's home prices and rents by the year.
  function market(spec, set, sim, years) {
    // Markets come in mirrored pairs: every surprise in one is flipped in the other. That cancels most of
    // the luck of the draw, so 300 markets settle the averages about as well as thousands would.
    var pair = set.mirror ? sim >> 1 : sim;
    var side = set.mirror && sim % 2 ? -1 : 1;
    var rand = rng(set.seed * 7919 + pair * 104729);
    var risk = set.risk;
    var typical = (1 + spec.stockReturn) * Math.exp(-spec.stockVol * spec.stockVol / 2) - 1 - spec.investmentDrag;
    var drift = Math.log(1 + typical) / 12;
    var step = risk.stock * spec.stockVol / Math.sqrt(12);
    var months = new Float64Array(years * 12);
    var stock = new Float64Array(years);
    var price = [];
    var rent = [];
    var level = [];
    var rentLevel = [];
    var k;
    for (k = 0; k < set.metros; k++) {
      price.push(new Float64Array(years + 1).fill(1));
      rent.push(new Float64Array(years + 1).fill(1));
      level.push(0);
      rentLevel.push(0);
    }
    var push = Math.sqrt(1 - risk.carry * risk.carry) * risk.common;
    var shared = 0;
    var off = new Float64Array(years);
    var frozen = new Uint8Array(years + 1);
    var luck = rng(set.seed * 4241 + pair * 86028121);
    var trend = Math.log(1 + spec.homeAppreciation);
    var rentTrend = Math.log(1 + spec.rentGrowth);
    var tilt = num(risk.unsureHome, 0) * side * normal(luck);
    drift += num(risk.unsureStock, 0) * side * normal(luck) / 12;
    var crash = set.shock.crash;
    // Mortgage rates wander too, on their own draw. No link to stocks or homes is assumed.
    var rate = null;
    if (spec.refi && root.Rates) {
      var tide = rng(set.seed * 6151 + pair * 49979687);
      rate = spec.rateShift ? root.Rates.step(spec.annualRate, years, spec.rateShift, spec.rateYear)
        : root.Rates.path(function () { return side * normal(tide); }, spec.annualRate, years);
    }
    for (var y = 0; y < years; y++) {
      var sum = 0;
      var grow = 0;
      for (var m = 0; m < 12; m++) {
        var z = side * normal(rand);
        sum += z;
        months[y * 12 + m] = Math.exp(drift + step * z);
        grow += drift + step * z;
      }
      stock[y] = Math.exp(grow);
      var link = risk.stockLink * sum / Math.sqrt(12) + Math.sqrt(1 - risk.stockLink * risk.stockLink) * side * normal(rand);
      shared = risk.carry * shared + push * link;
      var into = crash == null ? -1 : y - crash;
      var hit = into >= 0 && into < CRASH_HOMES.length;
      if (hit) {
        shared = Math.log(1 + CRASH_HOMES[into]) - trend;
        stock[y] = 1 + CRASH_STOCKS[into];
        for (m = 0; m < 12; m++) months[y * 12 + m] = Math.pow(stock[y], 1 / 12);
      }
      if ((risk.common > 0 || hit) && shared + trend < -0.05) frozen[y + 1] = 1;
      if (hit && into < 4) frozen[y] = 1;
      var draw = luck();
      var bad = stock[y] < 0.85 || shared + trend < -0.05;
      if (draw < (bad ? num(risk.layoffBad, 0) : num(risk.layoff, 0))) off[y] = MONTHS_OUT;
      if (into === 1) off[y] = 12;
      if (set.shock.layoff === y) off[y] = 12;
      for (k = 0; k < set.metros; k++) {
        level[k] += shared + risk.metro * side * normal(rand);
        rentLevel[k] += risk.rent * side * normal(rand) - (hit && into < 3 ? rentTrend : 0);
        price[k][y + 1] = Math.exp((trend + tilt) * (y + 1) + level[k]);
        rent[k][y + 1] = Math.exp((rentTrend + tilt) * (y + 1) + rentLevel[k]);
      }
    }
    return { months: months, stock: stock, price: price, rent: rent, off: off, frozen: frozen, rate: rate };
  }

  // Every bet size and plan is tried in the same markets, so the last few sets are kept. The key holds
  // everything market() reads. Nothing that uses a market may write to it.
  var kept = [];

  function drawn(spec, set, years) {
    var key = JSON.stringify([years, set.seed, set.mirror, set.metros, set.risk, set.shock, spec.stockReturn, spec.stockVol,
      spec.investmentDrag, spec.homeAppreciation, spec.rentGrowth, spec.annualRate, spec.refi, spec.rateShift, spec.rateYear]);
    for (var i = 0; i < kept.length; i++) if (kept[i].key === key) return kept[i].list;
    kept.unshift({ key: key, list: [] });
    if (kept.length > 3) kept.pop();
    return kept[0].list;
  }

  // A stock account, taxed as it is sold, with an optional tax-free one (Roth or 401(k)) beside it.
  function account(spec, set) {
    var RM = root.RentalModel;
    var a = { v: set.startCash, basis: set.startCash, safe: 0 };
    a.spend = function (amount, y) {
      var ix = Math.pow(1 + spec.inflation, y);
      var share = a.v > 0 ? Math.max(0, 1 - a.basis / a.v) : 0;
      var total = amount + RM.gainTax(spec, Math.min(amount, Math.max(0, a.v)) * share, spec.income * ix, true, ix);
      a.basis = a.v > 0 ? a.basis * Math.max(0, 1 - total / a.v) : 0;
      a.v -= total;
    };
    a.year = function (flow, r, y, shelter) {
      a.v = a.v >= 0 ? a.v * r : a.v * 1.1;
      a.safe *= r * (1 + spec.investmentDrag);
      if (flow >= 0) {
        var kept = shelter ? Math.min(flow, set.shelterMonth * 12 * Math.pow(1 + spec.inflation, y)) : 0;
        a.safe += kept * Math.sqrt(r);
        a.v += (flow - kept) * Math.sqrt(r);
        a.basis += flow - kept;
      } else if (a.v > 0) a.spend(-flow, y);
      else a.v += flow;
      if (a.v < 0 && a.safe > 0) {
        var pull = Math.min(a.safe, -a.v);
        a.safe -= pull;
        a.v += pull;
      }
      if (a.v <= 0) a.basis = 0;
    };
    return a;
  }

  // What goes in this year: savings while working, living costs while not. The same on both sides.
  function savings(set, mkt, y, ix) {
    return (set.saveMonth * (12 - mkt.off[y]) - set.livingMonth * mkt.off[y]) * ix;
  }

  // Growing a rental portfolio through one market. plan: 'one' buys a single home, 'save' buys another
  // whenever cash allows, 'equity' also borrows against the homes already owned.
  function landlord(spec, set, mkt, plan, sim, years, everyYear) {
    var RM = root.RentalModel;
    var cap = plan === 'one' ? 1 : set.maxHomes;
    var homes = [];
    var acct = account(spec, set);   // Idle money sits in the same stocks.
    var worst = 0;
    var suspended = 0;
    var bought = 0;
    var out = [];
    var forced = false;
    var under = false;
    var peak = 0;
    var refis = 0;
    var rateNow = spec.annualRate;
    var infl = 1 + spec.inflation;
    var keep = spec.exit === 'keep';

    function insurance(y) {
      return spec.insuranceYear * Math.pow(1 + spec.insuranceGrowth, y) * (set.shock.insurance != null && y >= set.shock.insurance ? 2 : 1);
    }

    function perk(n) { return Math.min(1, Math.max(0, n - 1) / 19); }

    function rateFor(index) { return rateNow + (index >= CONVENTIONAL ? set.lateRate : 0); }

    function valueOf(h, y) { return h.full * mkt.price[h.metro][y]; }

    function rentOf(h, y) { return spec.rentMonth * mkt.rent[h.metro][y]; }

    function taxBill(h, y) {
      var g;
      if (spec.taxGrowth === 'market') g = mkt.price[h.metro][y] / mkt.price[h.metro][h.year];
      else g = Math.pow(1 + (spec.taxGrowth === 'prop13' ? Math.min(spec.inflation, 0.02) : spec.inflation), y - h.year);
      return h.paid * spec.propertyTaxRate * g;
    }

    function monthlyBill(h, y, payment) {
      return payment + taxBill(h, y) / 12 + (insurance(y) / 12 + spec.hoaMonth) * Math.pow(infl, y);
    }

    function quote(y) {
      var metro = bought % set.metros;
      var worth = spec.price * mkt.price[metro][y];
      var paid = worth * (1 - spec.discount);
      var downShare = spec.price > 0 ? spec.downPayment / (spec.price * (1 - spec.discount)) : 1;
      var down = paid * downShare;
      var rehab = worth * spec.rehabRate;
      var closing = paid * spec.closingCostRate;
      var loan = Math.max(0, paid - down);
      var rate = rateFor(homes.length);
      return {
        metro: metro, year: y, paid: paid, full: spec.price * (1 + spec.rehabRate * spec.rehabValue),
        cash: down + closing + rehab, loan0: loan, balance: loan, rate: rate,
        payment: RM.mortgagePayment(loan, rate, spec.years), loanYear: y,
        basis: paid + closing + rehab, depreciable: (paid + closing) * (1 - spec.landFraction) + rehab, dep: 0,
        luck: 1, rand: null
      };
    }

    // Lenders: the bills on every rental, less 75% of the rents, have to fit in a slice of your income.
    // Past ten homes the loan is made on the property instead, so its rent has to cover its own bill.
    function qualifies(next, y, refis) {
      var gap = 0;
      var spare = set.saveMonth * Math.pow(infl, y);
      var all = homes.concat([next]);
      for (var i = 0; i < all.length; i++) {
        var h = all[i];
        var pay = refis && refis[i] ? refis[i].payment : h.payment;
        var bill = monthlyBill(h, y, pay);
        var rent = rentOf(h, y);
        gap += bill - RENT_COUNTED * rent;
        spare += rent * (1 - spec.vacancyRate) * (1 - feeAt(all.length)) - bill - upkeepAt(all.length) * Math.pow(infl, y) / 12;
      }
      // You would not sign for a house your savings cannot carry.
      if (spare < 0) return false;
      if (homes.length >= CONVENTIONAL && next.loan0 > 0) return rentOf(next, y) >= monthlyBill(next, y, next.payment);
      return next.loan0 <= 0 || gap <= set.lenderRoom * spec.income * Math.pow(infl, y) / 12;
    }

    function feeAt(n) { return Math.max(0, spec.managementRate - Math.min(spec.managementRate, set.scaleManagement) * perk(n)); }

    function upkeepAt(n) { return RM.upkeep(spec) * (1 - set.scaleRepairs * perk(n)); }

    function reserve(y, next) {
      var need = monthlyBill(next, y, next.payment);
      for (var i = 0; i < homes.length; i++) need += monthlyBill(homes[i], y, homes[i].payment);
      return need * set.reserveMonths;
    }

    function afterTaxCash() {
      return acct.v - 0.3 * Math.max(0, acct.v - acct.basis);
    }

    function buy(y) {
      if (homes.length >= cap || (plan === 'one' && bought > 0) || !(spec.price > 0)) return false;
      if (mkt.off[y]) return false;
      var next = quote(y);
      if (mkt.frozen[y] && next.loan0 > 0) return false;
      if (set.exposure < Infinity) {
        // Size the bet: what you would hold against what you would be worth just after buying.
        var fresh = next.full * mkt.price[next.metro][y];
        var hold = fresh;
        var worthNow = acct.v + acct.safe + fresh - next.loan0 - next.cash;
        for (var e = 0; e < homes.length; e++) {
          var v = valueOf(homes[e], y) * homes[e].luck;
          hold += v;
          worthNow += v - homes[e].balance;
        }
        if (hold > set.exposure * worthNow) return false;
      }
      var short = next.cash + reserve(y, next) - afterTaxCash();
      if (short > 0) {
        if (plan !== 'equity' || !homes.length || !set.equityLtv) return false;
        // Borrow against the homes with the most equity until there is enough for the next one.
        var order = homes.map(function (h, i) {
          var loan = set.equityLtv * valueOf(h, y) * h.luck;
          return { i: i, loan: loan, net: loan - h.balance - loan * spec.closingCostRate, old: h };
        }).filter(function (c) {
          return y - c.old.loanYear >= 1 && c.net > 0.05 * c.loan;
        }).sort(function (a, b) { return b.net - a.net; });
        var refis = {};
        var got = 0;
        for (var j = 0; j < order.length && got < short; j++) {
          var c = order[j];
          var rate = rateFor(c.i);
          var payment = RM.mortgagePayment(c.loan, rate, spec.years);
          refis[c.i] = { loan: c.loan, rate: rate, payment: payment, net: c.net };
          got += c.net - Math.max(0, payment - c.old.payment) * set.reserveMonths;
        }
        if (got < short || !qualifies(next, y, refis)) return false;
        Object.keys(refis).forEach(function (i) {
          var h = homes[i];
          h.balance = refis[i].loan;
          h.rate = refis[i].rate;
          h.payment = refis[i].payment;
          h.loanYear = y;
          acct.v += refis[i].net;
          acct.basis += refis[i].net;
        });
      } else if (!qualifies(next, y, null)) return false;
      acct.spend(next.cash, y);
      next.rand = rng(set.seed * 31 + sim * 15485863 + bought * 32452843);
      var s = set.risk.house;
      next.luck = Math.exp(s * normal(next.rand) - s * s / 2);
      homes.push(next);
      bought += 1;
      return true;
    }

    function settle(y, list, share) {
      var ix = Math.pow(infl, Math.max(0, y - 1));
      var got = 0;
      var gain = 0;
      var dep = 0;
      list.forEach(function (h) {
        var net = valueOf(h, y) * h.luck * (1 - spec.sellingCostRate);
        got += net - h.balance;
        gain += net - (h.basis - h.dep);
        dep += h.dep;
      });
      gain = Math.max(0, gain);
      var recapture = Math.min(dep, gain);
      var sale = list.length ? RM.saleTax(spec, recapture, gain - recapture, suspended * share, y > 1, ix)
        : { tax: 0, base: spec.income * ix };
      return { cash: got - sale.tax, base: sale.base, ix: ix };
    }

    function record(y) {
      var worth = 0;
      var debt = 0;
      homes.forEach(function (h) { worth += valueOf(h, y) * h.luck; debt += h.balance; });
      var net;
      if (keep) net = worth - debt + acct.v + acct.safe;
      else {
        var s = settle(y, homes, 1);
        net = s.cash + acct.v + acct.safe - RM.gainTax(spec, acct.v - acct.basis, s.base, y > 1, s.ix);
      }
      var d = Math.pow(infl, y);
      return { net: net / d, homes: homes.length, worth: worth / d, debt: debt / d };
    }

    if (everyYear) out.push(record(0));
    for (var y = 0; y < years; y++) {
      if (mkt.rate) {
        rateNow = mkt.rate[y];
        // Lenders want a paycheck and a quarter of the home's value in equity, so a crash or a layoff can shut
        // the door just when rates are low.
        if (spec.refi === 'auto' && !mkt.off[y] && !mkt.frozen[y]) homes.forEach(function (h, i) {
          var rate = rateFor(i);
          var cost = h.balance * spec.closingCostRate;
          if (y - h.loanYear < 1 || h.balance <= root.Rates.RULE.minLeft * h.loan0 || !root.Rates.worthIt(h.rate, rate, spec.closingCostRate)) return;
          if (h.balance > REFI_LTV * valueOf(h, y) * h.luck || afterTaxCash() < cost) return;
          acct.spend(cost, y);
          h.rate = rate;
          h.payment = RM.mortgagePayment(h.balance, rate, spec.years);
          h.loanYear = y;
          refis += 1;
        });
      }
      for (var b = 0; b < BUYS_PER_YEAR; b++) if (!buy(y)) break;
      var n = homes.length;
      if (n > peak) peak = n;
      var ix = Math.pow(infl, y);
      var fee = feeAt(n);
      var upkeep = upkeepAt(n) * ix;
      var cash = 0;
      var profit = 0;
      for (var i = 0; i < n; i++) {
        var h = homes[i];
        var rand = h.rand;
        var moved = rand() < TURNOVER;
        var gap = -Math.log(1 - rand()) / TURNOVER * spec.vacancyRate;
        var empty = moved ? gap : 0;
        var fix = 0.5 + (rand() < BIG_REPAIR ? 0.5 / BIG_REPAIR : 0);
        if (!(set.risk.house > 0)) { empty = spec.vacancyRate; fix = 1; }
        var unpaid = rand() < num(set.risk.evict, 0) ? EVICT_RENT / 12 : 0;
        var mess = unpaid ? EVICT_COST * ix : 0;
        if (i === 0 && set.shock.tenant === y) { unpaid = 0.75; mess = 15000 * ix; }
        var collected = rentOf(h, y) * 12 * (1 - Math.min(1, empty + unpaid));
        var costs = mess + collected * fee + taxBill(h, y) + (insurance(y) + spec.hoaMonth * 12) * ix + upkeep * fix;
        var interest = 0;
        var paidDown = 0;
        if (h.balance > 0) {
          if (h.balance > 0.8 * h.paid + 1e-6 && h.loan0 > 0.8 * h.paid + 1e-6) costs += h.loan0 * spec.pmiRate;
          var rm = h.rate / 12;
          var f = Math.pow(1 + rm, 12);
          var left = rm > 0 ? h.balance * f - h.payment * (f - 1) / rm : h.balance - h.payment * 12;
          if (left < 1) left = 0;
          paidDown = h.balance - left;
          interest = left > 0 ? h.payment * 12 - paidDown : Math.max(0, Math.min(h.payment * 12 - paidDown, h.balance * h.rate));
          h.balance = left;
        }
        var dep = Math.min(h.depreciable / 27.5, h.depreciable - h.dep);
        h.dep += dep;
        cash += collected - costs - interest - paidDown;
        profit += collected - costs - interest - dep;
      }
      // Not insured, and not something a rental can deduct with confidence.
      if (n && set.shock.bill === y) cash -= 100000 * ix;
      var pos = RM.yearPosition(spec, profit, suspended, ix);
      suspended = pos.suspended;
      cash -= RM.ordinaryOnExtra(spec, pos.recognized, ix);
      // Your hours are a cost. The stock investor keeps them, or sells them for the same pay.
      cash -= n * spec.hoursMonth * spec.hourValue * 12 * ix;

      var r = mkt.stock[y];
      if (-cash / ix > worst) worst = -cash / ix;
      var flow = cash + savings(set, mkt, y, ix);
      // Shortfalls come out of the stocks first, then out of the houses.
      acct.year(flow, r, y, homes.length >= cap);
      while (acct.v < 0 && homes.length) {
        forced = true;
        var best = 0;
        var most = -Infinity;
        for (var q = 0; q < homes.length; q++) {
          var eq = valueOf(homes[q], y + 1) * homes[q].luck * (1 - spec.sellingCostRate) - homes[q].balance;
          if (eq > most) { most = eq; best = q; }
        }
        var gone = homes.splice(best, 1);
        acct.v += settle(y + 1, gone, 1 / (homes.length + 1)).cash;
        suspended *= homes.length / (homes.length + 1);
        acct.basis = Math.max(0, acct.v);
      }
      var worth = 0;
      var debt = 0;
      homes.forEach(function (x) { worth += valueOf(x, y + 1) * x.luck; debt += x.balance; });
      if (debt > worth) under = true;
      if (everyYear || y === years - 1) out.push(record(y + 1));
    }
    return { path: out, refis: refis, forced: forced, under: under, peak: peak, worst: worst };
  }

  // The same cash in stocks. `borrow` keeps it at two dollars of stock per dollar of your own, the most a
  // broker lends at purchase, borrowing more as it grows. Below the floor the broker sells.
  function investor(spec, set, mkt, years, borrow, everyYear) {
    var RM = root.RentalModel;
    var infl = 1 + spec.inflation;
    var acct = account(spec, set);
    var stock = set.startCash;
    var basis = stock;
    var debt = 0;
    var called = false;
    var out = everyYear ? [set.startCash] : [];
    for (var y = 0; y < years; y++) {
      var ix = Math.pow(infl, y);
      var add = savings(set, mkt, y, ix);
      if (borrow) {
        for (var m = 0; m < 12; m++) {
          var own = stock - debt;
          if (m === 0 && own > 0 && stock < 2 * own) {
            var more = 2 * own - stock;
            stock += more;
            basis += more;
            debt += more;
          }
          stock = stock * mkt.months[y * 12 + m] + add / 12;
          basis = Math.max(0, basis + add / 12);
          debt *= 1 + set.marginRate / 12;
          own = stock - debt;
          if (debt > 0 && own < set.marginFloor * stock) {
            called = true;
            var hold = Math.max(0, own) / set.marginFloor;
            basis *= stock > 0 ? hold / stock : 0;
            debt = Math.max(0, debt - (stock - hold));
            stock = hold;
          }
        }
      } else {
        acct.year(add, mkt.stock[y], y, true);
        stock = acct.v;
        basis = acct.basis;
      }
      if (everyYear || y === years - 1) {
        var tax = spec.exit === 'keep' ? 0 : RM.gainTax(spec, stock - basis, spec.income * ix, y > 0, ix);
        out.push((stock + (borrow ? 0 : acct.safe) - debt - tax) / Math.pow(infl, y + 1));
      }
    }
    return { path: out, called: called };
  }

  function quantile(sorted, q) {
    var at = (sorted.length - 1) * q;
    var lo = Math.floor(at);
    var hi = Math.ceil(at);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
  }

  function spread(list) {
    var s = Float64Array.from(list).sort();
    return { low: quantile(s, 0.1), mid: quantile(s, 0.5), high: quantile(s, 0.9) };
  }

  // Kelly's measure: the average of log wealth, turned back into dollars. Betting to make this as large as
  // possible grows wealth fastest over the long run, and one ruinous outcome costs it more than one great
  // outcome adds. Bankruptcy does not take everything, so wealth is floored at a year of living costs.
  function growthValue(list, set) {
    var floor = Math.max(1000, set.livingMonth * 12);
    var sum = 0;
    for (var i = 0; i < list.length; i++) sum += Math.log(Math.max(floor, list[i]));
    return Math.exp(sum / list.length);
  }

  // Runs one plan against stocks through every market. Year by year when `everyYear`.
  function run(input, raw, plan, everyYear) {
    var spec = root.RentalModel.normalize(input);
    var set = settings(raw);
    var years = Math.max(1, Math.round(spec.horizonYears));
    var cols = everyYear ? years + 1 : 1;
    var home = [];
    var stock = [];
    var ahead = [];
    var parts = { homes: [], worth: [], debt: [] };
    var c;
    for (c = 0; c < cols; c++) {
      home.push([]); stock.push([]); ahead.push(0);
      parts.homes.push([]); parts.worth.push([]); parts.debt.push([]);
    }
    var margin = [];
    var worst = [];
    var marginAhead = 0;
    var count = { refi: 0, forced: 0, under: 0, called: 0, never: 0 };
    var markets = drawn(spec, set, years);
    for (var sim = 0; sim < set.sims; sim++) {
      var mkt = markets[sim] || (markets[sim] = market(spec, set, sim, years));
      var land = landlord(spec, set, mkt, plan, sim, years, everyYear);
      var inv = investor(spec, set, mkt, years, false, everyYear);
      if (land.forced) count.forced += 1;
      if (land.refis) count.refi += 1;
      if (land.under) count.under += 1;
      if (!land.peak) count.never += 1;
      worst.push(land.worst);
      for (c = 0; c < cols; c++) {
        var p = land.path[c];
        home[c].push(p.net);
        stock[c].push(inv.path[c]);
        if (p.net > inv.path[c]) ahead[c] += 1;
        parts.homes[c].push(p.homes);
        parts.worth[c].push(p.worth);
        parts.debt[c].push(p.debt);
      }
      if (everyYear) {
        var lev = investor(spec, set, mkt, years, true, false);
        margin.push(lev.path[0]);
        if (lev.called) count.called += 1;
        if (lev.path[0] > inv.path[cols - 1]) marginAhead += 1;
      }
    }
    var rows = [];
    for (c = 0; c < cols; c++) {
      rows.push({
        year: everyYear ? c : years,
        home: spread(home[c]),
        stock: spread(stock[c]),
        ahead: ahead[c] / set.sims,
        homes: spread(parts.homes[c]).mid,
        worth: spread(parts.worth[c]).mid,
        debt: spread(parts.debt[c]).mid
      });
    }
    return {
      plan: plan,
      rows: rows,
      end: rows[rows.length - 1],
      forced: count.forced / set.sims,
      refinanced: count.refi / set.sims,
      under: count.under / set.sims,
      never: count.never / set.sims,
      worst: spread(worst),
      value: growthValue(home[cols - 1], set),
      stockValue: growthValue(stock[cols - 1], set),
      margin: everyYear ? { end: spread(margin), value: growthValue(margin, set), ahead: marginAhead / set.sims, called: count.called / set.sims } : null
    };
  }

  // One run with a given bet size and financing. `down` is the share of the price put down.
  function bet(input, raw, choice, everyYear) {
    var paid = num(input.price, 0) * (1 - num(input.discount, 0));
    var spec = choice.down == null ? input : Object.assign({}, input, { downPayment: paid * choice.down });
    return run(spec, Object.assign({}, raw, { exposure: choice.exposure }), choice.plan, everyYear);
  }

  // The list of bets to try, and the pick among their results: the smallest bet within 2% of the best,
  // since the top of the curve is flat and the smaller bet gets there with less to lose.
  function choices(sizes, downs, plans) {
    var list = [];
    sizes.forEach(function (size) {
      downs.forEach(function (down) {
        plans.forEach(function (plan) { list.push({ exposure: size, down: down, plan: plan }); });
      });
    });
    return list;
  }

  function pick(tried, stockValue) {
    var best = stockValue;
    tried.forEach(function (t) { if (t.run.value > best) best = t.run.value; });
    if (stockValue >= best * 0.98) return null;
    var ok = tried.filter(function (t) { return t.run.value >= best * 0.98; });
    ok.sort(function (a, b) { return a.choice.exposure - b.choice.exposure || b.run.value - a.run.value; });
    return ok[0];
  }

  root.RentalRace = { bet: bet, choices: choices, pick: pick, growthValue: growthValue, run: run, settings: settings, market: market, landlord: landlord, investor: investor, RISK: RISK,
    homeSwing: homeSwing, homeSpread: homeSpread };
})(typeof globalThis !== 'undefined' ? globalThis : this);
