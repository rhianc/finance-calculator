(function () {
  'use strict';

  var rentTyped = false;    // A rent you typed stays until the place changes.
  var MONEY_IDS = ['down-amt', 'insurance', 'hoa', 'income', 'other-salt', 'other-itemized', 'cash', 'debts', 'spend'];
  var COLORS = {
    'Principal & interest': '#c4a574',
    'Property tax': '#7d9a86',
    'Insurance': '#d08a62',
    'Maintenance': '#a39e94',
    'HOA': '#8d9a93',
    'PMI': '#b08968'
  };

  function $(id) { return document.getElementById(id); }

  function parseNum(value) {
    var n = parseFloat(String(value).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  }

  function readNum(id) { return parseNum($(id).value); }

  function formatNumber(n, digits) {
    return (isFinite(n) ? n : 0).toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  // Commas while the field is being edited. The caret stays on the same digit.
  function formatMoneyLive(el) {
    var raw = el.value;
    var caret = el.selectionStart == null ? raw.length : el.selectionStart;
    var sigBefore = raw.slice(0, caret).replace(/[^\d.]/g, '').length;
    var cleaned = raw.replace(/[^\d.]/g, '');
    var dot = cleaned.indexOf('.');
    var intDigits = dot === -1 ? cleaned : cleaned.slice(0, dot);
    var frac = dot === -1 ? '' : cleaned.slice(dot + 1).replace(/\./g, '');
    intDigits = intDigits.replace(/^0+(?=\d)/, '');
    var grouped = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (!grouped && dot !== -1) grouped = '0';
    var next = grouped + (dot === -1 ? '' : '.' + frac);
    if (next === raw) return;
    el.value = next;
    var seen = 0;
    var pos = 0;
    while (pos < next.length && seen < sigBefore) {
      if (/[\d.]/.test(next.charAt(pos))) seen += 1;
      pos += 1;
    }
    var place = function () {
      if (document.activeElement !== el || el._fmtGen !== gen) return;
      try { el.setSelectionRange(pos, pos); } catch (err) {}
    };
    el._fmtGen = (el._fmtGen || 0) + 1;
    var gen = el._fmtGen;
    place();
    requestAnimationFrame(place);
  }

  function money(n, digits) {
    var d = digits == null ? 0 : digits;
    var neg = n < 0;
    return (neg ? '−$' : '$') + formatNumber(Math.abs(n), d);
  }

  function formatDuration(months) {
    var y = Math.floor(months / 12);
    var m = months % 12;
    var ys = y === 1 ? '1 year' : y + ' years';
    var ms = m === 1 ? '1 month' : m + ' months';
    if (y === 0) return ms;
    if (m === 0) return ys;
    return ys + ', ' + ms;
  }

  function setMoney(id, n) {
    $(id).value = formatNumber(Math.max(0, Math.round(n)), 0);
  }

  function syncDownFromPct() {
    var price = readNum('home-price');
    var pct = Math.min(100, Math.max(0, readNum('down-pct')));
    setMoney('down-amt', price * pct / 100);
  }

  function marketCode() {
    var value = $('state').value;
    if (value === 'US') return 'US';
    if (value.indexOf('CA') === 0) return 'CA';
    return value;
  }

  function buildStates() {
    var sel = $('state');
    var current = sel.value || 'CA';
    sel.replaceChildren();
    HomeMarkets.options().forEach(function (opt) {
      var el = document.createElement('option');
      el.value = opt.id;
      el.textContent = opt.label;
      if (opt.taxRate != null) el.setAttribute('data-rate', opt.taxRate.toFixed(2));
      el.setAttribute('data-growth', opt.taxGrowth);
      sel.appendChild(el);
    });
    sel.value = current;
    if (!sel.value) sel.value = 'CA';
  }

  function fillCities() {
    var sel = $('city');
    var prev = sel.value;
    var cities = HomeMarkets.cities(marketCode());
    sel.replaceChildren();
    var statewide = document.createElement('option');
    statewide.value = '';
    statewide.textContent = cities.length ? 'Statewide' : 'Statewide only';
    sel.appendChild(statewide);
    cities.forEach(function (city) {
      var opt = document.createElement('option');
      opt.value = city.id;
      opt.textContent = city.name;
      opt.title = city.fhfa;
      sel.appendChild(opt);
    });
    var found = false;
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value === prev) found = true;
    }
    sel.value = found ? prev : '';
  }

  // Home and rent growth for the place. "Forecast": both grow at inflation plus the real rent growth
  // the place saw since 1990, so price-to-rent holds. "Last 35 years": each at its own history.
  function growthFor(place) {
    if ($('basis').value === 'history') return { home: place.rate, rent: place.rentCpi.rate };
    var infl = readNum('inflation') / 100;
    var g = ((1 + infl) * (1 + place.rentCpi.real / 100) - 1) * 100;
    return { home: g, rent: g };
  }

  function applyAppreciation() {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (!place) return;
    var g = growthFor(place);
    $('home-app').value = g.home.toFixed(2);
    $('rent-growth').value = g.rent.toFixed(2);
  }

  // Stocks follow the same basis as the house, so neither side gets history while the other gets a forecast.
  function applyStocks() {
    var history = $('basis').value === 'history';
    var s = history ? HomeMarkets.STOCK_HISTORY : HomeMarkets.STOCK_FORECAST;
    $('stock-return').value = String(s.expected);
    $('stock-vol').value = String(s.vol);
  }

  function cityName() {
    var sel = $('city');
    var opt = sel.selectedOptions[0];
    return opt && sel.value ? opt.textContent : '';
  }

  function applyStateTax() {
    var bill = TaxRules.saltBill(marketCode(), $('filing').value, Math.max(0, readNum('income')), cityName());
    setMoney('other-salt', bill);
  }

  function applyInsurance() {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (!place || !(place.ins > 0)) return;
    setMoney('insurance', HomeMarkets.insuranceFor(place, readNum('home-price')));
  }

  // Fills in what a home like this rents for, until you type a real one.
  function applyRent() {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (rentTyped || !place || !(place.grossYield > 0)) return;
    setRange('rent', RentalModel.marketRent(place.grossYield, place.yieldAnchor, Math.max(0, readNum('home-price'))));
  }

  function applyPropertyTax() {
    var id = $('state').value;
    var at = HomeMarkets.place(marketCode(), $('city').value);
    // The second California choice is what long-time owners pay, so it stays statewide.
    var tax = at && id !== 'CA-eff' ? HomeMarkets.taxFor(at, false) : null;
    var opt = $('state').selectedOptions[0];
    var rate = tax ? tax.rate : opt && parseNum(opt.getAttribute('data-rate') || '');
    if (rate > 0) $('tax-rate').value = rate.toFixed(2);
    if (opt && opt.getAttribute('data-growth')) $('tax-growth').value = opt.getAttribute('data-growth');
  }

  function applyUpkeep() {
    var at = HomeMarkets.place(marketCode(), $('city').value);
    if (at) $('maintenance').value = HomeMarkets.upkeepRate(at).toFixed(2);
  }

  function syncPctFromAmt() {
    var price = readNum('home-price');
    var down = Math.max(0, readNum('down-amt'));
    if (price > 0 && down > price) {
      down = price;
      setMoney('down-amt', down);
    }
    $('down-pct').value = price > 0 ? String(Math.round(down / price * 100)) : '0';
    paintSlider($('down-pct'));
  }

  function readInputs() {
    return {
      price: Math.max(0, readNum('home-price')),
      downPayment: Math.max(0, readNum('down-amt')),
      annualRate: readNum('loan-rate') / 100,
      years: readNum('loan-years'),
      horizonYears: readNum('horizon'),
      propertyTaxRate: readNum('tax-rate') / 100,
      taxGrowth: $('tax-growth').value,
      insuranceYear: Math.max(0, readNum('insurance')),
      maintenanceRate: readNum('maintenance') / 100,
      insuranceGrowth: readNum('ins-growth') / 100,
      hoaMonth: Math.max(0, readNum('hoa')),
      pmiRate: readNum('pmi-rate') / 100,
      closingCostRate: readNum('closing') / 100,
      sellingCostRate: readNum('selling') / 100,
      homeAppreciation: readNum('home-app') / 100,
      stockReturn: readNum('stock-return') / 100,
      stockVol: readNum('stock-vol') / 100,
      homeVol: Math.max(0, readNum('home-vol')) / 100,
      rentGrowth: readNum('rent-growth') / 100,
      exit: $('exit').value,
      investmentDrag: readNum('drag') / 100,
      inflation: readNum('inflation') / 100,
      rentMonth: Math.max(0, readNum('rent')),
      savings: Math.max(0, readNum('cash')),
      refi: $('refi').value === 'auto' ? 'auto' : '',
      filingStatus: $('filing').value,
      otherSalt: Math.max(0, readNum('other-salt')),
      otherItemized: Math.max(0, readNum('other-itemized')),
      income: Math.max(0, readNum('income')),
      stateCode: marketCode(),
      cityName: cityName()
    };
  }

  function step(expr, value) {
    var row = document.createElement('div');
    row.className = 'step';
    var left = document.createElement('div');
    left.className = 'expr';
    left.textContent = expr;
    var right = document.createElement('div');
    right.className = 'val';
    right.textContent = value;
    row.appendChild(left);
    row.appendChild(right);
    return row;
  }

  function renderBreakdown(first) {
    var host = $('breakdown');
    host.replaceChildren();
    var items = [
      ['Principal & interest', first.interest + first.principal],
      ['Property tax', first.propertyTax],
      ['Insurance', first.insurance],
      ['Maintenance', first.maintenance],
      ['HOA', first.hoa],
      ['PMI', first.pmi]
    ];
    var slices = [];
    items.forEach(function (item) {
      if (item[1] < 0.5 && item[0] !== 'Principal & interest') return;
      var row = document.createElement('div');
      row.className = 'rowline';
      var swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = COLORS[item[0]];
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = item[0];
      var amt = document.createElement('span');
      amt.className = 'amt';
      amt.textContent = money(item[1]);
      row.appendChild(swatch);
      row.appendChild(name);
      row.appendChild(amt);
      host.appendChild(row);
      if (item[1] >= 0.5) slices.push({ label: item[0], value: item[1], color: COLORS[item[0]] });
    });
    return slices;
  }

  function renderWorked(result) {
    var first = result.first;
    var host = $('worked');
    host.replaceChildren();
    if (!first) return;
    var rText = first.r.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    var lines = [
      ['Loan, price minus down payment', money(first.loan)],
      ['Monthly rate, ' + (result.input.annualRate * 100).toFixed(2) + '% / 12', rText],
      ['Payments', String(first.n)],
      [first.r === 0 ? 'Payment, loan divided by the number of payments' : 'Payment, standard fixed-rate formula', money(first.payment, 2)],
      ['Interest, balance times the monthly rate', money(first.interest, 2)],
      ['Principal, payment minus interest', money(first.principal, 2)],
      ['Property tax this month', money(first.propertyTax, 2)],
      ['Insurance, annual premium divided by 12', money(first.insurance, 2)],
      ['Maintenance, price times the rate, divided by 12', money(first.maintenance, 2)],
      ['Deductible interest, interest times min(1, ' + money(first.debtCap) + ' / balance)', money(first.deductibleInterest, 2)],
      ['Housing deductions so far this year', money(first.ytdHousing, 2)],
      ['Standard deduction', money(first.standardDeduction)],
      ['Federal tax saved this month', money(first.federalSavings, 2)],
      ['State tax saved this month', money(first.stateSavings, 2)],
      ['Owner cash this month', money(first.ownerOutlay, 2)],
      ['Rent this month', money(first.rent, 2)],
      ['State deductible interest, under ' + money(result.input.stateCode === 'CA' ? 1000000 : first.debtCap), money(first.stateDeductibleInterest, 2)],
      ['Added to the renter portfolio, owner cash minus rent if positive', money(first.renterDeposit, 2)],
      ['Added to the owner portfolio, tax saved plus rent minus owner cash if positive', money(first.ownerDeposit, 2)]
    ];
    lines.forEach(function (line) { host.appendChild(step(line[0], line[1])); });
  }

  function short(n) {
    var a = Math.abs(n);
    return (n < 0 ? '−' : '') + (a >= 999500 ? '$' + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : '$' + Math.round(a / 1000) + 'k');
  }

  function yearsText(n) { return n + (n === 1 ? ' year' : ' years'); }

  // Never claims certainty: the model is not that good.
  function chances(share, unit) {
    var n = Math.round(share * 100);
    return n >= 100 ? 'Over 99' + unit : n <= 0 ? 'Under 1' + unit : n + unit;
  }

  function fill(id, rows) {
    var body = $(id);
    body.replaceChildren();
    rows.forEach(function (cells) {
      var tr = document.createElement('tr');
      cells.forEach(function (cell) {
        var td = document.createElement('td');
        td.textContent = cell.text == null ? cell : cell.text;
        if (cell.tone) td.className = cell.tone;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }

  // Kelly's choice: whichever side has the larger average log wealth, if by enough to act on.
  function kellySays(row) {
    var change = row.buyValue / row.rentValue - 1;
    if (Math.abs(change) < 0.02) return { text: 'Even', tone: '' };
    return change > 0 ? { text: 'Buy, by ' + share(change), tone: 'pos' } : { text: 'Rent, by ' + share(row.rentValue / row.buyValue - 1), tone: 'neg' };
  }

  function share(x) { return x >= 1.995 ? 'over 200%' : Math.round(x * 100) + '%'; }

  function oddsRows(input, result, fast) {
    var last = Math.max(1, Math.round(input.horizonYears));
    var years = [];
    // While a knob moves, only the years on screen: the last one, and a few more if the chart is open.
    for (var y = 1; y <= last; y++) if (!fast || y === last || (Page.isOpen('path') && (y === 1 || y % 3 === 0))) years.push(y);
    var start = result.points[0];
    function flat(v) { return { low: v, mid: v, high: v }; }
    return [{ year: 0, buy: flat(start.houseReal), rent: flat(start.rentReal) }].concat(HomeOdds.odds(input, years));
  }

  function renderOdds(rows, input) {
    var end = rows[rows.length - 1];
    var says = kellySays(end);
    paintSurplus($('stat-odds'), 'Buying beats renting in', chances(end.ahead, ' of 100 markets'), says.tone);
    fill('vs-body', [
      ['Typical', short(end.buy.mid), short(end.rent.mid)],
      ['Bad 1 in 10', short(end.buy.low), short(end.rent.low)]
    ]);
    $('vs-note').textContent = 'Net worth after ' + yearsText(end.year) + ', in today\'s dollars, after tax. Kelly, which weighs bad outcomes most, says '
      + (says.tone === 'pos' ? 'buy.' : says.tone === 'neg' ? 'rent.' : 'it is about even.');
    var place = HomeMarkets.place(marketCode(), $('city').value);
    var usual = place && place.grossYield > 0 ? RentalModel.marketRent(place.grossYield, place.yieldAnchor, input.price) : 0;
    var off = usual > 0 && input.rentMonth > 0 ? input.rentMonth / usual : 1;
    $('stat-rent').textContent = rentTyped ? 'Homes like this rent for about ' + money(Math.round(usual / 50) * 50) + ' here. Check the rent you entered.'
      : 'The rent is our guess for a home like this. Put in a real one.';
    $('stat-rent').classList.toggle('plain', !rentTyped);
    $('stat-rent').hidden = rentTyped && off < 1.25 && off > 0.75;
  }

  function renderOddsTable(rows) {
    var end = rows.length - 1;
    var picks = [1, 3, 5, 7, 10, 15, 20, 30].filter(function (y) { return y < end; }).concat(end);
    fill('odds-body', picks.map(function (y) {
      var row = rows[y];
      return [yearsText(y), chances(row.ahead, '%'), kellySays(row), short(row.buy.low) + ' to ' + short(row.buy.high), short(row.rent.low) + ' to ' + short(row.rent.high)];
    }));
    var from = null;
    for (var y = end; y > 0 && rows[y].buyValue >= 1.02 * rows[y].rentValue; y--) from = y;
    Page.answer('odds', from == null ? 'Over ' + yearsText(end) : from === 1 ? 'Any length' : from + '+ years', from == null ? 'neg' : '');
  }

  // Where one input, alone, tips Kelly's choice from renting to buying.
  function tipping(input, make, bad, good) {
    function wins(x) {
      var row = HomeOdds.odds(make(x), [Math.max(1, Math.round(input.horizonYears))])[0];
      return row.buyValue >= row.rentValue;
    }
    if (!wins(good)) return null;
    if (wins(bad)) return bad;
    for (var i = 0; i < 10; i++) {
      var mid = (bad + good) / 2;
      if (wins(mid)) good = mid;
      else bad = mid;
    }
    return good;
  }

  function renderTipping(input, rows) {
    function one(key, x) { var next = {}; next[key] = x; return change(input, next); }
    var topRent = Math.max(input.rentMonth * 3, input.price * 0.012);
    var rent = tipping(input, function (x) { return one('rentMonth', x); }, 100, topRent);
    var price = tipping(input, function (x) { return Object.assign({}, input, FinanceModel.atPrice(input, x)); }, input.price * 4, input.price * 0.25);
    var rate = tipping(input, function (x) { return one('annualRate', x); }, 0.15, 0.005);
    var stay = null;
    for (var y = rows.length - 1; y > 0 && rows[y].buyValue >= rows[y].rentValue; y--) stay = y;
    fill('tip-body', [
      ['Rent for a home like it', money(input.rentMonth), rent == null ? 'Not up to ' + money(topRent) : rent <= 100 ? 'Any rent' : 'Over ' + money(Math.round(rent / 10) * 10)],
      ['Price', short(input.price), price == null ? 'Not down to ' + short(input.price * 0.25) : price >= input.price * 4 ? 'Any likely price' : 'Under ' + short(price)],
      ['Loan rate', rateText(input.annualRate) + '%', rate == null ? 'No rate' : rate >= 0.15 ? 'Any likely rate' : 'Under ' + rateText(Math.round(rate * 1000) / 1000) + '%'],
      ['How long you stay', yearsText(rows.length - 1), stay == null ? 'Not within ' + yearsText(rows.length - 1) : yearsText(stay) + ' or more']
    ]);
    Page.answer('tip', rent == null ? 'No likely rent' : rent <= 100 ? 'No likely rent' : 'Rent ' + (input.rentMonth >= rent ? 'under ' : 'over ') + money(Math.round(rent / 10) * 10));
  }

  function change(input, next) { return Object.assign({}, input, next); }

  function budget() { return { debts: readNum('debts'), spend: readNum('spend') }; }

  function renderCarry(input) {
    var c = Carry.check(input, budget());
    var most = Carry.most(input, budget());
    var lim = Carry.LIMIT;
    function mark(ok, text) { return { text: text, tone: ok ? 'pos' : 'neg' }; }
    var months = c.months > 60 ? 'Over 5 years' : c.left < 0 ? 'None' : formatNumber(c.months, c.months < 10 ? 1 : 0) + ' months';
    fill('carry-body', [
      ['Cash to close: down payment and fees', money(Math.round(c.toClose)), mark(c.ok.close, c.ok.close ? 'You have ' + money(input.savings) : money(Math.round(-c.left)) + ' short')],
      ['How long your savings last with no paycheck, all bills paid', months, mark(c.ok.months, 'Want ' + lim.months + ' months')],
      ['Housing and debts, share of income before tax', isFinite(c.debt) ? Math.round(c.debt * 100) + '%' : 'No income', mark(c.ok.debt, 'Many lenders stop at ' + Math.round(lim.debt * 100) + '%')],
      ['Left each month after tax, housing, debts, and living costs', money(Math.round(c.spare / 10) * 10), mark(c.ok.spare, c.ok.spare ? 'Before retirement saving' : 'You would run down savings')],
      ['Forced to sell in year ' + lim.year + ', prices down ' + Math.round(lim.fall * 100) + '%', c.badSale >= 0 ? 'Keep ' + short(c.badSale) : 'Owe ' + short(-c.badSale),
        mark(c.ok.badSale, c.badSale >= 0 ? 'Of ' + short(c.toClose) + ' put in' : c.ok.badSale ? 'Your savings cover it' : 'More than your savings')]
    ]);
    var cap = short(Math.floor(most / 5000) * 5000);
    $('carry-most').textContent = most > 0
      ? 'The most you could pay and pass the first four: about ' + cap + '.'
      : 'No price passes the first four with ' + Math.round(readNum('down-pct')) + '% down.';
    $('carry-most').className = 'fine ' + (c.passes ? '' : 'neg');
    var bad = [];
    if (!c.ok.close) bad.push('you are ' + money(Math.round(-c.left)) + ' short of closing');
    else if (!c.ok.months) bad.push('closing leaves ' + formatNumber(c.months, 1) + ' months of bills in savings');
    if (!c.ok.debt) bad.push('lenders may say no');
    if (!c.ok.spare) bad.push('your pay would not cover the month');
    var link = document.createElement('a');
    link.href = '#carry';
    link.textContent = 'Can you afford it?';
    $('stat-carry').hidden = !bad.length;
    $('stat-carry').replaceChildren(bad.length ? bad.join(', and ').replace(/^./, function (c) { return c.toUpperCase(); }) + '. ' : '', link);
    Page.answer('carry', !c.ok.close ? 'No, short of cash' : !c.ok.debt || !c.ok.spare ? 'Not on this income' : !c.ok.months ? 'Tight on savings' : 'Yes, up to ' + cap, c.passes ? 'pos' : 'neg');
  }

  // One thing going differently, on top of the ordinary ups and downs.
  function renderWhatIf(input, rows) {
    var T = Math.max(1, Math.round(input.horizonYears));
    var fall = Math.max(0, readNum('rate-drop')) / 100;
    var when = Math.max(2, Math.round(readNum('rate-year')));
    var sale = Math.min(3, T);
    function at(next, years, options) { return HomeOdds.odds(change(input, next), [years || T], options)[0]; }
    var drop = { rateShift: -fall, rateYear: when };
    var points = formatNumber(fall * 100, 1).replace(/\.0$/, '') + (fall === 0.01 ? ' point' : ' points');
    var list = [
      ['Nothing special', rows[rows.length - 1]],
      ['Rates fall ' + points + ' in year ' + when, at(change(drop, { refi: 'auto' }))],
      [input.refi ? 'You never get to refinance' : 'You refinance whenever it pays', at({ refi: input.refi ? '' : 'auto' })],
      ['A 6% chance each year that you move', Carry.moving(rows.slice(1), 0.06)],
      ['You must sell in year ' + sale + ', prices down 15%', at({}, sale, { homeFactor: 0.85 / Math.pow(1 + input.homeAppreciation, sale) })],
      ['A $50,000 repair in year 4', at({ billAmount: 50000, billYear: 4 })],
      ['Insurance doubles in year 3 and stays there', at({ insuranceDoubles: 3 })],
      ['Upkeep costs half again as much', at({ maintenanceRate: input.maintenanceRate * 1.5 })],
      ['Prices and rents grow 1 point a year slower', at({ homeAppreciation: input.homeAppreciation - 0.01, rentGrowth: input.rentGrowth - 0.01 })],
      ['Stocks return 2 points a year more', at({ stockReturn: input.stockReturn + 0.02 })],
      ['Stock money all fits in a Roth or 401(k)', at({}, T, { shelter: true })],
      ['The renter invests only half the difference', at({ renterSaves: 0.5 })]
    ];
    fill('if-body', list.map(function (row) { return [row[0], chances(row[1].ahead, '%'), kellySays(row[1])]; }));
    var hurt = list.slice(1).filter(function (row) { return row[1].buyValue < row[1].rentValue; }).length;
    Page.answer('whatif', rows[rows.length - 1].buyValue < rows[rows.length - 1].rentValue ? 'Renting already wins' : hurt ? hurt + ' of ' + (list.length - 1) + ' say rent' : 'Buying holds in all', hurt ? 'neg' : 'pos');
  }

  // Freddie Mac, December 24, 2026: 7.21% for 30 years, 6.59% for 15.
  var SHORT_LOAN = 0.006;
  function renderWaysToPay(input) {
    var T = Math.max(1, Math.round(input.horizonYears));
    var list = Carry.ways(input, SHORT_LOAN, budget());
    var best = null;
    function safe(way) { return way.left >= 0 && way.months >= Carry.LIMIT.months; }
    var any = list.some(safe);
    list.forEach(function (way) {
      way.row = HomeOdds.odds(way.input, [T])[0];
      if ((any ? safe(way) : way.left >= 0) && (!best || way.row.buyValue > best.row.buyValue)) best = way;
    });
    function name(way) { return Math.round(way.down * 100) + '% down' + (way.down >= 1 ? ', no loan' : ', ' + way.years + ' years at ' + rateText(way.rate) + '%'); }
    fill('pay-body', list.map(function (way) {
      var near = best && (any ? safe(way) : way.left >= 0) && way.row.buyValue >= 0.98 * best.row.buyValue;
      return [name(way) + (way.here ? ' (yours)' : ''), { text: way.left >= 0 ? short(way.left) : 'Short', tone: safe(way) ? '' : 'neg' }, chances(way.row.ahead, '%'), { text: short(way.row.buyValue), tone: near ? 'pos' : '' }];
    }));
    var mine = list.filter(function (way) { return way.here; })[0];
    var tie = mine && best && (safe(mine) || !any) && mine.row.buyValue >= 0.98 * best.row.buyValue;
    $('pay-note').textContent = (!best ? 'Your savings do not cover any of these.' : tie ? 'Yours is within 2% of the best, which is a tie.' : 'Kelly likes ' + name(best) + ' best.')
      + (any ? ' Red savings are under six months of bills, so those rows are out.' : ' None of these leaves six months of bills in savings.');
    Page.answer('pay', !best ? 'Not enough savings' : tie ? 'Yours is fine' : Math.round(best.down * 100) + '% down' + (best.down < 1 && best.years !== input.years ? ', ' + best.years + ' years' : ''), best ? '' : 'neg');
  }

  function renderRefi(input, result) {
    var r = result.refi;
    $('refi-hint').textContent = !input.refi ? 'You keep the first loan whatever rates do.'
      : !r ? 'There is no loan to refinance.'
      : 'You refinance in ' + chances(r.share, ' of 100') + ' futures' + (r.year ? ', first around year ' + r.year : '') + ', for ' + rateText(input.closingCostRate).replace(/\.0$/, '') + '% of what you owe.';
  }

  // The same buyer in another metro: its typical home, rent, taxes, insurance, and growth.
  function inputAt(input, at) {
    var tax = HomeMarkets.taxFor(at, false);
    var grow = growthFor(at);
    var price = at.yieldAnchor;
    return Object.assign({}, input, {
      price: price,
      downPayment: price * (input.price > 0 ? input.downPayment / input.price : 0.2),
      rentMonth: RentalModel.marketRent(at.grossYield, at.yieldAnchor, price),
      propertyTaxRate: tax.rate == null ? input.propertyTaxRate : tax.rate / 100,
      taxGrowth: tax.growth,
      insuranceYear: HomeMarkets.insuranceFor(at, price),
      maintenanceRate: HomeMarkets.upkeepRate(at) / 100,
      hoaMonth: 0,
      homeAppreciation: grow.home / 100,
      rentGrowth: grow.rent / 100,
      otherSalt: TaxRules.saltBill(at.code, input.filingStatus, input.income, at.city.name),
      stateCode: at.code,
      cityName: at.city.name
    });
  }

  function goTo(at) {
    var before = Page.links.look();
    $('state').value = at.code;
    fillCities();
    $('city').value = at.city.id;
    setRange('home-price', Math.round(at.yieldAnchor / 5000) * 5000);
    rentTyped = false;
    applyRent();
    syncDownFromPct();
    applyAppreciation();
    applyInsurance();
    applyStateTax();
    applyPropertyTax();
    applyUpkeep();
    Page.links.settle(before);
    refresh();
    scheduleQuery();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // The slowest list here, so it is worked out only while its row is open.
  var placesTimer = 0;
  function renderPlaces(input) {
    clearTimeout(placesTimer);
    ['best-body', 'worst-body'].forEach(function (id) { $(id).classList.add('stale'); });
    var years = Math.max(1, Math.round(input.horizonYears));
    var todo = HomeMarkets.ranked();
    var rows = [];
    (function next() {
      // A few at a time, so the page stays responsive.
      var until = Date.now() + 40;
      while (todo.length && Date.now() < until) {
        var at = todo.shift();
        var here = inputAt(input, at);
        var early = Math.min(7, years);
        var both = HomeOdds.odds(here, [early, years]);
        var row = both[1];
        rows.push({ at: at, score: row.buyValue / row.rentValue, cells: [short(here.price), money(Math.round(here.rentMonth / 10) * 10), chances(both[0].ahead, '%'), chances(row.ahead, '%'), kellySays(row)] });
      }
      if (todo.length) {
        placesTimer = setTimeout(next, 0);
        return;
      }
      var lists = Places.split(rows);
      Places.fill('best-body', lists.best, function (row) { goTo(row.at); });
      Places.fill('worst-body', lists.worst, function (row) { goTo(row.at); });
      var wins = rows.filter(function (row) { return row.score > 1.02; }).length;
      ['early-a', 'early-b'].forEach(function (id) { $(id).textContent = 'Wins, ' + Math.min(7, years) + 'y'; });
      ['late-a', 'late-b'].forEach(function (id) { $(id).textContent = 'Wins, ' + years + 'y'; });
      $('places-lead').textContent = 'Kelly says buy in ' + wins + ' of ' + rows.length + ' cities, with your money and a typical house and rent there. Pick one to load it.';
      Page.answer('places', 'Best: ' + lists.best[0].at.city.name);
    })();
  }

  function rateText(rate) {
    var pct = rate * 100;
    var digits = Math.abs(pct * 10 - Math.round(pct * 10)) < 0.05 ? 1 : 2;
    return formatNumber(pct, digits);
  }

  function taxCopy(input) {
    var profile = TaxRules.profile(input.stateCode, input.filingStatus, input.income, input.cityName);
    var federal = rateText(profile.federalMarginal);
    var stateRate = rateText(profile.stateMarginal);
    var expected = profile.stateTax;
    var overridden = Math.abs(input.otherSalt - expected) > 1;
    var lead;
    if (input.stateCode === 'US') {
      lead = 'No state income tax.';
    } else if (input.stateCode === 'WA') {
      lead = 'No wage tax. The capital-gains tax skips a home sale.';
    } else if (profile.stateTax < 1 && profile.stateMarginal < 0.0005) {
      lead = 'No income tax.';
    } else {
      lead = 'State tax about ' + money(expected) + '. Interest saves ' + stateRate + '% here.';
    }
    var filing = input.filingStatus === 'single' ? 'single' : 'joint';
    var hint = federal + '% federal, ' + filing + '. ' + lead;
    return {
      summary: '',
      hint: hint,
      override: overridden
        ? 'Using ' + money(input.otherSalt) + ' instead of the ' + money(expected) + ' estimate.'
        : ''
    };
  }

  function insuranceNote(price) {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (!place || !(place.ins > 0)) return '';
    var expected = HomeMarkets.insuranceFor(place, price);
    var where = place.code === 'US' ? 'the U.S.' : (place.insFrom === 'city' ? place.city.name : place.state.name);
    if (Math.abs(readNum('insurance') - expected) > 1) {
      return 'Using your premium instead of the ' + money(expected) + ' Insurify average.';
    }
    var scope = place.insFrom === 'city' || place.code === 'US' ? '' : ' statewide';
    return 'Insurify for ' + where + scope + ', scaled from ' + money(place.ins) + ' on a $300,000 home. No flood.';
  }

  function paintSurplus(el, label, amount, tone) {
    el.className = 'surplus' + (tone ? ' ' + tone : '');
    var k = document.createElement('span');
    k.className = 'surplus-k';
    k.textContent = label;
    var v = document.createElement('span');
    v.className = 'surplus-v';
    v.textContent = amount;
    el.replaceChildren(k, v);
  }

  var tipTimer = 0;
  var now = null;           // The latest inputs and results, for rows opened later.
  function refresh(fast) {
    if (window.RedfinLink) RedfinLink.paint();
    var input = readInputs();
    if (!fast) $('tax-hint').textContent = {
      prop13: 'Starts at the purchase price and rises with inflation, capped at 2% a year.',
      market: 'Grows with the home value. Edit the rate to match the parcel.',
      inflation: 'Grows with inflation, not the home value.'
    }[input.taxGrowth];
    var stateOpt = $('state').selectedOptions[0];
    if (stateOpt && !stateOpt.getAttribute('data-rate')) {
      if (!$('city').value) $('tax-hint').textContent = 'No preset for this place. Enter the parcel rate.';
    }
    if (!fast && $('city').value) $('tax-hint').textContent += ' Starts from what a new buyer pays in ' + cityName() + '.';
    $('cost-hint').textContent = insuranceNote(input.price);

    var result = FinanceModel.project(input);
    var first = result.first;
    if (!first) return;

    Page.answer('month', money(first.ownerOutlay));
    Page.bar('cost-bar', renderBreakdown(first));
    $('res-loan').textContent = money(first.loan);
    $('res-interest').textContent = money(result.totals.interest);
    if (result.totals.pmiMonths === 0) {
      $('res-pmi').textContent = 'None';
    } else if (result.totals.pmiStopMonth) {
      $('res-pmi').textContent = 'Drops off after ' + formatDuration(result.totals.pmiMonths);
    } else {
      $('res-pmi').textContent = 'Through the horizon';
    }
    var fed = result.totals.firstYearFederal;
    var state = result.totals.firstYearState;
    $('res-sub').textContent = fed + state < 1 ? 'No tax savings the first year.'
      : 'Before tax savings, about ' + money((fed + state) / 12) + ' a month over the first year.';

    var cross = result.totals.crossoverMonth;
    var note = '';
    if (cross != null && !result.totals.endsAhead) {
      note = 'On the typical path, buying leads at ' + formatDuration(cross) + ', then falls behind.';
    }
    if (input.rentMonth === 0) {
      note += (note ? ' ' : '') + 'Rent is $0, so the whole cost of owning is invested.';
    }
    $('stat-note').textContent = note;
    $('stat-note').hidden = !note;

    var taxes = taxCopy(input);
    $('income-hint').textContent = taxes.hint;
    $('tax-readout').textContent = taxes.override;

    var place = HomeMarkets.place(marketCode(), $('city').value);
    var typed = input.homeAppreciation * 100;
    var history = $('basis').value === 'history';
    var want = place ? growthFor(place) : null;
    var matched = place && Math.abs(typed - want.home) < 0.005;
    var label = place ? (place.kind === 'city' ? place.city.name : place.state.name) : '';
    var rentArea = place ? place.rentCpi : null;
    if (!place) {
      $('app-hint').textContent = '';
    } else if (matched && history) {
      $('app-hint').textContent = label + ' home prices grew ' + place.rate.toFixed(2) + '% a year since 1991 (FHFA).'
        + (place.kind === 'city' ? ' Statewide was ' + place.state.rate.toFixed(2) + '%.' : '') + ' History, not a forecast.';
    } else if (matched) {
      $('app-hint').textContent = 'Forecast: inflation plus the ' + rentArea.real.toFixed(2) + '% a year that rents in ' + rentArea.name
        + ' beat inflation from 1990 to 2025. Prices can\'t outrun rents forever, so the home grows with rent. '
        + label + ' prices did grow ' + place.rate.toFixed(2) + '% a year since 1991.';
    } else {
      $('app-hint').textContent = formatNumber(typed, 2) + '% instead of ' + want.home.toFixed(2) + '% for ' + label + '.';
    }
    $('basis-hint').textContent = (history ? 'What homes, rents, and stocks did here since 1991.' : 'Stocks ' + rateText(result.stockAnnual) + '%, homes ' + rateText(input.homeAppreciation) + '% a year on a typical path.')
      + (input.exit === 'keep' ? ' Nothing is sold or taxed at the end.' : ' Both sides sell and pay tax at the end.');

    Growth.stocks({ mean: input.stockReturn, vol: input.stockVol, drag: input.investmentDrag, grow: result.stockAnnual, years: input.horizonYears,
      spread: Growth.spread(result.stockAnnual, input.stockVol, input.inflation, input.horizonYears) });
    Growth.homes({ grow: input.homeAppreciation, vol: Math.max(0, readNum('home-vol')) / 100, inflation: input.inflation, price: input.price, years: input.horizonYears });
    $('stock-hint').textContent = history ? HomeMarkets.STOCK_HISTORY.note : HomeMarkets.STOCK_FORECAST.note;
    $('swing-hint').textContent = history ? '' : HomeMarkets.STOCK_FORECAST.swings;
    var rg = input.rentGrowth;
    var rentSource = rentArea ? ' Rents in ' + rentArea.name + ' grew ' + rentArea.rate.toFixed(2) + '% a year from 1990 to 2025 (BLS).' : '';
    $('rent-growth-hint').textContent = (Math.abs(rg - input.homeAppreciation) < 0.00005
      ? 'Rent grows with the home, so price-to-rent holds.'
      : 'Rent grows ' + rateText(rg) + '% a year against ' + rateText(input.homeAppreciation) + '% for the home, so price-to-rent '
        + (rg < input.homeAppreciation ? 'rises' : 'falls') + ' every year.') + rentSource;

    var uc = result.userCost;
    $('uc-u').textContent = rateText(uc.u) + '%';
    $('uc-yield').textContent = rateText(uc.rentYield) + '%';
    var parts = uc.parts;
    var cheap = uc.rentYield > uc.u;
    Page.answer('fair', cheap ? 'Yes' : 'No, high', cheap ? 'pos' : 'neg');
    $('uc-note').textContent = (cheap ? 'Rent costs more per dollar of house than owning.' : 'Owning costs more per dollar of house than rent.')
      + (uc.rentYield > 0 ? ' The price is ' + formatNumber(1 / uc.rentYield, 1) + ' years of rent.' : '');
    $('uc-parts').replaceChildren.apply($('uc-parts'), [
      ['Stock growth given up', parts.opportunity], ['Property tax', parts.propertyTax], ['Upkeep', parts.maintenance],
      ['Insurance and HOA', parts.insurance + parts.hoa], ['Buying and selling, spread out', parts.transactions], ['Less home growth', -parts.appreciation]
    ].map(function (part) { return step(part[0], (part[1] < 0 ? '−' : '') + rateText(Math.abs(part[1])) + '%'); }));

    var rows = oddsRows(input, result, fast === true);
    var end = rows[rows.length - 1];
    now = { input: input, rows: rows, result: result };
    renderOdds(rows, input);
    renderRefi(input, result);
    renderMap(input);
    Page.answer('path', short(end.buy.mid) + ' or ' + short(end.rent.mid));
    Page.answer('you', short(input.income) + ' pay, ' + short(input.savings) + ' saved');
    Page.answer('assume', history ? 'Last 35 years' : 'Forecast');
    Page.answer('home', formatNumber(100 * (first.propertyTax + first.insurance + first.maintenance + first.hoa) * 12 / Math.max(1, input.price), 1) + '% of price');
    if (Page.isOpen('path')) drawPath();
    clearTimeout(tipTimer);
    if (fast) return;

    renderOddsTable(rows);
    renderCarry(input);
    tipTimer = setTimeout(function () {
      renderTipping(input, rows);
      renderWhatIf(input, rows);
      renderWaysToPay(input);
      if (Page.isOpen('places')) renderPlaces(input);
      if (Page.isOpen('formulas')) renderWorked(result);
    }, 30);
  }

  function drawPath() {
    Page.chart(function () { FinanceCharts.renderLines($('wealthChart'), now.rows); });
  }

  // Green where buying is ahead on a typical path, at each price and year.
  function renderMap(input) {
    var spec = FinanceModel.normalize(input);
    var years = Math.max(1, Math.round(spec.horizonYears));
    var place = HomeMarkets.place(marketCode(), $('city').value);
    Heatmap.draw($('crossoverChart'), Heatmap.build(spec.price || 800000, years, function (price) {
      var here = FinanceModel.atPrice(spec, price);
      here.marksEvery = 6;
      return FinanceModel.project(here).points.map(function (point) { return point.houseReal - point.rentReal; });
    }), { price: spec.price, typical: place && place.yieldAnchor || 0, mine: 'Yours', up: 'Buying ahead', down: 'Renting ahead' });
  }

  function paintSlider(el) {
    if (!el || el.type !== 'range') return;
    var min = parseFloat(el.min);
    var max = parseFloat(el.max);
    var val = parseFloat(el.value);
    var pct = max > min ? (val - min) / (max - min) : 0;
    var box = el.closest ? el.closest('.vrange') : null;
    if (box) box.style.setProperty('--fill', String(pct));
    var out = $(el.id + '-out');
    if (!out || document.activeElement === out) return;
    if (el.id === 'home-price') out.value = knobPrice(val);
    else if (el.id === 'rent') out.value = money(val, 0);
    else if (el.id === 'loan-rate') {
      out.value = (Math.round(val * 100) / 100) + '%';
    } else if (el.id === 'down-pct') out.value = Math.round(val) + '%';
    else if (el.id === 'horizon') out.value = yearsText(Math.round(val));
  }

  function knobPrice(n) {
    var v = Math.round(n);
    if (v >= 1000000) {
      var m = Math.round(v / 100000) / 10;
      return '$' + (m === Math.round(m) ? String(Math.round(m)) : m.toFixed(1)) + 'M';
    }
    return '$' + Math.round(v / 1000) + 'k';
  }

  function paintSliders() {
    ['rent', 'loan-rate', 'home-price', 'down-pct', 'horizon'].forEach(function (id) { paintSlider($(id)); });
  }

  function setRange(id, n) {
    var el = $(id);
    if (!el) return;
    var min = parseFloat(el.min);
    var max = parseFloat(el.max);
    var step = parseFloat(el.step) || 1;
    var v = Math.min(max, Math.max(min, n));
    v = min + Math.round((v - min) / step) * step;
    el.value = String(Math.round(v * 1000) / 1000);
    paintSlider(el);
  }

  var SHARE = [
    { key: 'p', id: 'home-price', def: 500000 },
    { key: 'rent', id: 'rent', def: NaN },
    { key: 'down', id: 'down-pct', def: 20 },
    { key: 'rate', id: 'loan-rate', def: 7.2 },
    { key: 'inc', id: 'income', def: 300000 },
    { key: 'file', id: 'filing', def: 'mfj', text: true },
    { key: 'st', id: 'state', def: 'CA', text: true },
    { key: 'city', id: 'city', def: '', text: true },
    { key: 'basis', id: 'basis', def: 'forecast', text: true },
    { key: 'exit', id: 'exit', def: 'sell', text: true },
    { key: 'cash', id: 'cash', def: 150000, money: true },
    { key: 'debt', id: 'debts', def: 0, money: true },
    { key: 'spend', id: 'spend', def: 4000, money: true },
    { key: 'refi', id: 'refi', def: 'auto', text: true },
    { key: 'drop', id: 'rate-drop', def: 2 },
    { key: 'dropyr', id: 'rate-year', def: 3 },
    { key: 'stay', id: 'horizon', def: 30 },
    { key: 'term', id: 'loan-years', def: 30 }
  ];

  var FILLED = ['insurance', 'maintenance', 'tax-rate', 'tax-growth', 'other-salt', 'home-app', 'home-vol', 'rent-growth', 'stock-return', 'stock-vol', 'drag', 'inflation', 'ins-growth', 'hoa', 'pmi-rate', 'closing', 'selling', 'other-itemized'];

  function writeQuery() {
    var params = new URLSearchParams();
    SHARE.forEach(function (item) {
      var el = $(item.id);
      if (!el || (item.id === 'rent' && !rentTyped)) return;
      var raw = item.text ? el.value : parseNum(el.value);
      var same = item.text ? raw === item.def : Math.abs(raw - item.def) < 0.001;
      if (!same && String(raw) !== '') params.set(item.key, item.text ? raw : String(raw));
    });
    Page.links.write(params);
    var next = params.toString();
    if (next) next = 'share=1&' + next;
    var url = location.pathname + (next ? '?' + next : '') + location.hash;
    if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
    document.querySelectorAll('.pages a').forEach(function (a) {
      var path = a.getAttribute('href').split('?')[0];
      a.setAttribute('href', path + (next ? '?' + next : ''));
    });
  }

  var queryTimer = 0;
  var sharpenTimer = 0;
  var liveQueued = false;
  function scheduleLive() {
    if (liveQueued) return;
    liveQueued = true;
    requestAnimationFrame(function () {
      liveQueued = false;
      refresh(true);
    });
  }
  function scheduleQuery() {
    clearTimeout(queryTimer);
    queryTimer = setTimeout(writeQuery, 300);
  }

  function applyQuery() {
    var q = new URLSearchParams(location.search);
    var shared = q.get('share') === '1';
    if (shared && q.has('st')) {
      $('state').value = q.get('st');
      if (!$('state').value) $('state').value = 'CA';
    }
    fillCities();
    if (!shared) return q;
    if (q.has('city')) {
      $('city').value = q.get('city');
      if ($('city').value !== q.get('city')) $('city').value = '';
    }
    if (q.has('p')) setRange('home-price', parseNum(q.get('p')));
    if (q.has('rent')) { setRange('rent', parseNum(q.get('rent'))); rentTyped = true; }
    if (q.has('down')) setRange('down-pct', parseNum(q.get('down')));
    if (q.has('rate')) setRange('loan-rate', parseNum(q.get('rate')));
    if (q.has('inc')) setMoney('income', parseNum(q.get('inc')));
    if (q.get('file') === 'single' || q.get('file') === 'mfj') $('filing').value = q.get('file');
    if (q.get('basis') === 'history') $('basis').value = 'history';
    if (q.get('exit') === 'keep') $('exit').value = 'keep';
    SHARE.slice(10).forEach(function (item) {
      if (!q.has(item.key)) return;
      if (item.text) $(item.id).value = q.get(item.key) === 'never' ? 'never' : 'auto';
      else if (item.money) setMoney(item.id, parseNum(q.get(item.key)));
      else if (item.id === 'horizon') setRange('horizon', parseNum(q.get(item.key)));
      else if (parseNum(q.get(item.key)) > 0) $(item.id).value = String(parseNum(q.get(item.key)));
    });
    return q;
  }

  function onEdit(event) {
    var id = event.target.id;
    var before = Page.links.look();
    var slider = event.target.type === 'range';
    if (!slider && MONEY_IDS.indexOf(id) !== -1 && event.type === 'input') formatMoneyLive(event.target);
    if (slider) paintSlider(event.target);
    if (id === 'state' || id === 'city') rentTyped = false;
    if (id === 'state') {
      fillCities();
      applyRent();
      applyAppreciation();
      applyInsurance();
      applyStateTax();
      applyPropertyTax();
      applyUpkeep();
    } else if (id === 'rent') {
      rentTyped = true;
    } else if (id === 'city') {
      applyRent();
      applyAppreciation();
      applyInsurance();
      applyStateTax();
      applyPropertyTax();
      applyUpkeep();
    } else if (id === 'basis') {
      applyAppreciation();
      applyStocks();
    } else if (id === 'inflation' && $('basis').value === 'forecast') {
      applyAppreciation();
    } else if (id === 'income' || id === 'filing') {
      applyStateTax();
    } else if (id === 'down-pct' || id === 'home-price') {
      syncDownFromPct();
      if (id === 'home-price') {
        applyInsurance();
        applyRent();
      }
    } else if (id === 'down-amt') {
      syncPctFromAmt();
    }
    Page.links.settle(before, id);
    scheduleQuery();
    if (slider && event.type === 'input') {
      scheduleLive();
      return;
    }
    if (slider && event.type === 'change') {
      clearTimeout(sharpenTimer);
      sharpenTimer = setTimeout(function () { refresh(); }, 80);
      return;
    }
    refresh();
  }

  document.body.addEventListener('input', onEdit);
  document.body.addEventListener('change', onEdit);

  MONEY_IDS.forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('blur', function () {
      if (!el.value.trim()) return;
      var digits = 0;
      el.value = formatNumber(Math.max(0, parseNum(el.value)), digits);
      refresh();
    });
  });

  $('derivation').addEventListener('toggle', function () {
    if ($('derivation').open) Page.chart(function () { FinanceCharts.renderScale($('scaleChart')); });
  });
  Page.onOpen('path', drawPath);
  Page.onOpen('places', function () { renderPlaces(now.input); });
  Page.onOpen('formulas', function () { renderWorked(now.result); });

  function boot() {
    buildStates();
    applyQuery();
    try { applyAppreciation(); } catch (err) { console.error(err); }
    try { applyStocks(); } catch (err) { console.error(err); }
    try { applyInsurance(); } catch (err) { console.error(err); }
    try { applyRent(); } catch (err) { console.error(err); }
    try { applyStateTax(); } catch (err) { console.error(err); }
    try { applyPropertyTax(); } catch (err) { console.error(err); }
    try { applyUpkeep(); } catch (err) { console.error(err); }
    try { syncDownFromPct(); } catch (err) { console.error(err); }
    Page.links.start(FILLED);
    Page.links.read(MONEY_IDS);
    paintSliders();
    if (window.KnobNums) {
      KnobNums.bind({
        commit: function (id, n) {
          setRange(id, n);
          var el = $(id);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        },
        paint: function (id) { paintSlider($(id)); }
      });
    }
    KnobNums.sliders(document);
    refresh();
    writeQuery();
  }

  var copyBtn = $('copy-link');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      writeQuery();
      var done = function () {
        copyBtn.textContent = 'Copied';
        setTimeout(function () { copyBtn.textContent = 'Copy link'; }, 1200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(location.href).then(done, done);
      } else done();
    });
  }

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { refresh(); });
  }

  boot();
})();
