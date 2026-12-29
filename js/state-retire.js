// State tax for the Retire page: on pay while you work, and on 401(k) withdrawals and Social Security after.
// The brackets are in js/taxes.js. What is here is what each state leaves out for retirees.
(function (root) {
  'use strict';

  // Places the page offers. Two cities tax pay heavily enough to stand on their own.
  var CITY = { NYC: ['NY', 'New York'], PHL: ['PA', 'Philadelphia'] };
  var NAMES = {
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
    DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
    IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
    MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska',
    NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NYC: 'New York City',
    NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
    PHL: 'Philadelphia', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas',
    UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming'
  };

  function at(place) { return CITY[place] || [place, '']; }

  // Withdrawals each state leaves untaxed: [from age, a year]. One person's amount, since the 401(k) is one
  // person's, except Michigan's, which is per return. Published for 2026 where a state has done so (GA, KY, MD, MI,
  // NY), otherwise the latest year. Held at these dollars.
  var FULL = { IL: 0, IA: 55, MS: 60, PA: 60 };
  var LEFT_OUT = {
    AL: [[65, 6000]], AR: [[60, 6000]], CO: [[65, 24000], [55, 20000]], DE: [[60, 12500]], GA: [[65, 65000], [62, 35000]],
    KY: [[0, 31110]], LA: [[65, 12000]], ME: [[0, 48216]], MD: [[65, 40600]], MI: [[60, 67610]], MT: [[65, 5500]],
    NY: [[60, 20000]], OK: [[0, 10000]], RI: [[67, 50000]], SC: [[65, 15000], [0, 3000]], VA: [[65, 12000]],
    WV: [[65, 8000]], WI: [[67, 24000]]
  };

  // 1 below `from`, falling in a line to 0 at `to`.
  function fade(x, from, to) { return x <= from ? 1 : x >= to ? 0 : (to - x) / (to - from); }

  function leftOut(code, joint, w, ssTaxable, ss, age) {
    if (FULL[code] != null) return age >= FULL[code] ? w : 0;
    var agi = w + ssTaxable;
    if (code === 'CT') return w * (joint ? fade(agi, 100000, 150000) : fade(agi, 75000, 100000));
    if (code === 'NJ') {
      if (age < 62 || w > 150000) return 0;
      return Math.min(w, (joint ? 100000 : 75000) * (w <= 100000 ? 1 : 0.5) * (w <= 125000 ? 1 : 0.5));
    }
    var rows = LEFT_OUT[code] || [];
    var most = 0;
    for (var i = 0; i < rows.length && !most; i++) if (age >= rows[i][0]) most = rows[i][1];
    if (code === 'MI' && joint) most *= 2;
    if (code === 'ME' || code === 'MD') most -= ss;             // Social Security uses the allowance up first.
    if (code === 'CO') most -= ssTaxable;
    if (code === 'VA') most -= Math.max(0, w - (joint ? 75000 : 50000));
    if (code === 'RI' && agi > (joint ? 133750 : 107000)) most = 0;
    return Math.min(w, Math.max(0, most));
  }

  // The part of federally taxed Social Security a state taxes too. Eight still do in 2026.
  function ssTaxed(code, joint, w, ssTaxable, ss, age) {
    var agi = w + ssTaxable;
    if (code === 'MT' || code === 'UT') return ssTaxable;
    if (code === 'CO') return age >= 65 ? 0 : Math.max(0, ssTaxable - 20000);
    if (code === 'CT') return agi < (joint ? 100000 : 75000) ? 0 : Math.min(ssTaxable, 0.25 * ss);
    if (code === 'MN') return ssTaxable * (1 - fade(agi, joint ? 110780 : 86410, (joint ? 110780 : 86410) + 40000));
    if (code === 'NM') return agi > (joint ? 150000 : 100000) ? ssTaxable : 0;
    if (code === 'RI') return age < 67 || agi > (joint ? 133750 : 107000) ? ssTaxable : 0;
    if (code === 'VT') return ssTaxable * (1 - fade(agi, joint ? 80000 : 65000, joint ? 90000 : 75000));
    return 0;
  }

  /** State tax on a retired year: `w` of pre-tax withdrawal, `ss` of benefits, `ssTaxable` of it taxed federally. */
  function retired(place, joint, w, ssTaxable, ss, age) {
    var code = at(place)[0];
    var taxedSs = ssTaxed(code, joint, w, ssTaxable, ss, age);
    var income = w - leftOut(code, joint, w, ssTaxable, ss, age) + taxedSs;
    var tax = root.TaxRules.stateIncomeTax(code, joint ? 'mfj' : 'single', income, 0, at(place)[1]);
    if (code === 'UT') tax -= Math.max(0, 0.0445 * taxedSs - 0.025 * Math.max(0, w + ssTaxable - (joint ? 90000 : 54000)));
    return Math.max(0, tax);
  }

  // Pennsylvania taxes the pay you put into a 401(k). Every other state leaves it out, as the federal return does.
  function taxesDeferrals(place) { return at(place)[0] === 'PA'; }

  /** State and local income tax on a year of pay. */
  function working(place, joint, salary, preTax) {
    var code = at(place)[0];
    var city = at(place)[1];
    var wages = Math.max(0, salary - (taxesDeferrals(place) ? 0 : preTax));
    // New York's average local rate in js/taxes.js is the city's, which has its own entry here.
    var local = code === 'NY' ? 0 : root.TaxRules.wageLocal(code, city, salary);
    return root.TaxRules.stateIncomeTax(code, joint ? 'mfj' : 'single', wages, 0, city) + local;
  }

  /** State tax a dollar of pay saves by going in pre-tax. */
  function marginal(place, joint, wages) {
    if (taxesDeferrals(place)) return 0;
    return root.TaxRules.stateMarginal(at(place)[0], joint ? 'mfj' : 'single', wages, at(place)[1]);
  }

  // What workers pay for state disability and paid leave, 2026: [share of pay, on pay up to].
  var BASE = 184500;
  var LEAVE = {
    CA: [0.013, Infinity], CO: [0.0044, BASE], CT: [0.005, BASE], DE: [0.004, BASE], HI: [0.005, 78000], MA: [0.0046, BASE],
    ME: [0.005, BASE], MN: [0.0044, BASE], NJ: [0.0042, 171100], NY: [0.00432, 102500], OR: [0.006, BASE],
    RI: [0.011, 100000], WA: [0.0081, BASE]
  };
  function leave(place, salary) {
    var code = at(place)[0];
    var row = LEAVE[code];
    var pay = row ? row[0] * Math.min(salary, row[1]) : 0;
    return code === 'WA' ? pay + 0.0058 * salary : pay;         // WA Cares, on all pay
  }

  root.StateRetire = { NAMES: NAMES, retired: retired, working: working, marginal: marginal, leave: leave, taxesDeferrals: taxesDeferrals };
})(typeof globalThis !== 'undefined' ? globalThis : this);
