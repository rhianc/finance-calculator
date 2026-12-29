(function (root) {
  'use strict';

  // A rental versus the same cash in stocks.
  // Residential depreciation is 27.5 years, straight line. The mid-month convention is ignored.
  // The $25,000 active-participation allowance phases out from $100,000 to $150,000 of income
  // and is not doubled on a joint return. Real estate professional status is not modeled.
  var DEP_MONTHS = 27.5 * 12;
  // Rent rises with price, but a more expensive house yields a little less.
  var RENT_ELASTICITY = 0.85;

  function finite(value, fallback) {
    return typeof value === 'number' && isFinite(value) ? value : fallback;
  }

  function clamp(value, lo, hi) {
    return Math.min(hi, Math.max(lo, value));
  }

  function normalize(input) {
    var src = input || {};
    var status = src.filingStatus === 'single' ? 'single' : 'mfj';
    var price = Math.max(0, finite(src.price, 0));
    var growth = src.taxGrowth;
    var discount = clamp(finite(src.discount, 0), 0, 0.6);
    if (growth !== 'prop13' && growth !== 'inflation') growth = 'market';
    return {
      // 'sell': cash out at the end, with selling costs, recapture, and tax on both sides' gains.
      // 'keep': hold everything at market value, nothing sold, no tax at the end.
      exit: src.exit === 'keep' ? 'keep' : 'sell',
      // `price` is what the home is worth. An operator can pay less than that, and can put work into it.
      price: price,
      discount: discount,
      downPayment: clamp(finite(src.downPayment, 0), 0, price * (1 - discount)),
      rehabRate: clamp(finite(src.rehabRate, 0), 0, 1),
      rehabValue: clamp(finite(src.rehabValue, 1), 0, 5),
      hoursMonth: clamp(finite(src.hoursMonth, 0), 0, 700),
      hourValue: Math.max(0, finite(src.hourValue, 0)),
      extraMonth: Math.max(0, finite(src.extraMonth, 0)),
      // Mortgage rates wander once this is set: 'auto' refinances when they fall far enough, 'never' does not.
      // Left out, the rate stays put. rateShift, if set, moves rates once, in rateYear.
      refi: src.refi === 'auto' || src.refi === 'never' ? src.refi : '',
      rateShift: clamp(finite(src.rateShift, 0), -0.2, 0.2),
      rateYear: clamp(Math.round(finite(src.rateYear, 3)), 2, 50),
      annualRate: clamp(finite(src.annualRate, 0), 0, 0.5),
      years: clamp(finite(src.years, 30), 0, 50),
      horizonYears: clamp(finite(src.horizonYears, 30), 0, 50),
      propertyTaxRate: clamp(finite(src.propertyTaxRate, 0), 0, 0.2),
      taxGrowth: growth,
      insuranceYear: Math.max(0, finite(src.insuranceYear, 0)),
      maintenanceRate: clamp(finite(src.maintenanceRate, 0), 0, 0.2),
      // A roof costs what it costs. Cheap homes need more than a share of their price.
      maintenanceMin: Math.max(0, finite(src.maintenanceMin, 0)),
      // How much faster than inflation the insurance bill grows.
      insuranceGrowth: clamp(finite(src.insuranceGrowth, 0), -0.1, 0.2),
      hoaMonth: Math.max(0, finite(src.hoaMonth, 0)),
      pmiRate: clamp(finite(src.pmiRate, 0), 0, 0.05),
      closingCostRate: clamp(finite(src.closingCostRate, 0), 0, 0.2),
      sellingCostRate: clamp(finite(src.sellingCostRate, 0), 0, 0.2),
      homeAppreciation: clamp(finite(src.homeAppreciation, 0), -0.5, 0.5),
      stockReturn: clamp(finite(src.stockReturn, 0), -0.5, 0.5),
      stockVol: clamp(finite(src.stockVol, 0), 0, 1),
      rentGrowth: clamp(finite(src.rentGrowth, finite(src.inflation, 0)), -0.5, 0.5),
      investmentDrag: clamp(finite(src.investmentDrag, 0), 0, 0.2),
      inflation: clamp(finite(src.inflation, 0), 0, 0.2),
      rentMonth: Math.max(0, finite(src.rentMonth, 0)),
      vacancyRate: clamp(finite(src.vacancyRate, 0.05), 0, 0.9),
      managementRate: clamp(finite(src.managementRate, 0), 0, 0.5),
      landFraction: clamp(finite(src.landFraction, 0.2), 0, 0.95),
      filingStatus: status,
      income: src.income == null || src.income === '' || !isFinite(+src.income) ? 0 : Math.max(0, +src.income),
      stateCode: typeof src.stateCode === 'string' ? src.stateCode : '',
      cityName: typeof src.cityName === 'string' ? src.cityName : ''
    };
  }

  function mortgagePayment(principal, annualRate, years) {
    var n = Math.round(years * 12);
    if (!(principal > 0) || n <= 0) return 0;
    var r = annualRate / 12;
    if (r === 0) return principal / n;
    var powN = Math.pow(1 + r, n);
    return principal * (r * powN) / (powN - 1);
  }

  function monthlyFromAnnual(annual) {
    if (annual <= -0.999) return -0.999;
    return Math.pow(1 + annual, 1 / 12) - 1;
  }

  function upkeep(spec) {
    return spec.price > 0 ? Math.max(spec.price * spec.maintenanceRate, spec.maintenanceMin) : 0;
  }

  function passiveAllowance(income) {
    if (income >= 150000) return 0;
    if (income <= 100000) return 25000;
    return 25000 * (150000 - income) / 50000;
  }

  // Income and the tax brackets both rise with inflation: `ix` is how far prices have come since year one.
  // The NIIT threshold and the $25,000 loss allowance are fixed dollars in the law, so they do not.
  function niitOn(spec, amount, total) {
    var threshold = spec.filingStatus === 'single' ? 200000 : 250000;
    return 0.038 * Math.min(Math.max(0, amount), Math.max(0, total - threshold));
  }

  // Tax on a long- or short-term gain stacked on `base` income, both in that year's dollars.
  function gainTax(spec, gain, base, longTerm, ix) {
    var Rules = root.TaxRules;
    if (!Rules || !(gain > 0)) return 0;
    ix = ix || 1;
    base = Math.max(0, base);
    var real = Rules.taxOnGain({
      status: spec.filingStatus,
      state: spec.stateCode,
      city: spec.cityName,
      income: base / ix,
      taxableGain: gain / ix,
      longTerm: longTerm
    });
    return ix * (real - niitOn(spec, gain / ix, (base + gain) / ix)) + niitOn(spec, gain, base + gain);
  }

  function ordinaryOnExtra(spec, extraNominal, ix) {
    var Rules = root.TaxRules;
    if (!Rules || !extraNominal) return 0;
    ix = ix || 1;
    var extra = extraNominal / ix;
    var status = spec.filingStatus;
    var income = spec.income;
    var std = status === 'single' ? 16100 : 32200;
    var fed = Rules.ordinaryTax(status, Math.max(0, income + extra - std)) - Rules.ordinaryTax(status, Math.max(0, income - std));
    var state = Rules.stateIncomeTax(spec.stateCode, status, Math.max(0, income + extra), 0, spec.cityName)
      - Rules.stateIncomeTax(spec.stateCode, status, income, 0, spec.cityName);
    return ix * (fed + state) + niitOn(spec, extraNominal, income * ix + extraNominal);
  }

  function yearPosition(spec, ytdProfit, suspendedStart, ix) {
    if (ytdProfit >= 0) {
      var use = Math.min(Math.max(0, suspendedStart), ytdProfit);
      return { recognized: ytdProfit - use, suspended: Math.max(0, suspendedStart) - use };
    }
    var allowed = Math.min(-ytdProfit, passiveAllowance(spec.income * (ix || 1)));
    return { recognized: -allowed, suspended: Math.max(0, suspendedStart) + (-ytdProfit - allowed) };
  }

  // Tax on selling the rental, beyond the tax on wages alone.
  // U is depreciation taken (unrecaptured section 1250 gain), G the rest of the gain, L the suspended
  // passive losses. Section 469(g) frees L at the sale as an ordinary deduction, so it comes off the
  // wages first. U is stacked on what is left and taxed at ordinary rates, but never above 25%.
  // G is stacked on top of both. Returns the tax and the ordinary income the gain sat on.
  function saleTax(spec, U, G, L, longTerm, ix) {
    var Rules = root.TaxRules;
    ix = ix || 1;
    U = Math.max(0, U);
    G = Math.max(0, G);
    L = Math.max(0, L);
    if (!Rules) return { tax: 0, base: spec.income * ix };
    if (!longTerm) {
      // A sale within a year is all ordinary income.
      U += G;
      G = 0;
    }
    var status = spec.filingStatus;
    var income = spec.income;
    var std = status === 'single' ? 16100 : 32200;
    var afterLoss = income - L / ix;
    var base = afterLoss + U / ix;
    var fedLoss = Rules.ordinaryTax(status, Math.max(0, afterLoss - std)) - Rules.ordinaryTax(status, Math.max(0, income - std));
    var fedU = Rules.ordinaryTax(status, Math.max(0, base - std)) - Rules.ordinaryTax(status, Math.max(0, afterLoss - std));
    if (longTerm) fedU = Math.min(fedU, 0.25 * U / ix);
    var state = Rules.stateIncomeTax(spec.stateCode, status, Math.max(0, base), 0, spec.cityName)
      - Rules.stateIncomeTax(spec.stateCode, status, income, 0, spec.cityName);
    var niit = niitOn(spec, U - L, base * ix);
    var baseNominal = Math.max(0, base * ix);
    var cap = gainTax(spec, G, baseNominal, true, ix);
    return { tax: ix * (fedLoss + fedU + state) + niit + cap, base: baseNominal + G };
  }

  function project(raw) {
    var spec = normalize(raw);
    var price = spec.price;
    var down = spec.downPayment;
    var paid = price * (1 - spec.discount);
    var rehab = price * spec.rehabRate;
    var loan0 = Math.max(0, paid - down);
    var closing = paid * spec.closingCostRate;
    var cashIn = down + closing + rehab;
    var basis = paid + closing + rehab;
    // The land never depreciates. Money put into the building does.
    var depreciable = (paid + closing) * (1 - spec.landFraction) + rehab;
    var depMonth = DEP_MONTHS > 0 ? depreciable / DEP_MONTHS : 0;
    var nHor = Math.max(0, Math.round(spec.horizonYears * 12));
    var nLoan = Math.max(0, Math.round(spec.years * 12));
    var payment = mortgagePayment(loan0, spec.annualRate, spec.years);
    var firstPayment = payment;
    var r = spec.annualRate / 12;
    var homeMonthly = monthlyFromAnnual(spec.homeAppreciation);
    // The typical path compounds at (1+mu)e^(-sigma^2/2) - 1 (companion, eq-drag-limit).
    var stockTypical = (1 + spec.stockReturn) * Math.exp(-spec.stockVol * spec.stockVol / 2) - 1;
    var stockMonthly = monthlyFromAnnual(stockTypical - spec.investmentDrag);
    var home = price + rehab * spec.rehabValue;
    // The average loan over many rate paths. Extra principal is left to the plain loan.
    var plan = spec.refi === 'auto' && root.Rates && loan0 > 0 && nHor > 0 && !spec.extraMonth
      ? root.Rates.average({ rate: spec.annualRate, years: spec.years, months: nHor, cost: spec.closingCostRate,
        ltv: loan0 / price, growth: spec.homeAppreciation, shift: spec.rateShift, year: spec.rateYear }) : null;
    var loanEnd = plan ? Infinity : nLoan;
    var balance = loan0;
    var stock = cashIn;
    var stockBasis = stock;
    var side = 0;
    var sideBasis = 0;
    var accumDep = 0;
    var suspendedStart = 0;
    var recognizedTax = 0;
    var ytd = blankYear();

    function blankYear() {
      return { collected: 0, interest: 0, tax: 0, ins: 0, maint: 0, hoa: 0, mgmt: 0, pmi: 0, dep: 0 };
    }

    function ytdProfit() {
      return ytd.collected - ytd.interest - ytd.tax - ytd.ins - ytd.maint - ytd.hoa - ytd.mgmt - ytd.pmi - ytd.dep;
    }

    function annualPropertyTax(year) {
      var g = spec.homeAppreciation;
      if (spec.taxGrowth === 'prop13') g = Math.min(spec.inflation, 0.02);
      else if (spec.taxGrowth === 'inflation') g = spec.inflation;
      return paid * Math.pow(1 + g, year) * spec.propertyTaxRate;
    }

    function monthCosts(year) {
      var growth = Math.pow(1 + spec.inflation, year);
      var rent = spec.rentMonth * Math.pow(1 + spec.rentGrowth, year);
      var collected = rent * (1 - spec.vacancyRate);
      return {
        rent: rent,
        collected: collected,
        vacancy: rent - collected,
        management: collected * spec.managementRate,
        propertyTax: annualPropertyTax(year) / 12,
        insurance: spec.insuranceYear * growth * Math.pow(1 + spec.insuranceGrowth, year) / 12,
        maintenance: upkeep(spec) * growth / 12,
        hoa: spec.hoaMonth * growth
      };
    }

    function mark(month) {
      var ix = Math.pow(1 + spec.inflation, Math.floor(Math.max(0, month - 1) / 12));
      var pos = yearPosition(spec, ytdProfit(), suspendedStart, ix);
      var realized = home * (1 - spec.sellingCostRate);
      var gain = Math.max(0, realized - (basis - accumDep));
      var recapture = Math.min(accumDep, gain);
      var capGain = Math.max(0, gain - recapture);
      var heldLong = month > 12;
      var keep = spec.exit === 'keep';
      var sale = keep ? { tax: 0, base: spec.income * ix } : saleTax(spec, recapture, capGain, pos.suspended, heldLong, ix);
      var tax = sale.tax;
      // The side account is sold the same year, on top of the rental gain.
      var sideTax = keep ? 0 : gainTax(spec, side - sideBasis, sale.base, heldLong, ix);
      var stockOnlyTax = keep ? 0 : gainTax(spec, stock - stockBasis, spec.income * ix, heldLong, ix);
      var proceeds = (keep ? home : realized) - balance - tax;
      var rentalNominal = proceeds + side - sideTax;
      var stockNominal = stock - stockOnlyTax;
      var discount = Math.pow(1 + spec.inflation, month / 12);
      if (!(discount > 0)) discount = 1;
      return {
        month: month,
        home: home,
        balance: balance,
        stock: stock,
        side: side,
        gain: gain,
        saleTax: tax,
        proceeds: proceeds,
        depreciation: accumDep,
        suspended: pos.suspended,
        sideTax: sideTax,
        stockTax: stockOnlyTax,
        rentalNominal: rentalNominal,
        stockNominal: stockNominal,
        rentalReal: rentalNominal / discount,
        stockReal: stockNominal / discount
      };
    }

    var points = [mark(0)];
    var totalInterest = 0;
    var pmiMonths = 0;
    var seenPmi = false;
    var pmiStopMonth = null;
    var first = null;
    var firstYearCash = 0;
    var firstYearTax = 0;
    var firstYearDep = 0;
    var firstYearPrincipal = 0;

    for (var m = 0; m < nHor; m++) {
      if (m > 0 && m % 12 === 0) {
        suspendedStart = yearPosition(spec, ytdProfit(), suspendedStart, Math.pow(1 + spec.inflation, m / 12 - 1)).suspended;
        recognizedTax = 0;
        ytd = blankYear();
      }

      var refiCost = 0;
      var startBalance = balance;
      home *= 1 + homeMonthly;

      var interest = 0;
      var principal = 0;
      if (plan) {
        interest = loan0 * plan.interest[m];
        principal = loan0 * plan.principal[m];
        refiCost = loan0 * plan.cost[m];
        balance = loan0 * plan.start[m + 1];
      } else if (startBalance > 0 && m < loanEnd) {
        if (r === 0) {
          principal = Math.min(payment, startBalance);
        } else {
          var accrued = startBalance * r;
          if (payment < accrued) {
            interest = payment;
            principal = 0;
          } else {
            interest = accrued;
            principal = Math.min(payment - accrued, startBalance);
          }
        }
        principal = Math.min(startBalance, principal + spec.extraMonth);
        balance = startBalance - principal;
        if (balance < 0.005) balance = 0;
      }
      totalInterest += interest;

      var year = Math.floor(m / 12);
      var c = monthCosts(year);
      var pmi = 0;
      if (loan0 > 0 && startBalance > paid * 0.8 + 1e-6 && m < loanEnd) {
        pmi = loan0 * spec.pmiRate / 12;
        pmiMonths += 1;
        seenPmi = true;
      } else if (seenPmi && pmiStopMonth == null) {
        pmiStopMonth = m + 1;
      }

      var dep = 0;
      if (accumDep < depreciable - 1e-6) {
        dep = Math.min(depMonth, depreciable - accumDep);
        accumDep += dep;
      }

      ytd.collected += c.collected;
      ytd.interest += interest;
      ytd.tax += c.propertyTax;
      ytd.ins += c.insurance;
      ytd.maint += c.maintenance;
      ytd.hoa += c.hoa;
      ytd.mgmt += c.management;
      ytd.pmi += pmi;
      ytd.dep += dep;

      var ix = Math.pow(1 + spec.inflation, year);
      var pos = yearPosition(spec, ytdProfit(), suspendedStart, ix);
      var taxNow = ordinaryOnExtra(spec, pos.recognized, ix);
      var taxCash = taxNow - recognizedTax;
      recognizedTax = taxNow;

      var cashFlow = c.collected - c.management - c.propertyTax - c.insurance - c.maintenance - c.hoa - pmi - interest - principal - taxCash - refiCost;
      stock *= 1 + stockMonthly;
      side *= 1 + stockMonthly;
      if (cashFlow >= 0) {
        side += cashFlow;
        sideBasis += cashFlow;
      } else {
        stock += -cashFlow;
        stockBasis += -cashFlow;
      }
      // Hours spent on the house are not free. The stock investor works them for pay and invests it.
      var labor = spec.hoursMonth * spec.hourValue * ix;
      stock += labor;
      stockBasis += labor;

      var point = mark(m + 1);
      point.rent = c.rent;
      point.collected = c.collected;
      point.vacancy = c.vacancy;
      point.management = c.management;
      point.propertyTax = c.propertyTax;
      point.insurance = c.insurance;
      point.maintenance = c.maintenance;
      point.hoa = c.hoa;
      point.pmi = pmi;
      point.interest = interest;
      point.principal = principal;
      point.payment = interest + principal;
      point.depMonth = dep;
      point.incomeTax = taxCash;
      point.cashFlow = cashFlow;
      point.labor = labor;
      point.refiCost = refiCost;
      points.push(point);
      if (!first) first = point;
      if (m < 12) {
        firstYearCash += cashFlow;
        firstYearTax += taxCash;
        firstYearDep += dep;
        firstYearPrincipal += principal;
      }
    }

    var last = points[points.length - 1];
    var cross = null;
    var i;
    for (i = 0; i < points.length; i++) {
      if (points[i].rentalReal > points[i].stockReal) {
        cross = points[i].month;
        break;
      }
    }

    return {
      input: spec,
      points: points,
      first: first,
      loan: loan0,
      payment: firstPayment,
      closing: closing,
      paid: paid,
      rehab: rehab,
      cashIn: cashIn,
      basis: basis,
      depreciable: depreciable,
      stockTypical: stockTypical,
      totals: {
        interest: totalInterest,
        pmiMonths: pmiMonths,
        pmiStopMonth: pmiStopMonth,
        firstYearCash: firstYearCash,
        firstYearTax: firstYearTax,
        firstYearDep: firstYearDep,
        firstYearPrincipal: firstYearPrincipal,
        allowance: passiveAllowance(spec.income),
        crossoverMonth: cross,
        endsAhead: last.rentalReal > last.stockReal
      }
    };
  }

  // The numbers landlords quote, before income tax, from the first month at full rent.
  function metrics(result) {
    var spec = result.input;
    var f = result.first;
    if (!f) return null;
    var operating = f.propertyTax + f.insurance + f.maintenance + f.hoa;
    var noi = f.collected - f.management - operating;
    var debt = result.payment + f.pmi;
    var kept = (1 - spec.vacancyRate) * (1 - spec.managementRate);
    var cost = result.paid + result.rehab;
    return {
      noiYear: noi * 12,
      capRate: cost > 0 ? noi * 12 / cost : 0,
      cashOnCash: result.cashIn > 0 ? (noi - debt) * 12 / result.cashIn : null,
      breakEvenRent: kept > 0 ? (operating + debt) / kept : null,
      coverage: debt > 0 ? noi / debt : null
    };
  }

  // Yearly rate that sets a list of monthly flows to zero.
  function yearlyReturn(flows) {
    var lo = -0.08;
    var hi = 0.08;
    for (var j = 0; j < 60; j++) {
      var mid = (lo + hi) / 2;
      var v = 0;
      for (var k = flows.length - 1; k >= 0; k--) v = v / (1 + mid) + flows[k];
      if (v > 0) lo = mid;
      else hi = mid;
    }
    return Math.pow(1 + lo, 12) - 1;
  }

  // What the property alone earned on the cash put into it, after tax, and what stocks earned on the same cash.
  function returns(result) {
    var pts = result.points;
    var n = pts.length - 1;
    var home = [-result.cashIn];
    var stock = [-result.cashIn];
    for (var k = 1; k <= n; k++) {
      home.push(pts[k].cashFlow - pts[k].labor);
      stock.push(Math.min(0, pts[k].cashFlow) - pts[k].labor);
    }
    home[n] += pts[n].proceeds;
    stock[n] += pts[n].stockNominal;
    return { home: yearlyReturn(home), stock: yearlyReturn(stock) };
  }

  // The loan rate at which borrowing stops adding to the return: above it, paying cash earns more.
  function breakEvenRate(input) {
    var spec = normalize(input);
    var paid = spec.price * (1 - spec.discount);
    if (!(paid > 0) || spec.downPayment >= paid) return null;
    var cash = returns(project(Object.assign({}, spec, { downPayment: paid }))).home;
    var lo = 0;
    var hi = 0.2;
    for (var j = 0; j < 16; j++) {
      var mid = (lo + hi) / 2;
      var got = returns(project(Object.assign({}, spec, { annualRate: mid, refi: '' }))).home;
      if (got > cash) lo = mid;
      else hi = mid;
    }
    return { rate: lo, cashReturn: cash };
  }

  function marketRent(yieldRate, anchor, price) {
    if (!(price > 0) || !(yieldRate > 0)) return 0;
    var base = anchor > 0 ? anchor : price;
    return (base * yieldRate / 12) * Math.pow(price / base, RENT_ELASTICITY);
  }

  function scaledRent(rent, fromPrice, toPrice) {
    if (!(toPrice > 0) || !(fromPrice > 0) || !(rent > 0)) return 0;
    return rent * Math.pow(toPrice / fromPrice, RENT_ELASTICITY);
  }

  function atPrice(input, price) {
    var spec = normalize(input);
    var next = price > 0 ? price : 0;
    return normalize(Object.assign({}, spec, {
      price: next,
      downPayment: spec.price > 0 ? spec.downPayment * next / spec.price : spec.downPayment,
      insuranceYear: spec.price > 0 ? spec.insuranceYear * next / spec.price : spec.insuranceYear,
      rentMonth: scaledRent(spec.rentMonth, spec.price, next)
    }));
  }

  root.RentalModel = {
    normalize: normalize,
    project: project,
    atPrice: atPrice,
    marketRent: marketRent,
    scaledRent: scaledRent,
    RENT_ELASTICITY: RENT_ELASTICITY,
    mortgagePayment: mortgagePayment,
    passiveAllowance: passiveAllowance,
    saleTax: saleTax,
    gainTax: gainTax,
    yearPosition: yearPosition,
    ordinaryOnExtra: ordinaryOnExtra,
    monthlyFromAnnual: monthlyFromAnnual,
    upkeep: upkeep,
    metrics: metrics,
    returns: returns,
    breakEvenRate: breakEvenRate
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
