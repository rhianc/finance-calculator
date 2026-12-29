(function (root) {
  'use strict';

  var lineChart = null;
  var scaleChart = null;
  var HOUSE = '#2f6d52';
  var RENT = '#b56a3c';
  var chartDark = null;

  function isDark() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function chartTheme() {
    var dark = isDark();
    if (typeof Chart !== 'undefined') {
      Chart.defaults.color = dark ? '#b7aba2' : '#6b625b';
      Chart.defaults.borderColor = dark ? '#3c342e' : '#e4dcd0';
    }
    if (chartDark !== null && chartDark !== dark) {
      if (lineChart) { lineChart.destroy(); lineChart = null; }
    }
    chartDark = dark;
    return dark;
  }

  function niceStep(maxAbs) {
    if (!(maxAbs > 0)) return 1;
    var target = maxAbs / 4;
    var pow = Math.pow(10, Math.floor(Math.log10(target)));
    var n = target / pow;
    if (n < 1.5) return pow;
    if (n < 3.5) return 2 * pow;
    if (n < 7.5) return 5 * pow;
    return 10 * pow;
  }

  // Hold the axis until the lines no longer fit, so a small edit does not shove the plot sideways.
  var lineScale = { min: 0, max: 1, step: 1, unit: 'd', ready: false };

  function fitLineScale(points) {
    var min = Infinity;
    var max = -Infinity;
    var i;
    for (i = 0; i < points.length; i++) {
      var house = points[i].houseReal;
      var rent = points[i].rentReal;
      if (house < min) min = house;
      if (rent < min) min = rent;
      if (house > max) max = house;
      if (rent > max) max = rent;
    }
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    var span = Math.max(max - min, 1);
    var lo = min >= 0 ? Math.max(0, min - span * 0.06) : min - span * 0.06;
    var hi = max + span * 0.08;
    var step = niceStep(Math.max(hi - lo, 1));
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    if (hi <= lo) hi = lo + step;
    var unit = Math.max(Math.abs(lo), Math.abs(hi)) >= 1000000 ? 'm' : (Math.max(Math.abs(lo), Math.abs(hi)) >= 1000 ? 'k' : 'd');
    if (lineScale.ready && min >= lineScale.min && max <= lineScale.max && span > (lineScale.max - lineScale.min) * 0.62 && unit === lineScale.unit) {
      return lineScale;
    }
    lineScale = { min: lo, max: hi, step: step, unit: unit, ready: true };
    return lineScale;
  }

  function formatAxisTick(value) {
    var sign = value < 0 ? '−' : '';
    var abs = Math.abs(value);
    if (abs < lineScale.step * 0.01) return '$0';
    if (lineScale.unit === 'm') {
      var millions = abs / 1000000;
      var digits = lineScale.step < 1000000 ? 1 : 0;
      return sign + '$' + millions.toFixed(digits) + 'M';
    }
    if (lineScale.unit === 'k') return sign + '$' + Math.round(abs / 1000) + 'k';
    return sign + '$' + Math.round(abs).toLocaleString('en-US');
  }

  // The typical outcome each year as a line, and the middle 8 in 10 outcomes shaded behind it.
  function renderLines(canvas, rows) {
    if (!canvas || typeof Chart === 'undefined') return;
    chartTheme();
    function series(side, key) { return rows.map(function (row) { return { x: row.year, y: row[side][key] }; }); }
    function trio(side, label, color, tint, dash) {
      return [
        { label: label + ' high', edge: true, data: series(side, 'high'), borderWidth: 0, pointRadius: 0, pointHitRadius: 0, fill: '+1', backgroundColor: tint, order: 3 },
        { label: label + ' low', edge: true, data: series(side, 'low'), borderWidth: 0, pointRadius: 0, pointHitRadius: 0, fill: false, order: 3 },
        { label: label, side: side, data: series(side, 'mid'), borderColor: color, backgroundColor: color, borderWidth: 2, borderDash: dash, pointRadius: 0, tension: 0, fill: false, order: 1 }
      ];
    }
    var datasets = trio('buy', 'Buy, if sold', HOUSE, HOUSE + '2b', [])
      .concat(trio('rent', 'Rent and invest', RENT, RENT + '2b', [6, 4]));
    var last = rows.length ? rows[rows.length - 1].year : 0;
    var ends = [];
    rows.forEach(function (row) {
      ends.push({ houseReal: row.buy.low, rentReal: row.rent.low }, { houseReal: row.buy.high, rentReal: row.rent.high });
    });
    var scale = fitLineScale(ends);
    if (lineChart) {
      lineChart.data.datasets.forEach(function (set, k) { Object.assign(set, datasets[k]); });
      lineChart.$rows = rows;
      lineChart.options.scales.x.max = last;
      lineChart.options.scales.y.min = scale.min;
      lineChart.options.scales.y.max = scale.max;
      lineChart.options.scales.y.ticks.stepSize = scale.step;
      lineChart.update('none');
      return;
    }
    lineChart = new Chart(canvas, {
      type: 'line',
      data: {
        datasets: datasets
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 22, boxHeight: 2, font: { family: 'system-ui, sans-serif', size: 12 },
              filter: function (item, data) { return !data.datasets[item.datasetIndex].edge; } }
          },
          tooltip: {
            filter: function (item) { return !item.dataset.edge; },
            callbacks: {
              title: function (items) {
                if (!items.length) return '';
                var years = items[0].parsed.x;
                return years.toFixed(1).replace(/\.0$/, '') + (years === 1 ? ' year' : ' years');
              },
              label: function (ctx) {
                var at = ctx.chart.$rows[ctx.dataIndex][ctx.dataset.side];
                return ctx.dataset.label + ' ' + compactMoney(at.mid) + ' (' + compactMoney(at.low) + ' to ' + compactMoney(at.high) + ')';
              },
              footer: function (items) {
                var row = items.length && items[0].chart.$rows[items[0].dataIndex];
                return row && row.year ? 'Buying wins in ' + Math.round(row.ahead * 100) + ' of 100' : '';
              }
            }
          }
        },
        scales: {
          x: {
            type: 'linear',
            min: 0,
            max: last,
            title: { display: true, text: 'Years', font: { family: 'system-ui, sans-serif', size: 12 } },
            ticks: { maxTicksLimit: 8, font: { family: 'system-ui, sans-serif', size: 11 } },
            grid: { color: chartDark ? 'rgba(243, 240, 232, 0.08)' : 'rgba(28, 27, 23, 0.06)' }
          },
          y: {
            min: scale.min,
            max: scale.max,
            title: { display: true, text: "Today's dollars", font: { family: 'system-ui, sans-serif', size: 12 } },
            ticks: {
              stepSize: scale.step,
              maxTicksLimit: 7,
              font: { family: 'system-ui, sans-serif', size: 11 },
              callback: function (value) { return formatAxisTick(value); }
            },
            grid: { color: chartDark ? 'rgba(243, 240, 232, 0.08)' : 'rgba(28, 27, 23, 0.06)' }
          }
        }
      }
    });
    lineChart.$rows = rows;
  }

  function renderScale(canvas) {
    if (!canvas || typeof Chart === 'undefined' || scaleChart || !root.FinanceModel) return;
    var rates = [];
    var i;
    for (i = 0; i <= 24; i++) rates.push(i * 0.5);
    var terms = [15, 20, 30];
    var colors = [HOUSE, '#3f6f54', RENT];
    scaleChart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: rates.map(function (rate) { return rate.toFixed(1); }),
        datasets: terms.map(function (years, index) {
          return {
            label: years + ' years',
            data: rates.map(function (rate) {
              return root.FinanceModel.mortgagePayment(1000, rate / 100, years);
            }),
            borderColor: colors[index],
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.12
          };
        })
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, boxHeight: 12 } },
          tooltip: {
            callbacks: {
              title: function (items) { return items[0].label + '%'; },
              label: function (ctx) {
                return ctx.dataset.label + ': $' + ctx.parsed.y.toFixed(2) + ' per $1,000';
              }
            }
          }
        },
        scales: {
          x: {
            title: { display: true, text: 'Annual rate' },
            ticks: {
              autoSkip: false,
              maxRotation: 0,
              callback: function (value) {
                var rate = value * 0.5;
                return Math.abs(rate % 1) < 0.001 ? rate.toFixed(0) + '%' : '';
              }
            }
          },
          y: {
            title: { display: true, text: 'Monthly payment per $1,000' },
            beginAtZero: true
          }
        }
      }
    });
  }

  function tooltipOpen(chart) {
    return !!(chart && chart.tooltip && chart.tooltip.getActiveElements && chart.tooltip.getActiveElements().length);
  }

  function hideTooltip(chart) {
    if (!tooltipOpen(chart)) return;
    chart.setActiveElements([]);
    chart.tooltip.setActiveElements([], { x: 0, y: 0 });
    chart.update('none');
  }

  // A finger tap never sends the "pointer left" event that a mouse does, so clear the card on any tap elsewhere.
  document.addEventListener('pointerdown', function (event) {
    var target = event.target;
    [lineChart, scaleChart].forEach(function (chart) {
      if (!chart || !chart.canvas || chart.canvas.contains(target)) return;
      hideTooltip(chart);
    });
  }, true);

  root.FinanceCharts = {
    renderLines: renderLines,
    renderScale: renderScale
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
