import { DEFAULTS, normalize, project, spendTax, contributionSplit, takeHome, retireNeed, lifeNeed, planSpend, planCheck, adaptivePlan, compoundReal, socialSecurity } from "./retirement-model.js?v=26";

// Nothing is remembered between visits: every visit starts from the defaults (or a shared link's values).
// Earlier versions saved the plan in the browser; that copy is cleared on load.
const OLD_STORAGE = ["retire-plan-v2", "retire-plan-v1", "retire-plan"];

function answer(id, text, tone) {
  if (window.Page) window.Page.answer(id, text, tone);
}

function paintSs(input) {
  const s = socialSecurity(input);
  document.getElementById("ss-hint").textContent = "Social Security from your pay: about " + money(s.promised) + " a year is promised. The fund runs short in late 2032, when it could pay 78%, or " +
    money(s.payable) + ".";
}

function showStocks(res) {
  const input = res.input;
  window.Growth.stocks({ mean: input.avg, vol: input.vol, grow: (1 + compoundReal(input)) * (1 + input.inflation) - 1,
    years: Math.max(1, input.retireAge - input.age), spread: res.dollar });
}

export function boot(root) {
  const $ = (id) => root.querySelector("#" + id);
  const chart = $("pathChart");
  const names = window.StateRetire.NAMES;
  let frame = 0;
  let lastPaths = null;
  let lastPlan = null;
  let hoverAge = null;
  let saveHover = null;
  let conf = 0;
  let matchSeen = false;
  Object.keys(names).forEach((code) => {
    $("state").add(new Option(names[code], code));
    $("state-later").add(new Option(names[code], code));
  });
  const sweep = makeSweeper("plan", (input) => adaptivePlan(input), (res) => {
    lastPlan = res;
    saveHover = null;
    if (!res.error) showStocks(res);
    paintPlan();
  });
  const trace = makeSweeper("paths", (input) => ({ paths: project(input), check: planCheck(input) }), (res) => {
    $("path-note").hidden = !res.error;
    if (res.error) {
      $("path-note").textContent = "The chart failed. " + res.error;
      return;
    }
    const { paths, input } = res;
    lastPaths = { paths, input };
    hoverAge = null;
    paintReadout(paths, input, res.check);
    drawPaths(chart, paths, input, hoverAge, $("legend"));
  });

  // Social Security is worked out from your pay until you type your own.
  let ssTyped = false;

  function readRaw() {
    return {
      age: fieldNum("age"),
      retireAge: sliderNum("retire"),
      endAge: fieldNum("end"),
      balance: fieldNum("balance-amt"),
      salary: fieldNum("salary"),
      savePct: sliderNum("savepct"),
      raisePct: fieldNum("raise"),
      mega: pressed("mega"),
      ssAnnual: ssTyped ? fieldNum("ss") : null,
      ssAge: fieldNum("ss-age"),
      inflationPct: fieldNum("inflation"),
      avgPct: fieldNum("ret-avg"),
      volPct: fieldNum("ret-vol"),
      account: pressed("account"),
      filing: pressed("filing"),
      housingMonth: fieldNum("housing"),
      otherSaveMonth: fieldNum("other-save"),
      home: pressed("home"),
      ownCarry: fieldNum("own-carry"),
      spendAdjust: signedNum($("spend-adj").value),
      matchPct: fieldNum("match"),
      matchUpPct: fieldNum("match-up"),
      state: $("state").value,
      stateLater: $("state-later").value,
    };
  }

  function pressed(name) {
    const el = root.querySelector("[data-" + name + '][aria-pressed="true"]');
    return el ? el.getAttribute("data-" + name) : DEFAULTS[name];
  }

  function setChoice(name, value) {
    root.querySelectorAll("[data-" + name + "]").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-" + name) === value ? "true" : "false");
    });
  }

  function sliderNum(id) {
    return parseFloat($(id).value);
  }

  function fieldNum(id) {
    return parseMoney($(id).value);
  }

  function applyNormalized(input, fromSlider) {
    const set = (id, value) => {
      const el = $(id);
      if (!el || document.activeElement === el) return;
      el.value = value;
    };
    set("age", String(input.age));
    const retire = $("retire");
    retire.min = String(input.age + 1);
    retire.max = "80";
    if (document.activeElement !== retire) retire.value = String(input.retireAge);
    set("end", String(input.endAge));
    setMoney("balance-amt", input.balance);
    setMoney("salary", input.salary);
    set("raise", trimNum(input.raise * 100));
    setChoice("mega", input.mega ? "1" : "0");
    setMoney("ss", input.ssAnnual);
    paintSs(input);
    set("match", trimNum(input.matchRate * 100));
    set("match-up", trimNum(input.matchUp * 100));
    set("state", input.state);
    set("ss-age", String(input.ssAge));
    set("inflation", trimNum(input.inflation * 100));
    set("ret-avg", trimNum(input.avg * 100));
    set("ret-vol", trimNum(input.vol * 100));
    setChoice("account", input.account);
    setChoice("filing", input.filing);
    setMoney("housing", input.housingMonth);
    setMoney("other-save", input.otherSaveMonth);
    setChoice("home", input.home);
    setMoney("own-carry", input.ownCarry);
    $("own-carry-field").hidden = input.home !== "own";
    const adj = $("spend-adj");
    if (document.activeElement !== adj) adj.value = signedText(input.spendAdjust);
    fitSlider("savepct", Math.round(input.savePct * 100), [40, 60, 100]);
    if (fromSlider === "savepct") $("savepct").value = String(Math.round(input.savePct * 100));
    paintSlider($("retire"));
    paintSlider($("savepct"));
  }

  function commitKnob(id, n) {
    const el = $(id);
    if (!el) return;
    if (id === "savepct") {
      const ceilings = [40, 60, 100];
      let cap = ceilings[ceilings.length - 1];
      for (const c of ceilings) {
        if (n <= c) {
          cap = c;
          break;
        }
      }
      el.max = String(cap);
    }
    const min = parseFloat(el.min);
    const max = parseFloat(el.max);
    const step = parseFloat(el.step) || 1;
    let v = Math.min(max, Math.max(min, n));
    v = min + Math.round((v - min) / step) * step;
    v = Math.min(max, Math.max(min, v));
    el.value = String(Math.round(v * 1000) / 1000);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function fitSlider(id, value, ceilings) {
    const el = $(id);
    let max = ceilings[ceilings.length - 1];
    for (const c of ceilings) {
      if (value <= c) {
        max = c;
        break;
      }
    }
    el.max = String(max);
    el.value = String(Math.min(value, max));
  }

  function sliderLabel(el) {
    const val = parseFloat(el.value);
    if (el.id === "savepct") return trimNum(val) + "%";
    return String(Math.round(val));
  }

  function paintSlider(el) {
    if (!el) return;
    const min = parseFloat(el.min);
    const max = parseFloat(el.max);
    const val = parseFloat(el.value);
    const pct = max > min ? (val - min) / (max - min) : 0;
    const box = el.closest(".vrange");
    if (box) box.style.setProperty("--fill", String(pct));
    const out = $(el.id + "-out");
    if (!out || document.activeElement === out) return;
    out.value = sliderLabel(el);
  }

  let queued = false;
  let liveTimer = 0;
  function schedule() {
    clearTimeout(liveTimer);
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      render();
    });
  }

  function scheduleLive() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(schedule, 100);
  }

  function render() {
    let input;
    try {
      const raw = readRaw();
      if (document.activeElement && document.activeElement.id === "savepct") {
        raw.savePct = parseFloat($("savepct").value);
      }
      input = normalize(raw);
      // Spending is the life you have now, plus whatever change you typed.
      input = { ...input, annualSpend: planSpend(input) };
      const editing = document.activeElement;
      const skipFormat = editing && editing.classList && editing.classList.contains("money");
      applyNormalized(input, null);
    } catch (err) {
      $("path-note").textContent = "Could not read the inputs. " + (err && err.message ? err.message : "");
      return;
    }
    sweep(input);
    trace(input);
    scheduleSave(input);
  }

  function paintReadout(paths, input, check) {
    const cautious = paths.find((p) => p.key === "bad");
    const typical = paths.find((p) => p.key === "mid");
    const plan = input.annualSpend;
    const now = takeHome(input, 0, input.age + 1);
    const need = retireNeed(input, now.live);
    const lastYear = Math.max(0, input.retireAge - input.age - 1);
    const later = retireNeed(input, takeHome(input, lastYear, input.retireAge).live);
    $("burn-avg").textContent = money(plan);
    $("burn-mo").textContent = money(plan / 12) + " a month after tax, in today's dollars";
    const rows = [
      ["Salary", now.salary],
      [now.state > 0 ? "Federal and state income tax" : "Federal income tax", -(now.federal + now.state)],
      ["Payroll tax", -now.payroll],
      ["Into the 401(k)", -now.saved],
    ];
    if (now.other > 0) rows.push(["Saved outside the 401(k)", -now.other]);
    rows.push(["You live on now", now.live, "total"]);
    if (input.home === "own") {
      rows.push(["Less today's housing", -need.housingNow]);
      rows.push(["Plus the paid-off home", need.housingThen]);
    }
    const base = Math.round(need.need / 1000) * 1000;
    if (input.spendAdjust) {
      rows.push(["Same life in retirement", base, "total"]);
      rows.push(["Your change", input.spendAdjust]);
    }
    rows.push(["What you'll spend", plan, "total"]);
    const box = $("live-steps");
    box.innerHTML = "";
    rows.forEach(([label, v, total]) => {
      const row = document.createElement("div");
      row.className = "step" + (total ? " total" : "");
      const e = document.createElement("span");
      e.className = "expr";
      e.textContent = label;
      const val = document.createElement("span");
      val.className = "val";
      val.textContent = (v < 0 ? "− " : !total && label !== "Salary" ? "+ " : "") + money(Math.abs(v));
      row.append(e, val);
      box.appendChild(row);
    });
    if (lastYear > 0 && later.need - need.need > 2000) {
      const note = document.createElement("p");
      note.className = "hint";
      note.textContent = "If your spending grows with your raises, the life you have at " + (input.retireAge - 1) +
        " would take about " + money(Math.round(later.need / 1000) * 1000) + ".";
      box.appendChild(note);
    }

    const pct = Math.round(check.success * 100);
    const ok = check.success >= 0.9;
    $("burn-avg").classList.toggle("pos", ok);
    $("burn-avg").classList.toggle("neg", !ok);
    const card = $("stat-lasts");
    card.className = "surplus " + (ok ? "pos" : "neg");
    $("lasts-k").textContent = "Your money lasts to " + input.endAge + " in";
    $("lasts-v").textContent = (pct >= 100 ? "Over 99" : pct <= 0 ? "Under 1" : pct) + " of 100 markets";
    $("vs-at").textContent = "At " + input.retireAge;
    const body = $("vs-body");
    body.replaceChildren();
    [["Typical", typical], ["Bad 1 in 10", cautious]].forEach(([name, p]) => {
      const row = body.insertRow();
      row.insertCell().textContent = name;
      row.insertCell().textContent = moneyShort(p.nest);
      row.insertCell().textContent = p.depletedAge == null ? "Never" : "At " + ageLabel(p.depletedAge);
    });
    $("vs-note").textContent = "Spending " + money(plan) + " a year after tax, in today's dollars." +
      (ok ? " Up to " + money(cautious.burn) + " would last in 90 of 100." : "");
    const ways = [];
    if (!ok) {
      if (check.retireAt !== Infinity && check.retireAt != null) ways.push("retire at " + check.retireAt);
      if (check.saveAt != null && !check.saveCapped) ways.push("save " + Math.round(check.saveAt * 100) + "% of pay");
      ways.push("spend " + money(cautious.burn) + " a year");
    }
    $("ways").hidden = ok;
    $("ways").textContent = ok ? "" : "To last in 90 of 100: " + (ways.length > 1 ? ways.slice(0, -1).join(", ") + ", or " : "") + ways[ways.length - 1] + ".";
    const usualMatch = Math.round(input.matchRate * 100) === DEFAULTS.matchPct && trimNum(input.matchUp * 100) === String(DEFAULTS.matchUpPct);
    const split = contributionSplit(input, 0, input.age + 1);
    const most = contributionSplit({ ...input, savePct: 1 }, 0, input.age + 1).match;
    const missed = most - split.match;
    $("match-flag").hidden = missed < 1 && (!usualMatch || matchSeen);
    $("match-flag").textContent = missed >= 1 ? "You are leaving " + money(missed) + " a year of employer match behind."
      : "Counts a typical employer match, 4% of pay. Put yours in under You now.";
    answer("spend", money(plan) + " a year");
    answer("lasts", money(cautious.burn) + " a year", ok ? "pos" : "neg");
    answer("nest", moneyShort(cautious.nest));
    answer("you", input.age + ", " + moneyShort(input.salary) + ", " + names[input.state]);
    answer("then", input.home === "own" ? "Home paid off" : "Still renting");

    paths.forEach((p) => {
      $(p.key + "-burn").textContent = money(p.burn);
      $(p.key + "-nest").textContent = money(p.nest);
    });

    $("state-hint").textContent = stateSentence(input, cautious.taxShare);

    const year = cautious.points.find((pt) => Math.abs(pt.age - (input.age + 1)) < 0.02) || cautious.points[1];
    const savedNow = contributionSplit(input, 0, input.age + 1);
    $("year-now").textContent = money(input.balance);
    $("year-add").textContent = money(savedNow.total + savedNow.match);
    $("year-next").textContent = year ? money(year.balance) : "—";
    $("year-real").textContent = (cautious.real * 100).toFixed(1) + "%";
    $("year-compound").textContent = (cautious.compound * 100).toFixed(1) + "%";
    $("save-note").textContent = saveSentence(input, savedNow);
    $("tax-note").textContent = taxSentence(input, spendTax(input, cautious.taxShare), names[input.stateLater]);
  }

  function scheduleSave(input) {
    clearTimeout(frame);
    frame = setTimeout(() => {
      writeQuery(input);
    }, 200);
  }

  function writeQuery(input) {
    const params = new URLSearchParams();
    const map = [
      ["age", input.age, DEFAULTS.age],
      ["retire", input.retireAge, DEFAULTS.retireAge],
      ["end", input.endAge, DEFAULTS.endAge],
      ["bal", Math.round(input.balance), DEFAULTS.balance],
      ["sal", Math.round(input.salary), DEFAULTS.salary],
      ["pct", Math.round(input.savePct * 100), DEFAULTS.savePct],
      ["raise", trimNum(input.raise * 100), String(DEFAULTS.raisePct)],
      ["mega", input.mega ? "1" : "0", "0"],
      ["adj", Math.round(input.spendAdjust), DEFAULTS.spendAdjust],
      ["house", Math.round(input.housingMonth), DEFAULTS.housingMonth],
      ["osave", Math.round(input.otherSaveMonth), DEFAULTS.otherSaveMonth],
      ["home", input.home, DEFAULTS.home],
      ["carry", Math.round(input.ownCarry), DEFAULTS.ownCarry],
      ["ss", ssTyped ? Math.round(input.ssAnnual) : "", ""],
      ["ssage", input.ssAge, DEFAULTS.ssAge],
      ["infl", trimNum(input.inflation * 100), String(DEFAULTS.inflationPct)],
      ["r1", trimNum(input.avg * 100), String(DEFAULTS.avgPct)],
      ["swing", trimNum(input.vol * 100), String(DEFAULTS.volPct)],
      ["acct", input.account, DEFAULTS.account],
      ["file", input.filing, DEFAULTS.filing],
      ["match", trimNum(input.matchRate * 100), String(DEFAULTS.matchPct)],
      ["matchup", trimNum(input.matchUp * 100), String(DEFAULTS.matchUpPct)],
      ["st", input.state, DEFAULTS.state],
      ["st2", $("state-later").value, ""],
    ];
    map.forEach(([k, v, def]) => {
      if (String(v) !== String(def)) params.set(k, String(v));
    });
    const next = params.toString();
    const url = location.pathname + (next ? "?" + next : "") + location.hash;
    if (url !== location.pathname + location.search + location.hash) {
      history.replaceState(null, "", url);
    }
  }

  function onEdit(event) {
    const t = event.target;
    if (!(t instanceof HTMLElement) || !root.contains(t)) return;
    if (t.id === "match" || t.id === "match-up") matchSeen = true;
    // Clearing the box goes back to the estimate.
    if (t.id === "ss") ssTyped = t.value.trim() !== "";
    if (t.classList.contains("money") && event.type === "input") {
      formatMoneyLive(t);
    }
    if (t.type === "range") paintSlider(t);
    if (t.type === "range" && event.type === "input") {
      scheduleLive();
      return;
    }
    if (t.type === "range" && event.type === "change") {
      schedule();
      return;
    }
    if (t.classList.contains("money") && event.type === "input") {
      scheduleLive();
      return;
    }
    schedule();
  }

  function onBlur(event) {
    const t = event.target;
    if (t && t.id === "spend-adj") {
      t.value = signedText(signedNum(t.value));
      schedule();
      return;
    }
    if (!(t instanceof HTMLElement) || !t.classList.contains("money")) return;
    if (!t.value.trim()) return;
    setMoney(t.id, parseMoney(t.value));
    schedule();
  }

  root.addEventListener("input", onEdit);
  root.addEventListener("change", onEdit);
  root.addEventListener("blur", onBlur, true);
  const onPick = (event) => {
    const btn = event.target.closest("[data-account], [data-filing], [data-mega], [data-home]");
    if (!btn || !root.contains(btn)) return;
    const name = ["account", "filing", "mega", "home"].find((n) => btn.hasAttribute("data-" + n));
    setChoice(name, btn.getAttribute("data-" + name));
    schedule();
  };
  root.addEventListener("click", onPick);

  window.KnobNums.sliders(root);
  if (window.KnobNums) {
    window.KnobNums.bind({
      commit: commitKnob,
      paint: (id) => paintSlider($(id)),
    });
  }

  const copy = $("copy-link");
  const onCopy = async () => {
    writeQuery(normalize(readRaw()));
    const label = copy.textContent;
    try {
      await navigator.clipboard.writeText(location.href);
      copy.textContent = "Copied";
    } catch (err) {
      copy.textContent = "Copy failed";
    }
    setTimeout(() => {
      copy.textContent = label;
    }, 1400);
  };
  copy.addEventListener("click", onCopy);

  const observer = new ResizeObserver(() => redraw());
  observer.observe(chart.parentElement);
  function redraw() {
    if (lastPaths) drawPaths(chart, lastPaths.paths, lastPaths.input, hoverAge, $("legend"));
    else schedule();
    if ($("schedule").open) paintPlan();
  }

  function paintPlan() {
    if (!lastPlan) return;
    if (lastPlan.error) $("save-big").textContent = "That failed. " + lastPlan.error;
    else paintSave(lastPlan, conf, saveHover, $);
  }

  // A mouse reads an age by hovering, a finger by tapping.
  const readAges = (canvas, range, show) => {
    canvas.addEventListener("pointermove", (event) => event.pointerType === "mouse" && pick(event));
    canvas.addEventListener("pointerdown", pick);
    canvas.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && show(null));
    function pick(event) {
      const ages = range();
      if (!ages) return;
      const rect = canvas.getBoundingClientRect();
      show(barGeometry(rect.width, ages[0], ages[1]).ageOf(event.clientX - rect.left));
    }
  };
  readAges(chart, () => lastPaths && [lastPaths.input.age, lastPaths.input.endAge], (age) => {
    if (age === hoverAge) return;
    hoverAge = age;
    redraw();
  });
  readAges($("startChart"), () => lastPlan && !lastPlan.error && [lastPlan.input.age, lastPlan.input.retireAge - 1], (age) => {
    if (age === saveHover) return;
    saveHover = age;
    paintPlan();
  });
  const onSchedule = () => {
    if ($("schedule").open) requestAnimationFrame(paintPlan);
  };
  $("schedule").addEventListener("toggle", onSchedule);
  const onConf = (event) => {
    const pick = event.target.closest("[data-conf], [data-turn-mega]");
    if (!pick || !root.contains(pick)) return;
    if (pick.hasAttribute("data-conf")) {
      conf = Number(pick.getAttribute("data-conf")) || 0;
      root.querySelectorAll("[data-conf]").forEach((b) => b.setAttribute("aria-pressed", b === pick ? "true" : "false"));
      paintPlan();
    } else {
      setChoice("mega", "1");
      schedule();
    }
  };
  root.addEventListener("click", onConf);

  loadInitial();
  render();

  return () => {
    root.removeEventListener("input", onEdit);
    root.removeEventListener("change", onEdit);
    root.removeEventListener("blur", onBlur, true);
    root.removeEventListener("click", onPick);
    copy.removeEventListener("click", onCopy);
    observer.disconnect();
    root.removeEventListener("click", onConf);
    $("schedule").removeEventListener("toggle", onSchedule);
    clearTimeout(liveTimer);
    clearTimeout(frame);
  };

  function loadInitial() {
    const q = new URLSearchParams(location.search);
    // The house pages mark their links with share=1. Those settings are not for this page.
    const fromUrl = q.has("age") || q.has("bal") || q.has("adj") || q.has("retire") || (!q.has("share") && [...q.keys()].length > 0);
    try {
      OLD_STORAGE.forEach((k) => localStorage.removeItem(k));
    } catch (err) {
      /* private mode */
    }
    const src = fromUrl
      ? {
          age: q.get("age"),
          retireAge: q.get("retire"),
          endAge: q.get("end"),
          balance: q.get("bal"),
          salary: q.get("sal"),
          savePct: q.get("pct"),
          raisePct: q.get("raise"),
          mega: q.get("mega"),
          spendAdjust: q.get("adj"),
          ssAnnual: q.get("ss"),
          ssAge: q.get("ssage"),
          inflationPct: q.get("infl"),
          avgPct: q.get("r1"),
          volPct: q.get("swing"),
          belowPct: q.get("r2"),
          badPct: q.get("r3"),
          account: q.get("acct"),
          filing: q.get("file"),
          housingMonth: q.get("house"),
          otherSaveMonth: q.get("osave"),
          home: q.get("home"),
          ownCarry: q.get("carry"),
          matchPct: q.get("match"),
          matchUpPct: q.get("matchup"),
          state: q.get("st"),
          stateLater: q.get("st2"),
        }
      : {};
    ssTyped = dropEmpty(src).ssAnnual != null;
    const input = normalize({ ...DEFAULTS, ...dropEmpty(src) });
    $("state-later").value = src.stateLater && names[src.stateLater] ? src.stateLater : "";
    applyNormalized(input, null);
    setMoney("balance-amt", input.balance);
  }
}

// The yearly-reset plan runs in a worker. A newer input waits for the running one, and stale answers are dropped.
function makeSweeper(kind, compute, onDone) {
  let worker = null;
  let busy = false;
  let pending = null;
  let sent = null;
  const local = (input) => {
    setTimeout(() => {
      try {
        onDone({ input, ...compute(input) });
      } catch (err) {
        onDone({ input, error: String(err && err.message ? err.message : err) });
      }
    }, 0);
  };
  try {
    worker = new Worker(new URL("./start-worker.js?v=8", import.meta.url), { type: "module" });
  } catch (err) {
    worker = null;
  }
  const send = (input) => {
    busy = true;
    sent = input;
    worker.postMessage({ kind, input });
  };
  if (worker) {
    worker.onmessage = (event) => {
      busy = false;
      if (pending) {
        const next = pending;
        pending = null;
        send(next);
        return;
      }
      onDone(event.data);
    };
    worker.onerror = (event) => {
      if (event && event.preventDefault) event.preventDefault();
      worker = null;
      busy = false;
      // The one it was working on is lost too, so work out the newest here.
      const next = pending || sent;
      pending = null;
      if (next) local(next);
    };
  }
  return (input) => {
    if (!worker) {
      local(input);
      return;
    }
    if (busy) {
      pending = input;
      return;
    }
    send(input);
  };
}

const PLAN_FOR = [
  { name: "9 of 10 markets", short: "9 of 10" },
  { name: "3 of 4 markets", short: "3 of 4" },
  { name: "half of markets", short: "half" },
];

// One bar per age, first to last.
function barGeometry(w, first, last) {
  const padL = w < 420 ? 40 : 50;
  const padR = w < 420 ? 8 : 14;
  const slot = Math.max(1, w - padL - padR) / (last - first + 1);
  return {
    padL,
    padR,
    slot,
    xOf: (age) => padL + (age - first + 0.5) * slot,
    ageOf: (x) => Math.min(last, Math.max(first, first + Math.floor((x - padL) / slot))),
  };
}

/**
 * Both charts on this page: a bar for every age in a typical market, a dashed line for a worse one, and optionally a
 * thin line to compare. `key` lists what is drawn and doubles as the read-out when an age is picked.
 */
function drawBars(canvas, legend, { first, bars, dash, line, mark, labels, key, hover, note }) {
  const w = canvas.parentElement.clientWidth;
  const h = canvas.parentElement.clientHeight;
  if (w < 10 || h < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const [ink, muted, grid, card] = ["--ink", "--muted", "--line", "--card"].map(themeColor);
  const last = first + bars.length - 1;
  const g = barGeometry(w, first, last);
  const padT = 20;
  const padB = 22;
  const top = Math.max(1000, ...bars.map((b) => b.v), ...dash.filter((v) => v != null), ...(line || []));
  const step = niceCeil(top / 4);
  const rows = Math.max(2, Math.ceil(top / step - 1e-9));
  const yOf = (v) => padT + (1 - v / (step * rows)) * (h - padT - padB);
  const base = yOf(0);

  ctx.font = "11px system-ui, sans-serif";
  ctx.lineWidth = 1;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= rows; i++) {
    ctx.strokeStyle = grid;
    ctx.beginPath();
    ctx.moveTo(g.padL, yOf(i * step));
    ctx.lineTo(w - g.padR, yOf(i * step));
    ctx.stroke();
    ctx.fillStyle = muted;
    ctx.fillText(i === 0 ? "$0" : moneyShort(i * step), g.padL - 6, yOf(i * step));
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const placed = [];
  const tick = (age) => {
    const x = g.xOf(age);
    if (placed.some((px) => Math.abs(px - x) < 20)) return;
    placed.push(x);
    ctx.fillText(String(age), x, h - padB + 6);
  };
  tick(first);
  tick(last);
  const every = last - first > 40 ? 10 : 5;
  for (let a = Math.ceil(first / every) * every; a < last; a += every) tick(a);

  const bw = Math.max(1.5, Math.min(18, g.slot * 0.72));
  bars.forEach((b, i) => {
    if (b.v <= 0) return;
    ctx.globalAlpha = hover === first + i ? 1 : b.alpha;
    ctx.fillStyle = b.color;
    ctx.fillRect(g.xOf(first + i) - bw / 2, yOf(b.v), bw, base - yOf(b.v));
  });
  ctx.globalAlpha = 1;

  const stroke = (values, color, width, pattern) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(pattern);
    ctx.lineJoin = "round";
    ctx.beginPath();
    values.forEach((v, i) => {
      if (v != null) ctx[i && values[i - 1] != null ? "lineTo" : "moveTo"](g.xOf(first + i), yOf(v));
    });
    ctx.stroke();
    ctx.restore();
  };
  if (line) stroke(line, ink, 1.4, []);
  stroke(dash, themeColor("--rent"), 2.2, [6, 4]);
  if (mark != null) {
    const x = g.xOf(mark) - g.slot / 2;
    ctx.save();
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = muted;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, base);
    ctx.stroke();
    ctx.restore();
  }
  if (hover != null) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(g.xOf(hover), padT);
    ctx.lineTo(g.xOf(hover), base);
    ctx.stroke();
  }

  // Labels sit on the chart, and move up or down rather than cover each other.
  const boxes = [];
  labels.forEach((lb) => {
    ctx.font = "650 11px system-ui, sans-serif";
    const tw = ctx.measureText(lb.text).width;
    const x0 = Math.max(g.padL + 2, Math.min(g.xOf(lb.age) - tw / 2, w - g.padR - tw - 2));
    for (const dy of [0, -14, 14, -28, 28]) {
      const box = { x: x0 - 2, y: (lb.v == null ? 2 : yOf(lb.v) - 18) + dy, w: tw + 4, h: 14 };
      if (box.y < 0 || box.y + box.h > base) continue;
      if (boxes.some((b) => box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h)) continue;
      boxes.push(box);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = card;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.roundRect(box.x - 2, box.y - 1, box.w + 4, box.h + 1, 4);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = lb.color || ink;
      ctx.fillText(lb.text, x0, box.y + 1);
      break;
    }
  });

  legend.replaceChildren();
  if (hover != null) legend.append(Object.assign(document.createElement("span"), { textContent: "At " + hover }));
  key.forEach((k) => {
    const item = document.createElement("span");
    const swatch = document.createElement("i");
    swatch.className = k.kind || "";
    swatch.style[k.kind === "dash" ? "color" : "background"] = k.color;
    item.append(swatch, k.name + (hover == null ? "" : ": " + k.at(hover - first)));
    legend.append(item);
  });
  canvas.setAttribute("aria-label", note);
}

function themeColor(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Your balance at every age: it builds until you retire, then you live on it. */
function drawPaths(canvas, paths, input, hover, legend) {
  const typical = paths.find((p) => p.key === "mid");
  const bad = paths.find((p) => p.key === "bad");
  const years = Array.from({ length: input.endAge - input.age + 1 }, (_, i) => input.age + i);
  const mid = years.map((age) => balanceAt(typical, age));
  const low = years.map((age) => balanceAt(bad, age));
  const [green, warm] = ["--good", "--rent"].map(themeColor);
  const labels = [{ age: input.retireAge, text: "Retire at " + input.retireAge }];
  if (bad.depletedAge != null) labels.push({ age: (input.retireAge + 2 * bad.depletedAge) / 3, v: 1.15 * balanceAt(bad, input.retireAge), text: "Bad market: gone at " + ageLabel(bad.depletedAge), color: warm });
  if (typical.depletedAge != null) labels.push({ age: typical.depletedAge, v: 0, text: "Typical: gone at " + ageLabel(typical.depletedAge), color: green });
  drawBars(canvas, legend, {
    first: input.age,
    bars: years.map((age, i) => ({ v: mid[i], color: green, alpha: age < input.retireAge ? 0.75 : 0.42 })),
    // Once it is gone the line stops.
    dash: low.map((v, i) => (i && v <= 0.5 && low[i - 1] <= 0.5 ? null : v)),
    mark: input.retireAge,
    labels,
    hover,
    key: [
      { name: "Typical market", color: green, kind: "bar", at: (i) => moneyShort(mid[i]) },
      { name: "Bad 1 in 10", color: warm, kind: "dash", at: (i) => moneyShort(low[i]) },
    ],
    note: "Your balance from " + input.age + " to " + input.endAge + ". " + [["Typical market", typical], ["Bad 1 in 10", bad]]
      .map(([name, p]) => name + (p.depletedAge == null ? " lasts" : " runs out at " + ageLabel(p.depletedAge))).join(". ") + ".",
  });
}

function balanceAt(path, age) {
  const pts = path.points;
  const i = pts.findIndex((pt) => pt.age >= age - 0.01);
  return i < 0 ? pts[pts.length - 1].balance : pts[i].balance;
}

function pctText(v) {
  const p = v * 100;
  return (p >= 10 || Math.abs(p - Math.round(p)) < 0.05 ? String(Math.round(p)) : p.toFixed(1)) + "%";
}

function payPct(v) {
  const p = Math.round(v * 1000) / 10;
  return (Number.isInteger(p) ? String(p) : p.toFixed(1)) + "%";
}

// First age from which a plan needs nothing more, or null.
function stopAge(rows) {
  const i = rows.findIndex((r, j) => rows.slice(j).every((x) => !x.over && x.payShare === 0));
  return i < 0 ? null : rows[i].age;
}

/**
 * Each year's amount is read from 2,000 futures, so it wobbles a point or two from year to year. The chart and
 * schedule use a 5-year average, narrowing at the ends so this year's amount is exactly this year's. Once a plan
 * can stop, it stays at zero.
 */
function smoothRows(rows) {
  const n = rows.length;
  const stop = stopAge(rows);
  return rows.map((r, i) => {
    if (r.over || (stop != null && r.age >= stop)) return r;
    const w = Math.min(2, i, n - 1 - i);
    let saved = 0;
    let share = 0;
    let pay = 0;
    let cnt = 0;
    for (let d = -w; d <= w; d++) {
      const x = rows[i + d];
      if (x.over) continue;
      saved += x.saved;
      share += x.share || 0;
      pay += x.payShare;
      cnt += 1;
    }
    return { ...r, saved: saved / cnt, share: share / cnt, payShare: pay / cnt };
  });
}

/** How much to save: this year's amount for the chosen plan, then a schedule for typical and below-average markets. */
function paintSave(res, conf, hover, $) {
  const input = res.input;
  const plan = res.plans[conf] || res.plans[0];
  const typ = smoothRows(plan.typical);
  const rough = smoothRows(plan.rough);
  const you = res.you;
  const now = plan.typical[0];
  const limit = input.mega ? "401(k) and mega backdoor" : "401(k)";
  const stop = stopAge(plan.typical);
  const stopRough = stopAge(plan.rough);

  // The answer: this year's amount.
  const big = $("save-big");
  const sub = $("save-sub");
  const pathLine = $("save-path");
  const banner = $("start-empty");
  if (now.over) {
    big.classList.add("over");
    big.textContent = "More than the " + limit + " takes";
    sub.textContent = "Even the limit is not enough. You save " + money(you[0].saved) + " now (" + payPct(you[0].payShare) + " of pay).";
    pathLine.textContent = "";
    banner.hidden = !!input.mega;
    banner.innerHTML = input.mega ? "" : 'The mega backdoor raises the limit to $72,000. <button type="button" data-turn-mega="1">Try it</button>';
  } else {
    banner.hidden = true;
    big.classList.remove("over");
    big.innerHTML = money(now.saved) + '<span class="save-unit"> this year</span>';
    sub.textContent = payPct(now.payShare) + " of pay. You save " + money(you[0].saved) + " now.";
    const at = (rows, age) => rows.find((r) => r.age === age);
    const marks = [input.age + 10, input.age + 20].filter((a) => a < input.retireAge && (stop == null || a < stop));
    let text = "Typical markets: " + marks.map((a) => "about " + money(Math.round(at(typ, a).saved / 500) * 500) + " at " + a).join(", ");
    text += stop != null ? (marks.length ? ", then " : "") + "nothing from " + stop + "." : (marks.length ? ", " : "") + "saving until " + input.retireAge + ".";
    const roughFit = rough.filter((r) => !r.over);
    const roughOver = plan.rough.find((r) => r.over);
    if (roughFit.length) {
      const peak = roughFit.reduce((m, r) => (r.saved > m.saved ? r : m), roughFit[0]);
      text += " Below average: up to " + money(Math.round(peak.saved / 500) * 500) + " a year around " + peak.age +
        (roughOver ? ", and past the limit from " + roughOver.age : stopRough != null ? ", nothing from " + stopRough : "") + ".";
    }
    pathLine.textContent = text;
  }

  paintPlanTable(res, conf, $, typ, rough);

  const [green, warm, ink] = ["--good", "--rent", "--ink"].map(themeColor);
  const amount = (r) => (r.over ? "over the limit" : r.saved > 0 ? moneyShort(r.saved) : "nothing");
  const labels = [];
  if (now.over) labels.push({ age: input.age + (input.retireAge - input.age) / 3, v: typ[0].saved, text: "The limit, not enough", color: warm });
  else labels.push({ age: input.age, v: now.saved, text: "Save " + moneyShort(now.saved) + " now", color: green });
  if (stop != null) labels.push({ age: stop, v: 0, text: "Can stop at " + stop, color: green });
  labels.push({ age: input.retireAge - 1, v: you[you.length - 1].saved, text: "What you save now", color: ink });
  const key = [];
  if (typ.some((r) => !r.over)) key.push({ name: "Typical market", color: green, kind: "bar", at: (i) => amount(typ[i]) });
  if (typ.some((r) => r.over)) key.push({ name: "Limit, not enough", color: warm, kind: "bar", at: (i) => (typ[i].over ? moneyShort(typ[i].saved) : "no") });
  if (rough.some((r) => !r.over)) key.push({ name: "Weak market, 1 in 4", color: warm, kind: "dash", at: (i) => amount(rough[i]) });
  key.push({ name: "What you save now", color: ink, at: (i) => moneyShort(you[i].saved) });
  drawBars($("startChart"), $("start-legend"), {
    first: input.age,
    bars: typ.map((r, i) => ({ v: r.saved, color: r.over ? warm : green, alpha: r.over ? 0.45 : i === 0 ? 1 : 0.62 })),
    dash: rough.map((r) => (r.over ? null : r.saved)),
    line: you.map((r) => r.saved),
    labels,
    hover,
    key,
    note: big.textContent + ". " + pathLine.textContent,
  });
}

function paintPlanTable(res, conf, $, typ, rough) {
  const input = res.input;
  const spec = PLAN_FOR[conf] || PLAN_FOR[0];
  const plan = res.plans[conf] || res.plans[0];
  const lead = $("plan-lead");
  const table = $("plan-table");
  lead.textContent = "Save this year's amount, then check again next year. Each amount lasts in " + spec.name + " from the balance you would have then." +
    (input.matchRate * input.matchUp > 0 ? " Your employer's match comes on top. Even once you can stop, saving enough to get it is free money." : "");
  const none = plan.typical.every((r) => r.over) && plan.rough.every((r) => r.over);
  table.hidden = none;
  if (none) lead.textContent = "No year fits under the limit. Retire later, spend less, or try the mega backdoor.";
  const ages = [input.age];
  for (let a = Math.ceil((input.age + 1) / 5) * 5; a < input.retireAge; a += 5) ages.push(a);
  if (ages[ages.length - 1] !== input.retireAge - 1 && input.retireAge - 1 > input.age) ages.push(input.retireAge - 1);
  const stop = stopAge(plan.typical);
  answer("schedule", plan.typical[0].over ? "Over the limit" : money(Math.round(plan.typical[0].saved / 100) * 100) + " this year", plan.typical[0].over ? "neg" : "");

  const cell = (r) => {
    if (!r) return "—";
    if (r.over) return '<span class="none">over the limit</span>';
    if (r.payShare === 0) return '<span class="zero">$0, stop</span>';
    return money(Math.round(r.saved / 100) * 100);
  };
  const head = "<thead><tr><th>Age</th><th>Save, typical markets</th><th class=\"hide-sm\">Of take-home</th>" +
    '<th class="hide-sm">Balance then</th><th>Save, below average</th></tr></thead>';
  const body = ages.map((a) => {
    const i = a - input.age;
    const t = (a === input.age ? plan.typical : typ)[i];
    const r = (a === input.age ? plan.rough : rough)[i];
    return (a === input.age ? '<tr class="you">' : "<tr>") + "<td>" + (a === input.age ? a + ", now" : a) + (stop === a ? '<span class="sub">can stop</span>' : "") +
      '</td><td class="later">' + cell(t) + '</td><td class="hide-sm">' + (t && !t.over && t.share != null ? pctText(t.share) : "—") +
      '</td><td class="hide-sm">' + (t ? moneyShort(t.balance) : "—") + "</td><td>" + cell(r) + "</td></tr>";
  }).join("");
  table.innerHTML = head + "<tbody>" + body + "</tbody>";
}

function dropEmpty(src) {
  const out = {};
  Object.entries(src).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== "") out[k] = v;
  });
  return out;
}

// A signed dollar amount: "-10k", "−10,000", "+5000".
function signedNum(s) {
  const text = String(s == null ? "" : s).trim().replace(/[−–]/g, "-");
  const neg = /^-/.test(text);
  let n = parseFloat(text.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n)) return 0;
  if (/k\s*$/i.test(text)) n *= 1000;
  return neg ? -n : n;
}

function signedText(n) {
  if (!n) return "0";
  return (n < 0 ? "−" : "+") + Math.round(Math.abs(n)).toLocaleString("en-US");
}

function parseMoney(s) {
  const n = parseFloat(String(s).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function setMoney(id, n) {
  const el = document.getElementById(id);
  if (!el) return;
  if (document.activeElement === el) return;
  el.value = formatNumber(Math.max(0, n));
}

function formatNumber(n) {
  return Math.round(n).toLocaleString("en-US");
}

function formatMoneyLive(el) {
  const digits = el.value.replace(/[^\d]/g, "");
  if (!digits) {
    el.value = "";
    return;
  }
  el.value = Number(digits).toLocaleString("en-US");
}

function money(n) {
  return "$" + Math.round(n).toLocaleString("en-US");
}

function saveSentence(input, split) {
  const pct = trimNum(Math.round(input.savePct * 100));
  let text = "This year " + money(split.total) + " goes into the 401(k)";
  if (split.pre > 0 && split.roth > 0) {
    text += ", " + money(split.pre) + " pre-tax and " + money(split.roth) + " Roth";
  } else if (split.pre === 0) {
    text += " as Roth";
  } else {
    text += " pre-tax";
  }
  if (split.want > split.payUsed + 1) {
    text += ". " + pct + "% of " + money(split.salary) + " is " + money(split.want) + ", over the limit";
  }
  if (split.roth > 0) {
    text += ". Roth is paid with taxed pay: at your " + Math.round(split.taxRate * 100) + "% marginal rate, a dollar of pay puts " +
      money(100 * (1 - split.taxRate)).replace("$", "") + " cents in";
  }
  if (split.match > 0) text += ". Your employer adds " + money(split.match);
  return text + ".";
}

// What the state you retire in takes from a year of spending.
function stateSentence(input, share) {
  const name = window.StateRetire.NAMES[input.stateLater];
  const state = spendTax(input, share).steady.bill.state;
  if (state >= 50) return name + " would take about " + money(Math.round(state / 100) * 100) + " a year.";
  return name + " would take nothing from this plan.";
}

function taxSentence(input, tax, place) {
  const steady = tax.steady;
  const share = tax.share;
  let text =
    "Keeping " +
    money(input.annualSpend) +
    " takes a " +
    money(steady.withdrawal) +
    " withdrawal once Social Security has started. ";
  if (share > 0.001 && share < 0.999) {
    text += money(steady.withdrawal * share) + " of that is pre-tax. ";
  } else if (share <= 0.001) {
    text += "That withdrawal is Roth. ";
  }
  if (steady.bill.total < 1) {
    text += "Income tax that year is about zero.";
  } else {
    text +=
      "Tax is about " +
      money(steady.bill.total) +
      " (" +
      money(steady.bill.federal) +
      " federal, " +
      money(steady.bill.state) +
      " " + place + ").";
  }
  if (tax.before) {
    text +=
      " Before " +
      input.ssAge +
      ", the withdrawal is " +
      money(tax.before.withdrawal) +
      " and tax is about " +
      money(tax.before.bill.total) +
      ".";
  }
  return text;
}

function moneyShort(n) {
  const v = Math.abs(n);
  if (v >= 1000000) {
    const m = v / 1000000;
    const body = m >= 10 || Math.abs(m - Math.round(m)) < 0.05 ? String(Math.round(m)) : m.toFixed(1);
    return "$" + body + "M";
  }
  if (v >= 10000) return "$" + Math.round(v / 1000) + "k";
  if (v >= 1000) return "$" + (v / 1000).toFixed(v >= 1000 ? 0 : 1) + "k";
  return "$" + Math.round(v);
}

function trimNum(n) {
  const x = Math.round(Number(n) * 10) / 10;
  return String(x);
}

function ageLabel(age) {
  return String(Math.floor(age));
}

function niceCeil(v) {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

function decadeFloor(v) {
  const exp = Math.floor(Math.log10(Math.max(v, 1000)));
  return 10 ** exp;
}

function decadeCeiling(v) {
  const exp = Math.ceil(Math.log10(Math.max(v * 1.08, 10)));
  return 10 ** exp;
}

function logTicks(floor, max) {
  const ticks = [];
  let v = decadeFloor(floor);
  while (v <= max * 1.001 && ticks.length < 6) {
    if (v >= floor * 0.99) ticks.push(v);
    v *= 10;
  }
  if (ticks.length === 0) ticks.push(floor, max);
  return ticks;
}

boot(document);
