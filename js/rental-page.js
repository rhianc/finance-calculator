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
  var scaleChart = null;
  var operator = false;
  var PLAN_NAMES = {
    one: 'Buy one home, then stocks',
    save: 'Save up and keep buying',
    equity: 'Keep buying, borrowing on equity'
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
    setMoney('insurance', Math.max(0, readNum('home-price')) * place.ins / HomeMarkets.DWELLING);
  }

  function applyRent() {
    var place = HomeMarkets.place(marketCode(), $('city').value);
    if (!place || !(place.grossYield > 0)) return;
    var price = Math.max(0, readNum('home-price'));
    var lift = operator ? 1 + readNum('op-rent') / 100 : 1;
    setRange('rent', lift * RentalModel.marketRent(place.grossYield, place.yieldAnchor, price));
  }

  function applyPropertyTax() {
    var opt = $('state').selectedOptions[0];
    if (!opt) return;
    var preset = opt.getAttribute('data-rate');
    var growth = opt.getAttribute('data-growth');
    if (preset) $('tax-rate').value = preset;
    if (growth) $('tax-growth').value = growth;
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
      rentMonth: Math.max(0, readNum('rent')),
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
      refiYear: readNum('refi-year'),
      refiRate: readNum('refi-rate') / 100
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
      marginRate: readNum('margin-rate') / 100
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

  function lead(amount) {
    var near = Math.abs(amount) < 500;
    return { text: near ? 'Even' : (amount > 0 ? '+' : '') + compactMoney(amount), tone: near ? '' : amount > 0 ? 'pos' : 'neg' };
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

  function renderScale(runs) {
    var canvas = $('scaleChart');
    if (!canvas || typeof Chart === 'undefined') return;
    chartInk();
    var hue = hues();
    if (scaleChart) scaleChart.destroy();
    function bars(side, label, color) {
      return { label: label, data: runs.map(function (x) { return [x.end[side].low, x.end[side].high]; }), backgroundColor: color + '66', borderRadius: 4, borderSkipped: false, maxBarThickness: 22, categoryPercentage: 0.6, barPercentage: 0.85 };
    }
    var dots = {
      id: 'typical',
      afterDatasetsDraw: function (chart) {
        ['home', 'stock'].forEach(function (side, d) {
          chart.getDatasetMeta(d).data.forEach(function (bar, i) {
            var c = chart.ctx;
            c.save();
            c.beginPath();
            c.arc(bar.x, chart.scales.y.getPixelForValue(runs[i].end[side].mid), 5, 0, Math.PI * 2);
            c.fillStyle = d ? hue.stock : hue.house;
            c.strokeStyle = isDark() ? '#181816' : '#fffdf8';
            c.lineWidth = 2;
            c.fill();
            c.stroke();
            c.restore();
          });
        });
      }
    };
    scaleChart = new Chart(canvas, {
      type: 'bar',
      data: { labels: runs.map(function (x) { return String(x.cap); }), datasets: [bars('home', 'Rentals', hue.house), bars('stock', 'Stocks', hue.stock)] },
      plugins: [dots],
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, boxHeight: 12 } },
          tooltip: {
            callbacks: {
              title: function (items) { return items.length ? 'Up to ' + items[0].label + (items[0].label === '1' ? ' home' : ' homes') : ''; },
              label: function (ctx) {
                var side = runs[ctx.dataIndex].end[ctx.datasetIndex ? 'stock' : 'home'];
                return ctx.dataset.label + ' ' + compactMoney(side.mid) + ' (' + compactMoney(side.low) + ' to ' + compactMoney(side.high) + ')';
              }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, title: { display: true, text: 'Most homes owned' } },
          y: { ticks: { maxTicksLimit: 6, callback: function (v) { return compactMoney(v); } } }
        }
      }
    });
    fillRows('scale-body', runs.map(function (x) {
      return { here: x.cap === readNum('max-homes'), cells: [String(x.cap), lead(x.end.home.mid - x.end.stock.mid), percent(x.end.ahead), percent(x.forced)] };
    }));
  }

  function spreadCells(side) { return [compactMoney(side.low), compactMoney(side.mid), compactMoney(side.high)]; }

  function renderWays(byPlan, main, years) {
    var stock = main.end.stock;
    var rows = [
      { cells: ['All in stocks'].concat(spreadCells(stock), '—') },
      { cells: ['Stocks, half on a broker\'s loan'].concat(spreadCells(main.margin.end), percent(main.margin.ahead)) }
    ];
    ['one', 'save', 'equity'].forEach(function (key) {
      var run = byPlan[key];
      rows.push({ here: key === main.plan, cells: [PLAN_NAMES[key]].concat(spreadCells(run.end.home), percent(run.end.ahead)) });
    });
    fillRows('ways-body', rows);
    $('ways-lead').textContent = 'After ' + years + (years === 1 ? ' year' : ' years') + ', from the same starting cash and the same savings.';
    $('ways-debt').textContent = 'The loan is the difference. Stocks bought on a broker\'s loan were sold out by a margin call in ' + inHundred(main.margin.called)
      + ' markets. The homes were worth less than their loans at some point in ' + inHundred(main.under)
      + ', and a mortgage lender cannot call that. What can force a sale is running out of cash: ' + inHundred(main.forced) + '.'
      + (operator ? ' An operator\'s hours are paid and invested on the stock side: the stock rows count the hours of the highlighted plan, and each rental row is judged against its own.' : '');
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
      ['Loan rate 1.5 points lower', Object.assign({}, passive, { annualRate: Math.max(0, passive.annualRate - 0.015) })],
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

  function renderHeadline(race, set) {
    var end = race.end;
    var years = end.year;
    paintSurplus($('stat-ahead'), 'Rentals beat stocks in', Math.round(end.ahead * 100) + ' of 100 markets', end.ahead >= 0.55 ? 'pos' : end.ahead <= 0.45 ? 'neg' : '');
    $('stat-line').textContent = 'Typical net worth after ' + years + (years === 1 ? ' year: ' : ' years: ') + compactMoney(end.home.mid) + ' with rentals ('
      + homesText(end.homes) + (end.homes === 1 ? ' home' : ' homes') + '), ' + compactMoney(end.stock.mid) + ' in stocks. Bad 1 in 10: '
      + compactMoney(end.home.low) + ' against ' + compactMoney(end.stock.low) + '. Today\'s dollars, after tax.';
    var warn = '';
    if (race.never > 0.5) warn = 'With this cash, income, and price you usually never get to buy: the down payment is out of reach, the lender would say no, or the bills would outrun your savings.';
    else if (race.plan !== 'one' && end.homes < set.maxHomes / 2) warn = 'You usually stop at ' + homesText(end.homes) + (end.homes === 1 ? ' home' : ' homes')
      + ' of ' + set.maxHomes + '. The rent here does not cover the bills, so each home uses up savings and room with the lender.';
    $('stat-warn').textContent = warn;
    $('stat-warn').hidden = !warn;
  }

  var slowTimer = 0;
  // The side-by-side runs take longer, so each waits its turn and a new edit cancels the rest.
  function runSlow(input, set, main) {
    clearTimeout(slowTimer);
    var years = main.end.year;
    var byPlan = {};
    byPlan[main.plan] = main;
    var caps = [1, 3, 5, 10, 20, 50];
    if (caps.indexOf(set.maxHomes) < 0) caps = caps.concat(set.maxHomes).sort(function (a, b) { return a - b; });
    var ladder = [];
    var table = [];
    var jobs = [];
    ['one', 'save', 'equity'].forEach(function (plan) {
      if (!byPlan[plan]) jobs.push(function () { byPlan[plan] = RentalRace.run(input, set, plan, false); });
    });
    jobs.push(function () { renderWays(byPlan, main, years); });
    var grow = main.plan === 'one' ? 'save' : main.plan;
    caps.forEach(function (cap) {
      jobs.push(function () {
        var run = RentalRace.run(input, Object.assign({}, set, { maxHomes: cap }), grow, false);
        run.cap = cap;
        ladder.push(run);
      });
    });
    jobs.push(function () { renderScale(ladder); });
    edges(input, passiveOf(input)).forEach(function (row) {
      jobs.push(function () {
        var run = RentalRace.run(row[1], set, main.plan, false);
        table.push({ cells: [row[0], lead(run.end.home.mid - run.end.stock.mid), percent(run.end.ahead)] });
      });
    });
    jobs.push(function () { fillRows('edge-body', table); });
    (function next() {
      var job = jobs.shift();
      if (!job) return;
      job();
      slowTimer = setTimeout(next, 0);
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
      + (gap > 0 ? 'Rent would have to be ' + money(gap) + ' a month higher to cover the bills.' : 'Rent covers the bills with ' + money(-gap) + ' a month to spare.');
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
    var race = RentalRace.run(input, Object.assign({}, set, { sims: fast ? 80 : 300 }), $('plan').value, true);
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
    if (place && place.ins > 0) {
      var where = place.code === 'US' ? 'the U.S.' : (place.insFrom === 'city' ? place.city.name : place.state.name);
      var scope = place.insFrom === 'city' || place.code === 'US' ? '' : ' statewide';
      $('cost-hint').textContent = 'Insurify for ' + where + scope + ', scaled from ' + money(place.ins) + ' on a $300,000 home. No flood.';
    } else $('cost-hint').textContent = '';

    $('mode-hint').textContent = operator
      ? 'Buys under market, fixes homes up, and manages them. A small business, with your hours counted as pay.'
      : 'Full price, typical rent, and a paid manager. Close to hands-off, like an index fund.';
    $('operator-hint').textContent = 'These are assumptions, not averages. ' + formatNumber(input.hoursMonth * race.end.homes, 0) + ' hours a month at the '
      + homesText(race.end.homes) + ' homes you typically end with. Finding every home ' + pct(input.discount) + '% under market gets harder as you grow.';
    if (fast) return;

    renderYears(race);
    renderRateNote(input);
    renderCrossover(input);
    runSlow(input, set, race);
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
    { key: 'rate', id: 'loan-rate', def: 6.5 },
    { key: 'inc', id: 'income', def: 300000 },
    { key: 'file', id: 'filing', def: 'mfj', text: true },
    { key: 'st', id: 'state', def: 'CA', text: true },
    { key: 'city', id: 'city', def: '', text: true },
    { key: 'basis', id: 'basis', def: 'forecast', text: true },
    { key: 'exit', id: 'exit', def: 'sell', text: true },
    { key: 'save', id: 'save', def: 3000, range: true },
    { key: 'cash', id: 'start-cash', def: 150000, money: true },
    { key: 'plan', id: 'plan', def: 'equity', text: true },
    { key: 'max', id: 'max-homes', def: 20, range: true },
    { key: 'metros', id: 'metros', def: '1', text: true },
    { key: 'ltv', id: 'equity-ltv', def: 75 },
    { key: 'disc', id: 'op-discount', def: 15 },
    { key: 'lift', id: 'op-rent', def: 10 },
    { key: 'reno', id: 'op-rehab', def: 5 },
    { key: 'added', id: 'op-value', def: 1 },
    { key: 'hours', id: 'op-hours', def: 3 },
    { key: 'wage', id: 'op-wage', def: 35 },
    { key: 'refi', id: 'refi-year', def: 0 },
    { key: 'refirate', id: 'refi-rate', def: 5.5 }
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
    applyRent();
    refresh();
  }

  function onEdit(event) {
    var id = event.target.id;
    var slider = event.target.type === 'range';
    if (!slider && MONEY_IDS.indexOf(id) !== -1 && event.type === 'input') formatMoneyLive(event.target);
    if (slider) paintSlider(event.target);
    if (id === 'state') {
      fillCities();
      applyAppreciation();
      applyInsurance();
      applyPropertyTax();
      applyRent();
      applyLand();
    } else if (id === 'city') {
      applyAppreciation();
      applyInsurance();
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
    } else if (id === 'rent' || id === 'op-rent') {
      applyRent();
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
      if (!el || el.id === 'rent') return;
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
    [pieChart, raceChart, scaleChart].forEach(function (chart) {
      if (!tooltipOpen(chart) || !chart.canvas || chart.canvas.contains(target)) return;
      chart.setActiveElements([]);
      chart.tooltip.setActiveElements([], { x: 0, y: 0 });
      chart.update('none');
    });
  }, true);

  boot();
})();
