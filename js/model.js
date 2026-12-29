(function (root) {
  'use strict';

  // Tax year 2026. Standard deduction: IRS Rev. Proc. 2025-32.
  // SALT cap: IRC §164(b)(7), $40,400, phased down above $505,000 MAGI to a $10,000 floor.
  // Mortgage cap: IRC §163(h), $750,000 of acquisition debt (single and joint).
  // Home-sale exclusion: IRC §121, $250,000 / $500,000, unchanged since 1997.
  var RULES = {
    taxYear: 2026,
    standardDeduction: { single: 16100, mfj: 32200 },
    saltCap: 40400,
    saltFloor: 10000,
    saltPhaseoutStart: 505000,
    saltPhaseoutRate: 0.30,
    mortgageCap: { single: 750000, mfj: 750000 },
    gainExclusion: { single: 250000, mfj: 500000 },
    prop13Cap: 0.02,
    // California never adopted the 2017 cap: its return deducts interest on up to $1,000,000.
    stateMortgageCap: { CA: 1000000 }
  };

  // The return a typical (median) path compounds at, from the expected yearly return and its volatility.
  // Wealth multiplies, so the median grows at (1+mu)e^(-sigma^2/2) - 1, not at mu (companion, eq-drag-limit).
  function typicalReturn(mean, vol) {
    var m = typeof mean === 'number' && isFinite(mean) ? mean : 0;
    var v = typeof vol === 'number' && isFinite(vol) ? Math.max(0, vol) : 0;
    return (1 + m) * Math.exp(-v * v / 2) - 1;
  }

  function finite(value, fallback) {
    return typeof value === 'number' && isFinite(value) ? value : fallback;
  }

  function clamp(value, lo, hi) {
    return Math.min(hi, Math.max(lo, value));
  }

  function saltCapAmount(magi) {
    if (magi == null || !isFinite(magi)) return RULES.saltCap;
    var reduction = Math.max(0, magi - RULES.saltPhaseoutStart) * RULES.saltPhaseoutRate;
    return Math.max(RULES.saltFloor, RULES.saltCap - reduction);
  }

  function normalize(input) {
    var src = input || {};
    var status = src.filingStatus === 'single' ? 'single' : 'mfj';
    var price = Math.max(0, finite(src.price, 0));
    var growth = src.taxGrowth;
    if (growth !== 'prop13' && growth !== 'inflation') growth = 'market';
    return {
      // 'sell': both sides cash out at the end and pay selling costs and tax on their gains.
      // 'keep': both keep what they have, valued at market, with nothing sold.
      exit: src.exit === 'keep' ? 'keep' : 'sell',
      price: price,
      downPayment: clamp(finite(src.downPayment, 0), 0, price),
      annualRate: clamp(finite(src.annualRate, 0), 0, 0.5),
      years: clamp(finite(src.years, 30), 0, 50),
      horizonYears: clamp(finite(src.horizonYears, 30), 0, 50),
      propertyTaxRate: clamp(finite(src.propertyTaxRate, 0), 0, 0.2),
      taxGrowth: growth,
      insuranceYear: Math.max(0, finite(src.insuranceYear, 0)),
      // How much faster than inflation premiums rise.
      insuranceGrowth: clamp(finite(src.insuranceGrowth, 0), -0.1, 0.2),
      maintenanceRate: clamp(finite(src.maintenanceRate, 0), 0, 0.2),
      hoaMonth: Math.max(0, finite(src.hoaMonth, 0)),
      pmiRate: clamp(finite(src.pmiRate, 0), 0, 0.05),
      closingCostRate: clamp(finite(src.closingCostRate, 0), 0, 0.2),
      sellingCostRate: clamp(finite(src.sellingCostRate, 0), 0, 0.2),
      homeAppreciation: clamp(finite(src.homeAppreciation, 0), -0.5, 0.5),
      stockReturn: clamp(finite(src.stockReturn, 0), -0.5, 0.5),
      // Volatility of the stock return. 0 compounds the typed return as if it arrived every year.
      stockVol: clamp(finite(src.stockVol, 0), 0, 1),
      // Rent growth. Missing means inflation, the older behavior.
      rentGrowth: clamp(finite(src.rentGrowth, finite(src.inflation, 0)), -0.5, 0.5),
      investmentDrag: clamp(finite(src.investmentDrag, 0), 0, 0.2),
      inflation: clamp(finite(src.inflation, 0), 0, 0.2),
      rentMonth: Math.max(0, finite(src.rentMonth, 0)),
      // Money outside retirement accounts. What the purchase does not use stays invested, on both sides.
      savings: Math.max(0, finite(src.savings, 0)),
      // 'auto' refinances when rates fall far enough. rateShift, if set, moves rates once, in rateYear.
      refi: src.refi === 'auto' ? 'auto' : '',
      rateShift: clamp(finite(src.rateShift, 0), -0.2, 0.2),
      rateYear: clamp(Math.round(finite(src.rateYear, 3)), 2, 50),
      // Things that go wrong: a bill in today's dollars, insurance that doubles, and a renter who saves less
      // than the whole difference. A year of 0 means never.
      billAmount: Math.max(0, finite(src.billAmount, 0)),
      billYear: clamp(Math.round(finite(src.billYear, 0)), 0, 50),
      insuranceDoubles: clamp(Math.round(finite(src.insuranceDoubles, 0)), 0, 50),
      renterSaves: clamp(finite(src.renterSaves, 1), 0, 1),
      // What the household puts toward housing and saving each month, by month, if more than either side costs.
      // Without it, a buyer with a bigger payment is also a buyer who puts in more money.
      budget: src.budget && src.budget.length ? src.budget : null,
      filingStatus: status,
      federalRate: clamp(finite(src.federalRate, 0), 0, 0.5),
      stateRate: clamp(finite(src.stateRate, 0), 0, 0.2),
      ltcgRate: clamp(finite(src.ltcgRate, 0), 0, 0.4),
      otherSalt: Math.max(0, finite(src.otherSalt, 0)),
      otherItemized: Math.max(0, finite(src.otherItemized, 0)),
      magi: src.magi == null || src.magi === '' || !isFinite(src.magi) ? null : Math.max(0, src.magi),
      // Household wages, treated as MAGI. Null keeps the flat rates passed in.
      income: src.income == null || src.income === '' || !isFinite(+src.income) ? null : Math.max(0, +src.income),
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

  // Closed form for tests. The projection itself amortizes month by month.
  function balanceAfter(principal, annualRate, years, monthsPaid) {
    var n = Math.round(years * 12);
    var t = Math.max(0, monthsPaid);
    if (!(principal > 0) || t <= 0) return Math.max(0, principal);
    if (t >= n) return 0;
    var r = annualRate / 12;
    if (r === 0) return principal * (1 - t / n);
    var powT = Math.pow(1 + r, t);
    var payment = mortgagePayment(principal, annualRate, years);
    return principal * powT - payment * (powT - 1) / r;
  }

  function annualPropertyTax(input, year) {
    var spec = normalize(input);
    var g = spec.homeAppreciation;
    if (spec.taxGrowth === 'prop13') g = Math.min(spec.inflation, RULES.prop13Cap);
    else if (spec.taxGrowth === 'inflation') g = spec.inflation;
    return spec.price * Math.pow(1 + g, year) * spec.propertyTaxRate;
  }

  function monthCosts(input, year) {
    var spec = normalize(input);
    var growth = Math.pow(1 + spec.inflation, year);
    return {
      propertyTax: annualPropertyTax(spec, year) / 12,
      insurance: (spec.insuranceDoubles && year + 1 >= spec.insuranceDoubles ? 2 : 1) * spec.insuranceYear * growth * Math.pow(1 + spec.insuranceGrowth, year) / 12,
      maintenance: spec.price * spec.maintenanceRate * growth / 12,
      hoa: spec.hoaMonth * growth,
      rent: spec.rentMonth * Math.pow(1 + spec.rentGrowth, year)
    };
  }

  // Wages and the brackets both rise with inflation: `ix` is how far prices have come since the first year. The
  // SALT and mortgage caps are fixed dollars in the law, so they do not.
  function beginTaxYear(input, salt, std, ix) {
    var salted = input.otherSalt * ix;
    var other = Math.min(salted, salt) + input.otherItemized * ix;
    var tax = {
      ix: ix,
      std: std * ix,
      federalRate: input.federalRate,
      stateRate: input.stateRate,
      other: other,
      ytdHousing: 0,
      ytdProp: 0,
      ytdInterest: 0,
      ytdStateProp: 0,
      otherItemized: input.otherItemized,
      saltRoom: Math.max(0, salt - salted),
      prevBenefit: Math.max(0, other - std * ix) * input.federalRate,
      prevStateBenefit: 0,
      income: input.income,
      filingStatus: input.filingStatus,
      stateCode: input.stateCode,
      cityName: input.cityName
    };
    if (input.income != null) {
      var taxableRent = Math.max(0, input.income - Math.max(tax.std, other) / ix);
      tax.rentFederal = TaxRules.ordinaryTax(input.filingStatus, taxableRent);
      // The renter's state return: other itemized deductions, or the state standard deduction.
      tax.stateBase = TaxRules.stateIncomeTax(input.stateCode, input.filingStatus, input.income, input.otherItemized, input.cityName, 0);
      tax.prevBenefit = 0;
    }
    return tax;
  }

  // Federal savings are only the housing deductions that clear the standard
  // deduction beyond what the household could already itemize without the house.
  // With an income, that difference is computed on the 2026 brackets. Otherwise
  // it is the flat federal rate passed in.
  function addHousing(tax, deductibleInterest, propertyTaxMonth, stateInterest) {
    if (stateInterest == null) stateInterest = deductibleInterest;
    var room = Math.max(0, tax.saltRoom - tax.ytdProp);
    var propDeduct = Math.min(Math.max(0, propertyTaxMonth), room);
    tax.ytdProp += propDeduct;
    tax.ytdHousing += deductibleInterest + propDeduct;
    var fedIncrement;
    if (tax.income == null) {
      var ownerBenefit = Math.max(0, tax.other + tax.ytdHousing - tax.std) * tax.federalRate;
      fedIncrement = ownerBenefit - tax.prevBenefit;
      tax.prevBenefit = ownerBenefit;
    } else {
      var itemized = tax.other + tax.ytdHousing;
      var taxableOwn = Math.max(0, tax.income - Math.max(tax.std, itemized) / tax.ix);
      var benefit = tax.ix * (tax.rentFederal - TaxRules.ordinaryTax(tax.filingStatus, taxableOwn));
      fedIncrement = benefit - tax.prevBenefit;
      tax.prevBenefit = benefit;
    }
    var stateSavings;
    if (tax.income == null) {
      stateSavings = stateInterest * tax.stateRate;
    } else {
      // The owner's state return adds mortgage interest and the whole property tax bill (state
      // returns have no SALT cap). Itemizing replaces the state standard deduction.
      tax.ytdInterest += stateInterest;
      tax.ytdStateProp += Math.max(0, propertyTaxMonth);
      var home = (tax.ytdInterest + tax.ytdStateProp) / tax.ix;
      var stateBenefit = tax.ix * (tax.stateBase - TaxRules.stateIncomeTax(tax.stateCode, tax.filingStatus, tax.income,
        tax.otherItemized + home, tax.cityName, home));
      stateSavings = stateBenefit - tax.prevStateBenefit;
      tax.prevStateBenefit = stateBenefit;
    }
    return {
      propDeduct: propDeduct,
      fedIncrement: fedIncrement,
      stateSavings: stateSavings,
      ytdHousing: tax.ytdHousing,
      ownerItemized: tax.other + tax.ytdHousing
    };
  }

  // The loan as it will be paid, per dollar borrowed: the average over many rate paths, or `rates` themselves
  // when one market is being simulated. Null when it is never refinanced.
  function refinanced(input, loan0, months, path) {
    if (input.refi !== 'auto' || !root.Rates || !(loan0 > 0) || !(input.price > 0) || !(months > 0)) return null;
    if (path && path.rates) {
      var worth = [input.price / loan0];
      for (var y = 0; y < path.home.length; y++) worth.push(worth[y] * path.home[y]);
      return root.Rates.loan(path.rates, { years: input.years, months: months, cost: input.closingCostRate, cover: function (at) { return worth[at]; } });
    }
    return root.Rates.average({ rate: input.annualRate, years: input.years, months: months, cost: input.closingCostRate,
      ltv: loan0 / input.price, growth: input.homeAppreciation, shift: input.rateShift, year: input.rateYear });
  }

  // `raw.path` replaces the steady growth rates with one simulated market: growth factors for each year
  // of { home, rent, stock }. The odds are checked against it in the tests.
  function project(raw) {
    var input = normalize(raw);
    var path = raw && raw.path;
    // The price map needs only some months. Valuing and taxing a sale is the slow part, so it can skip the rest.
    var every = raw && raw.marksEvery || 1;
    var costs = null;
    var homeLevel = 1;
    var rentLevel = 1;
    var nLoan = Math.round(input.years * 12);
    var nHor = Math.round(input.horizonYears * 12);
    var price = input.price;
    var loan0 = price - input.downPayment;
    var r = input.annualRate / 12;
    var payment = mortgagePayment(loan0, input.annualRate, input.years);
    var cap = RULES.mortgageCap[input.filingStatus];
    var std = RULES.standardDeduction[input.filingStatus];
    var exclusion = RULES.gainExclusion[input.filingStatus];
    var salt = saltCapAmount(input.magi);
    var stockTypical = typicalReturn(input.stockReturn, input.stockVol);
    var stockAnnual = stockTypical - input.investmentDrag;
    var stateCap = RULES.stateMortgageCap[input.stateCode] || cap;
    var stockMonthly = Math.pow(1 + stockAnnual, 1 / 12) - 1;
    var homeMonthly = Math.pow(1 + input.homeAppreciation, 1 / 12) - 1;
    var closing = price * input.closingCostRate;
    var basis = price + closing;

    var home = price;
    var balance = loan0;
    // Each side's stock account and what went into it. Cashing out taxes the gain above that basis.
    var spare = Math.max(0, input.savings - input.downPayment - closing);
    var taxPort = spare;
    var taxBasis = spare;
    var rentPort = input.downPayment + closing + spare;
    var rentBasis = rentPort;

    // Tax on a gain stacked on top of `extra` other gain the same year. Long-term means held over a year.
    function gainTax(gain, extra, heldLong, ix) {
      if (!(gain > 0)) return 0;
      if (input.income == null) {
        return gain * ((heldLong ? input.ltcgRate : input.federalRate) + input.stateRate);
      }
      return TaxRules.laterGainTax({ income: input.income, status: input.filingStatus, state: input.stateCode,
        city: input.cityName, longTerm: heldLong }, extra, gain, ix);
    }

    function mark(month) {
      if (input.exit === 'keep') {
        var keepHouse = home - balance + taxPort;
        var keepDiscount = Math.pow(1 + input.inflation, month / 12);
        return {
          month: month, home: home, balance: balance, gain: Math.max(0, home - basis), gainsTax: 0,
          taxPortfolio: taxPort, rentPortfolio: rentPort, ownerStockTax: 0, renterStockTax: 0,
          houseNominal: keepHouse, rentNominal: rentPort,
          houseReal: keepHouse / keepDiscount, rentReal: rentPort / keepDiscount
        };
      }
      var realized = home * (1 - input.sellingCostRate);
      var gain = Math.max(0, realized - basis);
      var heldLong = month > 12;
      var excluded = month >= 24 ? exclusion : 0;
      var ix = Math.pow(1 + input.inflation, Math.floor(Math.max(0, month - 1) / 12));
      var taxable = Math.max(0, gain - excluded);
      var gainsTax = gainTax(taxable, 0, heldLong, ix);
      // The owner's account is sold the same year as the house, so its gain stacks on the house gain.
      var ownerStockGain = Math.max(0, taxPort - taxBasis);
      var ownerStockTax = gainTax(ownerStockGain, taxable, heldLong, ix);
      var renterStockGain = Math.max(0, rentPort - rentBasis);
      var renterStockTax = gainTax(renterStockGain, 0, heldLong, ix);
      var nominalHouse = realized - balance - gainsTax + taxPort - ownerStockTax;
      var nominalRent = rentPort - renterStockTax;
      var discount = Math.pow(1 + input.inflation, month / 12);
      return {
        month: month,
        home: home,
        balance: balance,
        gain: gain,
        gainsTax: gainsTax,
        taxPortfolio: taxPort,
        rentPortfolio: rentPort,
        ownerStockTax: ownerStockTax,
        renterStockTax: renterStockTax,
        houseNominal: nominalHouse,
        rentNominal: nominalRent,
        houseReal: nominalHouse / discount,
        rentReal: nominalRent / discount
      };
    }

    var plan = refinanced(input, loan0, nHor, path);
    var outlays = new Float64Array(nHor);
    var points = [mark(0)];
    var totalInterest = 0;
    var pmiMonths = 0;
    var seenPmi = false;
    var pmiStopMonth = null;
    var first = null;
    var firstYearFederal = 0;
    var firstYearState = 0;
    var tax = null;

    for (var m = 0; m < nHor; m++) {
      if (m % 12 === 0) {
        var ix = input.income == null ? 1 : Math.pow(1 + input.inflation, m / 12);
        var saltYear = input.income == null ? salt : TaxRules.saltCapForYear(m / 12, input.income * ix);
        tax = beginTaxYear(input, saltYear, std, ix);
      }

      var startBalance = balance;
      var yearAt = Math.floor(m / 12);
      if (path && m % 12 === 0) {
        if (m > 0) {
          homeLevel *= path.home[yearAt - 1];
          rentLevel *= path.rent[yearAt - 1];
        }
        homeMonthly = Math.pow(path.home[yearAt], 1 / 12) - 1;
      }
      if (path && path.monthly) stockMonthly = path.monthly[m] - 1;
      else if (path && m % 12 === 0) stockMonthly = Math.pow(path.stock[yearAt], 1 / 12) - 1;
      home *= 1 + homeMonthly;

      var interest = 0;
      var principal = 0;
      var refiCost = 0;
      if (plan) {
        interest = loan0 * plan.interest[m];
        principal = loan0 * plan.principal[m];
        refiCost = loan0 * plan.cost[m];
        balance = loan0 * plan.start[m + 1];
      } else if (startBalance > 0 && m < nLoan) {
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
        balance = startBalance - principal;
        if (balance < 0.005) balance = 0;
      }

      if (m % 12 === 0) costs = monthCosts(input, yearAt);
      if (path) {
        costs.rent = input.rentMonth * rentLevel;
        if (input.taxGrowth === 'market') costs.propertyTax = price * homeLevel * input.propertyTaxRate / 12;
      }
      var pmi = 0;
      // Homeowners Protection Act: cancellation is based on the original value, not appreciation.
      if (loan0 > 0 && startBalance > price * 0.8 + 1e-6 && m < nLoan) {
        pmi = loan0 * input.pmiRate / 12;
        pmiMonths += 1;
        seenPmi = true;
      } else if (seenPmi && pmiStopMonth == null) {
        pmiStopMonth = m + 1;
      }

      var fraction = startBalance > 0 ? Math.min(1, cap / startBalance) : 0;
      var dedInterest = interest * fraction;
      var stateInterest = interest * (startBalance > 0 ? Math.min(1, stateCap / startBalance) : 0);
      var taxBits = addHousing(tax, dedInterest, costs.propertyTax, stateInterest);
      var stateSavings = taxBits.stateSavings;
      var savings = taxBits.fedIncrement + stateSavings;
      var bill = input.billYear && m === (input.billYear - 1) * 12 ? input.billAmount * Math.pow(1 + input.inflation, yearAt) : 0;
      var ownerOutlay = interest + principal + costs.propertyTax + costs.insurance + costs.maintenance + costs.hoa + pmi + refiCost + bill;

      // Whoever pays less for housing that month invests the difference. Tax savings are invested
      // on the buy side and are not also removed from the renter's deposit, or the deduction
      // would be counted twice.
      outlays[m] = ownerOutlay;
      var purse = Math.max(ownerOutlay, costs.rent, input.budget && m < input.budget.length ? input.budget[m] : 0);
      var renterDeposit = (purse - costs.rent) * input.renterSaves;
      var ownerDeposit = savings + purse - ownerOutlay;
      taxPort = taxPort * (1 + stockMonthly) + ownerDeposit;
      taxBasis = Math.max(0, taxBasis + ownerDeposit);
      rentPort = rentPort * (1 + stockMonthly) + renterDeposit;
      rentBasis += renterDeposit;

      totalInterest += interest;
      if (m < 12) {
        firstYearFederal += taxBits.fedIncrement;
        firstYearState += stateSavings;
      }
      if (m === 0) {
        first = {
          loan: loan0,
          r: r,
          n: nLoan,
          growthFactor: nLoan > 0 ? Math.pow(1 + r, nLoan) : 1,
          payment: payment,
          interest: interest,
          principal: principal,
          propertyTax: costs.propertyTax,
          insurance: costs.insurance,
          maintenance: costs.maintenance,
          hoa: costs.hoa,
          pmi: pmi,
          ownerOutlay: ownerOutlay,
          rent: costs.rent,
          renterDeposit: renterDeposit,
          ownerDeposit: ownerDeposit,
          savings: savings,
          federalSavings: taxBits.fedIncrement,
          stateSavings: stateSavings,
          deductibleInterest: dedInterest,
          stateDeductibleInterest: stateInterest,
          interestFraction: fraction,
          debtCap: cap,
          startBalance: startBalance,
          propertyTaxDeductible: taxBits.propDeduct,
          ytdHousing: taxBits.ytdHousing,
          standardDeduction: std,
          saltCap: salt
        };
      }
      if ((m + 1) % every === 0 || m + 1 === nHor) points.push(mark(m + 1));
    }

    var crossoverMonth = null;
    for (var i = 0; i < points.length; i++) {
      if (points[i].houseReal >= points[i].rentReal) {
        crossoverMonth = points[i].month;
        break;
      }
    }

    // Poterba's user cost: what owning costs per dollar of house each year, against the rent yield.
    // The opportunity cost is the stock return the down payment would have compounded at.
    var userParts = {
      opportunity: stockAnnual,
      propertyTax: input.propertyTaxRate,
      maintenance: input.maintenanceRate,
      insurance: price > 0 ? input.insuranceYear / price : 0,
      hoa: price > 0 ? input.hoaMonth * 12 / price : 0,
      appreciation: input.homeAppreciation,
      transactions: input.horizonYears > 0
        ? (input.closingCostRate + (input.exit === 'keep' ? 0 : input.sellingCostRate)) / input.horizonYears : 0
    };
    var userCost = userParts.opportunity + userParts.propertyTax + userParts.maintenance + userParts.insurance
      + userParts.hoa - userParts.appreciation + userParts.transactions;

    var last = points[points.length - 1];
    return {
      input: input,
      points: points,
      first: first,
      stockTypical: stockTypical,
      stockAnnual: stockAnnual,
      outlays: outlays,
      refi: plan && plan.share != null ? { share: plan.share, year: plan.typical } : null,
      userCost: {
        u: userCost,
        parts: userParts,
        rentYield: price > 0 ? 12 * input.rentMonth / price : 0
      },
      totals: {
        interest: totalInterest,
        pmiMonths: pmiMonths,
        pmiStopMonth: pmiStopMonth,
        firstYearFederal: firstYearFederal,
        firstYearState: firstYearState,
        firstYearSavings: firstYearFederal + firstYearState,
        crossoverMonth: crossoverMonth,
        endsAhead: last.houseReal >= last.rentReal,
        horizonMonths: nHor,
        loanMonths: nLoan
      }
    };
  }

  // Price sweep: keep the down-payment percent, maintenance rate, and cost-to-sell
  // rates. Scale the insurance quote with the price. Rent and HOA stay put.
  function atPrice(raw, price) {
    var input = normalize(raw);
    var ratio = input.price > 0 ? price / input.price : 0;
    var next = {};
    var key;
    for (key in input) next[key] = input[key];
    next.price = price;
    next.downPayment = input.downPayment * ratio;
    next.insuranceYear = input.insuranceYear * ratio;
    return next;
  }

  root.FinanceModel = {
    RULES: RULES,
    normalize: normalize,
    saltCapAmount: saltCapAmount,
    typicalReturn: typicalReturn,
    mortgagePayment: mortgagePayment,
    balanceAfter: balanceAfter,
    annualPropertyTax: annualPropertyTax,
    monthCosts: monthCosts,
    project: project,
    atPrice: atPrice
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
