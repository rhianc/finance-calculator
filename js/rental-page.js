(function () {
  'use strict';

  var COLORS = {
    'Mortgage': '#c4a574',
    'Property tax': '#7d9a86',
    'Insurance': '#d08a62',
    'Maintenance': '#a39e94',
    'Management': '#8d9a93',
    'Vacancy': '#b08968',
    'HOA': '#cbb892',
    'PMI': '#b08968',
    'Cash left': '#8fbf9f'
  };
  var MONEY_IDS = ['income', 'hoa', 'insurance', 'down-amt', 'start-cash'];
  var pieChart = null;
  var raceChart = null;
  var kellyChart = null;
  var kellyPick;            // The bet found last: null for none, undefined before the first search.
  var rentTyped = false;    // A rent you typed stays until the place changes.
  var operator = false;
  var PLAN_NAMES = {
    one: 'Buy one home, then stocks',
    save: 'All in, saving up for each',
    equity: 'All in, borrowing on equity',
    kelly: 'Kelly bet'
  };

  function isDark() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  // Checked for color blindness and contrast on each background. Stocks are also dashed.
  function hues() {
    return isDark() ? { house: '#3f9a72', stock: '#c9713c' } : { house: '#1f7a55', stock: '#d0762f' };
  }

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
    el._fmtGen = (el._fmtGen || 0) + 1;
    var gen = el._fmtGen;
    var place = function () {
      if (document.activeElement !== el || el._fmtGen !== gen) return;
      try { el.setSelectionRange(pos, pos); } catch (err) {}
    };
    place();
    requestAnimationFrame(place);
  }

  function money(n, digits) {
    var d = digits == null ? 0 : digits;
    return (n < 0 ? '−$' : '$') + formatNumber(Math.abs(n), d);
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
      sel.appendChild(opt);
    });
    var found = false;
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === prev) found = true;
    sel.value = found ? prev : '';
  }

  function cityName() {
    var sel = $('city');
    var opt = sel.selectedOptions[0];
    return opt && sel.value ? opt.textContent : '';
  }

  // Same footing as the buy page. "Forecast": home and rent both grow at inflation plus the real rent
  // growth the place saw since 1990, so the yield holds. "Last 35 years": each at its own history.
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

  function applyStocks() {
    var history = $('basis').value === 'history';
    $('stock-return').value = String((history ? HomeMarkets.STOCK_HISTORY : HomeMarkets.STOCK_FORECAST).expected);
    $('stock-vol').value = String((history ? HomeMarkets.STOCK_HISTORY : HomeMarkets.STOCK_FORECAST).vol);
  }

  function applyLand() {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (!place || place.landShare == null) return;
    $('land').value = String(Math.round(place.landShare * 100));
  }

  function applyInsurance() {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (!place || !(place.ins > 0)) return;
    setMoney('insurance', HomeMarkets.insuranceFor(place, readNum('home-price')));
  }

  function applyRent() {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (!place || !(place.grossYield > 0)) return;
    var price = Math.max(0, readNum('home-price'));
    if (rentTyped) return;
    setRange('rent', RentalModel.marketRent(place.grossYield, place.yieldAnchor, price));
  }

  function applyPropertyTax() {
    var id = $('state').value;
    var at = HomeMarkets.place(marketCode(), $('city').value);
    // The second California choice is what long-time owners pay, so it stays statewide.
    var tax = at && id !== 'CA-eff' ? HomeMarkets.taxFor(at, true) : null;
    var opt = $('state').selectedOptions[0];
    var rate = tax ? tax.rate : opt && parseNum(opt.getAttribute('data-rate') || '');
    if (rate > 0) $('tax-rate').value = rate.toFixed(2);
    if (opt && opt.getAttribute('data-growth')) $('tax-growth').value = opt.getAttribute('data-growth');
  }

  function applyUpkeep() {
    var at = HomeMarkets.place(marketCode(), $('city').value);
    if (at) $('maintenance').value = HomeMarkets.upkeepRate(at).toFixed(2);
  }

  // What you pay, which an operator gets under what the home is worth.
  function paidPrice() {
    return Math.max(0, readNum('home-price')) * (operator ? 1 - Math.min(60, Math.max(0, readNum('op-discount'))) / 100 : 1);
  }

  function syncDownFromPct() {
    var price = paidPrice();
    var pct = Math.min(100, Math.max(0, readNum('down-pct')));
    setMoney('down-amt', price * pct / 100);
  }

  function syncPctFromAmt() {
    var price = paidPrice();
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
      maintenanceMin: Math.max(0, readNum('maint-min')),
      insuranceGrowth: readNum('ins-growth') / 100,
      hoaMonth: Math.max(0, readNum('hoa')),
      pmiRate: readNum('pmi-rate') / 100,
      closingCostRate: readNum('closing') / 100,
      sellingCostRate: readNum('selling') / 100,
      homeAppreciation: readNum('home-app') / 100,
      stockReturn: readNum('stock-return') / 100,
      stockVol: readNum('stock-vol') / 100,
      rentGrowth: readNum('rent-growth') / 100,
      exit: $('exit').value,
      investmentDrag: readNum('drag') / 100,
      inflation: readNum('inflation') / 100,
      rentMonth: Math.max(0, readNum('rent')) * (operator ? 1 + readNum('op-rent') / 100 : 1),
      vacancyRate: readNum('vacancy') / 100,
      managementRate: operator ? 0 : readNum('management') / 100,
      landFraction: readNum('land') / 100,
      filingStatus: $('filing').value,
      income: Math.max(0, readNum('income')),
      stateCode: marketCode(),
      cityName: cityName(),
      discount: operator ? readNum('op-discount') / 100 : 0,
      rehabRate: operator ? readNum('op-rehab') / 100 : 0,
      rehabValue: operator ? readNum('op-value') : 1,
      hoursMonth: operator ? readNum('op-hours') : 0,
      hourValue: operator ? readNum('op-wage') : 0,
      extraMonth: Math.max(0, readNum('extra')),
      refi: $('refi').value
    };
  }

  function readRace() {
    return {
      startCash: Math.max(0, readNum('start-cash')),
      saveMonth: Math.max(0, readNum('save')),
      maxHomes: readNum('max-homes'),
      metros: readNum('metros'),
      reserveMonths: readNum('reserve'),
      equityLtv: readNum('equity-ltv') / 100,
      lenderRoom: readNum('lender-room') / 100,
      lateRate: readNum('late-rate') / 100,
      scaleManagement: readNum('scale-mgmt') / 100,
      scaleRepairs: readNum('scale-repairs') / 100,
      marginRate: readNum('margin-rate') / 100,
      livingMonth: Math.max(0, readNum('living')),
      shelterMonth: Math.max(0, readNum('shelter'))
    };
  }

  function rateText(rate) {
    var pct = rate * 100;
    var digits = Math.abs(pct * 10 - Math.round(pct * 10)) < 0.05 ? 1 : 2;
    return formatNumber(pct, digits);
  }

  function renderBreakdown(first) {
    var host = $('breakdown');
    host.replaceChildren();
    var items = [
      ['Mortgage', first.payment],
      ['Property tax', first.propertyTax],
      ['Insurance', first.insurance],
      ['Maintenance', first.maintenance],
      ['Management', first.management],
      ['Vacancy', first.vacancy],
      ['HOA', first.hoa],
      ['PMI', first.pmi]
    ];
    if (first.cashFlow > 0.5) items.push(['Cash left', first.cashFlow]);
    var slices = [];
    items.forEach(function (item) {
      if (item[1] < 0.5) return;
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
      amt.textContent = money(item[1], 0);
      row.appendChild(swatch);
      row.appendChild(name);
      row.appendChild(amt);
      host.appendChild(row);
      slices.push({ label: item[0], value: item[1], color: COLORS[item[0]] });
    });
    return slices;
  }

  function fillRows(id, rows) {
    var body = $(id);
    body.classList.remove('stale');
    body.replaceChildren();
    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      if (row.here) tr.className = 'here';
      row.cells.forEach(function (cell, index) {
        var td = document.createElement(index ? 'td' : 'th');
        if (!index) td.scope = 'row';
        var text = cell;
        if (cell && typeof cell === 'object') {
          text = cell.text;
          if (cell.tone) td.className = cell.tone;
        }
        td.textContent = text;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }

  function inHundred(share) { return Math.round(share * 100) + ' of 100'; }

  function percent(share) { return Math.round(share * 100) + '%'; }

  function homesText(n) { return formatNumber(n, n === Math.round(n) ? 0 : 1); }

  function renderYears(race) {
    var last = race.rows.length - 1;
    var picks = race.rows.filter(function (row) {
      return row.year === last || row.year === 1 || (row.year % 5 === 0 && last - row.year > 1);
    });
    fillRows('year-body', picks.map(function (row) {
      return { cells: [
        row.year ? String(row.year) : 'Start', homesText(row.homes), compactMoney(row.worth), compactMoney(row.debt),
        compactMoney(row.home.mid), compactMoney(row.stock.mid), row.year ? percent(row.ahead) : '—'
      ] };
    }));
    // How many dollars of property each dollar of equity carries, once the first home is bought.
    var ratio = function (row) { return row.worth > row.debt ? row.worth / (row.worth - row.debt) : 0; };
    var first = race.rows.filter(function (row) { return row.homes >= 1; })[0];
    $('lever-note').textContent = first && ratio(first) && ratio(race.end)
      ? 'Leverage goes from ' + ratio(first).toFixed(1) + ' dollars of property per dollar of equity in year ' + first.year + ' to '
        + ratio(race.end).toFixed(1) + ' in year ' + race.end.year + '. More homes means more debt in dollars. Rising values and paid-down loans pull the ratio back, and borrowing on equity pushes it up.'
      : '';
  }

  function renderPie(slices) {
    var dark = isDark();
    if (pieChart) pieChart.destroy();
    pieChart = null;
    var canvas = $('pieChart');
    if (!canvas || typeof Chart === 'undefined' || !slices.length) return;
    if (typeof Chart !== 'undefined') {
      Chart.defaults.color = dark ? '#b7aba2' : '#6b625b';
      Chart.defaults.borderColor = dark ? '#3c342e' : '#e4dcd0';
    }
    pieChart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: slices.map(function (s) { return s.label; }),
        datasets: [{
          data: slices.map(function (s) { return s.value; }),
          backgroundColor: slices.map(function (s) { return s.color; }),
          borderWidth: 2,
          borderColor: isDark() ? '#1c1916' : '#fffdf8'
        }]
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: { legend: { display: false } }
      }
    });
  }

  function chartInk() {
    var dark = isDark();
    Chart.defaults.color = dark ? '#b7aba2' : '#6b625b';
    Chart.defaults.borderColor = dark ? '#3c342e' : '#e4dcd0';
  }

  function legendFor() {
    return {
      position: 'bottom',
      labels: { boxWidth: 22, boxHeight: 2, filter: function (item, data) { return !data.datasets[item.datasetIndex].edge; } }
    };
  }

  // Middle market as a line, with the middle 8 in 10 markets shaded behind it.
  function renderRace(race) {
    var canvas = $('raceChart');
    if (!canvas || typeof Chart === 'undefined') return;
    chartInk();
    var hue = hues();
    function series(side, key) { return race.rows.map(function (row) { return { x: row.year, y: row[side][key] }; }); }
    function pair(side, label, color, dash, order) {
      return [
        { label: label + ' high', edge: true, data: series(side, 'high'), borderWidth: 0, pointRadius: 0, pointHitRadius: 0, fill: '+1', backgroundColor: color + '2b', order: order + 2 },
        { label: label + ' low', edge: true, data: series(side, 'low'), borderWidth: 0, pointRadius: 0, pointHitRadius: 0, fill: false, order: order + 2 },
        { label: label, data: series(side, 'mid'), borderColor: color, backgroundColor: color, borderWidth: 2.5, borderDash: dash, pointRadius: 0, fill: false, order: order }
      ];
    }
    var datasets = pair('home', 'Rentals', hue.house, [], 0).concat(pair('stock', 'Stocks', hue.stock, [6, 4], 1));
    if (raceChart) {
      raceChart.data.datasets.forEach(function (set, i) { Object.assign(set, datasets[i]); });
      raceChart.options.scales.x.max = race.end.year;
      raceChart.$race = race;
      raceChart.update('none');
      return;
    }
    raceChart = new Chart(canvas, {
      type: 'line',
      data: { datasets: datasets },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: legendFor(),
          tooltip: {
            filter: function (item) { return !item.dataset.edge; },
            callbacks: {
              title: function (items) { return items.length ? 'Year ' + items[0].parsed.x : ''; },
              label: function (ctx) {
                var row = ctx.chart.$race.rows[ctx.dataIndex];
                var side = ctx.dataset.label === 'Stocks' ? row.stock : row.home;
                return ctx.dataset.label + ' ' + compactMoney(side.mid) + ' (' + compactMoney(side.low) + ' to ' + compactMoney(side.high) + ')';
              },
              footer: function (items) {
                if (!items.length) return '';
                var row = items[0].chart.$race.rows[items[0].dataIndex];
                return row.year ? homesText(row.homes) + (row.homes === 1 ? ' home' : ' homes') + ', ahead in ' + inHundred(row.ahead) : '';
              }
            }
          }
        },
        scales: {
          x: { type: 'linear', min: 0, max: race.end.year, grid: { display: false }, title: { display: true, text: 'Years' }, ticks: { maxTicksLimit: 8 } },
          y: { ticks: { maxTicksLimit: 6, callback: function (v) { return compactMoney(v); } } }
        }
      }
    });
    raceChart.$race = race;
  }

  function times(x) { return String(Math.round(x * 10) / 10) + '×'; }

  function against(run) {
    var change = run.value / run.stockValue - 1;
    var near = Math.abs(change) < 0.005;
    return { text: near ? 'Even' : (change > 0 ? '+' : '−') + Math.round(Math.abs(change) * 100) + '%', tone: near ? '' : change > 0 ? 'pos' : 'neg' };
  }

  function financing(choice) {
    return Math.round(choice.down * 100) + '% down, ' + (choice.plan === 'equity' ? 'borrow on equity' : 'save up');
  }

  // The bet that is drawn: Kelly's, or twice your net worth for comparison when Kelly says none.
  function drawnBet() { return kellyPick || { exposure: 2, down: null, plan: 'save' }; }

  function mainRun(input, set, everyYear) {
    var plan = $('plan').value;
    var run = plan === 'kelly' ? RentalRace.bet(input, set, drawnBet(), everyYear) : RentalRace.run(input, set, plan, everyYear);
    run.plan = plan;
    return run;
  }

  function renderKelly(tried, picked, input, set) {
    var stay = tried[0].run.stockValue;
    var best = [];
    tried.forEach(function (t) {
      var last = best[best.length - 1];
      if (!last || last.choice.exposure !== t.choice.exposure) best.push(t);
      else if (t.run.value > last.run.value) best[best.length - 1] = t;
    });
    if (picked) best = best.map(function (t) { return t.choice.exposure === picked.choice.exposure ? picked : t; });
    fillRows('kelly-body', [{ here: !picked, cells: ['0', 'All stocks', '0', compactMoney(stay), '—', '—'] }].concat(best.map(function (t) {
      return { here: t === picked, cells: ['Up to ' + times(t.choice.exposure), financing(t.choice), homesText(t.run.end.homes), compactMoney(t.run.value), percent(t.run.end.ahead), percent(t.run.forced)] };
    })));

    var worth = input.price * (1 + input.rehabRate * input.rehabValue);
    var steps = [];
    if (picked) {
      var c = picked.choice;
      var paid = input.price * (1 - input.discount);
      var cash = paid * c.down + paid * input.closingCostRate + input.price * input.rehabRate;
      steps.push('Hold up to ' + times(c.exposure) + ' your net worth in rentals. Each home like this one needs about ' + compactMoney(worth / c.exposure) + ' of net worth behind it.');
      steps.push('Put ' + Math.round(c.down * 100) + '% down, about ' + compactMoney(cash) + ' in all, and ' + (c.plan === 'equity' ? 'borrow against equity when it buys the next home.' : 'save up for each home instead of borrowing against the others.'));
      steps.push('Buy another only when it keeps you at or under that. If prices fall and you are over it, stop buying.');
      steps.push('Your edge is a guess. Betting half of this, ' + times(c.exposure / 2) + ', gives up little growth and a lot of risk, and is what many Kelly bettors do.');
    } else {
      steps.push('Bet nothing on homes like this one. No size grew faster than stocks by more than 2%, the least worth acting on.');
      steps.push('What would change that is in the next two cards: a lower price, a higher rent, or an edge you can repeat.');
    }
    var list = $('kelly-steps');
    list.replaceChildren();
    steps.forEach(function (text) { var li = document.createElement('li'); li.textContent = text; list.appendChild(li); });
    var room = (input.stockReturn - input.investmentDrag - set.marginRate) / (input.stockVol * input.stockVol);
    $('kelly-note').textContent = (picked && $('plan').value === 'kelly' ? 'The chart at the top follows this bet, with its own down payment. ' : '')
      + 'Bigger bets stop mattering once lenders or your savings say no. Kelly on borrowed stocks, for scale: the textbook bet against a '
      + pct(set.marginRate) + '% margin loan is ' + formatNumber(Math.max(0, room), 1) + '× your money'
      + (room <= 1 ? ', under 1, so do not borrow to buy stocks.' : ', before taxes and margin calls.');

    var canvas = $('kellyChart');
    if (!canvas || typeof Chart === 'undefined') return;
    chartInk();
    var hue = hues();
    var top = best[best.length - 1].choice.exposure;
    if (kellyChart) kellyChart.destroy();
    kellyChart = new Chart(canvas, {
      type: 'line',
      data: { datasets: [
        { label: 'With rentals', data: [{ x: 0, y: stay }].concat(best.map(function (t) { return { x: t.choice.exposure, y: t.run.value }; })), borderColor: hue.house, backgroundColor: hue.house, borderWidth: 2.5, tension: 0, clip: 10,
          pointRadius: function (ctx) { return ctx.raw && ctx.raw.x === (picked ? picked.choice.exposure : 0) ? 7 : 3; }, pointHitRadius: 14 },
        { label: 'All in stocks', data: [{ x: 0, y: stay }, { x: top, y: stay }], borderColor: hue.stock, backgroundColor: hue.stock, borderWidth: 2, borderDash: [6, 4], pointRadius: 0, pointHitRadius: 0 }
      ] },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'nearest', intersect: false },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 22, boxHeight: 2 } },
          tooltip: { callbacks: {
            title: function (items) { return items.length ? (items[0].parsed.x ? 'Up to ' + times(items[0].parsed.x) + ' net worth' : 'No rentals') : ''; },
            label: function (ctx) { return ctx.dataset.label + ' ' + compactMoney(ctx.parsed.y); }
          } }
        },
        scales: {
          x: { type: 'linear', min: 0, max: top, grid: { display: false }, title: { display: true, text: 'Property per dollar of net worth. Large dot: the pick.' }, ticks: { callback: function (v) { return times(v); } } },
          y: { title: { display: true, text: 'Kelly value' }, ticks: { maxTicksLimit: 6, callback: function (v) { return v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : compactMoney(v); } } }
        }
      }
    });
  }

  function spreadCells(side) { return [compactMoney(side.low), compactMoney(side.mid), compactMoney(side.high)]; }

  function renderWays(byPlan, main, years) {
    var rows = [
      { here: main.plan === 'kelly' && !kellyPick, cells: ['All in stocks'].concat(spreadCells(main.end.stock), compactMoney(main.stockValue), '—') },
      { cells: ['Stocks, half on a broker\'s loan'].concat(spreadCells(main.margin.end), compactMoney(main.margin.value), percent(main.margin.ahead)) }
    ];
    ['one', 'save', 'equity', 'kelly'].forEach(function (key) {
      var run = byPlan[key];
      var label = key === 'kelly' && !kellyPick ? 'Rentals up to 2× net worth' : PLAN_NAMES[key];
      rows.push({ here: key === main.plan && (key !== 'kelly' || !!kellyPick), cells: [label].concat(spreadCells(run.end.home), compactMoney(run.value), percent(run.end.ahead)) });
    });
    fillRows('ways-body', rows);
    $('ways-lead').textContent = 'After ' + years + (years === 1 ? ' year' : ' years') + ', from the same money and the same savings.';
    var all = byPlan.equity;
    $('ways-debt').textContent = 'Stocks bought on a broker\'s loan were sold out by a margin call in ' + inHundred(main.margin.called)
      + ' markets. Going all in on homes, they were worth less than their loans at some point in ' + inHundred(all.under)
      + '. A standard mortgage cannot be called for that. Running out of cash is what forces a sale: ' + inHundred(all.forced) + ' going all in, '
      + inHundred(byPlan.kelly.forced) + (kellyPick ? ' at the Kelly bet.' : ' at 2×.');
  }

  function pct(share) { return String(Math.round(share * 1000) / 10); }

  function edges(input, passive) {
    function under(base, d) { return Object.assign({}, base, { discount: d, downPayment: base.downPayment * (1 - d) / (1 - base.discount) }); }
    var d = readNum('op-discount') / 100;
    var lift = 1 + readNum('op-rent') / 100;
    var rehab = readNum('op-rehab') / 100;
    var work = { managementRate: 0, hoursMonth: readNum('op-hours'), hourValue: readNum('op-wage') };
    var all = Object.assign({}, under(passive, d), work, { rentMonth: passive.rentMonth * lift, rehabRate: rehab, rehabValue: readNum('op-value') });
    return [
      ['Passive: full price, typical rent, paid manager', passive],
      ['Buy ' + pct(d) + '% under market', under(passive, d)],
      ['Renovate for ' + pct(rehab) + '%, rent ' + pct(lift - 1) + '% higher', Object.assign({}, passive, { rentMonth: passive.rentMonth * lift, rehabRate: rehab, rehabValue: readNum('op-value') })],
      ['Manage it yourself, hours counted', Object.assign({}, passive, work)],
      ['Buy with no loan at all', Object.assign({}, passive, { downPayment: passive.price * (1 - passive.discount) }), true],
      ['Loan rate 1.5 points lower from the start', Object.assign({}, passive, { annualRate: Math.max(0, passive.annualRate - 0.015) })],
      ['Inflation 2 points higher, loan rate fixed', Object.assign({}, passive, { inflation: passive.inflation + 0.02, homeAppreciation: passive.homeAppreciation + 0.02, rentGrowth: passive.rentGrowth + 0.02, stockReturn: passive.stockReturn + 0.02 })],
      ['Never sell, on either side', Object.assign({}, passive, { exit: 'keep' })],
      ['Everything the operator does', all],
      ['Operator, and never sell', Object.assign({}, all, { exit: 'keep' })]
    ];
  }

  function passiveOf(input) {
    if (!operator) return input;
    return Object.assign({}, input, {
      discount: 0, rehabRate: 0, rehabValue: 1, hoursMonth: 0, hourValue: 0,
      managementRate: readNum('management') / 100,
      rentMonth: input.rentMonth / (1 + readNum('op-rent') / 100),
      downPayment: input.downPayment / Math.max(0.01, 1 - input.discount)
    });
  }

  var SIZES = [0.5, 1, 1.5, 2, 3, 5];

  function later(input, change) { return Object.assign({}, input, change); }

  function dropBy() { return Math.max(0, readNum('rate-drop')) / 100; }

  function dropYear() { return Math.max(2, Math.round(readNum('rate-year'))); }

  function bites(input) {
    var slower = later(input, { homeAppreciation: input.homeAppreciation - 0.01, rentGrowth: input.rentGrowth - 0.01 });
    var list = [
      ['Nothing special', input, {}],
      ['Rates fall ' + pct(dropBy()) + ' points in year ' + dropYear() + ', and you refinance', later(input, { refi: 'auto', rateShift: -dropBy(), rateYear: dropYear() }), {}],
      [input.refi === 'auto' ? 'You never refinance' : 'You refinance whenever it pays', later(input, { refi: input.refi === 'auto' ? 'never' : 'auto' }), {}],
      ['Rates rise 2 points in year 3 and stay up', later(input, { rateShift: 0.02, rateYear: 3 }), {}],
      ['A 2008-style crash in year 3, and a year out of work', input, { shock: { crash: 2 } }],
      ['You lose your job for a year, in year 3', input, { shock: { layoff: 2 } }],
      ['A tenant stops paying for nine months and does $15,000 of damage, in year 2', input, { shock: { tenant: 1 } }],
      ['A $100,000 bill insurance does not cover, in year 4', input, { shock: { bill: 3 } }],
      ['Insurance doubles in year 3 and stays there', input, { shock: { insurance: 2 } }],
      ['Repairs cost half again as much, every year', later(input, { maintenanceRate: input.maintenanceRate * 1.5, maintenanceMin: input.maintenanceMin * 1.5 }), {}],
      ['Rents and prices grow 1 point a year slower', slower, {}],
      ['Stocks return 2 points a year more', later(input, { stockReturn: input.stockReturn + 0.02 }), {}],
      ['The stock money could all go in a Roth or 401(k)', input, { shelterMonth: Math.max(readNum('save'), readNum('shelter')) }]
    ];
    if (input.discount > 0) {
      var half = input.discount / 2;
      list.splice(1, 0, ['The discount is half of what you thought', later(input, { discount: half, downPayment: input.downPayment * (1 - half) / (1 - input.discount) }), {}]);
    }
    return list;
  }

  // Finds where one input, alone, makes rentals beat stocks by enough to act on.
  function turningPoint(set, choice, make, bad, good) {
    var lean = Object.assign({}, set, { sims: 150 });
    function wins(x) {
      var run = RentalRace.bet(make(x), lean, choice, false);
      return run.value >= 1.02 * run.stockValue;
    }
    if (!wins(good)) return null;
    if (wins(bad)) return bad;
    for (var i = 0; i < 7; i++) {
      var mid = (bad + good) / 2;
      if (wins(mid)) good = mid;
      else bad = mid;
    }
    return good;
  }

  function renderHeadline(race, set) {
    var end = race.end;
    var years = end.year;
    var kelly = race.plan === 'kelly';
    var none = kelly && !kellyPick;
    if (kelly) paintSurplus($('stat-ahead'), 'Kelly bet on rentals', none ? 'None' : 'Up to ' + times(kellyPick.exposure) + ' net worth', none ? 'neg' : 'pos');
    else paintSurplus($('stat-ahead'), 'Rentals beat stocks in', Math.round(end.ahead * 100) + ' of 100 markets', race.value >= 1.02 * race.stockValue ? 'pos' : race.value < race.stockValue ? 'neg' : '');
    $('stat-line').textContent = (none ? 'Stay in stocks on these numbers. For comparison, holding rentals up to 2× your net worth: ' : '')
      + 'Typical net worth after ' + years + (years === 1 ? ' year is ' : ' years is ') + compactMoney(end.home.mid) + ' with rentals ('
      + homesText(end.homes) + (end.homes === 1 ? ' home' : ' homes') + '), ' + compactMoney(end.stock.mid) + ' all in stocks. Bad 1 in 10: '
      + compactMoney(end.home.low) + ' against ' + compactMoney(end.stock.low) + '. Rentals come out ahead in ' + inHundred(end.ahead) + ' markets. Today\'s dollars, after tax.';
    var warn = '';
    if (race.never > 0.5) warn = 'With this money, income, and price you usually never get to buy: the bet would be too big, the lender would say no, or the bills would outrun your savings.';
    $('stat-warn').textContent = warn;
    $('stat-warn').hidden = !warn;
    $('path-plan').textContent = none ? 'Kelly says none, so this is rentals up to 2× net worth, for comparison.'
      : kelly ? 'Up to ' + times(kellyPick.exposure) + ' net worth, ' + financing(kellyPick) + '.' : PLAN_NAMES[race.plan] + '.';
  }

  // The same landlord in another metro: its typical home, rent, taxes, insurance, and growth.
  function inputAt(input, at) {
    var tax = HomeMarkets.taxFor(at, true);
    var grow = growthFor(at);
    var price = at.yieldAnchor;
    return later(input, {
      price: price,
      downPayment: input.price > 0 ? price * input.downPayment / input.price : price * 0.2,
      rentMonth: RentalModel.marketRent(at.grossYield, at.yieldAnchor, price) * (operator ? 1 + readNum('op-rent') / 100 : 1),
      propertyTaxRate: tax.rate == null ? input.propertyTaxRate : tax.rate / 100,
      taxGrowth: tax.growth,
      insuranceYear: HomeMarkets.insuranceFor(at, price),
      maintenanceRate: HomeMarkets.upkeepRate(at) / 100,
      hoaMonth: 0,
      landFraction: at.landShare,
      homeAppreciation: grow.home / 100,
      rentGrowth: grow.rent / 100,
      stateCode: at.code,
      cityName: at.city.name
    });
  }

  function goTo(at) {
    $('state').value = at.code;
    fillCities();
    $('city').value = at.city.id;
    rentTyped = false;
    setRange('home-price', Math.round(at.yieldAnchor / 5000) * 5000);
    syncDownFromPct();
    applyAppreciation();
    applyInsurance();
    applyPropertyTax();
    applyUpkeep();
    applyRent();
    applyLand();
    refresh();
    scheduleQuery();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Ranked by one home's yearly return. How much things move is the same everywhere here, so that is
  // also the order of the bets. The bet itself is searched for the places shown.
  function placeJobs(input, set, jobs) {
    var rows = [];
    HomeMarkets.ranked().forEach(function (at) {
      jobs.push(function () {
        var here = inputAt(input, at);
        var got = RentalModel.returns(RentalModel.project(here));
        rows.push({ at: at, input: here, score: got.home - got.stock, cells: [compactMoney(here.price), money(Math.round(here.rentMonth / 10) * 10), pct(got.home) + '%', pct(got.stock) + '%'] });
      });
    });
    jobs.push(function () {
      var lists = Places.split(rows);
      var share = input.downPayment / Math.max(1, input.price * (1 - input.discount));
      var lean = Object.assign({}, set, { sims: 200 });
      var more = [];
      lists.best.concat(lists.worst).forEach(function (row) {
        var tried = [];
        RentalRace.choices([0.5, 1, 2, 3], share < 0.45 ? [share, 0.5] : [share], ['save']).forEach(function (c) {
          more.push(function () { tried.push({ choice: c, run: RentalRace.bet(row.input, lean, c, false) }); });
        });
        more.push(function () {
          var best = RentalRace.pick(tried, tried[0].run.stockValue);
          var never = tried.every(function (t) { return t.run.never > 0.5; });
          row.bet = !!best;
          row.cells.push(best ? { text: 'Up to ' + times(best.choice.exposure), tone: 'pos' } : never ? 'Out of reach' : 'None');
        });
      });
      more.push(function () {
        Places.fill('best-body', lists.best, function (row) { goTo(row.at); });
        Places.fill('worst-body', lists.worst, function (row) { goTo(row.at); });
        $('places-lead').textContent = 'The typical house in each of ' + rows.length + ' metros at the typical rent there, run the way you chose above ('
          + (operator ? 'operator' : 'passive') + '). Ranked by how one home\'s yearly return compares with stocks. Kelly bets on '
          + lists.best.filter(function (row) { return row.bet; }).length + ' of the best ' + lists.best.length + '. Pick one to load it.';
      });
      jobs.push.apply(jobs, more);
    });
  }

  var SLOW = ['best-body', 'worst-body', 'kelly-body', 'true-body', 'bite-body', 'ways-body', 'edge-body', 'year-body'];
  var slowTimer = 0;
  // The searches take longer, so each run waits its turn and a new edit cancels the rest.
  function runSlow(input, set) {
    clearTimeout(slowTimer);
    SLOW.forEach(function (id) { $(id).classList.add('stale'); });
    var jobs = [];
    var places = [];
    var tried = [];
    var byPlan = {};
    var main = null;
    var choice = null;
    var share = input.price > 0 ? input.downPayment / (input.price * (1 - input.discount)) : 1;

    RentalRace.choices(SIZES, [0.2, 0.3, 0.5], ['save', 'equity']).forEach(function (c) {
      jobs.push(function () { tried.push({ choice: c, run: RentalRace.bet(input, set, c, false) }); });
    });
    jobs.push(function () {
      var picked = RentalRace.pick(tried, tried[0].run.stockValue);
      kellyPick = picked ? picked.choice : null;
      choice = Object.assign({}, drawnBet());
      if (choice.down == null) choice.down = share;
      renderKelly(tried, picked, input, set);
      main = mainRun(input, set, true);
      byPlan[main.plan] = main;
      renderHeadline(main, set);
      $('refi-hint').textContent = 'Rates are as likely to rise as fall from here, and each home you buy gets the rate of its day. '
        + (input.refi === 'auto' ? 'In ' + inHundred(main.refinanced) + ' markets at least one loan is refinanced. It costs ' + pct(input.closingCostRate) + '% of what is owed.' : 'You keep each loan whatever rates do.');
      renderRace(main);
      renderYears(main);
    });
    ['one', 'save', 'equity'].forEach(function (plan) {
      jobs.push(function () { if (!byPlan[plan]) byPlan[plan] = RentalRace.run(input, set, plan, false); });
    });
    jobs.push(function () {
      if (!byPlan.kelly) byPlan.kelly = RentalRace.bet(input, set, choice, false);
      renderWays(byPlan, main, main.end.year);
    });

    // What has to be true.
    var truths = [];
    jobs.push(function () {
      $('true-lead').textContent = 'Changing one thing at a time, holding up to ' + times(choice.exposure) + ' net worth with ' + Math.round(choice.down * 100) + '% down.';
    });
    jobs.push(function () {
      var d = turningPoint(set, choice, function (x) { return later(input, { discount: x, downPayment: input.price * (1 - x) * choice.down }); }, 0, 0.5);
      truths.push({ cells: ['What you pay for it', compactMoney(input.price * (1 - input.discount)), d == null ? 'No price down to half' : d === 0 ? 'Full price, ' + compactMoney(input.price) : compactMoney(input.price * (1 - d)) + ', ' + pct(Math.round(d * 100) / 100) + '% under'] });
    });
    jobs.push(function () {
      var m = turningPoint(set, choice, function (x) { return later(input, { rentMonth: input.rentMonth * x }); }, 0.4, 2.5);
      truths.push({ cells: ['Monthly rent', money(input.rentMonth), m == null ? 'Not at any likely rent' : money(Math.round(input.rentMonth * m / 10) * 10)] });
    });
    jobs.push(function () {
      var rate = turningPoint(set, choice, function (x) { return later(input, { annualRate: x }); }, 0.14, 0.01);
      truths.push({ cells: ['Loan rate', formatNumber(input.annualRate * 100, 2) + '%', rate == null ? 'Not at any rate' : 'Under ' + pct(rate) + '%'] });
    });
    jobs.push(function () { fillRows('true-body', truths); });

    // What could bite.
    var hurt = [];
    bites(input).forEach(function (row, index) {
      jobs.push(function () {
        var run = RentalRace.bet(row[1], Object.assign({}, set, row[2]), choice, false);
        hurt.push({ cells: [row[0], against(run), percent(run.forced)] });
        if (index) return;
        $('bite-lead').textContent = (kellyPick ? 'At the Kelly bet' : 'If you bought anyway, up to 2× your net worth') + '. Each row is one thing going wrong on top of the ordinary ups and downs, which already include layoffs, evictions, and lenders that stop lending.';
        $('bite-note').textContent = 'Keep money you can reach. In the worst year of a bad 1 in 10 markets, the homes took ' + compactMoney(run.worst.high)
          + ' out of your pocket beyond the rent, in today\'s dollars. A shock to stocks or to your job hits both sides, so rentals can gain on stocks while you are being forced to sell.';
      });
    });
    jobs.push(function () { fillRows('bite-body', hurt); });

    // Where an edge comes from: the bet is searched again for each change.
    var table = [];
    edges(input, passiveOf(input)).forEach(function (row) {
      var got = [];
      var down = row[2] ? 1 : row[1].downPayment / Math.max(1, row[1].price * (1 - row[1].discount));
      RentalRace.choices([0.5, 1, 2, 3, 5], [down], ['save']).forEach(function (c) {
        jobs.push(function () { got.push({ choice: c, run: RentalRace.bet(row[1], set, c, false) }); });
      });
      jobs.push(function () {
        var best = RentalRace.pick(got, got[0].run.stockValue);
        table.push({ cells: [row[0], best ? 'Up to ' + times(best.choice.exposure) : 'None', best ? against(best.run) : '—'] });
      });
    });
    jobs.push(function () { fillRows('edge-body', table); });
    jobs.push(function () { placeJobs(input, set, places); });

    (function next() {
      // Work in short slices so the page stays responsive.
      var until = Date.now() + 40;
      while ((jobs.length || places.length) && Date.now() < until) (jobs.length ? jobs : places).shift()();
      if (jobs.length || places.length) slowTimer = setTimeout(next, 0);
    })();
  }

  function renderMetrics(input, result) {
    var m = RentalModel.metrics(result);
    if (!m) return;
    $('res-cap').textContent = formatNumber(m.capRate * 100, 1) + '%';
    $('res-coc').textContent = m.cashOnCash == null ? '—' : (m.cashOnCash < 0 ? '−' : '') + formatNumber(Math.abs(m.cashOnCash) * 100, 1) + '%';
    $('res-even').textContent = m.breakEvenRent == null ? '—' : money(m.breakEvenRent);
    var gap = m.breakEvenRent == null ? 0 : m.breakEvenRent - input.rentMonth;
    $('metric-note').textContent = 'Cap rate is a year of rent after expenses, before the loan, over the cost. Cash-on-cash is what is left after the loan, over the cash you put in. Both are before income tax. '
      + (gap > 0 ? 'Rent would have to be ' + money(gap) + ' a month higher to cover the bills, before any repair surprises.' : 'Rent covers the bills with ' + money(-gap) + ' a month to spare.');
  }

  function renderRateNote(input) {
    var even = RentalModel.breakEvenRate(input);
    if (!even) { $('rate-note').textContent = ''; return; }
    var helps = input.annualRate < even.rate;
    $('rate-note').textContent = 'Paid for in cash, one of these homes returns ' + formatNumber(even.cashReturn * 100, 1) + '% a year after tax, before inflation. '
      + (even.rate <= 0.0005 ? 'Borrowing does not add to that at any rate.'
        : 'Borrowing adds to that only while the loan costs less than about ' + formatNumber(even.rate * 100, 1) + '%. Yours is ' + rateText(input.annualRate) + '%, so the loan '
          + (helps ? 'helps.' : 'takes away from it.'));
  }

  function compactMoney(n) {
    var sign = n < 0 ? '−' : '';
    var abs = Math.abs(n);
    if (abs >= 1000000) {
      var millions = abs / 1000000;
      var whole = Math.abs(millions - Math.round(millions)) < 0.05 || millions >= 10;
      return sign + '$' + (whole ? String(Math.round(millions)) : millions.toFixed(1)) + 'M';
    }
    if (abs >= 1000) return sign + '$' + Math.round(abs / 1000) + 'k';
    return sign + '$' + Math.round(abs);
  }

  var lockedScale = { price: null, zExtent: null };

  function renderCrossover(input, fast) {
    var el = $('crossoverChart');
    if (!el || typeof Plotly === 'undefined') return;
    var dark = isDark();
    var horizon = Math.round(input.horizonYears * 12);
    var center = input.price || 500000;
    var half = 600000;
    var low = Math.max(0, center - half);
    var high = center + half;
    var step = 50000;
    var prices = [Math.round(low)];
    var p;
    var start = Math.ceil((low + 1) / step) * step;
    var end = Math.floor((high - 1) / step) * step;
    for (p = start; p <= end + 1; p += step) prices.push(Math.round(p));
    if (Math.round(high) - prices[prices.length - 1] > 1) prices.push(Math.round(high));
    if (prices.length < 2) prices = [step, step * 2];
    var stride = 6;
    var years = [];
    var month;
    for (month = 0; month <= horizon; month += stride) years.push(month / 12);
    var z = [];
    var maxAbs = 0;
    var results = prices.map(function (price) { return RentalModel.project(RentalModel.atPrice(input, Math.max(price, 1000))); });
    results.forEach(function (result) {
      var row = [];
      var t;
      for (t = 0; t < years.length; t++) {
        var point = result.points[Math.min(Math.round(years[t] * 12), result.points.length - 1)];
        var gap = point.rentalReal - point.stockReal;
        row.push(gap);
        if (Math.abs(gap) > maxAbs) maxAbs = Math.abs(gap);
      }
      z.push(row);
    });
    var nice = maxAbs > 0 ? Math.pow(10, Math.floor(Math.log10(maxAbs / 4))) : 1;
    var n = (maxAbs / 4) / nice;
    var zStep = n < 1.5 ? nice : n < 3.5 ? 2 * nice : n < 7.5 ? 5 * nice : 10 * nice;
    var freshExtent = Math.max(1, Math.ceil(maxAbs / zStep)) * zStep;
    if (!(lockedScale.zExtent > 0) || freshExtent > lockedScale.zExtent * 1.35 || freshExtent < lockedScale.zExtent * 0.5) {
      lockedScale.zExtent = freshExtent;
      lockedScale.step = zStep;
    }
    var zExtent = lockedScale.zExtent;
    zStep = lockedScale.step || zStep;
    var series = [];
    var t;
    for (t = 0; t < years.length; t++) {
      var found = [];
      var i;
      for (i = 0; i < prices.length - 1; i++) {
        var z0 = z[i][t];
        var z1 = z[i + 1][t];
        if ((z0 <= 0 && z1 > 0) || (z0 >= 0 && z1 < 0)) {
          var frac = z0 === z1 ? 0 : -z0 / (z1 - z0);
          found.push((prices[i] + frac * (prices[i + 1] - prices[i])) / 1000);
        }
      }
      while (series.length < found.length) series.push({ x: [], y: [] });
      for (i = 0; i < series.length; i++) {
        if (i < found.length) {
          series[i].x.push(years[t]);
          series[i].y.push(found[i]);
        } else {
          series[i].x.push(null);
          series[i].y.push(null);
        }
      }
    }
    var data = [{
      type: 'contour',
      z: z,
      x: years,
      y: prices.map(function (price) { return price / 1000; }),
      zmin: -zExtent,
      zmax: zExtent,
      colorscale: [
        [0, '#7f1d1d'], [0.30, '#991b1b'], [0.42, '#ef4444'], [0.48, '#fecaca'],
        dark ? [0.50, '#1c1916'] : [0.50, '#fffdf8'], [0.52, '#bbf7d0'], [0.58, '#16a34a'], [0.70, '#166534'], [1, '#14532d']
      ],
      contours: { start: -zExtent, end: zExtent, size: zStep, coloring: 'heatmap', showlines: true },
      line: { width: 0.6, color: dark ? 'rgba(244, 239, 232, 0.16)' : 'rgba(31, 26, 23, 0.18)' },
      colorbar: {
        thickness: 8,
        thicknessmode: 'pixels',
        len: 1,
        outlinewidth: 0,
        x: 1.02,
        xanchor: 'left',
        xref: 'paper',
        xpad: 4,
        tickmode: 'array',
        tickvals: [-zExtent, 0, zExtent],
        ticktext: [-zExtent, 0, zExtent].map(compactMoney),
        tickfont: { size: 10, color: dark ? '#b7aba2' : '#6b625b' },
        ticks: ''
      },
      hovertext: z.map(function (row) {
        return row.map(function (gap) { return 'Rental − stocks ' + compactMoney(gap); });
      }),
      hovertemplate: 'Year %{x:.1f}<br>Price $%{y:.0f}k<br>%{hovertext}<extra></extra>',
      showscale: true
    }];
    var ink = dark ? '#f3f0e8' : '#1c1b17';
    var yours = dark ? '#9ec0ef' : '#1f4b82';
    var card = dark ? '#1c1916' : '#fffdf8';
    var muted = dark ? '#b7aba2' : '#6b625b';
    var grid = dark ? '#3c342e' : '#e4dcd0';
    series.forEach(function (line, index) {
      data.push({
        type: 'scatter',
        mode: 'lines',
        x: line.x,
        y: line.y,
        line: { color: ink, width: 3 },
        name: 'Even',
        showlegend: index === 0,
        hovertemplate: 'Even at year %{x:.1f}<br>$%{y:.0f}k<extra></extra>'
      });
    });
    var yTop = high / 1000;
    var yBottom = low / 1000;
    var tag = null;
    var typical = (function () {
      if (typeof HomeMarkets === 'undefined') return 0;
      var code = input.stateCode || 'CA';
      var id = '';
      var list = HomeMarkets.cities(code) || [];
      var i;
      if (input.cityName) {
        for (i = 0; i < list.length; i++) {
          if (list[i].name === input.cityName) { id = list[i].id; break; }
        }
      }
      var place = HomeMarkets.place(code, id);
      return place && place.yieldAnchor > 0 ? place.yieldAnchor : 0;
    })();
    if (typical > 0) {
      data.push({
        type: 'scatter',
        mode: 'lines',
        x: [0, years[years.length - 1]],
        y: [typical / 1000, typical / 1000],
        line: { color: dark ? '#e6c98a' : '#8a6a32', width: 2, dash: 'dot' },
        name: 'Median',
        hovertemplate: 'Median home this year<br>$%{y:.0f}k<extra></extra>'
      });
    }
    if (input.price > 0) {
      data.push({
        type: 'scatter',
        mode: 'lines',
        x: [0, years[years.length - 1]],
        y: [input.price / 1000, input.price / 1000],
        line: { color: yours, width: 2, dash: 'dash' },
        name: 'Yours',
        hovertemplate: 'This rental, $%{y:.0f}k<extra></extra>'
      });
      var mine = RentalModel.project(input);
      var lastPoint = mine.points[mine.points.length - 1];
      var gap = lastPoint.rentalReal - lastPoint.stockReal;
      var tone = gap > 0 ? (dark ? '#8dcea8' : '#1f6b45') : gap < 0 ? (dark ? '#e2a888' : '#a65b2b') : ink;
      var who = gap > 0 ? 'House ahead ' : gap < 0 ? 'Stocks ahead ' : '';
      var ySpan = (high - low) / 1000;
      var yNorm = ySpan > 0 ? (input.price - low) / (high - low) : 0.5;
      var above = yNorm < 0.78;
      tag = {
        x: years[years.length - 1],
        y: input.price / 1000,
        xref: 'x',
        yref: 'y',
        text: compactMoney(input.price) + ' · ' + (gap === 0 ? 'Even' : who + compactMoney(Math.abs(gap))),
        showarrow: false,
        xanchor: 'right',
        yanchor: above ? 'bottom' : 'top',
        xshift: -6,
        yshift: above ? 8 : -8,
        font: { size: 11, color: tone },
        bgcolor: card,
        borderpad: 3
      };
      data.push({
        type: 'scatter',
        mode: 'markers',
        x: [years[years.length - 1]],
        y: [input.price / 1000],
        marker: { size: 8, color: tone, line: { color: card, width: 2 } },
        cliponaxis: false,
        name: 'At the end',
        showlegend: false,
        hovertemplate: 'Year %{x:.0f}<br>' + (gap >= 0 ? 'Rental' : 'Stocks') + ' ahead<extra></extra>'
      });
    }
    try {
      Plotly.react(el, data, {
        width: el.clientWidth || undefined,
        height: el.clientHeight || undefined,
        uirevision: 'crossover',
        margin: { t: (el.clientWidth || 800) < 560 ? 58 : 36, r: 72, b: 42, l: 48, autoexpand: false },
        xaxis: { domain: [0, 1], title: { text: 'Years after purchase', font: { size: 11, color: muted }, standoff: 4 }, tickfont: { color: muted }, gridcolor: grid, linecolor: grid, range: [0, years[years.length - 1]], dtick: years[years.length - 1] > 20 ? 5 : 2, zeroline: false, automargin: false },
        yaxis: { title: { text: 'Home price ($k)', font: { size: 11, color: muted }, standoff: 2 }, tickfont: { color: muted }, gridcolor: grid, linecolor: grid, range: [yBottom, yTop], automargin: false },
        legend: { orientation: 'h', yanchor: 'bottom', y: 1, x: 0, xanchor: 'left', font: { size: 11, color: ink }, bgcolor: 'rgba(0,0,0,0)' },
        hoverlabel: { bgcolor: card, bordercolor: grid, font: { color: ink } },
        annotations: tag ? [tag] : [],
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: 'rgba(0,0,0,0)',
        font: { family: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', size: 12, color: ink }
      }, { responsive: true, displayModeBar: false });
    } catch (err) {
      el.textContent = 'The crossover map could not be drawn.';
    }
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

  function refresh(fast) {
    if (window.RedfinLink) RedfinLink.paint();
    var input = readInputs();
    var result = RentalModel.project(input);
    var first = result.first;
    if (!first) return;
    var set = readRace();
    clearTimeout(slowTimer);
    var race = mainRun(input, Object.assign({}, set, { sims: fast ? 80 : 300 }), true);
    renderHeadline(race, set);
    renderRace(race);
    renderMetrics(input, result);
    $('res-total').textContent = money(first.cashFlow, 0);
    var taxBit = '';
    if (first.incomeTax > 0.5) taxBit = ', after income tax of ' + money(first.incomeTax, 0);
    else if (first.incomeTax < -0.5) taxBit = ', including a tax savings of ' + money(-first.incomeTax, 0);
    $('res-sub').textContent = (first.cashFlow >= 0 ? 'Cash left this month' : 'Cash you add this month') + taxBit + '.';
    renderPie(renderBreakdown(first));
    $('res-loan').textContent = money(result.loan);
    $('res-interest').textContent = money(result.totals.interest);
    $('res-dep').textContent = money(result.totals.firstYearDep);
    if (result.totals.pmiMonths === 0) $('res-pmi').textContent = 'None';
    else if (result.totals.pmiStopMonth) $('res-pmi').textContent = 'Drops off after ' + formatDuration(result.totals.pmiMonths);
    else $('res-pmi').textContent = 'Through the horizon';
    var allowance = result.totals.allowance;
    $('res-note').textContent = allowance > 0
      ? 'Up to ' + money(allowance) + ' of rental losses can offset wages this year.'
      : 'Rental losses do not offset wages at this income. They wait until you sell.';

    var cross = result.totals.crossoverMonth;
    var note = '';
    if (cross > 0 && !result.totals.endsAhead) note = 'The rental leads at ' + formatDuration(cross) + ', then falls behind.';
    $('stat-note').textContent = note;
    $('stat-note').hidden = !note;

    $('stock-hint').textContent = 'A ' + rateText(input.stockReturn) + '% expected return with ' + rateText(input.stockVol)
      + '% volatility compounds at ' + rateText(result.stockTypical) + '% on a typical path, '
      + rateText(result.stockTypical - input.investmentDrag) + '% after drag. '
      + ($('basis').value === 'history' ? 'The S&P 500 averaged 12.6% from 1991 to 2025 and compounded 11.1%.' : HomeMarkets.STOCK_FORECAST.note);
    var gPlace = HomeMarkets.place(marketCode(), $('city').value);
    var rentArea = gPlace ? gPlace.rentCpi : null;
    var rg = input.rentGrowth;
    $('rent-growth-hint').textContent = (Math.abs(rg - input.homeAppreciation) < 0.00005
      ? 'Rent grows with the home, so the gross yield holds.'
      : 'Rent grows ' + rateText(rg) + '% a year against ' + rateText(input.homeAppreciation) + '% for the home, so the yield '
        + (rg < input.homeAppreciation ? 'falls' : 'rises') + ' every year.')
      + (rentArea ? ' Rents in ' + rentArea.name + ' grew ' + rentArea.rate.toFixed(2) + '% a year from 1990 to 2025 (BLS).' : '');
    var gLabel = gPlace ? (gPlace.kind === 'city' ? gPlace.city.name : gPlace.state.name) : '';
    $('basis-hint').textContent = ($('basis').value === 'history'
      ? 'Last 35 years: the home, rent, and stocks each at what they did in ' + gLabel + ' from about 1991.'
      : 'Forecast: stocks at ' + rateText(input.stockReturn) + '% expected (' + rateText(result.stockTypical)
        + '% on a typical path), the home and rent at inflation plus real rent growth.')
      + (input.exit === 'keep'
        ? ' Keep it all: nothing is sold, so no selling costs, no depreciation recapture, and no tax on either side\'s gains. Losses still suspended at the end are left unused.'
        : ' Sell everything: the rental pays selling costs, 25% recapture on depreciation, and tax on its gain; the stocks pay tax on theirs.');
    var landPct = Math.round(input.landFraction * 100);
    if (gPlace && gPlace.landShare != null) {
      var landWhere = gPlace.landFrom === 'city' ? gPlace.city.name : gPlace.state.name;
      var fhfaLand = Math.round(gPlace.landShare * 100);
      $('land-hint').textContent = (landPct === fhfaLand
        ? 'Land is ' + fhfaLand + '% of a single-family home\'s value in ' + landWhere + ' (FHFA, 2022).'
        : landPct + '% land instead of the ' + fhfaLand + '% FHFA estimate for ' + landWhere + '.')
        + ' Only the other ' + (100 - landPct) + '% depreciates. A county assessor\'s land and improvement split is what the IRS usually accepts.';
    }

    var profile = TaxRules.profile(input.stateCode, input.filingStatus, input.income, input.cityName);
    var filing = input.filingStatus === 'single' ? 'single' : 'joint';
    $('income-hint').textContent = rateText(profile.federalMarginal) + '% federal, ' + filing + '.';

    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (place && place.grossYield > 0 && $('rent-hint')) {
      var rentWhere = place.kind === 'city' ? place.city.name : place.state.name;
      $('rent-hint').textContent = (place.grossYield * 100).toFixed(1) + '% gross yield in ' + rentWhere + ', on a median ' + money(place.yieldAnchor) + ' home.';
    }
    var typed = input.homeAppreciation * 100;
    if (!place) $('app-hint').textContent = '';
    else {
      var want = growthFor(place);
      var appWhere = place.kind === 'city' ? place.city.name : place.state.name;
      if (Math.abs(typed - want.home) >= 0.005) {
        $('app-hint').textContent = formatNumber(typed, 2) + '% instead of ' + want.home.toFixed(2) + '% for ' + appWhere + '.';
      } else if ($('basis').value === 'history') {
        $('app-hint').textContent = appWhere + ' home prices grew ' + place.rate.toFixed(2) + '% a year since 1991 (FHFA).'
          + (place.kind === 'city' ? ' Statewide was ' + place.state.rate.toFixed(2) + '%.' : '') + ' History, not a forecast.';
      } else {
        $('app-hint').textContent = 'Forecast: inflation plus the ' + place.rentCpi.real.toFixed(2) + '% a year that rents in '
          + place.rentCpi.name + ' beat inflation from 1990 to 2025, so the home grows with its rent. ' + appWhere
          + ' prices did grow ' + place.rate.toFixed(2) + '% a year since 1991.';
      }
    }
    $('tax-hint').textContent = {
      prop13: 'Starts at the purchase price and rises with inflation, capped at 2% a year.',
      market: 'Grows with the home value.',
      inflation: 'Grows with inflation, not the home value.'
    }[input.taxGrowth] || '';
    if ($('city').value) $('tax-hint').textContent += ' Starts from what a landlord pays in ' + cityName() + '.';
    if (place && place.ins > 0) {
      var where = place.code === 'US' ? 'the U.S.' : (place.insFrom === 'city' ? place.city.name : place.state.name);
      var scope = place.insFrom === 'city' || place.code === 'US' ? '' : ' statewide';
      $('cost-hint').textContent = 'Insurify for ' + where + scope + ', scaled from ' + money(place.ins) + ' on a $300,000 home. No flood.';
    } else $('cost-hint').textContent = '';

    $('mode-hint').textContent = operator
      ? 'Buys under market, fixes homes up, and manages them. A small business, with your hours charged as a cost.'
      : 'Full price, typical rent, and a paid manager. Close to hands-off, like an index fund.';
    $('operator-hint').textContent = 'These are assumptions, not averages. ' + formatNumber(input.hoursMonth * race.end.homes, 0) + ' hours a month at the '
      + homesText(race.end.homes) + ' homes you typically end with. Finding every home ' + pct(input.discount) + '% under market gets harder as you grow.';
    if (fast) return;

    renderRateNote(input);
    renderCrossover(input);
    runSlow(input, set);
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
    else if (el.id === 'save') out.value = money(val, 0);
    else if (el.id === 'max-homes') out.value = String(Math.round(val));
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
    ['save', 'max-homes', 'rent', 'loan-rate', 'home-price', 'down-pct'].forEach(function (id) { paintSlider($(id)); });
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
    { key: 'down', id: 'down-pct', def: 20 },
    { key: 'rate', id: 'loan-rate', def: 7.25 },
    { key: 'inc', id: 'income', def: 300000 },
    { key: 'file', id: 'filing', def: 'mfj', text: true },
    { key: 'st', id: 'state', def: 'CA', text: true },
    { key: 'city', id: 'city', def: '', text: true },
    { key: 'basis', id: 'basis', def: 'forecast', text: true },
    { key: 'exit', id: 'exit', def: 'sell', text: true },
    { key: 'save', id: 'save', def: 3000, range: true },
    { key: 'cash', id: 'start-cash', def: 150000, money: true },
    { key: 'plan', id: 'plan', def: 'kelly', text: true },
    { key: 'max', id: 'max-homes', def: 20, range: true },
    { key: 'metros', id: 'metros', def: '1', text: true },
    { key: 'ltv', id: 'equity-ltv', def: 75 },
    { key: 'disc', id: 'op-discount', def: 10 },
    { key: 'lift', id: 'op-rent', def: 10 },
    { key: 'reno', id: 'op-rehab', def: 5 },
    { key: 'added', id: 'op-value', def: 1 },
    { key: 'hours', id: 'op-hours', def: 3 },
    { key: 'wage', id: 'op-wage', def: 35 },
    { key: 'live', id: 'living', def: 7000 },
    { key: 'roth', id: 'shelter', def: 0 },
    { key: 'refi', id: 'refi', def: 'auto', text: true },
    { key: 'drop', id: 'rate-drop', def: 2 },
    { key: 'dropyr', id: 'rate-year', def: 3 }
  ];

  function writeQuery() {
    var params = new URLSearchParams();
    SHARE.forEach(function (item) {
      var el = $(item.id);
      if (!el) return;
      var raw = item.text ? el.value : parseNum(el.value);
      var same = item.text ? raw === item.def : Math.abs(raw - item.def) < 0.001;
      if (!same && String(raw) !== '') params.set(item.key, item.text ? raw : String(raw));
    });
    if (operator) params.set('mode', 'operator');
    if (rentTyped) params.set('ask', String(Math.round(readNum('rent'))));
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
    if (q.has('down')) setRange('down-pct', parseNum(q.get('down')));
    if (q.has('rate')) setRange('loan-rate', parseNum(q.get('rate')));
    if (q.has('inc')) setMoney('income', parseNum(q.get('inc')));
    if (q.get('file') === 'single' || q.get('file') === 'mfj') $('filing').value = q.get('file');
    if (q.get('basis') === 'history') $('basis').value = 'history';
    if (q.get('exit') === 'keep') $('exit').value = 'keep';
    setMode(q.get('mode') === 'operator');
    if (q.has('ask')) { setRange('rent', parseNum(q.get('ask'))); rentTyped = true; }
    SHARE.slice(9).forEach(function (item) {
      if (!q.has(item.key)) return;
      var el = $(item.id);
      if (item.text) {
        var was = el.value;
        el.value = q.get(item.key);
        if (!el.value) el.value = was;
      } else if (item.range) setRange(item.id, parseNum(q.get(item.key)));
      else if (item.money) setMoney(item.id, parseNum(q.get(item.key)));
      else el.value = String(parseNum(q.get(item.key)));
    });
    return q;
  }

  function setMode(on) {
    operator = on;
    $('mode-passive').setAttribute('aria-pressed', String(!on));
    $('mode-operator').setAttribute('aria-pressed', String(on));
    $('operator-fold').hidden = !on;
    $('management').disabled = on;
  }

  function switchMode(on) {
    if (operator === on) return;
    setMode(on);
    syncDownFromPct();
    refresh();
  }

  function onEdit(event) {
    var id = event.target.id;
    var slider = event.target.type === 'range';
    if (!slider && MONEY_IDS.indexOf(id) !== -1 && event.type === 'input') formatMoneyLive(event.target);
    if (slider) paintSlider(event.target);
    if (id === 'state' || id === 'city') rentTyped = false;
    if (id === 'state') {
      fillCities();
      applyAppreciation();
      applyInsurance();
      applyPropertyTax();
      applyUpkeep();
      applyRent();
      applyLand();
    } else if (id === 'city') {
      applyAppreciation();
      applyInsurance();
      applyPropertyTax();
      applyUpkeep();
      applyRent();
      applyLand();
    } else if (id === 'basis') {
      applyAppreciation();
      applyStocks();
    } else if (id === 'inflation' && $('basis').value === 'forecast') {
      applyAppreciation();
    } else if (id === 'down-pct' || id === 'home-price') {
      syncDownFromPct();
      if (id === 'home-price') {
        applyInsurance();
        applyRent();
      }
    } else if (id === 'rent') {
      rentTyped = true;
    } else if (id === 'op-discount') {
      syncDownFromPct();
    } else if (id === 'down-amt') {
      syncPctFromAmt();
    }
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

  $('mode-passive').addEventListener('click', function () { switchMode(false); });
  $('mode-operator').addEventListener('click', function () { switchMode(true); });

  function bindKnobs() {
    document.querySelectorAll('.vrange').forEach(function (box) {
      var el = box.querySelector('input[type="range"]');
      if (!el) return;
      function valueFromX(clientX) {
        var rect = box.getBoundingClientRect();
        var pad = 14;
        var span = Math.max(1, rect.width - pad * 2);
        var t = (clientX - rect.left - pad) / span;
        if (t < 0) t = 0;
        if (t > 1) t = 1;
        var min = parseFloat(el.min);
        var max = parseFloat(el.max);
        var step = parseFloat(el.step) || 1;
        var raw = min + t * (max - min);
        var v = min + Math.round((raw - min) / step) * step;
        if (v < min) v = min;
        if (v > max) v = max;
        return Math.round(v * 1000) / 1000;
      }
      function setFromEvent(event, commit) {
        var v = valueFromX(event.clientX);
        if (String(v) !== el.value) {
          el.value = String(v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (commit) el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      box.addEventListener('pointerdown', function (event) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        box.setPointerCapture(event.pointerId);
        setFromEvent(event, false);
      });
      box.addEventListener('pointermove', function (event) {
        if (!box.hasPointerCapture(event.pointerId)) return;
        setFromEvent(event, false);
      });
      box.addEventListener('pointerup', function (event) {
        if (!box.hasPointerCapture(event.pointerId)) return;
        setFromEvent(event, true);
      });
    });
  }

  function boot() {
    buildStates();
    applyQuery();
    try { applyAppreciation(); } catch (err) { console.error(err); }
    try { applyStocks(); } catch (err) { console.error(err); }
    try { applyLand(); } catch (err) { console.error(err); }
    try { applyInsurance(); } catch (err) { console.error(err); }
    try { applyPropertyTax(); } catch (err) { console.error(err); }
    try { applyUpkeep(); } catch (err) { console.error(err); }
    try { syncDownFromPct(); } catch (err) { console.error(err); }
    try { applyRent(); } catch (err) { console.error(err); }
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
    bindKnobs();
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
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
      if (raceChart) { raceChart.destroy(); raceChart = null; }
      if (pieChart) { pieChart.destroy(); pieChart = null; }
      refresh();
    });
  }

  function tooltipOpen(chart) {
    return !!(chart && chart.tooltip && chart.tooltip.getActiveElements && chart.tooltip.getActiveElements().length);
  }

  document.addEventListener('pointerdown', function (event) {
    var target = event.target;
    if (window.Plotly && Plotly.Fx && Plotly.Fx.unhover) {
      var plots = document.querySelectorAll('.js-plotly-plot');
      var i;
      for (i = 0; i < plots.length; i++) {
        if (plots[i].contains(target)) continue;
        try { Plotly.Fx.unhover(plots[i]); } catch (err) {}
        var layer = plots[i].querySelector('.hoverlayer');
        if (layer) layer.replaceChildren();
      }
    }
    [pieChart, raceChart, kellyChart].forEach(function (chart) {
      if (!tooltipOpen(chart) || !chart.canvas || chart.canvas.contains(target)) return;
      chart.setActiveElements([]);
      chart.tooltip.setActiveElements([], { x: 0, y: 0 });
      chart.update('none');
    });
  }, true);

  boot();
})();
