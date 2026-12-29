(function (root) {
  'use strict';

  // Whether a household can close on a home, get the loan, and get through a bad stretch in it. The odds say
  // which side ends up with more. They say nothing about being forced out on the way.
  // Lender limit: Fannie Mae allows debts up to 45% of gross income by hand and 50% by its software (Selling
  // Guide B3-6-02). Six months of costs is a rule of thumb. The bad sale is an assumption.
  var LIMIT = { debt: 0.45, months: 6, fall: 0.15, year: 3 };

  // input: what FinanceModel takes, with `savings`. o: { debts, spend }, a month, in today's dollars.
  function check(input, o) {
    var FM = root.FinanceModel;
    var debts = Math.max(0, (o && o.debts) || 0);
    var spend = Math.max(0, (o && o.spend) || 0);
    var plan = FM.project(Object.assign({}, input, { horizonYears: LIMIT.year, refi: '', billYear: 0, insuranceDoubles: 0 }));
    var spec = plan.input;
    var first = plan.first;
    var toClose = spec.downPayment + spec.price * spec.closingCostRate;
    var left = spec.savings - toClose;
    var income = (spec.income || 0) / 12;
    var month = first.ownerOutlay + debts + spend;
    var take = root.TaxRules.takeHome(spec.stateCode, spec.filingStatus, spec.income || 0, spec.cityName) / 12;
    var spare = take + plan.totals.firstYearSavings / 12 - month;
    var end = plan.points[LIMIT.year * 12];
    var out = {
      toClose: toClose,
      left: left,
      month: month,
      housing: first.ownerOutlay,
      months: month > 0 ? left / month : Infinity,
      debt: income > 0 ? (first.ownerOutlay - first.maintenance + debts) / income : Infinity,
      take: take,
      spare: spare,
      // Selling after prices fall: what is left once the loan and the agents are paid. Below zero, you owe it.
      badSale: spec.price * (1 - LIMIT.fall) * (1 - spec.sellingCostRate) - end.balance
    };
    out.ok = { close: left >= 0, months: out.months >= LIMIT.months, debt: out.debt <= LIMIT.debt, spare: spare >= 0, badSale: out.badSale + Math.max(0, left) >= 0 };
    out.passes = out.ok.close && out.ok.months && out.ok.debt && out.ok.spare;
    return out;
  }

  // The highest price that passes, at the same share down.
  function most(input, o) {
    function passes(price) { return check(Object.assign({}, input, root.FinanceModel.atPrice(input, price)), o).passes; }
    var lo = 0;
    var hi = 5e6;
    if (!passes(20000)) return 0;
    for (var i = 0; i < 14; i++) {
      var mid = (lo + hi) / 2;
      if (passes(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  // Ways to pay for it: shares down on a 30-year loan, and the chosen share on a 15-year one. Every way gets the
  // same money each month, enough for the dearest of them, and invests what its own payment leaves.
  function ways(input, shorter, o) {
    var FM = root.FinanceModel;
    var mine = input.price > 0 ? Math.round(input.downPayment / input.price * 100) / 100 : 0.2;
    var downs = [0.05, 0.1, 0.2, 0.3, 0.5, 1];
    if (downs.indexOf(mine) < 0) downs.push(mine);
    downs.sort(function (a, b) { return a - b; });
    var list = [];
    function add(down, years, rate) {
      var next = Object.assign({}, input, { downPayment: input.price * down, years: years, annualRate: rate });
      var left = (input.savings || 0) - next.downPayment - input.price * input.closingCostRate;
      if (left < 0 && down !== mine) return;
      list.push({ down: down, years: years, rate: rate, left: left, input: next, here: down === mine && years === input.years });
    }
    downs.forEach(function (d) {
      add(d, input.years, input.annualRate);
      if (d === mine && d < 1 && input.years > 15) add(d, 15, Math.max(0.005, input.annualRate - shorter));
    });
    var months = Math.round(input.horizonYears * 12);
    var purse = new Float64Array(months);
    list.forEach(function (way) {
      way.months = check(way.input, o).months;
      FM.project(way.input).outlays.forEach(function (v, m) { if (v > purse[m]) purse[m] = v; });
    });
    list.forEach(function (way) { way.input.budget = purse; });
    return list;
  }

  // Not knowing how long you will stay: the yearly results, weighted by the chance of moving in each year.
  function moving(rows, chance) {
    var stay = 1;
    var ahead = 0;
    var log = 0;
    for (var i = 0; i < rows.length; i++) {
      var w = i === rows.length - 1 ? stay : stay * chance;
      stay -= w;
      ahead += w * rows[i].ahead;
      log += w * Math.log(rows[i].buyValue / rows[i].rentValue);
    }
    return { ahead: ahead, buyValue: Math.exp(log), rentValue: 1 };
  }

  root.Carry = { LIMIT: LIMIT, check: check, most: most, ways: ways, moving: moving };
})(typeof globalThis !== 'undefined' ? globalThis : this);
