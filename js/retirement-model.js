// Historical stock-year paths, in today's dollars. Spend is after-tax.
// Not a full tax return. State tax comes from js/taxes.js and js/state-retire.js, loaded before this file;
// California's is worked out here.

export const DEFAULTS = {
  age: 28,
  retireAge: 65,
  endAge: 100,
  balance: 50000,
  annualSpend: 70000,
  ssAge: 67,
  inflationPct: 2.2,     // the 10-year breakeven (FRED T10YIE), November 2026
  avgPct: 7.9,           // the building-block forecast: the shifted history compounds at 3.7% after inflation
  volPct: 19.3,          // how much the real years below varied; this leaves them as they were
  belowPct: 7,
  badPct: 4,
  account: "traditional",
  filing: "single",
  salary: 200000,
  savePct: 15,
  raisePct: 1,
  mega: false,
  housingMonth: 3000,
  otherSaveMonth: 0,
  home: "own",
  ownCarry: 15000,
  spendAdjust: 0,
  state: "CA",
  stateLater: "",        // where you retire; empty is the same state
  matchPct: 100,         // the employer adds this much per dollar you put in,
  matchUpPct: 4,         // on up to this share of pay: the median plan's 4% (Vanguard, How America Saves 2026)
};

// Tax year 2026. Held fixed because balances are already in today's dollars.
// IRS Rev. Proc. 2025-32. California FTB 2026 schedules.
const FED = {
  single: {
    std: 16100,
    aged: 2050,
    brackets: [
      [12400, 0.1],
      [50400, 0.12],
      [105700, 0.22],
      [201775, 0.24],
      [256225, 0.32],
      [640600, 0.35],
      [Infinity, 0.37],
    ],
  },
  joint: {
    std: 32200,
    aged: 1650,
    brackets: [
      [24800, 0.1],
      [100800, 0.12],
      [211400, 0.22],
      [403550, 0.24],
      [512450, 0.32],
      [768700, 0.35],
      [Infinity, 0.37],
    ],
  },
};

const CA = {
  single: {
    std: 5900,
    credit: 158,
    brackets: [
      [11456, 0.01],
      [27157, 0.02],
      [42861, 0.04],
      [59498, 0.06],
      [75197, 0.08],
      [384109, 0.093],
      [460927, 0.103],
      [768213, 0.113],
      [Infinity, 0.123],
    ],
  },
  joint: {
    std: 11800,
    credit: 316,
    brackets: [
      [22912, 0.01],
      [54314, 0.02],
      [85722, 0.04],
      [118996, 0.06],
      [150394, 0.08],
      [768218, 0.093],
      [921854, 0.103],
      [1536426, 0.113],
      [Infinity, 0.123],
    ],
  },
};

const SS_BASE = { single: 25000, joint: 32000 };
const SS_SECOND = { single: 34000, joint: 44000 };

export function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function realAnnual(nominal, inflation) {
  return (1 + nominal) / (1 + inflation) - 1;
}

// Social Security from today's pay, in today's dollars, for one earner. 2026 formula (SSA): 90% of the first $1,286
// a month, 32% up to $7,749, 15% above, on pay up to the wage base, over 35 years. Pay is taken as today's from age
// 22 until retirement: raises move with everyone's wages, which the formula also indexes to. Claiming before 67
// cuts it and waiting to 70 adds to it.
// The retirement fund runs short in late 2032, when 78% of benefits could be paid (2026 Trustees Report, June 2026).
// Nearly all of any retirement planned here comes after that, so the plan counts on 78%.
const SS_PAYABLE = 0.78;
export function socialSecurity({ salary, retireAge, ssAge }) {
  const month = (Math.min(salary, SS_WAGE_BASE_2026) / 12) * (Math.min(35, Math.max(0, retireAge - 22)) / 35);
  const full = 0.9 * Math.min(month, 1286) + 0.32 * Math.max(0, Math.min(month, 7749) - 1286) + 0.15 * Math.max(0, month - 7749);
  const early = Math.max(0, 67 - Math.max(62, ssAge)) * 12;
  const late = Math.max(0, Math.min(70, ssAge) - 67);
  const factor = 1 - (Math.min(36, early) * 5) / 900 - (Math.max(0, early - 36) * 5) / 1200 + 0.08 * late;
  const promised = full * 12 * factor;
  const round = (x) => Math.round(x / 100) * 100;
  return { promised: round(promised), payable: round(promised * SS_PAYABLE) };
}

export function normalize(raw) {
  const age = clamp(Math.round(num(raw.age, DEFAULTS.age)), 18, 80);
  let retireAge = clamp(Math.round(num(raw.retireAge, DEFAULTS.retireAge)), 30, 85);
  if (retireAge <= age) retireAge = Math.min(85, age + 1);
  let endAge = clamp(Math.round(num(raw.endAge, DEFAULTS.endAge)), 50, 110);
  if (endAge <= retireAge) endAge = Math.min(110, retireAge + 1);
  const ssAge = clamp(Math.round(num(raw.ssAge, DEFAULTS.ssAge)), 60, 75);
  const salary = clamp(num(raw.salary, DEFAULTS.salary), 0, 5000000);
  const known = (code) => (globalThis.StateRetire && globalThis.StateRetire.NAMES[code] ? code : null);
  const state = known(raw.state) || DEFAULTS.state;
  return {
    age,
    retireAge,
    endAge,
    balance: clamp(num(raw.balance, DEFAULTS.balance), 0, 50000000),
    annualSave: clamp(num(raw.annualSave, 0), 0, 2000000),
    salary,
    savePct: clamp(num(raw.savePct, DEFAULTS.savePct), 0, 100) / 100,
    raise: clamp(num(raw.raisePct, DEFAULTS.raisePct), -5, 20) / 100,
    mega: raw.mega === true || raw.mega === 1 || raw.mega === "1" || raw.mega === "on",
    annualSpend: clamp(num(raw.annualSpend, DEFAULTS.annualSpend), 0, 5000000),
    ssAnnual: clamp(num(raw.ssAnnual, socialSecurity({ salary, retireAge, ssAge }).payable), 0, 200000),
    ssAge,
    inflation: clamp(num(raw.inflationPct, DEFAULTS.inflationPct), 0, 15) / 100,
    avg: clamp(num(raw.avgPct, DEFAULTS.avgPct), -20, 30) / 100,
    vol: clamp(num(raw.volPct, DEFAULTS.volPct), 0, 40) / 100,
    below: clamp(num(raw.belowPct, DEFAULTS.belowPct), -20, 30) / 100,
    bad: clamp(num(raw.badPct, DEFAULTS.badPct), -20, 30) / 100,
    account: raw.account === "roth" ? "roth" : "traditional",
    filing: raw.filing === "joint" ? "joint" : "single",
    housingMonth: clamp(num(raw.housingMonth, DEFAULTS.housingMonth), 0, 100000),
    // Saved or invested outside the 401(k), a month. Not spent, and not added to the balance.
    otherSaveMonth: clamp(num(raw.otherSaveMonth, DEFAULTS.otherSaveMonth), 0, 1000000),
    home: raw.home === "rent" ? "rent" : "own",
    ownCarry: clamp(num(raw.ownCarry, DEFAULTS.ownCarry), 0, 1000000),
    // Added to what you live on now to get retirement spending. Negative spends less.
    spendAdjust: clamp(num(raw.spendAdjust, DEFAULTS.spendAdjust), -5000000, 5000000),
    state,
    stateLater: known(raw.stateLater) || state,
    matchRate: clamp(num(raw.matchPct, DEFAULTS.matchPct), 0, 300) / 100,
    matchUp: clamp(num(raw.matchUpPct, DEFAULTS.matchUpPct), 0, 25) / 100,
  };
}

function num(v, fallback) {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

// 2026 workplace limits. Inflation-indexed, so flat in today's dollars.
// Notice 2025-67. Catch-up sits outside the 415(c) annual-additions limit.
// IRA limits are not used: a traditional or Roth IRA is $7,500 in 2026.
const DEFERRAL_2026 = 24500;
const CATCHUP_2026 = 8000;
const SUPER_CATCHUP_2026 = 11250;
const ANNUAL_ADDITIONS_2026 = 72000;
const MATCH_PAY_2026 = 360000; // the most pay a match can count
// Prior-year FICA wages above this force the catch-up to be Roth. Indexed, so flat here.
const ROTH_CATCHUP_WAGE = 150000;
const CA_SENIOR = 158;
const CA_PHASE = {
  single: { agi: 260778, step: 2500, per: 6 },
  joint: { agi: 521561, step: 2500, per: 12 },
};

export function catchupAmount(age) {
  if (age >= 60 && age < 64) return SUPER_CATCHUP_2026;
  if (age >= 50) return CATCHUP_2026;
  return 0;
}

export function irsCap(age, mega) {
  return (mega ? ANNUAL_ADDITIONS_2026 : DEFERRAL_2026) + catchupAmount(age);
}

/** Federal plus state income tax that a dollar of pay saves by going in pre-tax. */
export function marginalRate(wages, filing, state = "CA") {
  const status = filing === "joint" ? "joint" : "single";
  const fedTaxable = Math.max(0, wages - FED[status].std);
  const caTaxable = Math.max(0, wages - CA[status].std);
  const fed = bracketTax(fedTaxable + 1, FED[status].brackets) - bracketTax(fedTaxable, FED[status].brackets);
  if (state !== "CA") return fed + globalThis.StateRetire.marginal(state, status === "joint", wages);
  const ca = bracketTax(caTaxable + 1, CA[status].brackets) - bracketTax(caTaxable, CA[status].brackets);
  return fed + ca + (caTaxable >= 1000000 ? 0.01 : 0);
}

/**
 * This year's 401(k) deposit, split into pre-tax and Roth.
 * The save percent is pre-tax pay set aside. A pre-tax dollar goes in whole. A Roth dollar is
 * taxed first, so a dollar of pay buys 1 - t of Roth, t the marginal rate on this year's wages.
 * That is the companion's comparison: the same pre-tax dollars, Roth X(1 - t0) against
 * traditional X. Without it, Roth at the same percent quietly saves more.
 * The button chooses the elective deferral. Catch-up follows it, except pay
 * over $150,000 makes the catch-up Roth. Mega backdoor fills the rest of the
 * $72,000 additions limit, less the employer's match, and is Roth. The match goes in pre-tax, on top of
 * `total`, which is what you put in.
 */
export function contributionSplit(input, yearsWorked, ageAtYearEnd) {
  const salary = input.salary * Math.pow(1 + input.raise, Math.max(0, yearsWorked));
  const extra = catchupAmount(ageAtYearEnd);
  const room = (input.mega ? ANNUAL_ADDITIONS_2026 : DEFERRAL_2026) + extra;
  const want = Math.max(0, salary * input.savePct);
  const budget = Math.min(want, salary);
  const rothElective = input.account === "roth";
  const rothCatch = rothElective || salary > ROTH_CATCHUP_WAGE;
  const preGuess = rothElective ? 0 : Math.min(budget, DEFERRAL_2026 + (rothCatch ? 0 : extra));
  const taxRate = Math.min(0.9, marginalRate(salary - preGuess, input.filing, input.state));
  const keep = 1 - taxRate;
  let left = budget;
  let pre = 0;
  let roth = 0;
  const put = (limit, isRoth) => {
    const per = isRoth ? keep : 1;
    const dep = Math.max(0, Math.min(left * per, limit));
    left -= per > 0 ? dep / per : 0;
    if (isRoth) roth += dep;
    else pre += dep;
    return dep;
  };
  const elective = put(DEFERRAL_2026, rothElective);
  const catchTake = put(extra, rothCatch);
  const matched = Math.min(elective + catchTake, (input.matchUp || 0) * Math.min(salary, MATCH_PAY_2026));
  const match = Math.min(ANNUAL_ADDITIONS_2026 - elective, (input.matchRate || 0) * matched);
  put(Math.max(0, room - elective - catchTake - (input.mega ? match : 0)), true);
  const total = pre + roth;
  return { salary, want, pre, roth, total, match, cap: room, taxRate, payUsed: budget - Math.max(0, left) };
}

// 2026 payroll taxes. Social Security wage base: SSA, $184,500. State disability and paid leave are added per state.
// Additional Medicare tax thresholds are fixed in law (IRC section 3101(b)(2)).
const SS_WAGE_BASE_2026 = 184500;
const ADD_MEDICARE = { single: 200000, joint: 250000 };

/**
 * What one year of pay leaves to live on: salary minus federal and state income tax, Social
 * Security, Medicare, state disability and paid leave, and every 401(k) deposit. One earner. Pre-tax deposits come off
 * income tax, not payroll tax. This is the spending a plan would have to replace.
 */
export function takeHome(input, yearsWorked, ageAtYearEnd) {
  const status = input.filing === "joint" ? "joint" : "single";
  const split = contributionSplit(input, yearsWorked, ageAtYearEnd);
  const salary = split.salary;
  const wages = Math.max(0, salary - split.pre);
  const federal = bracketTax(Math.max(0, wages - FED[status].std), FED[status].brackets);
  const place = input.state || "CA";
  let state;
  if (place === "CA") {
    const caTaxable = Math.max(0, wages - CA[status].std);
    state = Math.max(0, bracketTax(caTaxable, CA[status].brackets) - caExemption(status, ageAtYearEnd, wages))
      + (caTaxable > 1000000 ? (caTaxable - 1000000) * 0.01 : 0);
  } else {
    state = globalThis.StateRetire.working(place, status === "joint", salary, split.pre);
  }
  const payroll = 0.062 * Math.min(salary, SS_WAGE_BASE_2026) + 0.0145 * salary
    + 0.009 * Math.max(0, salary - ADD_MEDICARE[status]) + globalThis.StateRetire.leave(place, salary);
  const saved = split.pre + split.roth;
  const other = Math.min((input.otherSaveMonth || 0) * 12, Math.max(0, salary - federal - state - payroll - saved));
  const live = Math.max(0, salary - federal - state - payroll - saved - other);
  return { salary, federal, state, payroll, saved, other, live };
}

/**
 * Spending to plan for in retirement, from what you live on now. Today's housing (rent, or a mortgage
 * with its tax and insurance) comes out. If the home is paid off by then, owning it costs only property
 * tax, insurance, and upkeep. If you still rent, the rent stays, in today's dollars.
 */
export function retireNeed(input, live) {
  const housingNow = input.housingMonth * 12;
  const housingThen = input.home === "own" ? input.ownCarry : housingNow;
  return { housingNow, housingThen, need: Math.max(0, live - housingNow + housingThen) };
}

/** Dollars saved that year, in today's dollars, after the IRS cap. */
export function yearSave(input, yearsWorked, ageAtYearEnd) {
  return contributionSplit(input, yearsWorked, ageAtYearEnd).total;
}

function bracketTax(income, brackets) {
  let tax = 0;
  let prev = 0;
  for (const [top, rate] of brackets) {
    if (income <= prev) break;
    tax += (Math.min(income, top) - prev) * rate;
    prev = top;
  }
  return tax;
}

/**
 * Federal taxable portion of Social Security. The thresholds are fixed in law and never indexed,
 * so in today's dollars they shrink with inflation: `deflate` is 1 / (1 + inflation)^years.
 */
export function taxableSocialSecurity(ss, other, filing, deflate = 1) {
  if (ss <= 0) return 0;
  const status = filing === "joint" ? "joint" : "single";
  const base = SS_BASE[status] * deflate;
  const second = SS_SECOND[status] * deflate;
  const provisional = Math.max(0, other) + ss * 0.5;
  if (provisional <= base) return 0;
  if (provisional <= second) return Math.min(ss * 0.5, 0.5 * (provisional - base));
  const first = Math.min(ss * 0.5, 0.5 * (second - base));
  return Math.min(ss * 0.85, first + 0.85 * (provisional - second));
}

/**
 * Income tax on one year, in today's dollars.
 * Traditional withdrawals are ordinary income. Roth withdrawals are not.
 * California does not tax Social Security; other states' rules are in js/state-retire.js. Age 65 adds the extra federal
 * standard deduction, once per spouse: married means both are the age on the slider.
 * The temporary $6,000 senior deduction is not included.
 */
function caExemption(status, age, agi) {
  const credits = [CA[status].credit];
  if (age >= 65) credits.push(CA_SENIOR * (status === "joint" ? 2 : 1));
  const phase = CA_PHASE[status];
  const cut = agi > phase.agi ? Math.ceil((agi - phase.agi) / phase.step) * phase.per : 0;
  return credits.reduce((sum, credit) => sum + Math.max(0, credit - cut), 0);
}

export function taxBill(withdrawal, ss, filing, account, age, deflate = 1, place = "CA") {
  const status = filing === "joint" ? "joint" : "single";
  const other = account === "roth" ? 0 : Math.max(0, withdrawal);
  const ssTaxable = taxableSocialSecurity(Math.max(0, ss), other, status, deflate);
  const fed = FED[status];
  const std = fed.std + (age >= 65 ? fed.aged * (status === "joint" ? 2 : 1) : 0);
  const federal = bracketTax(Math.max(0, other + ssTaxable - std), fed.brackets);
  if (place !== "CA") {
    const tax = globalThis.StateRetire.retired(place, status === "joint", other, ssTaxable, Math.max(0, ss), age);
    return { federal, state: tax, total: federal + tax, ssTaxable };
  }
  const ca = CA[status];
  const caTaxable = Math.max(0, other - ca.std);
  const regular = bracketTax(caTaxable, ca.brackets);
  const mental = caTaxable > 1000000 ? (caTaxable - 1000000) * 0.01 : 0;
  const state = Math.max(0, regular - caExemption(status, age, other + ssTaxable)) + mental;
  return { federal, state, total: federal + state, ssTaxable };
}

/** Withdrawal that leaves `spend` after tax. `account` may be a pre-tax share from 0 to 1. */
export function coverSpend(spend, ss, filing, account, age, deflate = 1, place = "CA") {
  const share = typeof account === "number" ? clamp(account, 0, 1) : account === "roth" ? 0 : 1;
  const quote = (w) => {
    const bill = taxBill(w * share, ss, filing, "traditional", age, deflate, place);
    return { withdrawal: w, bill, net: w + Math.max(0, ss) - bill.total };
  };
  const zero = quote(0);
  if (spend <= 0 || zero.net >= spend) {
    return { withdrawal: 0, bill: zero.bill, surplus: Math.max(0, zero.net - Math.max(0, spend)), net: zero.net };
  }
  let lo = 0;
  let hi = Math.max(spend, 1);
  while (quote(hi).net + 0.5 < spend && hi < 50000000) hi *= 2;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (quote(mid).net >= spend) hi = mid;
    else lo = mid;
  }
  const hit = quote(hi);
  return { withdrawal: hit.withdrawal, bill: hit.bill, surplus: 0, net: hit.net };
}

/** What the account pays so the knob's after-tax spending is covered. */
export function spendTax(input, share) {
  const frac = share == null ? (input.account === "roth" ? 0 : 1) : clamp(share, 0, 1);
  const steadyAge = Math.max(input.retireAge, input.ssAge);
  const deflate = (age) => Math.pow(1 + input.inflation, -Math.max(0, age - input.age));
  const steady = coverSpend(input.annualSpend, input.ssAnnual, input.filing, frac, steadyAge, deflate(steadyAge), input.stateLater);
  const before =
    input.ssAnnual > 0 && input.retireAge + 0.05 < input.ssAge
      ? coverSpend(input.annualSpend, 0, input.filing, frac, input.retireAge, deflate(input.retireAge), input.stateLater)
      : null;
  return { steady, before, share: frac };
}

// S&P 500 total return, calendar years 1928–2025: Damodaran, NYU Stern, histretSP (January 2026).
// CPI: BLS CPI-U, all items, not seasonally adjusted (CUUR0000SA0), December over December, so each
// year's inflation covers the same twelve months as its return. Real return pairs the two, so 1974
// stays a bad year.
const STOCK = [
  0.4381, -0.0830, -0.2512, -0.4384, -0.0864, 0.4998, -0.0119, 0.4674,
  0.3194, -0.3534, 0.2928, -0.0110, -0.1067, -0.1277, 0.1917, 0.2506,
  0.1903, 0.3582, -0.0843, 0.0520, 0.0570, 0.1830, 0.3081, 0.2368,
  0.1815, -0.0121, 0.5256, 0.3260, 0.0744, -0.1046, 0.4372, 0.1206,
  0.0034, 0.2664, -0.0881, 0.2261, 0.1642, 0.1240, -0.0997, 0.2380,
  0.1081, -0.0824, 0.0356, 0.1422, 0.1876, -0.1431, -0.2590, 0.3700,
  0.2383, -0.0698, 0.0651, 0.1852, 0.3174, -0.0470, 0.2042, 0.2234,
  0.0615, 0.3124, 0.1849, 0.0581, 0.1654, 0.3148, -0.0306, 0.3023,
  0.0749, 0.0997, 0.0133, 0.3720, 0.2268, 0.3310, 0.2834, 0.2089,
  -0.0903, -0.1185, -0.2197, 0.2836, 0.1074, 0.0483, 0.1561, 0.0548,
  -0.3655, 0.2594, 0.1482, 0.0210, 0.1589, 0.3215, 0.1352, 0.0138,
  0.1177, 0.2161, -0.0423, 0.3121, 0.1802, 0.2847, -0.1804, 0.2606,
  0.2488, 0.1778,
];
const CPI = [
  -0.0116, 0.0058, -0.0640, -0.0932, -0.1027, 0.0076, 0.0152, 0.0299,
  0.0145, 0.0286, -0.0278, 0.0000, 0.0071, 0.0993, 0.0903, 0.0296,
  0.0230, 0.0225, 0.1813, 0.0884, 0.0299, -0.0207, 0.0593, 0.0600,
  0.0075, 0.0075, -0.0074, 0.0037, 0.0299, 0.0290, 0.0176, 0.0173,
  0.0136, 0.0067, 0.0133, 0.0164, 0.0097, 0.0192, 0.0346, 0.0304,
  0.0472, 0.0620, 0.0557, 0.0327, 0.0341, 0.0871, 0.1234, 0.0694,
  0.0486, 0.0670, 0.0902, 0.1329, 0.1252, 0.0892, 0.0383, 0.0379,
  0.0395, 0.0380, 0.0110, 0.0443, 0.0442, 0.0465, 0.0611, 0.0306,
  0.0290, 0.0275, 0.0267, 0.0254, 0.0332, 0.0170, 0.0161, 0.0268,
  0.0339, 0.0155, 0.0238, 0.0188, 0.0326, 0.0342, 0.0254, 0.0408,
  0.0009, 0.0272, 0.0150, 0.0296, 0.0174, 0.0150, 0.0076, 0.0073,
  0.0207, 0.0211, 0.0191, 0.0229, 0.0136, 0.0704, 0.0645, 0.0335,
  0.0289, 0.0268,
];

const RAW_REAL = STOCK.map((s, i) => (1 + s) / (1 + CPI[i]) - 1);
const HIST_REAL = RAW_REAL.reduce((a, b) => a + b, 0) / RAW_REAL.length;
const N_PATHS = 280;
const BLOCK = 5;
const MAX_YEARS = 100;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fixed block draws so the chart does not reshuffle while a slider moves.
const BLOCKS = (() => {
  const rng = mulberry32(0x5eed);
  const out = [];
  for (let p = 0; p < N_PATHS; p++) {
    const idx = new Array(MAX_YEARS);
    let filled = 0;
    while (filled < MAX_YEARS) {
      const start = Math.floor(rng() * RAW_REAL.length);
      for (let k = 0; k < BLOCK && filled < MAX_YEARS; k++) {
        idx[filled++] = (start + k) % RAW_REAL.length;
      }
    }
    out.push(idx);
  }
  return out;
})();

// Everything that lands in the account that year, the employer's match included.
function deposits(split) {
  return { pre: split.pre + split.match, roth: split.roth };
}

function buildSkeleton(input) {
  const months = Math.max(1, Math.round((input.endAge - input.age) * 12));
  const retireM = Math.max(0, Math.round((input.retireAge - input.age) * 12));
  const claimM = Math.max(retireM, Math.round((input.ssAge - input.age) * 12));
  const n = Math.ceil(months / 12);
  const slots = [];
  for (let y = 0; y < n; y++) {
    const start = y * 12 + 1;
    const end = Math.min(months, (y + 1) * 12);
    let retiredMonths = 0;
    let ssMonths = 0;
    for (let m = start; m <= end; m++) {
      if (m > retireM) retiredMonths += 1;
      if (m > retireM && m >= claimM) ssMonths += 1;
    }
    const yearsWorked = Math.max(0, Math.round((start - 1) / 12));
    slots.push({
      start,
      end,
      retiredMonths,
      ssMonths,
      ageAtEnd: input.age + end / 12,
      deflate: Math.pow(1 + input.inflation, -end / 12),
      saved: deposits(contributionSplit(input, yearsWorked, input.age + end / 12)),
    });
  }
  return { months, retireM, claimM, slots };
}

function planWithSpend(skel, input) {
  const years = skel.slots.map((slot) => ({
    ...slot,
    spend: (input.annualSpend * slot.retiredMonths) / 12,
    ss: (input.ssAnnual * slot.ssMonths) / 12,
  }));
  return { months: skel.months, retireM: skel.retireM, claimM: skel.claimM, years };
}

let coverCache = null;

// One cache serves one plan, so the state never changes within it.
function cachedCover(spend, ss, filing, share, age, deflate, place) {
  if (!coverCache) return coverSpend(spend, ss, filing, share, age, deflate, place);
  // Asked millions of times, so it is found by numbers: spending, then age, then the few cases at that age.
  let ages = coverCache.get(spend);
  if (!ages) coverCache.set(spend, (ages = []));
  const at = Math.round(age);
  const scale = Math.round(deflate * 1e4);
  const cases = ages[at] || (ages[at] = []);
  let found = null;
  for (let i = 0; i < cases.length && !found; i++) {
    const c = cases[i];
    if (c.ss === ss && c.scale === scale && c.filing === filing) found = c;
  }
  if (!found) cases.push((found = { ss, scale, filing, shares: new Array(1001) }));
  const step = Math.round(share * 1000);
  return found.shares[step] || (found.shares[step] = coverSpend(spend, ss, filing, step / 1000, age, deflate, place));
}

// The real years, moved to the average you typed and stretched to the swings you typed.
function shapedYears(input) {
  const stretch = input.vol / (DEFAULTS.volPct / 100);
  const shift = realAnnual(input.avg, input.inflation) - HIST_REAL * stretch;
  return RAW_REAL.map((r) => Math.min(1.2, Math.max(-0.7, r * stretch + shift)));
}

function yearRates(input, years) {
  const shaped = shapedYears(input);
  const rates = new Array(N_PATHS);
  for (let p = 0; p < N_PATHS; p++) {
    const idx = BLOCKS[p];
    const real = new Float64Array(years);
    for (let y = 0; y < years; y++) {
      real[y] = shaped[idx[y]];
    }
    rates[p] = real;
  }
  return rates;
}

/**
 * The return the shifted history actually compounds at: the geometric mean of the yearly real
 * returns, below the arithmetic mean you type by about half the variance (companion, eq-drag-limit).
 */
export function compoundReal(input) {
  let logs = 0;
  for (const r of shapedYears(input)) logs += Math.log(1 + r);
  return Math.exp(logs / RAW_REAL.length) - 1;
}

function growPockets(pre, roth, r, addPre, addRoth) {
  return [pre * (1 + r) + addPre * (1 + r * 0.5), roth * (1 + r) + addRoth * (1 + r * 0.5)];
}

function payYear(pre, roth, w, s, r) {
  const total = pre + roth;
  const preShare = total > 0 ? pre / total : 0;
  const preW = w * preShare;
  const rothW = w - preW;
  let preHalf = pre - preW * 0.5;
  let rothHalf = roth - rothW * 0.5;
  if (preHalf < 0) {
    rothHalf += preHalf;
    preHalf = 0;
  }
  if (rothHalf < 0) {
    preHalf += rothHalf;
    rothHalf = 0;
  }
  if (preHalf <= 0.5 && rothHalf <= 0.5 && w > 0.5) return { pre: 0, roth: 0, broke: true };
  pre = Math.max(0, preHalf) * (1 + r) - preW * 0.5;
  roth = Math.max(0, rothHalf) * (1 + r) - rothW * 0.5 + s;
  if (pre < 0) {
    roth += pre;
    pre = 0;
  }
  if (roth < 0) {
    pre += roth;
    roth = 0;
  }
  if (pre < 0) pre = 0;
  const broke = pre + roth <= 0.5 && w > 0.5;
  return { pre: broke ? 0 : pre, roth: broke ? 0 : roth, broke };
}

function runPath(input, flow, real, stopEarly) {
  const { months, retireM, claimM, years } = flow;
  let pre = input.account === "roth" ? 0 : input.balance;
  let roth = input.account === "roth" ? input.balance : 0;
  let nest = pre + roth;
  let depletedAge = null;
  let steadyShare = input.account === "roth" ? 0 : 1;
  let shareSet = false;
  const marks = [0, pre + roth];
  const noteShare = () => {
    if (shareSet) return;
    const total = pre + roth;
    steadyShare = total > 1 ? pre / total : 0;
    shareSet = true;
  };
  for (let y = 0; y < real.length; y++) {
    const slot = years[y];
    if (!slot || slot.start > months) break;
    const { start, end } = slot;
    const r = real[y];
    const span = end - start + 1;
    if (end <= retireM && span === 12) {
      [pre, roth] = growPockets(pre, roth, r, slot.saved.pre, slot.saved.roth);
    } else if (start > retireM && span === 12) {
      const total = pre + roth;
      const share = total > 1 ? pre / total : 0;
      const bill = cachedCover(slot.spend, slot.ss, input.filing, share, slot.ageAtEnd, slot.deflate, input.stateLater);
      const paid = payYear(pre, roth, bill.withdrawal, bill.surplus, r);
      pre = paid.pre;
      roth = paid.roth;
      if (paid.broke) {
        if (depletedAge == null) depletedAge = input.age + (start - 1) / 12;
        if (stopEarly) break;
      }
    } else {
      const rm = Math.pow(1 + r, 1 / 12) - 1;
      const monthPre = slot.saved.pre / 12;
      const monthRoth = slot.saved.roth / 12;
      const total = pre + roth;
      const share = total > 1 ? pre / total : 0;
      const bill = slot.retiredMonths > 0 ? cachedCover(slot.spend, slot.ss, input.filing, share, slot.ageAtEnd, slot.deflate, input.stateLater) : null;
      const each = bill && slot.retiredMonths > 0 ? bill.withdrawal / slot.retiredMonths : 0;
      const extra = bill && slot.ssMonths > 0 ? bill.surplus / slot.ssMonths : 0;
      for (let m = start; m <= end; m++) {
        if (m <= retireM) {
          pre = pre * (1 + rm) + monthPre;
          roth = roth * (1 + rm) + monthRoth;
          if (m === retireM) {
            nest = pre + roth;
            noteShare();
          }
        } else {
          const pot = pre + roth;
          const takePre = pot > 0 ? each * (pre / pot) : 0;
          const takeRoth = each - takePre;
          pre -= takePre;
          roth -= takeRoth;
          if (pre < 0) {
            roth += pre;
            pre = 0;
          }
          if (roth < 0) {
            pre += roth;
            roth = 0;
          }
          if (pre < 0) pre = 0;
          if (pre + roth <= 0.5 && each > 0.5) {
            pre = 0;
            roth = 0;
            if (depletedAge == null) depletedAge = input.age + (m - 1) / 12;
          }
          pre *= 1 + rm;
          roth = roth * (1 + rm) + (m >= claimM ? extra : 0);
        }
      }
    }
    if (end === retireM) {
      nest = pre + roth;
      noteShare();
    }
    if (end % 12 === 0 || end === months || end === retireM) marks.push(end, Math.max(0, pre + roth));
  }
  return { nest, depletedAge, final: Math.max(0, pre + roth), marks, steadyShare };
}

function atPercent(sorted, p) {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[i];
}

function successSpend(input, rates, skel, threshold) {
  const ok = (spend) => {
    const flow = planWithSpend(skel, { ...input, annualSpend: spend });
    const need = Math.ceil(N_PATHS * threshold - 1e-9);
    let live = 0;
    let dead = 0;
    for (let p = 0; p < N_PATHS; p++) {
      if (runPath({ ...input, annualSpend: spend }, flow, rates[p], true).depletedAge == null) {
        live += 1;
        if (live >= need) return true;
      } else {
        dead += 1;
        if (N_PATHS - dead < need) return false;
      }
    }
    return live >= need;
  };
  if (!ok(0)) return 0;
  let lo = 0;
  let hi = 50000;
  while (ok(hi) && hi < 20000000) hi *= 2;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo / 100) * 100;
}

/**
 * Historical-block paths. Lines are the 10th and 25th percentile balances.
 * The median is not drawn: spending it supports runs out in half of markets, which is no plan.
 */
export function project(input) {
  const years = Math.max(1, Math.ceil(input.endAge - input.age));
  const rates = yearRates(input, years);
  const skel = buildSkeleton(input);
  coverCache = new Map();
  const flow = planWithSpend(skel, input);
  const ran = rates.map((rm) => runPath(input, flow, rm));

  const markIndex = ran[0].marks;
  const ages = [];
  for (let i = 0; i < markIndex.length; i += 2) ages.push(roundAge(input.age + markIndex[i] / 12));

  const series = { below: [], bad: [], mid: [] };
  const pct = { below: 0.25, bad: 0.1, mid: 0.5 };
  for (let i = 1; i < markIndex.length; i += 2) {
    const vals = ran.map((r) => r.marks[i]).sort((a, b) => a - b);
    series.below.push(atPercent(vals, pct.below));
    series.mid.push(atPercent(vals, pct.mid));
    series.bad.push(atPercent(vals, pct.bad));
  }

  const nests = ran.map((r) => r.nest).sort((a, b) => a - b);
  const byNest = ran.slice().sort((a, b) => a.nest - b.nest);
  const taxShare = byNest[Math.round(0.5 * (byNest.length - 1))].steadyShare;
  const burns = {
    below: successSpend(input, rates, skel, 0.75),
    bad: successSpend(input, rates, skel, 0.9),
    mid: successSpend(input, rates, skel, 0.5),
  };
  coverCache = null;

  // Plan on the 9-in-10 line for spending you cannot cut. The 3-in-4 line is what you could spend
  // if you will trim in a bad decade. Size by the bad outcomes you would sit through (companion, @home).
  const meta = {
    bad: { name: "Bad market", note: "9 in 10 did better" },
    below: { name: "Below-average market", note: "3 in 4 did better" },
    // Shown for fun, not to plan on: spending it supports runs out in half of markets.
    mid: { name: "Median market, for fun", note: "half did better" },
  };
  const compound = compoundReal(input);

  return ["bad", "below", "mid"].map((key) => {
    const points = ages.map((age, i) => ({ age, balance: Math.max(0, series[key][i]) }));
    let depletedAge = null;
    for (const pt of points) {
      if (pt.age > input.retireAge + 0.01 && pt.balance <= 0.5) {
        depletedAge = pt.age;
        break;
      }
    }
    const nestPt = points.find((pt) => Math.abs(pt.age - input.retireAge) < 0.02);
    return {
      key,
      name: meta[key].name,
      note: meta[key].note,
      nominal: input.avg,
      real: realAnnual(input.avg, input.inflation),
      compound,
      points,
      nest: nestPt ? nestPt.balance : atPercent(nests, pct[key]),
      depletedAge,
      burn: burns[key],
      taxShare,
      final: points[points.length - 1].balance,
    };
  });
}

function roundAge(age) {
  return Math.round(age * 1000) / 1000;
}

/** Retirement spending that keeps today's life: take-home now, with housing swapped by retireNeed. */
export function lifeNeed(input) {
  return retireNeed(input, takeHome(input, 0, input.age + 1).live).need;
}

/** Retirement spending: what you live on now, to the nearest $1,000, plus your change. */
export function planSpend(input) {
  return Math.max(0, Math.round(lifeNeed(input) / 1000) * 1000 + (input.spendAdjust || 0));
}

/**
 * How often `input.annualSpend` lasts, and if it falls short of 9 in 10 markets, the retirement age or
 * save rate that would get it there. Each check runs the same 280 histories, stopping a path once it runs out.
 */
export function planCheck(input, threshold = 0.9) {
  const years = Math.max(1, Math.ceil(input.endAge - input.age));
  const rates = yearRates(input, years);
  coverCache = new Map();
  const share = (inp) => {
    const flow = planWithSpend(buildSkeleton(inp), inp);
    let live = 0;
    for (let p = 0; p < N_PATHS; p++) {
      if (runPath(inp, flow, rates[p], true).depletedAge == null) live += 1;
    }
    return live / N_PATHS;
  };
  const success = share(input);
  let retireAt = null;
  let saveAt = null;
  let saveCapped = false;
  if (success < threshold) {
    const at = (r) => share({ ...input, retireAge: r });
    let lo = input.retireAge;
    let hi = Math.min(85, input.endAge - 1);
    if (hi > lo && at(hi) >= threshold) {
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (at(mid) >= threshold) hi = mid;
        else lo = mid;
      }
      retireAt = hi;
    } else {
      retireAt = Infinity;
    }
    const full = { ...input, savePct: 1 };
    if (share(full) >= threshold) {
      let a = input.savePct;
      let b = 1;
      for (let i = 0; i < 8; i++) {
        const mid = (a + b) / 2;
        if (share({ ...input, savePct: mid }) >= threshold) b = mid;
        else a = mid;
      }
      saveAt = Math.ceil(b * 100) / 100;
    }
    // Saving more does nothing once the 401(k) limit is full.
    saveCapped = contributionSplit(input, 0, input.age + 1).payUsed + 1 < input.salary * input.savePct;
  }
  coverCache = null;
  return { success, retireAt, saveAt, saveCapped };
}

/** Pay after income and payroll tax, before any saving. The base the share-of-pay axis divides by. */
export function afterTaxPay(input, yearsWorked, ageAtYearEnd) {
  const t = takeHome({ ...input, savePct: 0, otherSaveMonth: 0 }, yearsWorked, ageAtYearEnd);
  return t.live;
}

/**
 * What saving costs out of after-tax pay that year: the deposit less the income tax a pre-tax deposit saves.
 * A Roth deposit costs what it is.
 */
export function saveCost(input, yearsWorked, ageAtYearEnd) {
  const t = takeHome({ ...input, otherSaveMonth: 0 }, yearsWorked, ageAtYearEnd);
  return afterTaxPay(input, yearsWorked, ageAtYearEnd) - t.live;
}

const SHARE_STEPS = 400; // save share searched in steps of 0.25% of pay


// The yearly-reset chart reads a cutoff every year, so it draws more futures than the 280 the rest of the page uses:
// the same 5-year blocks of real S&P 500 years, the first 280 identical to the page's.
const FUTURES = 2000;
const MORE_BLOCKS = [];
function futureRates(input, years, count) {
  while (BLOCKS.length + MORE_BLOCKS.length < count) {
    const rng = mulberry32(0xf0e5 + MORE_BLOCKS.length);
    const idx = new Array(MAX_YEARS);
    let filled = 0;
    while (filled < MAX_YEARS) {
      const start = Math.floor(rng() * RAW_REAL.length);
      for (let k = 0; k < BLOCK && filled < MAX_YEARS; k++) idx[filled++] = (start + k) % RAW_REAL.length;
    }
    MORE_BLOCKS.push(idx);
  }
  const shaped = shapedYears(input);
  const out = new Array(count);
  for (let p = 0; p < count; p++) {
    const idx = p < BLOCKS.length ? BLOCKS[p] : MORE_BLOCKS[p - BLOCKS.length];
    const real = new Float64Array(years);
    for (let y = 0; y < years; y++) real[y] = shaped[idx[y]];
    out[p] = real;
  }
  return out;
}

/**
 * The amount to save each year, reset from where you stand.
 *
 * At each working age the page asks: from this balance, what single share of pay, saved every year from now until
 * you retire, lasts in 9 of 10 futures (or 3 of 4, or half)? You save that share for one year. Then the market has a
 * year, and the question is asked again from the new balance. Two market paths are walked:
 *   typical: at every age, the middle of all histories' growth since today (half did better, half worse);
 *   rough: at every age, the lower quarter (3 in 4 did better).
 * Planning for a bad market while a typical one arrives leaves you ahead each year, so the amount you need falls.
 *
 * Every age faces the same futures: each history's first years for the working years left, then its retirement
 * years. A deposit made j years from now reaches retirement multiplied by (1 + r_j / 2) * prod_{i > j}(1 + r_i), the
 * same mid-year rule as the simulation, so the pre-tax and Roth pockets at retirement are sums. What lasts depends
 * only on those pockets, so each history's smallest lasting balance is found once per pre-tax share f (0.1 grid,
 * interpolated between). Ages are whole years, so every working year is a full one.
 */
export function adaptivePlan(input, opts = {}) {
  const thresholds = opts.thresholds || [0.9, 0.75, 0.5];
  const W = Math.max(1, input.retireAge - input.age);
  const years = Math.max(1, Math.ceil(input.endAge - input.age));
  const NF = opts.futures || FUTURES;
  const rates = futureRates(input, years, NF);
  coverCache = new Map();
  const flow = planWithSpend(buildSkeleton({ ...input, savePct: 0 }), input);

  const depPre = new Float64Array((SHARE_STEPS + 1) * W).fill(NaN);
  const depRoth = new Float64Array((SHARE_STEPS + 1) * W);
  const dep = (step, y) => {
    const i = step * W + y;
    if (Number.isNaN(depPre[i])) {
      const split = deposits(contributionSplit({ ...input, savePct: step / SHARE_STEPS }, y, input.age + y + 1));
      depPre[i] = split.pre;
      depRoth[i] = split.roth;
    }
    return i;
  };

  // prod[p][j] is history p's growth over its first j years.
  const prod = [];
  for (let p = 0; p < NF; p++) {
    const r = rates[p];
    const acc = new Float64Array(W + 1);
    acc[0] = 1;
    for (let j = 0; j < W; j++) acc[j + 1] = acc[j] * (1 + r[j]);
    prod.push(acc);
  }

  // The market between resets: a percentile of growth since today, read at every age, turned into yearly returns.
  const marketPath = (pct) => {
    const out = new Float64Array(W);
    const vals = new Float64Array(NF);
    let prev = 1;
    for (let k = 1; k <= W; k++) {
      for (let p = 0; p < NF; p++) vals[p] = prod[p][k];
      vals.sort();
      const v = vals[Math.round(pct * (NF - 1))];
      out[k - 1] = v / prev - 1;
      prev = v;
    }
    return out;
  };
  const markets = { typical: marketPath(0.5), rough: marketPath(0.25) };

  const lastsFrom = (p, pre, roth) => {
    const real = rates[p];
    for (let y = W; y < real.length; y++) {
      const slot = flow.years[y];
      if (!slot) break;
      const total = pre + roth;
      const share = total > 1 ? pre / total : 0;
      const bill = cachedCover(slot.spend, slot.ss, input.filing, share, slot.ageAtEnd, slot.deflate, input.stateLater);
      const paid = payYear(pre, roth, bill.withdrawal, bill.surplus, real[y]);
      if (paid.broke) return false;
      pre = paid.pre;
      roth = paid.roth;
    }
    return true;
  };

  const F = 10;
  const nstar = new Float64Array(NF * (F + 1)).fill(NaN);
  const needAt = (p, i) => {
    const key = p * (F + 1) + i;
    if (Number.isNaN(nstar[key])) {
      const f = i / F;
      const ok = (t) => lastsFrom(p, f * t, (1 - f) * t);
      let v = 0;
      if (!ok(0)) {
        let lo = 0;
        let hi = Math.max(1000000, input.annualSpend * 30);
        while (!ok(hi) && hi < 1e10) hi *= 2;
        for (let it = 0; it < 17; it++) {
          const mid = (lo + hi) / 2;
          if (ok(mid)) hi = mid;
          else lo = mid;
        }
        v = hi;
      }
      nstar[key] = v;
    }
    return nstar[key];
  };
  const lasts = (p, pre, roth) => {
    const total = pre + roth;
    const f = total > 1 ? Math.min(1, Math.max(0, pre / total)) : 1;
    const x = f * F;
    const i = Math.min(F - 1, Math.floor(x));
    const t = x - i;
    return total >= needAt(p, i) * (1 - t) + needAt(p, i + 1) * t;
  };
  // From pockets (pre, roth) at the start of year k, saving `step` every year to retirement, in history p.
  const works = (p, k, pre, roth, step) => {
    const r = rates[p];
    const P = prod[p];
    const n = W - k;
    let a = pre * P[n];
    let b = roth * P[n];
    for (let j = 0; j < n; j++) {
      const i = dep(step, k + j);
      const g = (1 + r[j] * 0.5) * (P[n] / P[j + 1]);
      a += depPre[i] * g;
      b += depRoth[i] * g;
    }
    return lasts(p, a, b);
  };
  // Smallest step that works for history p, searched outward from a guess (last year's answer).
  const smallest = (p, k, pre, roth, guess) => {
    const ok = (st) => works(p, k, pre, roth, st);
    let g = Math.min(SHARE_STEPS, Math.max(0, guess));
    let lo;
    let hi;
    if (ok(g)) {
      if (g === 0) return 0;
      hi = g;
      let d = 1;
      lo = hi - d;
      while (lo > 0 && ok(lo)) {
        hi = lo;
        d *= 2;
        lo = hi - d;
      }
      if (lo <= 0) {
        if (ok(0)) return 0;
        lo = 0;
      }
    } else {
      if (g === SHARE_STEPS) return SHARE_STEPS + 1;
      lo = g;
      let d = 1;
      hi = lo + d;
      while (hi < SHARE_STEPS && !ok(hi)) {
        lo = hi;
        d *= 2;
        hi = lo + d;
      }
      if (hi >= SHARE_STEPS) {
        if (!ok(SHARE_STEPS)) return SHARE_STEPS + 1;
        hi = SHARE_STEPS;
      }
    }
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ok(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  };
  const quant = (sorted, t) => sorted[Math.max(0, Math.ceil(NF * t - 1e-9) - 1)];
  const describe = (step, k) => {
    const inp = { ...input, savePct: step / SHARE_STEPS };
    const pay = afterTaxPay(input, k, input.age + k + 1);
    const cost = saveCost(inp, k, input.age + k + 1);
    return {
      payShare: step / SHARE_STEPS,
      saved: contributionSplit(inp, k, input.age + k + 1).total,
      cost,
      share: pay > 0 ? cost / pay : null,
    };
  };
  const pre0 = input.account === "roth" ? 0 : input.balance;
  const roth0 = input.account === "roth" ? input.balance : 0;
  const startGuess = new Int32Array(NF).fill(Math.round(SHARE_STEPS * 0.2));

  // One walk per threshold and market. When nothing under the limit is enough, that year saves the most it takes.
  const walk = (t, market) => {
    let pre = pre0;
    let roth = roth0;
    const guess = startGuess.slice();
    const rows = [];
    for (let k = 0; k < W; k++) {
      for (let p = 0; p < NF; p++) guess[p] = smallest(p, k, pre, roth, guess[p]);
      const step = quant(Array.from(guess).sort((x, y) => x - y), t);
      const over = step > SHARE_STEPS;
      const use = over ? SHARE_STEPS : step;
      rows.push({ age: input.age + k, balance: pre + roth, over, ...describe(use, k) });
      const i = dep(use, k);
      const m = market[k];
      pre = pre * (1 + m) + depPre[i] * (1 + m * 0.5);
      roth = roth * (1 + m) + depRoth[i] * (1 + m * 0.5);
    }
    return rows;
  };
  const plans = thresholds.map((t) => ({ threshold: t, typical: walk(t, markets.typical), rough: walk(t, markets.rough) }));

  // What you save now, every year, for comparison.
  const youStep = Math.min(SHARE_STEPS, Math.round(input.savePct * SHARE_STEPS));
  const you = [];
  for (let k = 0; k < W; k++) you.push({ age: input.age + k, ...describe(youStep, k) });
  let ok = 0;
  for (let p = 0; p < NF; p++) if (works(p, 0, pre0, roth0, youStep)) ok += 1;

  coverCache = null;
  const growth = (m) => Math.pow(Array.from(m).reduce((acc, r) => acc * (1 + r), 1), 1 / W) - 1;
  // $1 left in stocks until you retire, in today's dollars.
  const ends = prod.map((acc) => acc[W]).sort((a, b) => a - b);
  const end = (q) => ends[Math.round(q * (NF - 1))];
  return {
    thresholds,
    dollar: { low: end(0.1), mid: end(0.5), high: end(0.9) },
    typical: growth(markets.typical),
    rough: growth(markets.rough),
    plans,
    you,
    youOdds: ok / NF,
    markets: { typical: Array.from(markets.typical), rough: Array.from(markets.rough) },
    ages: you.map((r) => r.age),
  };
}

/**
 * adaptivePlan, and where some year needs more than the 401(k) takes, the same plan with that limit lifted to the
 * $72,000 the tax code allows, so the page can say how much more. `limits` is the plain 401(k) limit at each age.
 */
export function savePlan(input) {
  const plan = adaptivePlan(input);
  const short = (p) => p.typical.some((r) => r.over) || p.rough.some((r) => r.over);
  // Only the levels of safety that need it: each one worked out twice takes time.
  const again = input.mega ? [] : plan.plans.filter(short).map((p) => p.threshold);
  const lifted = again.length ? adaptivePlan({ ...input, mega: true }, { thresholds: again }).plans : [];
  const past = plan.plans.map((p) => lifted.find((l) => l.threshold === p.threshold) || null);
  return { ...plan, past, limits: plan.ages.map((age) => irsCap(age + 1, false)) };
}

/**
 * Exact check for adaptivePlan: from pockets at the start of working year k, saving `pct` every year to retirement,
 * the share of the 280 futures (as adaptivePlan draws them) that never run out, simulated year by year.
 */
export function oddsFrom(input, k, pre, roth, pct, futures = FUTURES) {
  const NF = futures;
  const W = Math.max(1, input.retireAge - input.age);
  const years = Math.max(1, Math.ceil(input.endAge - input.age));
  const rates = futureRates(input, years, NF);
  coverCache = new Map();
  const flow = planWithSpend(buildSkeleton({ ...input, savePct: pct }), { ...input, savePct: pct });
  let ok = 0;
  for (let p = 0; p < NF; p++) {
    const r = rates[p];
    let a = pre;
    let b = roth;
    for (let y = k; y < W; y++) [a, b] = growPockets(a, b, r[y - k], flow.years[y].saved.pre, flow.years[y].saved.roth);
    let alive = true;
    for (let y = W; y < r.length && alive; y++) {
      const slot = flow.years[y];
      if (!slot) break;
      const total = a + b;
      const share = total > 1 ? a / total : 0;
      const bill = cachedCover(slot.spend, slot.ss, input.filing, share, slot.ageAtEnd, slot.deflate, input.stateLater);
      const paid = payYear(a, b, bill.withdrawal, bill.surplus, r[y]);
      if (paid.broke) alive = false;
      a = paid.pre;
      b = paid.roth;
    }
    if (alive) ok += 1;
  }
  coverCache = null;
  return ok / NF;
}
