// Checks the lognormal odds against full month-by-month simulations of the same markets.
['taxes', 'rates', 'model', 'markets', 'rental-model', 'rental-race', 'odds'].forEach(function (f) { load('js/' + f + '.js'); });

var failed = 0;
function check(name, ok, detail) {
  if (!ok) failed += 1;
  print((ok ? 'ok  ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
}

var R = RentalRace.RISK;
var seed = 5;
function uniform() {
  seed = (seed + 0x6D2B79F5) | 0;
  var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
var flip = 1;
var pool = [];
var at = 0;
// Every other market repeats the last one's surprises with the sign flipped.
function normal() {
  if (flip < 0) return -pool[at++];
  var z = Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  pool.push(z);
  return z;
}

function simulate(input, years, sims) {
  var typical = FinanceModel.typicalReturn(input.stockReturn, input.stockVol) - input.investmentDrag;
  var last = Math.max.apply(null, years);
  var out = years.map(function () { return { buy: [], rent: [], ahead: 0 }; });
  for (var i = 0; i < sims; i++) {
    flip = i % 2 ? -1 : 1;
    if (flip > 0) pool = [];
    at = 0;
    var stockTilt = normal() * R.unsureStock;
    var homeTilt = normal() * R.unsureHome;
    var luck = Math.exp(R.house * normal());
    var path = { home: [], rent: [], stock: [], monthly: [] };
    if (input.refi) path.rates = Rates.path(normal, input.annualRate, last);
    var shared = 0;
    for (var y = 0; y < last; y++) {
      var sum = 0;
      for (var m = 0; m < 12; m++) {
        var z = normal();
        sum += z;
        path.monthly.push(Math.exp((Math.log(1 + typical) + stockTilt) / 12 + input.stockVol / Math.sqrt(12) * z));
      }
      shared = R.carry * shared + Math.sqrt(1 - R.carry * R.carry) * R.common
        * (R.stockLink * sum / Math.sqrt(12) + Math.sqrt(1 - R.stockLink * R.stockLink) * normal());
      path.stock.push(1);
      path.home.push((1 + input.homeAppreciation) * Math.exp(homeTilt + shared + R.metro * normal()));
      path.rent.push((1 + input.rentGrowth) * Math.exp(homeTilt + R.rent * normal()));
    }
    years.forEach(function (T, k) {
      var home = path.home.slice();
      home[T - 1] *= luck;
      var points = FinanceModel.project(Object.assign({}, input, { horizonYears: T, path: Object.assign({}, path, { home: home }) })).points;
      var end = points[points.length - 1];
      out[k].buy.push(end.houseReal);
      out[k].rent.push(end.rentReal);
      if (end.houseReal > end.rentReal) out[k].ahead += 1 / sims;
    });
  }
  return out;
}

function middle(list) { return list.slice().sort(function (a, b) { return a - b; })[Math.floor(list.length / 2)]; }
function kelly(list, floor) {
  return Math.exp(list.reduce(function (t, v) { return t + Math.log(Math.max(floor, v)); }, 0) / list.length);
}

var base = { price: 500000, downPayment: 100000, annualRate: 0.065, years: 30, propertyTaxRate: 0.011, taxGrowth: 'prop13',
  insuranceYear: 3400, maintenanceRate: 0.01, hoaMonth: 0, pmiRate: 0.006, closingCostRate: 0.02, sellingCostRate: 0.06,
  homeAppreciation: 0.0414, rentGrowth: 0.0414, stockReturn: 0.079, stockVol: 0.19, investmentDrag: 0.004, inflation: 0.022,
  rentMonth: 3650, filingStatus: 'mfj', income: 300000, otherSalt: 19441, stateCode: 'CA', cityName: '', exit: 'sell' };
function but(change) { return Object.assign({}, base, change); }
var homes = {
  'default': base,
  'low rent': but({ rentMonth: 2200 }),
  'Ohio': but({ price: 240000, downPayment: 48000, rentMonth: 1900, stateCode: 'OH', taxGrowth: 'market', propertyTaxRate: 0.015, homeAppreciation: 0.025, rentGrowth: 0.025 }),
  'small down payment, kept': but({ downPayment: 17500, rentMonth: 2800, exit: 'keep' }),
  'refinancing, with savings': but({ refi: 'auto', annualRate: 0.072, rentMonth: 2400, savings: 160000 }),
  'refinancing, small down payment': but({ refi: 'auto', annualRate: 0.08, downPayment: 25000, rentMonth: 2600, savings: 60000 }),
  'expensive': but({ price: 1500000, downPayment: 600000, rentMonth: 5000 })
};
var years = [5, 30];
Object.keys(homes).forEach(function (name) {
  var truth = simulate(homes[name], years, 1200);
  HomeOdds.odds(homes[name], years).forEach(function (row, k) {
    var real = truth[k];
    var floor = homes[name].rentMonth * 12;
    check(name + ', year ' + row.year + ': odds within 4 in 100', Math.abs(row.ahead - real.ahead) < 0.04, (100 * row.ahead).toFixed(0) + ' vs ' + (100 * real.ahead).toFixed(0));
    check(name + ', year ' + row.year + ': typical outcomes within 8%', Math.abs(row.buy.mid / middle(real.buy) - 1) < 0.08 && Math.abs(row.rent.mid / middle(real.rent) - 1) < 0.08);
    check(name + ', year ' + row.year + ': Kelly values within 5%', Math.abs(row.buyValue / kelly(real.buy, floor) - 1) < 0.05 && Math.abs(row.rentValue / kelly(real.rent, floor) - 1) < 0.05);
  });
});

function chance(change) { return HomeOdds.odds(but(change), [10])[0].ahead; }
check('higher rent helps buying', chance({ rentMonth: 3000 }) > chance({ rentMonth: 2000 }));
check('a higher loan rate hurts buying', chance({ rentMonth: 2200, annualRate: 0.08 }) < chance({ rentMonth: 2200, annualRate: 0.05 }));

// Wider home price swings: the formula's spread is the one the simulated markets have.
[0.085, 0.15].forEach(function (vol) {
  var risk = RentalRace.homeSwing(vol);
  var set = RentalRace.settings({ risk: Object.assign({}, risk, { unsureHome: 0 }) });
  var spec = RentalModel.normalize({ price: 400000, downPayment: 80000, rentMonth: 2400, homeAppreciation: 0.03, stockVol: 0.19, stockReturn: 0.079 });
  var logs = [];
  for (var i = 0; i < 6000; i++) logs.push(Math.log(RentalRace.market(spec, set, i, 10).price[0][10]) - 10 * Math.log(1.03));
  var sd = Math.sqrt(logs.reduce(function (a, b) { return a + b * b; }, 0) / logs.length);
  var want = Math.sqrt(RentalRace.homeSpread(risk, 0.19, 10).variance - risk.house * risk.house);
  check('home swings of ' + 100 * vol + '% spread prices as the formula says', Math.abs(sd / want - 1) < 0.03, (100 * sd).toFixed(1) + ' vs ' + (100 * want).toFixed(1));
});
var steady = HomeOdds.odds(but({ homeVol: 0.03 }), [10])[0].buy;
var wild = HomeOdds.odds(but({ homeVol: 0.15 }), [10])[0].buy;
check('bigger home swings widen the outcomes of buying', wild.high - wild.low > steady.high - steady.low);
check('8.5% is the default swing', HomeOdds.odds(but({ homeVol: 0.085 }), [10])[0].ahead === HomeOdds.odds(but({}), [10])[0].ahead);

if (failed) {
  print(failed + ' failed');
  quit(1);
}
print('all passed');
