import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Home, Handshake, BedDouble, Info, Save, FilePlus2, FolderOpen, Download, Lock, Trash2,
  CheckCircle2, AlertTriangle, XCircle, Lightbulb, ChevronDown, ChevronUp, Users, Layers, FileText, ClipboardList, Calculator, MapPin, Search, ExternalLink, Loader2, HelpCircle, X, Plus,
} from "lucide-react";
import {
  analyze, whatItTakes, refiPlan, num, fmt$, pct, EXPENSE_ITEMS, CAPEX_ITEMS, FURNISH_RATES, MGMT_PER_ROOM, TARGETS, DEAL_TYPES,
  MF_USES, MF_EXPENSES, mfDefault,
} from "./calc.js";
import { buildScope, buildPunch, buildRehab, openPrintable, projectFacts } from "./docs.js";

// Hobknob's Deal Analyzer (Hobknob Co-Living Academy). Students type the property facts, the app does the rest.
// No property-data APIs: nothing here bills anyone per lookup.

const BRAND = "#4c9a31"; // the logo green (#6cbb4a), deepened so white button text stays readable
const DRAFT_KEY = "academy.draft.v1";
const DEALS_KEY = "academy.deals.v1";
const PASS_KEY = "academy.pass.v1";
const TRIAL_KEY = "academy.trial.v1";       // trial end time, so an offline visit after it still locks
const JOIN_URL = "https://www.learncoliving.com";
// Trial end as shown to people: the last full day, in Eastern time.
const trialLastDay = (endsAt) => new Date(new Date(endsAt).getTime() - 1).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });
const trialDaysLeft = (endsAt) => Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 86400000));
const MAX_ROOMS = 15, MAX_UNITS = 10;

const store = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off: still works for this visit */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

const newDeal = () => ({
  name: "", address: "", dealType: "buy", model: "coliving",
  beds: "", baths: "", sqft: "", bathsAfter: "",
  roomCount: 5, unitCount: 2,
  rooms: Array.from({ length: 5 }, () => ({ rent: "", owner: false })),
  units: Array.from({ length: 2 }, () => ({ rent: "", owner: false })),
  occupancy: 95, otherIncome: "", wholeHouseRent: "",
  price: "", ltv: 80, hackLtv: 96.5, miPct: 0.55, financeReno: false, rate: 7, term: 30, closing: 7000,
  taxMode: 0, taxPct: 1.85, taxMonthly: "", insMode: 0, insPct: 1.2, insMonthly: "", arv: "",
  creativeMode: "subto", stBalance: "", stPayment: "", stEscrowed: true, stRate: "", stYearsLeft: "", stCashToSeller: "", stArrears: "",
  stCarry: "", stCarryRate: 0, stCarryYears: 10, sfDown: "", sfRate: 0, sfAmort: 30, sfBalloon: 0,
  furnish: { bedrooms: "", bathrooms: "", kitchens: "", laundry: "", living: "", dining: "", sqft: "", hire: false }, furnishOverride: "",
  capex: {}, monthsToRent: 1, otherUpfront: "",
  expenses: Object.fromEntries(EXPENSE_ITEMS.map(([k, , v]) => [k, v])), mgmtPerRoom: MGMT_PER_ROOM.toFixed(2), selfManage: false,
  appreciation: 3, landPct: 20, taxRate: 24, targetCoc: 15, currentHousing: "", notes: "",
  docs: { ownerName: "", ownerPhone: "", ownerEmail: "", contractor: "" },
  lender: "bank", hmPurchasePct: 90, hmRehabPct: 100, hmRate: 12, hmPoints: 2, hmMonths: 12, hmRollCosts: false,
  hmSetupFunding: "cash", slAmount: "", slRate: 10, slYears: 5, slIO: false, slPayAtRefi: true,
  refiType: "dscr", refiKind: "cashout", rtLtv: 80, rtRate: 7.25, refiLtv: 75, refiRate: 7.5, refiYears: 30, refiCostPct: 3, pmAmount: "", pmRate: 10, pmYears: 30, pmIO: false,
  // Multifamily: 1 = a single house. 2 or more turns on the unit mix (Brian, Nov 2026).
  buildingUnits: 1, mix: [], mfUtilities: "furnished", mfExp: {}, capRate: "", mfBalloon: 7,
});
const MAX_BUILDING_UNITS = 200, MAX_MIX_ROWS = 8;
const mixRow = (use, count, beds) => ({ label: "", count, use, beds, rent: "", tradRent: "", live: false });
// The first unit mix for a building, from the rental model picked in step 1.
const startMix = (model, n) => model === "private" ? [mixRow("private", n, 1)]
  : model === "hybrid" ? [mixRow("coliving", Math.ceil(n / 2), 3), ...(Math.floor(n / 2) > 0 ? [mixRow("private", Math.floor(n / 2), 1)] : [])]
  : [mixRow("coliving", n, 3)];
const mfExpDefaults = (n) => Object.fromEntries(MF_EXPENSES.map(([k]) => [k, String(mfDefault(k, n))]));

// A saved deal from an older version may name a deal type that no longer exists. Fall back to Buy & Convert.
const cleanDeal = (saved) => {
  const merged = { ...newDeal(), ...(saved || {}) };
  if (!DEAL_TYPES[merged.dealType]) merged.dealType = "buy";
  return merged;
};

// ---------- small UI pieces ----------
const Tip = ({ text }) => {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(false)} className="text-slate-400 hover:text-slate-700" aria-label="More info">
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && <span className="absolute left-1/2 top-5 z-30 w-64 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-2.5 text-[11.5px] font-normal normal-case leading-snug tracking-normal text-slate-700 shadow-lg">{text}</span>}
    </span>
  );
};
const Field = ({ label, hint, tip, children, className = "" }) => (
  <label className={`block ${className}`}>
    <span className="mb-1 flex items-center justify-between gap-2">
      <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-700">{label}{tip && <Tip text={tip} />}</span>
      {hint && <span className="text-[10.5px] text-slate-500">{hint}</span>}
    </span>
    {children}
  </label>
);
// A figured number shown in a field slot (not typed in).
const Shown = ({ label, hint, value }) => (
  <div>
    <span className="mb-1 flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">{label}</span>
      {hint && <span className="text-[10.5px] text-slate-500">{hint}</span>}
    </span>
    <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold tabular-nums text-slate-900">{value}</div>
  </div>
);
const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";
const Money = ({ value, onChange, placeholder = "0" }) => (
  <div className="relative">
    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">$</span>
    <input inputMode="decimal" className={`${inputCls} pl-6`} value={value ?? ""} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))} />
  </div>
);
const Num = ({ value, onChange, placeholder = "0", suffix }) => (
  <div className="relative">
    <input inputMode="decimal" className={`${inputCls} ${suffix ? "pr-10" : ""}`} value={value ?? ""} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))} />
    {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">{suffix}</span>}
  </div>
);
const Text = ({ value, onChange, placeholder }) => (
  <input className={inputCls} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
);
const Chips = ({ value, onChange, opts }) => (
  <div className="flex flex-wrap gap-1.5">
    {opts.map(([v, l]) => (
      <button key={String(v)} type="button" onClick={() => onChange(v)}
        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${value === v ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}>{l}</button>
    ))}
  </div>
);
const Check = ({ checked, onChange, children }) => (
  <label className="flex cursor-pointer items-start gap-2 text-[12.5px] text-slate-700">
    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{children}</span>
  </label>
);
const Card = ({ n, title, sub, children, right }) => (
  <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-800">
          {n && <span className="flex h-6 w-6 items-center justify-center rounded-full text-[12px] text-white" style={{ background: BRAND }}>{n}</span>}
          {title}
        </h2>
        {sub && <p className="mt-1 text-[12.5px] leading-snug text-slate-600">{sub}</p>}
      </div>
      {right}
    </div>
    {children}
  </section>
);
const Stat = ({ label, value, sub, tone = "default", big }) => {
  const color = tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-rose-600" : tone === "warn" ? "text-amber-600" : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
      <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-600">{label}</div>
      <div className={`font-mono ${big ? "text-2xl" : "text-lg"} font-bold tabular-nums ${color}`}>{value}</div>
      {sub && <div className="text-[11px] leading-snug text-slate-600">{sub}</div>}
    </div>
  );
};
const Row = ({ label, value, strong, muted }) => (
  <div className={`flex items-center justify-between gap-3 py-1 text-[13px] ${strong ? "border-t border-slate-200 pt-1.5 font-bold text-slate-900" : muted ? "text-slate-500" : "text-slate-700"}`}>
    <span>{label}</span><span className="font-mono tabular-nums">{value}</span>
  </div>
);

// Cash-on-cash in plain English. Over 100% is real: the cash flow pays back all the cash in within a
// year. With no cash left in the deal the return is infinite, shown as the infinity sign.
const INF = "\u221E";
const INF_BIG = <span className="font-sans text-[1.7em] font-bold leading-none">{INF}</span>;
// Cash-on-cash after the hard money is paid off. Same card in step 6 and in the results column.
const RefiCocStat = ({ refi, big }) => {
  const back = refi.cashLeftIn <= -1 ? ` plus ${fmt$(Math.abs(refi.cashLeftIn))}` : "";
  return <Stat label="Cash-on-cash" big={big} value={refi.cashLeftIn <= 0 ? (refi.cashFlow > 0 ? INF_BIG : "--") : pct(refi.coc)}
    sub={refi.cashLeftIn <= 0
      ? (refi.cashFlow > 0 ? `Infinite return. You got back all your cash${back}, so the cash flow is pure return.` : `You got back all your cash${back}, but it loses money every month.`)
      : refi.coc >= 100 ? `Yes, over 100% is possible. On ${fmt$(refi.cashLeftIn)} left in, the cash flow pays it back within ${Math.max(1, Math.ceil(refi.cashLeftIn / refi.cashFlow))} months.` : `on ${fmt$(refi.cashLeftIn)} left in the deal`}
    tone={refi.cashFlow <= 0 ? "bad" : refi.cashLeftIn <= 0 || refi.coc >= TARGETS.cocSolid ? "good" : refi.coc > 0 ? "warn" : "bad"} />;
};
function cocView(coc, cashIn, cashFlow, monthsBack) {
  if (cashIn <= 0) {
    if (cashFlow > 0) return { value: INF_BIG, sub: "Infinite return. None of your own cash is left in the deal, so every dollar of cash flow is pure return.", tone: "good" };
    return { value: "--", sub: "No cash in, but it loses money every month.", tone: "bad" };
  }
  if (coc != null && coc >= 100) return { value: pct(coc), sub: `Yes, over 100% is possible. The cash flow pays back all ${fmt$(cashIn)} you put in within ${Math.max(1, Math.ceil(monthsBack))} months.`, tone: "good" };
  return { value: pct(coc), sub: "yearly cash flow / cash in", tone: null };
}

// ---------- passcode gate ----------
function Gate({ onUnlock, expired }) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [ended, setEnded] = useState(!!expired);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) {
        store.set(PASS_KEY, code.trim());
        if (j.tier === "trial") store.set(TRIAL_KEY, j.endsAt); else store.del(TRIAL_KEY);
        onUnlock(j);
      } else if (j.expired) { setEnded(true); setCode(""); setMsg(""); }
      else setMsg(j.error || "That passcode did not work. Check the course for the current one.");
    } catch { setMsg("Could not reach the server. Check your connection and try again."); }
    setBusy(false);
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <img src="/academy-logo.png" alt="Hobknob Co-Living Academy" className="mx-auto h-20 w-auto" />
        <h1 className="mt-4 text-lg font-bold text-slate-900">Hobknob's Deal Analyzer</h1>
        {ended ? (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left">
            <div className="text-[14px] font-bold text-emerald-900">Your free trial has ended</div>
            <p className="mt-1 text-[12.5px] leading-snug text-emerald-900">Thanks for trying the analyzer. Join the Hobknob Co-Living Academy to keep using it. Any deals you saved are still in this browser.</p>
            <a href={JOIN_URL} target="_blank" rel="noopener" className="mt-3 block w-full rounded-lg px-4 py-2.5 text-center text-sm font-bold text-white" style={{ background: BRAND }}>Join the Academy</a>
          </div>
        ) : null}
        <p className="mt-3 text-[13px] text-slate-600">{ended ? "Already a student? Enter your course passcode." : "For Hobknob Co-Living Academy students. Enter the passcode from your course."}</p>
        <div className="relative mt-4">
          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className={`${inputCls} pl-9`} type="password" autoComplete="off" autoCapitalize="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Passcode" />
        </div>
        {msg && <div className="mt-2 text-[12px] text-rose-600">{msg}</div>}
        <button disabled={busy || !code.trim()} className="mt-4 w-full rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50" style={{ background: BRAND }}>{busy ? "Checking..." : "Open the analyzer"}</button>
      </form>
    </div>
  );
}

// ---------- main ----------
export default function App() {
  const [unlocked, setUnlocked] = useState(null); // null = checking a saved passcode
  const [trialEnds, setTrialEnds] = useState(null); // ISO time the trial passcode stops working, or null for students
  const [expired, setExpired] = useState(false);
  const endTrial = () => { store.del(PASS_KEY); store.del(TRIAL_KEY); setTrialEnds(null); setExpired(true); setUnlocked(false); };
  useEffect(() => {
    const saved = store.get(PASS_KEY, "");
    if (!saved) { setUnlocked(false); return; }
    fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: saved }) })
      .then((r) => r.json().then((j) => ({ ok: r.ok && j.ok, j })).catch(() => ({ ok: false, j: {} })))
      .then(({ ok, j }) => {
        if (j.expired) return endTrial();
        if (!ok) { store.del(PASS_KEY); store.del(TRIAL_KEY); setUnlocked(false); return; }
        if (j.tier === "trial") { store.set(TRIAL_KEY, j.endsAt); setTrialEnds(j.endsAt); } else store.del(TRIAL_KEY);
        setUnlocked(true);
      })
      .catch(() => {
        // Offline with a passcode that worked before: let them keep working, unless it was a trial that has ended.
        const ends = store.get(TRIAL_KEY, null);
        if (ends && Date.now() >= new Date(ends).getTime()) return endTrial();
        setTrialEnds(ends); setUnlocked(true);
      });
  }, []);
  // A trial user with the analyzer open when the trial ends gets locked out right then.
  useEffect(() => {
    if (!unlocked || !trialEnds) return;
    const id = setInterval(() => { if (Date.now() >= new Date(trialEnds).getTime()) endTrial(); }, 60000);
    return () => clearInterval(id);
  }, [unlocked, trialEnds]);
  if (unlocked === null) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading...</div>;
  if (!unlocked) return <Gate expired={expired} onUnlock={(j) => { setExpired(false); setTrialEnds(j && j.tier === "trial" ? j.endsAt : null); setUnlocked(true); }} />;
  return <Analyzer trialEnds={trialEnds} onLock={() => { store.del(PASS_KEY); store.del(TRIAL_KEY); setTrialEnds(null); setUnlocked(false); }} />;
}

function Analyzer({ onLock, trialEnds }) {
  const [d, setD] = useState(() => cleanDeal(store.get(DRAFT_KEY, {})));
  const [deals, setDeals] = useState(() => store.get(DEALS_KEY, []));
  const [showSaved, setShowSaved] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [showFurnish, setShowFurnish] = useState(false);
  const [showCapex, setShowCapex] = useState(false);
  const [showFive, setShowFive] = useState(true);
  const [fillRooms, setFillRooms] = useState(""); // the "same rent for every room" box remembers what is typed
  useEffect(() => { store.set(DRAFT_KEY, d); }, [d]);

  const set = (k, v) => setD((p) => ({ ...p, [k]: v }));
  const setIn = (group, k, v) => setD((p) => ({ ...p, [group]: { ...(p[group] || {}), [k]: v } }));
  const type = d.dealType, model = d.model;
  const showRooms = model === "coliving" || model === "hybrid";
  const showUnits = model === "private" || model === "hybrid";

  const resize = (key, countKey, n, max) => setD((p) => {
    const c = Math.max(0, Math.min(max, Math.round(num(n))));
    const list = [...(p[key] || [])];
    while (list.length < c) list.push({ rent: list.length ? list[list.length - 1].rent : "", owner: false });
    return { ...p, [countKey]: c, [key]: list.slice(0, c) };
  });
  const setRent = (key, i, v) => setD((p) => ({ ...p, [key]: p[key].map((r, j) => (j === i ? { ...r, rent: v } : r)) }));
  const setOwner = (key, i) => setD((p) => ({
    ...p,
    rooms: p.rooms.map((r, j) => ({ ...r, owner: key === "rooms" && j === i ? !r.owner : false })),
    units: p.units.map((u, j) => ({ ...u, owner: key === "units" && j === i ? !u.owner : false })),
  }));
  const fillAll = (key, v) => setD((p) => ({ ...p, [key]: p[key].map((r) => ({ ...r, rent: v })) }));
  // ---- Multifamily ----
  const mfMode = num(d.buildingUnits) >= 2;
  const setBuildingUnits = (v) => setD((p) => {
    const n = Math.max(1, Math.min(MAX_BUILDING_UNITS, Math.round(num(v)) || 1));
    if (String(v).trim() === "") return { ...p, buildingUnits: "" };
    if (n < 2) return { ...p, buildingUnits: n };
    const mix = !p.mix || !p.mix.length ? startMix(p.model, n) : p.mix.length === 1 ? [{ ...p.mix[0], count: n }] : p.mix;
    let mfExp = p.mfExp && Object.keys(p.mfExp).length ? { ...p.mfExp } : mfExpDefaults(n);
    // Payroll starts at $0 under 50 units. If it still holds the automatic amount, follow the new size.
    const oldN = Math.round(num(p.buildingUnits)) || 1;
    if (String(mfExp.payroll ?? "") === String(mfDefault("payroll", oldN))) mfExp.payroll = String(mfDefault("payroll", n));
    return { ...p, buildingUnits: n, mix, mfExp };
  });
  const setMix = (i, k, v) => setD((p) => ({ ...p, mix: p.mix.map((r, j) => (j === i ? { ...r, [k]: v } : k === "live" && v ? { ...r, live: false } : r)) }));
  const addMix = () => setD((p) => ({ ...p, mix: [...(p.mix || []), mixRow(p.model === "private" ? "private" : "traditional", 1, 1)].slice(0, MAX_MIX_ROWS) }));
  const removeMix = (i) => setD((p) => ({ ...p, mix: p.mix.filter((_, j) => j !== i) }));

  // The deal as the math sees it: only the rentals the chosen model uses, and furnishing counts that
  // fall back to the property facts when left blank.
  const rentableAuto = (showRooms ? d.roomCount : 0) + (showUnits ? d.unitCount : 0);
  const furnAuto = {
    bedrooms: rentableAuto, bathrooms: num(d.bathsAfter) || num(d.baths),
    kitchens: model === "coliving" ? 1 : model === "private" ? d.unitCount : d.unitCount + 1,
    laundry: model === "coliving" ? 1 : model === "private" ? d.unitCount : d.unitCount + 1,
    living: model === "coliving" ? 1 : model === "private" ? d.unitCount : d.unitCount + 1,
    dining: model === "coliving" ? 1 : 0, sqft: num(d.sqft),
  };
  const furnEff = Object.fromEntries(Object.keys(furnAuto).map((k) => [k, String(d.furnish[k] ?? "").trim() !== "" ? num(d.furnish[k]) : furnAuto[k]]));
  const deal = useMemo(() => ({
    ...d,
    rooms: showRooms ? d.rooms : [], units: showUnits ? d.units : [],
    furnish: { ...furnEff, hire: d.furnish.hire },
    // A Sub-To payment includes taxes and insurance only when the student says it does.
    stEscrowed: d.stEscrowed !== false,
    // HOA only counts for private units. Brian: about 99% of HOAs do not allow renting by the room.
    expenses: model === "private" ? d.expenses : { ...d.expenses, hoa: 0 },
  }), [d, model, showRooms, showUnits, JSON.stringify(furnEff)]);
  const a = useMemo(() => analyze(deal), [deal]);
  const refi = useMemo(() => refiPlan(deal, a), [deal, a]);
  // The final picture on a hard money deal: after the long-term plan pays off the hard money. Needs the ARV for a DSCR refinance.
  const finalRefi = a.hard && refi && !refi.missingValue ? refi : null;
  const h = a.headline;   // headline numbers: the final ones once the hard money is paid off
  const pending = a.verdict.tone === "none";   // a required input is missing, so no headline numbers yet
  // Value check for bank, DSCR and FHA loans. A lender only lends a share of what the house is worth
  // (DSCR lenders about 75% to 80%, FHA up to 96.5%), so a loan bigger than that is not a real loan.
  const commercial = !!(a.mf && a.mf.commercial);
  const arvNum = a.arvUsed;   // the after-repair value, or on 5+ units the value from the cap rate
  const bankLoan = (type === "buy" && d.lender !== "hard") || type === "hack";
  const valueCap = type === "hack" ? 96.5 : 80;
  const loanTooBig = bankLoan && arvNum > 0 && a.loan > (arvNum * valueCap) / 100;
  const valueLow = bankLoan && arvNum > 0 && arvNum < a.price + a.reno;
  const wit = useMemo(() => whatItTakes(deal, type === "hack" ? null : num(d.targetCoc) || 15), [deal, type, d.targetCoc]);
  const witBreakeven = useMemo(() => (type === "hack" ? null : whatItTakes(deal, null)), [deal, type]);

  // ---------- saved deals ----------
  const saveDeal = () => {
    const name = d.name.trim() || d.address.trim() || `Deal ${deals.length + 1}`;
    const rec = { id: d.id || `d${Date.now()}`, name, savedAt: new Date().toISOString(), d: { ...d, name } };
    const next = [rec, ...deals.filter((x) => x.id !== rec.id)];
    setDeals(next); store.set(DEALS_KEY, next); setD((p) => ({ ...p, id: rec.id, name }));
    setSavedMsg(`Saved "${name}"`); setTimeout(() => setSavedMsg(""), 2500);
  };
  const openDeal = (rec) => { setD(cleanDeal({ ...rec.d, id: rec.id })); setFillRooms(""); setShowSaved(false); window.scrollTo?.(0, 0); };
  const deleteDeal = (id) => { const next = deals.filter((x) => x.id !== id); setDeals(next); store.set(DEALS_KEY, next); };
  const startNew = () => { setD(newDeal()); setFillRooms(""); window.scrollTo?.(0, 0); };

  const tone = a.verdict.tone;
  const vStyle = tone === "strong" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : tone === "solid" ? "border-sky-300 bg-sky-50 text-sky-900"
    : tone === "thin" ? "border-amber-300 bg-amber-50 text-amber-900" : tone === "pass" ? "border-rose-300 bg-rose-50 text-rose-900" : "border-slate-200 bg-slate-50 text-slate-700";
  const VIcon = tone === "strong" || tone === "solid" ? CheckCircle2 : tone === "thin" ? AlertTriangle : tone === "pass" ? XCircle : Info;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="z-20 border-b border-slate-200 bg-white/95 backdrop-blur lg:sticky lg:top-0">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-3">
            {/* Trimmed copy of the logo (no empty margin), so it reads bigger at the same header height. */}
            <img src="/academy-logo-header.png" alt="Hobknob Co-Living Academy" className="h-11 w-auto sm:h-16" />
            <span className="border-l-2 border-slate-200 pl-3 text-[15px] font-extrabold leading-tight tracking-tight text-slate-900 sm:text-2xl">Hobknob's Deal Analyzer</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {savedMsg && <span className="text-[12px] font-semibold text-emerald-700">{savedMsg}</span>}
            <button onClick={() => setShowHelp(true)} aria-label="How to use" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"><HelpCircle className="h-3.5 w-3.5" />How to use</button>
            <button onClick={saveDeal} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white" style={{ background: BRAND }}><Save className="h-3.5 w-3.5" />Save<span className="hidden sm:inline"> deal</span></button>
            <button onClick={() => setShowSaved((s) => !s)} aria-label="My deals" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"><FolderOpen className="h-3.5 w-3.5" /><span className="hidden sm:inline">My deals </span>({deals.length})</button>
            <button onClick={startNew} aria-label="New deal" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"><FilePlus2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">New</span></button>
            <button onClick={() => downloadReport(d, a, wit)} aria-label="Download report" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"><Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Report</span></button>
          </div>
        </div>
        {showSaved && (
          <div className="border-t border-slate-200 bg-white">
            <div className="mx-auto max-w-7xl px-4 py-3">
              {deals.length === 0 ? <div className="text-[13px] text-slate-600">No saved deals yet. Fill one in and tap Save deal. Deals save in this browser only.</div> : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {deals.map((rec) => {
                    const r = analyze({ ...rec.d, rooms: ["coliving", "hybrid"].includes(rec.d.model) ? rec.d.rooms : [], units: ["private", "hybrid"].includes(rec.d.model) ? rec.d.units : [] });
                    return (
                      <div key={rec.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                        <button onClick={() => openDeal(rec)} className="min-w-0 text-left">
                          <div className="truncate text-[13px] font-semibold text-slate-900">{rec.name}</div>
                          <div className="text-[11px] text-slate-600">{DEAL_TYPES[rec.d.dealType]} · {fmt$(r.cashFlow)}/mo · saved {new Date(rec.savedAt).toLocaleDateString()}</div>
                        </button>
                        <button onClick={() => deleteDeal(rec.id)} className="text-slate-400 hover:text-rose-600" aria-label="Delete deal"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </header>
      {showHelp && <HowToUse onClose={() => setShowHelp(false)} />}
      {trialEnds && (() => {
        const left = trialDaysLeft(trialEnds);
        return (
          <div className="border-b border-emerald-200 bg-emerald-50">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
              <p className="text-[13px] leading-snug text-emerald-900"><b>Free trial: {left <= 1 ? "last day" : `${left} days left`}.</b> Your trial runs through {trialLastDay(trialEnds)}. Join the Hobknob Co-Living Academy to keep using the analyzer. Your saved deals stay with you.</p>
              <a href={JOIN_URL} target="_blank" rel="noopener" className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold text-white" style={{ background: BRAND }}>Join the Academy</a>
            </div>
          </div>
        );
      })()}

      {/* Phones: the results sit below the form, so keep the headline numbers in view while typing. */}
      <a href="#results" className={`fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t-2 bg-white px-4 py-2.5 shadow-[0_-4px_12px_rgba(15,23,42,0.08)] lg:hidden ${tone === "pass" ? "border-rose-300" : tone === "thin" ? "border-amber-300" : tone === "none" ? "border-slate-200" : "border-emerald-400"}`}>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-extrabold text-slate-900">{a.verdict.label}</span>
          <span className="block text-[11px] text-slate-600">Tap for the full results</span>
        </span>
        <span className="shrink-0 text-right font-mono tabular-nums">
          <span className={`block text-base font-bold ${pending ? "text-slate-400" : h.cashFlow > 0 ? "text-emerald-700" : a.rentedCount ? "text-rose-600" : "text-slate-900"}`}>{pending ? "--" : `${fmt$(h.cashFlow)}/mo`}</span>
          <span className="block text-[11px] text-slate-600">{pending ? "numbers show once it is filled in" : type === "hack" ? (a.hack.yourCost <= 0 ? "you live free" : `${fmt$(a.hack.yourCost)} to live there`) : (h.cashIn <= 0 && h.cashFlow > 0 ? `${INF} cash-on-cash` : `${pct(h.coc)} cash-on-cash`)}</span>
        </span>
      </a>

      <main className="mx-auto grid max-w-7xl gap-5 px-4 pb-24 pt-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-5">
        <div className="space-y-5">
          <AddressBar d={d} set={set} />

          {/* 1. Deal type */}
          <Card n="1" title="What kind of deal is it?" sub="Pick how you are getting control of the house, then how you will rent it.">
            <div className="grid gap-2 sm:grid-cols-3">
              {[["buy", Home, "Buy & Convert", "Buy it with a loan, convert it, rent it by the room."],
                ["creative", Handshake, "Creative Buy", "Take over the seller's loan (Sub-To) or have them finance it."],
                ["hack", BedDouble, "House Hack", "Live in one room, rent out the rest."]].map(([v, Icon, l, s]) => (
                <button key={v} type="button" onClick={() => set("dealType", v)}
                  className={`rounded-xl border-2 p-3 text-left transition ${type === v ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                  <Icon className={`h-5 w-5 ${type === v ? "text-emerald-700" : "text-slate-500"}`} />
                  <div className="mt-1 text-sm font-bold text-slate-900">{l}</div>
                  <div className="text-[11.5px] leading-snug text-slate-600">{s}</div>
                </button>
              ))}
            </div>
            <div className="mt-4">
              <Field label="How will you rent it?">
                <Chips value={model} onChange={(v) => set("model", v)} opts={[["coliving", "Co-Living (by the room)"], ["private", "Private units"], ["hybrid", "Hybrid (rooms + units)"]]} />
              </Field>
              <p className="mt-1.5 text-[11.5px] text-slate-600">
                {mfMode ? "In a building, you set how each unit type rents in step 3: co-living by the room, private mid-term, or traditional 12-month. Mix them however you want." : model === "coliving" ? "Every bedroom rents on its own, and everyone shares the kitchen and common areas." : model === "private" ? "Each unit is a furnished private apartment (a studio, a 1-bed, and so on) rented mid-term." : "Some of it rents by the room, some as private furnished units, like a duplex with one side co-living."}
              </p>
            </div>
          </Card>

          {/* 2. Property */}
          <Card n="2" title="The property" sub="The facts as it sits today, and what it will be once it is set up.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Deal name" hint="for your saved deals"><Text value={d.name} onChange={(v) => set("name", v)} placeholder="Oak St 5-bed" /></Field>
              <Field label="Units in the building" hint="1 for a house" tip="A single-family house is 1. A duplex is 2, all the way up to a 100-unit apartment building. With 2 or more, step 3 turns into a unit mix. At 5 or more units it is a commercial building: commercial loans, and the value comes from the income."><Num value={d.buildingUnits} onChange={setBuildingUnits} placeholder="1" /></Field>
            </div>
            {mfMode && type === "hack" && num(d.buildingUnits) > 4 && <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">House hacking works up to 4 units. Above that it is a commercial building, so pick Buy & Convert or Creative Buy in step 1.</div>}
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Bedrooms now"><Num value={d.beds} onChange={(v) => set("beds", v)} /></Field>
              <Field label="Bathrooms now"><Num value={d.baths} onChange={(v) => set("baths", v)} /></Field>
              <Field label="Square feet"><Num value={d.sqft} onChange={(v) => set("sqft", v)} /></Field>
              <Field label="Bathrooms after" tip="After any bathroom you add. A good co-living ratio is no more than 2 to 3 people per bathroom."><Num value={d.bathsAfter} onChange={(v) => set("bathsAfter", v)} placeholder={d.baths || "0"} /></Field>
            </div>
            {!mfMode && num(d.bathsAfter || d.baths) > 0 && rentableAuto > 0 && showRooms && (
              <div className={`mt-2 text-[12px] ${d.roomCount / num(d.bathsAfter || d.baths) > 3 ? "text-amber-700" : "text-slate-600"}`}>
                {(d.roomCount / num(d.bathsAfter || d.baths)).toFixed(1)} rented rooms per bathroom{d.roomCount / num(d.bathsAfter || d.baths) > 3 ? ". Over 3 per bathroom makes rooms harder to rent. Consider adding a bathroom." : "."}
              </div>
            )}
          </Card>

          {/* 3. Income */}
          <Card n="3" title="Rent and income" sub={mfMode ? "Set up the unit mix: how many of each unit type, how each one rents, and what it rents for." : "List every rentable bedroom or unit after the conversion and what each one rents for, furnished with utilities included."}>
            {mfMode && <UnitMix d={d} a={a} type={type} setMix={setMix} addMix={addMix} removeMix={removeMix} set={set} />}
            {!mfMode && showRooms && (
              <div className="mb-4">
                <div className="flex flex-wrap items-end gap-3">
                  <Field label="Rentable bedrooms" tip="Count every bedroom you will rent, including any you are adding with the conversion. Rooms must meet your local code to count, like an egress window and a closet." className="w-40">
                    <Num value={d.roomCount} onChange={(v) => resize("rooms", "roomCount", v, MAX_ROOMS)} />
                  </Field>
                  <Field label="Same rent for every room" className="w-48"><Money value={fillRooms} placeholder="fill all" onChange={(v) => { setFillRooms(v); fillAll("rooms", v); }} /></Field>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {d.rooms.map((r, i) => (
                    <div key={i}>
                      <div className="mb-0.5 flex items-center justify-between text-[11px] text-slate-600"><span>Room {i + 1}</span>
                        {type === "hack" && <button type="button" onClick={() => setOwner("rooms", i)} className={`rounded px-1.5 text-[10px] font-bold ${r.owner ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}>{r.owner ? "You live here" : "I live here"}</button>}
                      </div>
                      <Money value={r.rent} onChange={(v) => setRent("rooms", i, v)} placeholder="rent" />
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11.5px] text-slate-600">Find room rents near the property on Facebook Marketplace, Furnished Finder, PadSplit, Roomster and Airbnb. Price bigger rooms and rooms with a private bath higher.</p>
              </div>
            )}
            {!mfMode && showUnits && (
              <div className="mb-4">
                <Field label="Private units" className="w-40"><Num value={d.unitCount} onChange={(v) => resize("units", "unitCount", v, MAX_UNITS)} /></Field>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {d.units.map((u, i) => (
                    <div key={i}>
                      <div className="mb-0.5 flex items-center justify-between text-[11px] text-slate-600"><span>Unit {i + 1}</span>
                        {type === "hack" && <button type="button" onClick={() => setOwner("units", i)} className={`rounded px-1.5 text-[10px] font-bold ${u.owner ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}>{u.owner ? "You live here" : "I live here"}</button>}
                      </div>
                      <Money value={u.rent} onChange={(v) => setRent("units", i, v)} placeholder="rent" />
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11.5px] text-slate-600">Check Furnished Finder and Airbnb monthly stays for furnished units like yours.</p>
              </div>
            )}
            {!mfMode && type === "hack" && ![...(showRooms ? d.rooms : []), ...(showUnits ? d.units : [])].some((r) => r.owner) && <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">Tap "I live here" on the room you will live in, so it is not counted as rent.</div>}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Occupancy" hint="Hobknob uses 95%" tip="The share of the year your rooms are rented. 95% leaves room for turnover between residents."><Num value={d.occupancy} onChange={(v) => set("occupancy", v)} suffix="%" /></Field>
              <Field label="Other income" hint="monthly" tip="Parking, pet fees, laundry machines, storage. Leave blank if none."><Money value={d.otherIncome} onChange={(v) => set("otherIncome", v)} /></Field>
              {!mfMode && <Field label={model === "private" ? "Traditional rent, all units" : "Whole-house rent"} hint="for lender DSCR" tip={`What ${model === "private" ? "the units" : "the house"} would rent for on a normal 12-month lease, unfurnished, tenant pays utilities. Check Zillow rentals. Most lenders use this number, not room rents, to size the loan. Brian knows of only one lender that counts by-the-room income, and a few that count Airbnb income. It also shows what co-living adds.`}><Money value={d.wholeHouseRent} onChange={(v) => set("wholeHouseRent", v)} /></Field>}
            </div>
          </Card>

          {/* 4. Setup costs */}
          <Card n="4" title="Getting it ready" sub="Renovation, furnishing and the time it takes to fill the rooms.">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Months until rented" tip="How long until the rooms are filled. The house costs money every month before then: the loan, taxes, insurance and about half the utilities."><Num value={d.monthsToRent} onChange={(v) => set("monthsToRent", v)} /></Field>
              <Field label="Other upfront costs" tip="Permits, inspections, photos, listing fees, LLC setup."><Money value={d.otherUpfront} onChange={(v) => set("otherUpfront", v)} /></Field>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200">
              <button type="button" onClick={() => setShowCapex((s) => !s)} className="flex w-full items-center justify-between px-3 py-2.5 text-left">
                <span className="text-[13px] font-bold text-slate-800">Renovation and conversion <span className="font-mono text-slate-600">{fmt$(a.reno)}</span></span>
                {showCapex ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
              </button>
              {showCapex && (
                <div className="grid gap-2 border-t border-slate-100 p-3 sm:grid-cols-2">
                  {CAPEX_ITEMS.map(([k, l]) => <Field key={k} label={l}><Money value={d.capex[k] ?? ""} onChange={(v) => setIn("capex", k, v)} /></Field>)}
                </div>
              )}
            </div>

            <div className="mt-3 rounded-xl border border-slate-200">
              <button type="button" onClick={() => setShowFurnish((s) => !s)} className="flex w-full items-center justify-between px-3 py-2.5 text-left">
                <span className="text-[13px] font-bold text-slate-800">Furnishing and setup <span className="font-mono text-slate-600">{fmt$(a.furnishing)}</span>{num(d.furnishOverride) > 0 && <span className="ml-1 text-[11px] font-normal text-slate-500">(your number)</span>}</span>
                {showFurnish ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
              </button>
              {showFurnish && mfMode && (
                <div className="border-t border-slate-100 p-3">
                  <p className="mb-2 text-[12px] text-slate-600">From Hobknob's furnishing costs (as of 10/01/2025), appliances not included. Each furnished unit gets its bedrooms ({fmt$(FURNISH_RATES.bedroom)} each), a bathroom ({fmt$(FURNISH_RATES.bathroom)}), the kitchen ({fmt$(FURNISH_RATES.kitchen)}) and the living room ({fmt$(FURNISH_RATES.living)}), plus a dining area ({fmt$(FURNISH_RATES.dining)}) for co-living units. Traditional units are unfurnished.</p>
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    {a.furn.lines.map((l) => <Row key={l.label} label={`${l.label} (${l.qty.toLocaleString()} x ${fmt$(l.rate)})`} value={fmt$(l.cost)} />)}
                    {!a.furn.lines.length && <div className="text-[12px] text-slate-600">No furnished units in the mix.</div>}
                    <Row label="Estimate" value={fmt$(a.furn.total)} strong />
                  </div>
                  <Field label="Or use your own number" hint="overrides the estimate" className="mt-3 sm:w-64"><Money value={d.furnishOverride} onChange={(v) => set("furnishOverride", v)} placeholder="optional" /></Field>
                </div>
              )}
              {showFurnish && !mfMode && (
                <div className="border-t border-slate-100 p-3">
                  <p className="mb-2 text-[12px] text-slate-600">Hobknob's furnishing costs per room (as of 10/01/2025), appliances not included. Blank counts come from the property. Hobknob shops for decor at TJ Maxx, HomeGoods, Burlington and Goodwill, and for furniture on Facebook Marketplace, Amazon (beds), Wayfair, Walmart and Restore.</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[["bedrooms", "Bedrooms", FURNISH_RATES.bedroom], ["bathrooms", "Bathrooms", FURNISH_RATES.bathroom], ["kitchens", "Kitchens", FURNISH_RATES.kitchen], ["laundry", "Laundry rooms", FURNISH_RATES.laundry],
                      ["living", "Living rooms", FURNISH_RATES.living], ["dining", "Dining rooms", FURNISH_RATES.dining], ["sqft", "Sq ft (misc.)", FURNISH_RATES.perSqft]].map(([k, l, rate]) => (
                      <Field key={k} label={l} hint={k === "sqft" ? "$0.70/sf" : `$${rate.toLocaleString()} each`}><Num value={d.furnish[k]} onChange={(v) => setIn("furnish", k, v)} placeholder={String(furnAuto[k] || 0)} /></Field>
                    ))}
                  </div>
                  <div className="mt-2"><Check checked={d.furnish.hire} onChange={(v) => setIn("furnish", "hire", v)}>Hire someone to set it up (adds about $3 per sq ft)</Check></div>
                  <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2">
                    {a.furn.lines.filter((l) => l.qty > 0).map((l) => <Row key={l.label} label={`${l.label} (${l.qty.toLocaleString()} x $${l.rate.toLocaleString()})`} value={fmt$(l.cost)} />)}
                    {a.furn.hireExtra > 0 && <Row label="Setup labor" value={fmt$(a.furn.hireExtra)} />}
                    <Row label="Estimate" value={fmt$(a.furn.total)} strong />
                  </div>
                  <Field label="Or use your own number" hint="overrides the estimate" className="mt-3 sm:w-64"><Money value={d.furnishOverride} onChange={(v) => set("furnishOverride", v)} placeholder="optional" /></Field>
                </div>
              )}
            </div>
          </Card>

          {/* 5. Expenses */}
          <Card n="5" title="Monthly operating costs" sub={mfMode ? "Pre-filled per unit or per room, then multiplied out for the building. The sources are in each tip. Change any of them to match your building and market." : "Pre-filled with Hobknob's 12-month averages for a 5-bedroom co-living home. Change any of them to match your house and market."}>
            {mfMode && <MfExpenses d={d} a={a} setIn={setIn} set={set} />}
            {!mfMode && <div className="grid gap-3 sm:grid-cols-3">
              {EXPENSE_ITEMS.filter(([k]) => k !== "hoa" || model === "private").map(([k, l]) => (
                <Field key={k} label={l} hint={k === "hoa" ? "private units only" : undefined}><Money value={d.expenses[k]} onChange={(v) => setIn("expenses", k, v)} /></Field>
              ))}
              <Field label="Management per room / unit" hint={d.selfManage ? "self-managed" : `x ${a.rentedCount} = ${fmt$(a.mgmt)}`} tip="Hobknob budgets $61.50 per room or unit per month. Keep it in even if you self-manage, so the deal still works the day you hire it out.">
                <Money value={d.selfManage ? "0" : d.mgmtPerRoom} onChange={(v) => set("mgmtPerRoom", v)} />
              </Field>
            </div>}
            <div className="mt-3"><Check checked={d.selfManage} onChange={(v) => set("selfManage", v)}>I will manage it myself (management at $0)</Check></div>
            {mfMode ? null : model === "private" ? (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-900"><b>If there is an HOA, read its rules before you make an offer.</b> Many HOAs do not allow leases shorter than 12 months, and some do not allow renting at all. A mid-term rental may not be allowed.</div>
            ) : (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-900"><b>HOA homes are usually not a fit for co-living.</b> In Brian's experience, about 99% of HOAs do not allow renting by the room, so HOA dues are left out here. If this house has an HOA, read the rules before you go any further.</div>
            )}
          </Card>

          {/* 6. Acquisition */}
          <Card n="6" title={type === "creative" ? "The creative terms" : type === "hack" ? "Buying it to live in" : "Buying it"}>
            {type === "buy" && (
              <div className="mb-3">
                <Field label="How are you paying for it?">
                  <Chips value={d.lender || "bank"} onChange={(v) => set("lender", v)} opts={[["bank", "Bank or DSCR loan"], ["hard", "Hard money / private lender"]]} />
                </Field>
              </div>
            )}
            {type === "buy" && d.lender === "hard" && (
              <div>
                <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-snug text-amber-900">
                  <b>Most private and hard money lenders want you to have skin in the game.</b> Lender guides show most ask for 10% to 30% of the purchase price from you, plus cash for points and closing. Lending 100% of the deal is the exception, not the rule. Use the "no money in" view as a best case, not your plan.
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Purchase price"><Money value={d.price} onChange={(v) => set("price", v)} /></Field>
                  <Field label="Purchase the lender covers" hint="typical 80-90%"><Num value={d.hmPurchasePct} onChange={(v) => set("hmPurchasePct", v)} suffix="%" /></Field>
                  <Field label="Rehab the lender covers" hint="often 100%"><Num value={d.hmRehabPct} onChange={(v) => set("hmRehabPct", v)} suffix="%" /></Field>
                  <Field label="Interest rate" hint="typical 9-15%" tip="Hard money is usually interest only. You pay just the interest each month and the whole loan at the end."><Num value={d.hmRate} onChange={(v) => set("hmRate", v)} suffix="%" /></Field>
                  <Field label="Points" hint="typical 1-5" tip="An upfront fee. 1 point = 1% of the loan."><Num value={d.hmPoints} onChange={(v) => set("hmPoints", v)} suffix="pts" /></Field>
                  <Field label="Loan length" hint="typical 6-24"><Num value={d.hmMonths} onChange={(v) => set("hmMonths", v)} suffix="mo" /></Field>
                  <Field label="Closing costs" tip="Verify with your title company."><Money value={d.closing} onChange={(v) => set("closing", v)} /></Field>
                  {commercial
                    ? <Field label="Market cap rate" hint="required" tip={CAP_TIP}><Num value={d.capRate} onChange={(v) => set("capRate", v)} suffix="%" /></Field>
                    : <Field label="After-repair value" hint="required" tip="What it will be worth once converted. Most hard money lenders cap the loan at 70% to 75% of this number, and the refinance is based on it."><Money value={d.arv} onChange={(v) => set("arv", v)} /></Field>}
                  {commercial && <Shown label="Value at that cap rate" hint="traditional income" value={arvNum > 0 ? fmt$(arvNum) : "--"} />}
                  <Shown label="Hard money payment" hint="interest only" value={a.hard ? fmt$(a.pAndI) : "--"} />
                  <div className="sm:col-span-3">
                    <Check checked={num(d.hmPurchasePct) === 100 && num(d.hmRehabPct) === 100 && !!d.hmRollCosts}
                      onChange={(v) => setD((p) => (v ? { ...p, hmPurchasePct: 100, hmRehabPct: 100, hmRollCosts: true } : { ...p, hmPurchasePct: 90, hmRehabPct: 100, hmRollCosts: false }))}>
                      <b>No money in:</b> the lender covers 100% of the purchase, the rehab, closing costs and points. Furnishing and the months before it rents are set in step 4.
                    </Check>
                  </div>
                </div>
                <div className="mt-4 rounded-xl border border-slate-200 p-3">
                  <div className="text-[13px] font-bold text-slate-800">Furnishing and holding costs <span className="font-mono font-semibold text-slate-600">{fmt$(a.furnishing + a.holding)}</span></div>
                  <p className="mt-0.5 text-[11.5px] text-slate-600">Furnishing ({fmt$(a.furnishing)}) plus the costs while the rooms fill ({fmt$(a.holding)} for {num(d.monthsToRent)} months). How will you pay for them?</p>
                  <div className="mt-2"><Chips value={d.hmSetupFunding || "cash"} onChange={(v) => set("hmSetupFunding", v)} opts={[["cash", "I pay them in cash"], ["roll", "Add them to the hard money loan"], ["separate", "A separate loan"]]} /></div>
                  {(d.hmSetupFunding || "cash") === "roll" && <p className="mt-2 text-[12px] leading-snug text-slate-700">The hard money loan grows by {fmt$(a.setupFinanced)}, and the lender charges interest and points on it too. Many hard money lenders only fund the purchase and the rehab, so ask yours before you count on this.</p>}
                  {d.hmSetupFunding === "separate" && (
                    <div className="mt-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label="Loan amount" hint="blank = all of it"><Money value={d.slAmount} onChange={(v) => set("slAmount", v)} placeholder={String(Math.round(a.furnishing + a.holding))} /></Field>
                        <Field label="Interest rate" hint="your lender's terms"><Num value={d.slRate} onChange={(v) => set("slRate", v)} suffix="%" /></Field>
                        <Field label="Paid back over"><Num value={d.slYears} onChange={(v) => set("slYears", v)} suffix="yrs" /></Field>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        <Check checked={d.slIO} onChange={(v) => set("slIO", v)}>Interest only (no principal paid down each month)</Check>
                        <Check checked={d.slPayAtRefi !== false} onChange={(v) => set("slPayAtRefi", v)}>Pay this loan off with the long-term plan below</Check>
                      </div>
                      {a.setupLoan && <p className="mt-2 text-[12px] text-slate-700">Payment: <b>{fmt$(a.setupLoan.payment)}</b> a month on {fmt$(a.setupLoan.amount)}. This could be a personal loan, a credit line, a partner or a second private lender. Put in their real terms.</p>}
                    </div>
                  )}
                </div>
                {a.hard && (
                  <div className="mt-3 space-y-1.5 text-[12px] leading-snug">
                    {a.hard.loanToArv != null && a.hard.loanToArv > 75 && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">This loan is {pct(a.hard.loanToArv)} of the after-repair value. Most hard money lenders stop at 70% to 75%, so expect to bring the difference.</div>}
                    {a.hard.loanToArv == null && <div className="text-rose-700">Enter the after-repair value. It is required, because hard money lenders limit the loan to 70% to 75% of it.</div>}
                    {a.loan > 0 && <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800">The whole loan, <b>{fmt$(a.hard.balloon)}</b>, is due in {a.hard.termMonths} months. Before you buy, know how you will pay it off. Pick your long-term plan below.</div>}
                    {a.loan > 0 && num(d.monthsToRent) >= a.hard.termMonths && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">The loan comes due before the rooms are rented ({num(d.monthsToRent)} months to rent, {a.hard.termMonths}-month loan). Refinance lenders usually want the home rented first. Ask for a longer loan or plan for more time.</div>}
                  </div>
                )}
                {refi && (
                  <div className="mt-4 rounded-xl border border-slate-200 p-3">
                    <div className="text-[13px] font-bold text-slate-800">Long-term plan: how you pay off the hard money</div>
                    <div className="mt-2"><Chips value={d.refiType || "dscr"} onChange={(v) => set("refiType", v)} opts={[["dscr", "Refinance with a DSCR loan"], ["private", "Private money lender"], ["cash", "Pay it off in cash"]]} /></div>
                    {refi.type === "dscr" && (
                      <div className="mt-3">
                        <Chips value={d.refiKind || "cashout"} onChange={(v) => set("refiKind", v)} opts={[["cashout", "Cash-out refinance"], ["rateterm", "Rate and term refinance"]]} />
                        <p className="mt-1.5 text-[11.5px] text-slate-600">{refi.kind === "rateterm"
                          ? "The new loan just pays off the hard money and the closing costs, at a lower rate. You usually get a little money back at closing, usually under $1,000."
                          : "The new loan is a share of the appraised value. Anything left after paying off the hard money comes back to you, at a slightly higher rate."}</p>
                      </div>
                    )}
                    {refi.type === "dscr" && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        {commercial
                          ? <Shown label="Value at your cap rate" hint="same as above" value={arvNum > 0 ? fmt$(arvNum) : "--"} />
                          : <Field label="After-repair value" hint="same as above" tip="The DSCR lender's appraisal. The new loan is a share of this value. It is the same number as the after-repair value above, so changing it here changes it there."><Money value={d.arv} onChange={(v) => set("arv", v)} /></Field>}
                        {refi.kind === "rateterm"
                          ? <Field label="Max loan to value" hint="typical 75-80%" tip="For rate and term, most DSCR lenders go up to 75% to 80% of the appraised value. The loan is only as big as the payoff needs, up to this limit."><Num value={d.rtLtv} onChange={(v) => set("rtLtv", v)} suffix="%" /></Field>
                          : <Field label="Loan to value" hint="typical 70-75%" tip="DSCR lenders lend a share of the appraised value. For cash-out, most stop at 70% to 75%."><Num value={d.refiLtv} onChange={(v) => set("refiLtv", v)} suffix="%" /></Field>}
                        {refi.kind === "rateterm"
                          ? <Field label="Interest rate" hint="usually a bit lower" tip="Lender guides show cash-out rates run about 0.25% to 0.5% higher than rate and term."><Num value={d.rtRate} onChange={(v) => set("rtRate", v)} suffix="%" /></Field>
                          : <Field label="Interest rate" hint="typical 7-8%"><Num value={d.refiRate} onChange={(v) => set("refiRate", v)} suffix="%" /></Field>}
                        <Field label="Loan term"><Num value={d.refiYears} onChange={(v) => set("refiYears", v)} suffix="yrs" /></Field>
                        <Field label="Closing costs" hint="typical 2-5%" tip="As a share of the new loan."><Num value={d.refiCostPct} onChange={(v) => set("refiCostPct", v)} suffix="%" /></Field>
                        <Shown label="New loan payment" hint={a.hard ? `hard money: ${fmt$(a.pAndI)}` : undefined} value={refi.missingValue ? "--" : fmt$(refi.payment)} />
                      </div>
                    )}
                    {refi.type === "private" && (
                      <div className="mt-3">
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Field label="Loan amount" hint="blank = full payoff"><Money value={d.pmAmount} onChange={(v) => set("pmAmount", v)} placeholder={String(Math.round(refi.payoff))} /></Field>
                          <Field label="Interest rate" hint="your lender's terms"><Num value={d.pmRate} onChange={(v) => set("pmRate", v)} suffix="%" /></Field>
                          <Field label="Paid back over"><Num value={d.pmYears} onChange={(v) => set("pmYears", v)} suffix="yrs" /></Field>
                        </div>
                        <div className="mt-2"><Check checked={d.pmIO} onChange={(v) => set("pmIO", v)}>Interest only (no principal paid down each month)</Check></div>
                        <p className="mt-1 text-[11.5px] text-slate-600">Private money terms are whatever you and the lender agree to. Put their real numbers in here.</p>
                      </div>
                    )}
                    {refi.type === "cash" && <p className="mt-3 text-[12px] text-slate-700">You pay off the {fmt$(refi.payoff)} you owe with your own cash. No loan payment after that.</p>}
                    {a.setupLoan && <p className="mt-2 text-[11.5px] text-slate-600">{a.setupLoan.payAtRefi ? `The payoff includes about ${fmt$(a.setupLoan.balanceAtRefi)} left on the furnishing and holding loan.` : `The furnishing and holding loan keeps going, so its ${fmt$(a.setupLoan.payment)} payment is taken out of the cash flow below.`}</p>}
                    {refi.missingValue ? (
                      <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] leading-snug text-rose-900">Enter the after-repair value above. A DSCR lender sizes the new loan on what the house appraises for, so there is no refinance number without it.</div>
                    ) : (
                    <div className={`mt-3 grid grid-cols-2 gap-2 ${refi.type === "private" ? "sm:grid-cols-3 xl:grid-cols-5" : "sm:grid-cols-3"}`}>
                      {refi.type === "dscr" && <Stat label="After-repair value" value={fmt$(refi.value)} sub="what the lender's appraisal is based on" />}
                      {refi.type !== "cash" && <Stat label="New loan" value={fmt$(refi.newLoan)} sub={refi.type === "dscr" ? (arvNum > 0 ? `${pct(refi.ltv)} of the ${fmt$(refi.value)} value` : "enter the after-repair value") : refi.ltv != null ? `${pct(refi.ltv)} of the value` : null} />}
                      {refi.type !== "cash" && <Stat label="Total monthly payment" value={fmt$(refi.pitia)} sub={`${fmt$(refi.payment)} loan${refi.io ? " (interest only)" : ""} + ${fmt$(refi.taxesIns)} ${model === "private" && num(d.expenses?.hoa) > 0 ? "taxes, insurance and HOA" : "taxes and insurance"}`} />}
                      <Stat label={refi.cashToClose >= 0 ? "Cash to close" : "Cash back to you"} value={fmt$(Math.abs(refi.cashToClose))} sub={refi.cashToClose >= 0 ? "to pay off the hard money" : "after paying off the hard money"} tone={refi.cashToClose < 0 ? "good" : "default"} />
                      <Stat label="Monthly cash flow" value={fmt$(refi.cashFlow)} sub="after the payoff" tone={refi.cashFlow > 0 ? "good" : "bad"} />
                      <RefiCocStat refi={refi} />
                    </div>
                    )}
                    {refi.type === "dscr" && !refi.missingValue && (
                      <div className="mt-2 space-y-1.5 text-[12px] leading-snug">
                        {refi.kind === "rateterm" && refi.capped && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">The payoff is more than {pct(num(d.rtLtv))} of the value, so the new loan is capped at {fmt$(refi.newLoan)}. You would bring {fmt$(refi.cashToClose)} to close.</div>}
                        {refi.dscr == null && <div className="text-slate-600">Enter the whole-house rent in step 3 to see the DSCR this lender will check.</div>}
                        {refi.dscr != null && <div className={refi.dscr >= TARGETS.dscrMin ? "text-emerald-700" : "rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900"}>Lender DSCR on the new loan: <b>{refi.dscr.toFixed(2)}</b>{refi.dscr >= TARGETS.dscrMin ? "." : `. Most DSCR lenders want 1.0 to 1.25. Below that they may lend less or charge more, so the new loan could be smaller.`}</div>}
                        {a.hard.termMonths < 6 && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">Many DSCR lenders only use the new appraised value after you have owned the house 3 to 6 months. Before that, they lend on what you paid plus documented rehab, so you may get less.</div>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            {(type === "hack" || (type === "buy" && d.lender !== "hard")) && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Purchase price"><Money value={d.price} onChange={(v) => set("price", v)} /></Field>
                {type === "buy" && commercial
                  ? <Field label="Loan to value" hint="commercial: 75-80%" tip="Commercial lenders on 5+ unit buildings usually lend up to 75% to 80% of the value, so plan on 20% to 30% down. They qualify on the building's income, not yours."><Num value={d.ltv} onChange={(v) => set("ltv", v)} suffix="%" /></Field>
                  : type === "buy"
                  ? <Field label="Loan to value" hint="DSCR lenders: 75-80%" tip="The share of the price the lender pays. DSCR loans qualify on the property's rent, not your job, and usually lend 75-80%. Most use the traditional rent, not room rents."><Num value={d.ltv} onChange={(v) => set("ltv", v)} suffix="%" /></Field>
                  : <Field label="Loan to value" hint="FHA: 96.5%" tip="Owner-occupied loans can go much higher. FHA lends up to 96.5% (3.5% down) on homes with 1 to 4 units when you live in one. Confirm with your lender."><Num value={d.hackLtv} onChange={(v) => set("hackLtv", v)} suffix="%" /></Field>}
                <Field label="Closing costs" tip="Verify with your title company."><Money value={d.closing} onChange={(v) => set("closing", v)} /></Field>
                <Field label="Interest rate"><Num value={d.rate} onChange={(v) => set("rate", v)} suffix="%" /></Field>
                <Field label={commercial && type === "buy" ? "Amortization" : "Loan term"} tip={commercial && type === "buy" ? "How many years the payment is figured over. Commercial loans usually amortize over 25 to 30 years but come due sooner (the balloon)." : undefined}><Num value={d.term} onChange={(v) => set("term", v)} suffix="yrs" /></Field>
                {commercial && type === "buy" && <Field label="Balloon due in" hint="typical 5-10" tip="Commercial loans usually come due in 5 to 10 years, long before they are paid off. Whatever is still owed then has to be refinanced or paid off by selling."><Num value={d.mfBalloon} onChange={(v) => set("mfBalloon", v)} suffix="yrs" /></Field>}
                {type === "hack" && <Field label="Mortgage insurance" hint="% of loan per year" tip="FHA charges a yearly mortgage insurance premium, commonly 0.55% of the loan for most borrowers. Confirm your number with your lender."><Num value={d.miPct} onChange={(v) => set("miPct", v)} suffix="%" /></Field>}
                {commercial
                  ? <Field label="Market cap rate" hint="required" tip={CAP_TIP}><Num value={d.capRate} onChange={(v) => set("capRate", v)} suffix="%" /></Field>
                  : <Field label="After-repair value" hint="required" tip={`What it will be worth once converted. Lenders lend based on this value. It also drives the 5-year appreciation and the loan check. Look at recent sales of similar ${mfMode ? "2 to 4 unit buildings" : "homes"} nearby.`}><Money value={d.arv} onChange={(v) => set("arv", v)} /></Field>}
                {commercial && <Shown label="Value at that cap rate" hint="traditional income" value={arvNum > 0 ? fmt$(arvNum) : "--"} />}
                {commercial && a.mf.tradNoi !== 0 && !a.mf.missingTrad && <div className="sm:col-span-3 text-[12px] text-slate-600">On traditional rents the building makes about {fmt$(a.mf.tradNoi)} a month ({fmt$(a.mf.tradNoi * 12)} a year) after costs. Lenders value it at that income divided by the market cap rate.</div>}
                {bankLoan && !(arvNum > 0) && <div className="sm:col-span-3 text-[12px] text-rose-700">{commercial ? (a.mf.missingTrad ? "Enter the traditional rent for every unit type in step 3, and the market cap rate. A 5+ unit building is valued on traditional income." : "Enter the market cap rate. A 5+ unit building is valued on its income, not on comps.") : "Enter the after-repair value. It is required, because lenders lend based on what the house is worth."}</div>}
                {a.balloonDue > 0 && type === "buy" && <div className="sm:col-span-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-900"><b>The loan comes due in {a.balloonYears} years</b> with about {fmt$(a.balloonDue)} still owed. Plan to refinance or sell by then, and know that rates may be higher when you do.</div>}
                {(loanTooBig || valueLow) && (
                  <div className="sm:col-span-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] leading-snug text-rose-900">
                    {loanTooBig
                      ? <>A {fmt$(a.loan)} loan is {pct((a.loan / arvNum) * 100)} of the {fmt$(arvNum)} value{commercial ? " (traditional income at your cap rate)" : " you entered"}. Lenders only lend up to about {type === "hack" ? "96.5%" : "75% to 80%"} of what the house appraises for, so this loan would not happen. Check the after-repair value, or plan to bring more cash.</>
                      : commercial ? <>On traditional income at your cap rate, the building is worth about {fmt$(arvNum)}, less than the price plus renovation ({fmt$(a.price + a.reno)}). A lender may not see enough value to lend what you need.</>
                      : <>The after-repair value ({fmt$(arvNum)}) is less than the price plus renovation ({fmt$(a.price + a.reno)}). Double-check it. If that is really what it is worth, you are paying more than it will appraise for.</>}
                  </div>
                )}
                <div className="sm:col-span-3"><Check checked={d.financeReno} onChange={(v) => set("financeReno", v)}>The lender finances the renovation too (rolled into the loan)</Check></div>
                {type === "hack" && <Field label="What you pay for housing now" hint="monthly" className="sm:col-span-1"><Money value={d.currentHousing} onChange={(v) => set("currentHousing", v)} /></Field>}
              </div>
            )}
            {type === "creative" && (
              <div>
                <Chips value={d.creativeMode} onChange={(v) => set("creativeMode", v)} opts={[["subto", "Subject-To (take over their loan)"], ["sf", "Seller Finance (they are the bank)"]]} />
                {d.creativeMode === "subto" ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Field label="Agreed price"><Money value={d.price} onChange={(v) => set("price", v)} /></Field>
                    <Field label="Loan balance"><Money value={d.stBalance} onChange={(v) => set("stBalance", v)} /></Field>
                    <Field label="Their monthly payment"><Money value={d.stPayment} onChange={(v) => set("stPayment", v)} /></Field>
                    <div className="sm:col-span-3"><Check checked={d.stEscrowed !== false} onChange={(v) => set("stEscrowed", v)}>That payment already includes taxes and insurance (escrowed)</Check></div>
                    <Field label="Loan rate"><Num value={d.stRate} onChange={(v) => set("stRate", v)} suffix="%" /></Field>
                    <Field label="Years left on the loan"><Num value={d.stYearsLeft} onChange={(v) => set("stYearsLeft", v)} /></Field>
                    <Field label="Cash to the seller"><Money value={d.stCashToSeller} onChange={(v) => set("stCashToSeller", v)} /></Field>
                    <Field label="Back payments (arrears)"><Money value={d.stArrears} onChange={(v) => set("stArrears", v)} /></Field>
                    <Field label="Closing costs"><Money value={d.closing} onChange={(v) => set("closing", v)} /></Field>
                    <Field label="Seller carries" hint="optional" tip="Part of their equity they agree to receive over time instead of at closing, as a second note."><Money value={d.stCarry} onChange={(v) => set("stCarry", v)} /></Field>
                    {num(d.stCarry) > 0 && <>
                      <Field label="Carry rate"><Num value={d.stCarryRate} onChange={(v) => set("stCarryRate", v)} suffix="%" /></Field>
                      <Field label="Carry term"><Num value={d.stCarryYears} onChange={(v) => set("stCarryYears", v)} suffix="yrs" /></Field>
                    </>}
                    {num(d.price) > 0 && num(d.stBalance) > 0 && num(d.price) - num(d.stBalance) - num(d.stCashToSeller) - num(d.stCarry) > 1 && (
                      <div className="sm:col-span-3 text-[12px] text-amber-700">{fmt$(num(d.price) - num(d.stBalance) - num(d.stCashToSeller) - num(d.stCarry))} of the price is not covered by the loan, the cash or the carry. Add it to one of them so the numbers match the agreement.</div>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Field label="Price"><Money value={d.price} onChange={(v) => set("price", v)} /></Field>
                    <Field label="Down payment"><Money value={d.sfDown} onChange={(v) => set("sfDown", v)} /></Field>
                    <Field label="Rate"><Num value={d.sfRate} onChange={(v) => set("sfRate", v)} suffix="%" /></Field>
                    <Field label="Amortization"><Num value={d.sfAmort} onChange={(v) => set("sfAmort", v)} suffix="yrs" /></Field>
                    <Field label="Balloon" hint="0 = none" tip="The year the rest of the balance is due in one payment."><Num value={d.sfBalloon} onChange={(v) => set("sfBalloon", v)} suffix="yrs" /></Field>
                    <Field label="Closing costs"><Money value={d.closing} onChange={(v) => set("closing", v)} /></Field>
                    {a.balloonDue > 0 && <div className="sm:col-span-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">About <b>{fmt$(a.balloonDue)}</b> comes due in year {num(d.sfBalloon)}. Plan now for how you will refinance or sell to pay it.</div>}
                  </div>
                )}
              </div>
            )}
            {!(type === "creative" && d.creativeMode === "subto" && d.stEscrowed !== false) && (
              <div className="mt-4 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                <Field label="Property taxes" hint={d.taxMode === 1 ? "monthly $" : "% of price per year"} tip="Verify with your county. Hobknob's sheet uses 1.85% of the price per year.">
                  <div className="flex gap-2">
                    <div className="flex-1">{d.taxMode === 1 ? <Money value={d.taxMonthly} onChange={(v) => set("taxMonthly", v)} /> : <Num value={d.taxPct} onChange={(v) => set("taxPct", v)} suffix="%" />}</div>
                    <button type="button" onClick={() => set("taxMode", d.taxMode === 1 ? 0 : 1)} className="rounded-lg border border-slate-300 px-2 text-[11px] font-semibold text-slate-600">{d.taxMode === 1 ? "use %" : "use $"}</button>
                  </div>
                </Field>
                <Field label="Insurance" hint={d.insMode === 1 ? "monthly $" : "% of price per year"} tip="Get a quote for a policy that covers renting by the room. Hobknob's sheet uses 1.2% of the price per year.">
                  <div className="flex gap-2">
                    <div className="flex-1">{d.insMode === 1 ? <Money value={d.insMonthly} onChange={(v) => set("insMonthly", v)} /> : <Num value={d.insPct} onChange={(v) => set("insPct", v)} suffix="%" />}</div>
                    <button type="button" onClick={() => set("insMode", d.insMode === 1 ? 0 : 1)} className="rounded-lg border border-slate-300 px-2 text-[11px] font-semibold text-slate-600">{d.insMode === 1 ? "use %" : "use $"}</button>
                  </div>
                </Field>
              </div>
            )}
          </Card>

          {/* 7. Long-term (ownership) */}
          {a.five && (
            <Card n="7" title="5-year assumptions" sub="For the 5-year return. Talk to your CPA about your own tax picture.">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Appreciation per year"><Num value={d.appreciation} onChange={(v) => set("appreciation", v)} suffix="%" /></Field>
                <Field label="Land share of price" tip="Land cannot be depreciated, only the building. Your county assessment shows the land value."><Num value={d.landPct} onChange={(v) => set("landPct", v)} suffix="%" /></Field>
                <Field label="Your tax rate"><Num value={d.taxRate} onChange={(v) => set("taxRate", v)} suffix="%" /></Field>
              </div>
            </Card>
          )}

          <ContractorDocs d={d} setIn={setIn} mfMode={mfMode} />

          <Card title="Notes"><textarea className={`${inputCls} min-h-[80px]`} value={d.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Zoning, HOA rules, lender, contractor quotes, questions to ask..." /></Card>

          <Checklist type={type} mf={a.mf} />
        </div>

        {/* ---------- Results ---------- */}
        <aside id="results" className="scroll-mt-4 space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:pb-2">
          <div className={`flex items-start gap-2.5 rounded-2xl border-2 px-4 py-3 ${vStyle}`}>
            <VIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div><div className="text-base font-extrabold">{a.verdict.label}</div><div className="text-[12.5px] leading-snug">{a.verdict.note}</div></div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {pending ? <Stat label="Monthly cash flow" value="--" big sub={a.verdict.label} /> : <Stat label="Monthly cash flow" value={fmt$(h.cashFlow)} tone={h.cashFlow > 0 ? "good" : a.rentedCount ? "bad" : "default"} big sub={h.cfPerRoom != null ? `${fmt$(h.cfPerRoom)} per ${mfMode ? "door" : "room"}${h.isFinal ? ", after the hard money is paid off" : ""}` : null} />}
            {pending ? <Stat label={type === "hack" ? "Your housing cost" : "Cash-on-cash"} value="--" big sub={a.verdict.label} />
              : type === "hack"
                ? <Stat label="Your housing cost" value={a.hack.yourCost <= 0 ? "$0" : fmt$(a.hack.yourCost)} big sub={a.hack.yourCost <= 0 ? `and you are paid ${fmt$(-a.hack.yourCost)}` : "per month to live there"} tone={a.hack.yourCost <= 0 ? "good" : "warn"} />
                : (() => { const v = a.rentedCount ? cocView(h.coc, h.cashIn, h.cashFlow, h.paybackMonths) : { value: pct(h.coc), sub: "yearly cash flow / cash in", tone: null };
                    return <Stat label="Cash-on-cash" value={v.value} big sub={v.sub} tone={v.tone || (h.coc >= TARGETS.cocSolid ? "good" : h.coc > 0 ? "warn" : a.rentedCount ? "bad" : "default")} />; })()}
            <Stat label="Cash needed" value={pending ? "--" : fmt$(a.cashIn)} sub="to buy, set up and fill it" />
            {finalRefi && <Stat label="Cash left in the deal" value={fmt$(Math.max(0, h.cashIn))} sub={h.cashIn <= 0 ? (finalRefi.cashLeftIn <= -1 ? `all your cash is back out, plus ${fmt$(Math.abs(finalRefi.cashLeftIn))}` : "all your cash is back out") : "after the hard money is paid off"} />}
            {finalRefi && finalRefi.payment > 0 && <Stat label="New loan payment" value={fmt$(finalRefi.payment)} sub={`${finalRefi.io ? "per month, interest only" : `per month, ${finalRefi.years} years`}. ${fmt$(finalRefi.pitia)} with taxes and insurance`} />}
            {mfMode && <Stat label="Price per unit" value={pending ? "--" : fmt$(a.pricePerUnit)} sub={`price + renovation / ${a.mf.U} units`} />}
            {!finalRefi && <Stat label={mfMode ? "Cost per door" : "Cost per rentable room"} value={pending ? "--" : fmt$(a.costPerRoom)} sub={mfMode ? "price + renovation / rooms and units you rent" : "price + renovation / rooms"} />}
            {a.balloonDue > 0 && type === "buy" && <Stat label="Balloon due" value={fmt$(a.balloonDue)} sub={`in ${a.balloonYears} years. Refinance or sell by then.`} tone="warn" />}
            {a.hard ? (() => {
              // Hard money lenders do not use DSCR. The DSCR that matters is the long-term DSCR loan, sized on the after-repair value.
              const rentWord = mfMode || model === "private" ? "traditional" : "whole-house";
              const v = !(arvNum > 0) ? { value: "--", sub: commercial ? "Enter the market cap rate in step 6. The refinance loan, and its DSCR, are based on the value it gives." : "Enter the after-repair value in step 6. The refinance loan, and its DSCR, are based on it.", tone: "bad" }
                : !refi || refi.type !== "dscr" ? { value: "--", sub: "Hard money lenders do not use DSCR. It only applies if your long-term plan is a DSCR loan.", tone: "default" }
                : refi.dscr == null ? { value: "--", sub: mfMode ? "Enter the traditional rent for each unit type in step 3 to see the DSCR on your refinance." : `Enter the ${rentWord} rent in step 3 to see the DSCR on your refinance.`, tone: "default" }
                : refi.cashToClose >= 1 ? { value: refi.dscr.toFixed(2), sub: `On a ${fmt$(refi.newLoan)} DSCR refinance, which does not pay off the ${fmt$(refi.payoff)} you owe. You would bring ${fmt$(refi.cashToClose)} to close. A smaller loan makes the DSCR look better than the deal is.`, tone: "bad" }
                : { value: refi.dscr.toFixed(2), sub: commercial ? `On the ${fmt$(refi.newLoan)} refinance: traditional NOI / new loan payment. Most commercial lenders want 1.20 to 1.25 or higher.` : `On the ${fmt$(refi.newLoan)} DSCR refinance: ${rentWord} rent / new payment with taxes and insurance. Most want ${TARGETS.dscrMin}+.`, tone: refi.dscr >= TARGETS.dscrMin ? "good" : "warn" };
              return <Stat label="Lender DSCR (refinance)" value={v.value} sub={v.sub} tone={v.tone} />;
            })() : <Stat label="Lender DSCR" value={!(arvNum > 0) && bankLoan ? "--" : a.dscr ? a.dscr.toFixed(2) : "--"}
              sub={!(arvNum > 0) && bankLoan ? (commercial ? "Enter the market cap rate in step 6. A 5+ unit building is valued on its income." : "Enter the after-repair value in step 6. Lenders size the loan on what the house is worth.") : a.dscr && commercial ? `Traditional NOI / loan payment. Most commercial lenders want 1.20 to 1.25 or higher.` : a.dscr ? `${mfMode ? "traditional rent of the rented units" : model === "private" ? "traditional rent" : "whole-house rent"} / loan payment with taxes and insurance. Most want ${TARGETS.dscrMin}+${a.dscrRoom ? `. Using your furnished rents: ${a.dscrRoom.toFixed(2)}` : ""}` : mfMode ? "Enter the traditional rent for each unit type in step 3. Most lenders use that, not room or furnished rents." : `Enter the ${model === "private" ? "traditional" : "whole-house"} rent in step 3. Most lenders use that, not room rents.`}
              tone={loanTooBig || (!(arvNum > 0) && bankLoan) ? "bad" : a.dscr == null ? "default" : a.dscr >= TARGETS.dscrMin ? "good" : "warn"} />}
            {finalRefi && <Stat label={mfMode ? "Cost per door" : "Cost per rentable room"} value={pending ? "--" : fmt$(a.costPerRoom)} sub={mfMode ? "price + renovation / rooms and units you rent" : "price + renovation / rooms"} />}
            {loanTooBig && <div className="col-span-2 -mt-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] leading-snug text-rose-900">The DSCR only compares rent to the payment. It does not check value. At the after-repair value you entered, a lender would not make this loan. See step 6.</div>}
            <Stat label="Break-even occupancy" value={h.breakEvenOcc != null ? pct(h.breakEvenOcc) : "--"} sub="rented share needed to cover every cost" tone={h.breakEvenOcc == null ? "default" : h.breakEvenOcc <= 80 ? "good" : h.breakEvenOcc <= 92 ? "warn" : "bad"} />
            {type === "hack" && (() => { const v = a.rentedCount ? cocView(a.coc, a.cashIn, a.cashFlow, a.paybackMonths) : { value: pct(a.coc), sub: "yearly cash flow / cash in" }; return <Stat label="Cash-on-cash" value={v.value} sub={v.sub} />; })()}
            {type !== "hack" && <Stat label="Cap rate" value={pct(a.capRate)} sub="yearly NOI / price + renovation" />}
            {a.hard && <Stat label="Hard money payment" value={fmt$(a.pAndI)} sub={`interest only, ${pct(a.hard.rate)} on ${fmt$(a.loan)} for ${a.hard.termMonths} months${a.setupLoan ? `. Plus ${fmt$(a.setupLoan.payment)} on the furnishing and holding loan` : ""}`} />}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">Monthly breakdown{finalRefi ? ` (${finalRefi.type === "cash" ? "after you pay it off" : finalRefi.type === "private" ? "after the private loan" : finalRefi.kind === "rateterm" ? "after the rate and term refinance" : "after the cash-out refinance"})` : ""}</div>
            <Row label={`Rent (${a.rentedCount} ${a.rentedCount === 1 ? "rental" : "rentals"} at 100%)`} value={fmt$(a.grossRent)} />
            <Row label={`At ${pct(a.occ * 100)} occupancy${a.otherIncome ? " + other income" : ""}`} value={fmt$(a.effectiveIncome)} strong />
            {a.taxesMo > 0 && <Row label="Property taxes" value={`-${fmt$(a.taxesMo)}`} />}
            {a.insMo > 0 && <Row label="Insurance" value={`-${fmt$(a.insMo)}`} />}
            <Row label="Operating costs" value={`-${fmt$(a.opex - a.mgmt)}`} />
            {a.mgmt > 0 && <Row label="Property management" value={`-${fmt$(a.mgmt)}`} />}
            <Row label="Net operating income" value={fmt$(a.noi)} strong />
            {finalRefi ? (<>
              {/* Hard money deal with a long-term plan: show the final numbers, after the hard money is paid off. */}
              {finalRefi.type === "cash"
                ? <Row label="Loan payment (paid off in cash)" value="$0" />
                : <Row label={finalRefi.type === "dscr" ? "DSCR loan payment (P&I)" : finalRefi.io ? "Private loan interest (interest only)" : "Private loan payment (P&I)"} value={`-${fmt$(finalRefi.payment)}`} />}
              {a.setupLoan && !a.setupLoan.payAtRefi && <Row label="Furnishing and holding loan" value={`-${fmt$(a.setupLoan.payment)}`} />}
              <Row label="Cash flow" value={fmt$(finalRefi.cashFlow)} strong />
            </>) : (<>
            {a.pAndI > 0 && <Row label={type === "creative" && d.creativeMode === "subto" ? "Their loan payment" : a.hard ? "Hard money interest (interest only)" : "Loan payment (P&I)"} value={`-${fmt$(a.pAndI)}`} />}
            {a.mi > 0 && <Row label="Mortgage insurance" value={`-${fmt$(a.mi)}`} />}
            {a.notePay > 0 && <Row label="Seller carry note" value={`-${fmt$(a.notePay)}`} />}
            {a.setupLoan && <Row label="Furnishing and holding loan" value={`-${fmt$(a.setupLoan.payment)}`} />}
            <Row label="Cash flow" value={fmt$(a.cashFlow)} strong />
            </>)}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">Cash needed</div>
            {a.cashInLines.length ? a.cashInLines.map((l) => <Row key={l.label} label={l.label} value={fmt$(l.amt)} />) : <div className="text-[12px] text-slate-500">Fill in the deal to see it.</div>}
            <Row label="Total" value={fmt$(a.cashIn)} strong />
          </div>

          {a.premium && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600"><Users className="h-3.5 w-3.5" />Co-living vs. one family</div>
              <Row label="Extra rent vs. the whole-house rent" value={fmt$(a.premium.gross)} />
              <Row label="Extra costs you carry (utilities, wifi, cleaning, supplies, management)" value={`-${fmt$(a.premium.extras)}`} />
              <Row label="What co-living adds each month" value={fmt$(a.premium.net)} strong />
              <div className="mt-1 text-[11px] text-slate-600">{a.premium.net > 0 ? "Renting by the room beats renting the whole house, even after the extra costs." : "At these numbers a traditional rental would do as well or better. Check your room rents."}</div>
            </div>
          )}

          {wit && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-800"><Lightbulb className="h-3.5 w-3.5" />What it takes</div>
              {type === "hack" ? (
                <div className="text-[12.5px] text-emerald-950">
                  {wit.rentNeeded != null && <div>To live for free, the other rooms need to average <b>{fmt$(wit.rentNeeded)}</b> (now {fmt$(wit.avgNow)}).</div>}
                  {wit.maxPrice != null && <div className="mt-1">Or buy at <b>{fmt$(wit.maxPrice)}</b> or less.</div>}
                </div>
              ) : (
                <>
                  <div className="mb-2 flex items-center gap-2 text-[12px] text-emerald-900">Target cash-on-cash <div className="w-20"><Num value={d.targetCoc} onChange={(v) => set("targetCoc", v)} suffix="%" /></div></div>
                  <div className="space-y-1 text-[12.5px] text-emerald-950">
                    {wit.noCashLeft && <div>None of your cash is left in the deal, so any positive cash flow beats your target. The rent only has to cover every cost.</div>}
                    {!wit.noCashLeft && wit.rentNeeded != null && <div>Average rent per {showRooms && !showUnits ? "room" : "rental"}: <b>{fmt$(wit.rentNeeded)}</b> (now {fmt$(wit.avgNow)}).</div>}
                    {wit.maxPrice != null && <div>Most you can pay: <b>{fmt$(wit.maxPrice)}</b>{a.price > 0 ? ` (now ${fmt$(a.price)})` : ""}.</div>}
                    {!wit.noCashLeft && wit.rentNeeded == null && wit.maxPrice == null && <div>This target is out of reach by changing the rent or the price alone. Look at the financing in step 6 or lower the target.</div>}
                    {witBreakeven && witBreakeven.rentNeeded != null && <div className="text-[11.5px] text-emerald-900">Break-even rent: {fmt$(witBreakeven.rentNeeded)} average.</div>}
                  </div>
                </>
              )}
            </div>
          )}

          {a.five && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <button type="button" onClick={() => setShowFive((s) => !s)} className="flex w-full items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">5-year return</span>
                {showFive ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
              </button>
              {showFive && <>
                <Row label="Cash flow" value={fmt$(a.five.cashflow5)} />
                <Row label="Loan paid down" value={fmt$(a.five.paydown)} />
                <Row label={`Appreciation (${pct(num(d.appreciation))}/yr)`} value={fmt$(a.five.appreciation)} />
                <Row label="Depreciation tax savings" value={fmt$(a.five.depreciationSavings)} />
                <Row label="Total over 5 years" value={fmt$(a.five.total)} strong />
                <Row label="Average yearly return on cash in" value={pct(a.five.avgAnnualPct)} muted />
              </>}
            </div>
          )}

          <p className="px-1 text-[11px] leading-snug text-slate-500">For education only. These are estimates, not guarantees, and real results vary. This is not financial, legal or tax advice. Verify every number with your lender, title company, insurance agent, CPA and local codes before you commit.</p>
          <button onClick={onLock} className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-700 transition hover:border-slate-500 hover:bg-slate-50"><Lock className="h-4 w-4" />Lock the analyzer</button>
        </aside>
      </main>
    </div>
  );
}

const CAP_TIP = "What similar buildings in the area sell for, shown as yearly NOI divided by price. A 5+ unit building is valued on its income: traditional NOI divided by this rate. Ask a local commercial broker or appraiser for it. A lower cap rate means a higher value.";

// "How to use" guide, opened from the header. Keep it in step with the step order in CLAUDE.md.
function HowToUse({ onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const steps = [
    ["Address", "Optional. Type the address and pick it from the list. Look up confirms it and gives you links to find the beds, baths, square feet and taxes."],
    ["1. What kind of deal is it?", "Pick Buy & Convert, Creative Buy or House Hack. Then pick how you will rent it: Co-Living by the room, Private units, or Hybrid. In a building, you set how each unit type rents in step 3 instead."],
    ["2. The property", "Bedrooms, bathrooms and square feet as it sits today, and the bathrooms it will have once it is set up. For a duplex up to a 100-unit building, enter the number of units, and step 3 turns into a unit mix."],
    ["3. Rent and income", "List every rentable bedroom or unit after the conversion and what each one rents for, furnished with utilities included. Also enter the traditional whole-house rent. Most lenders qualify the loan on that number, not on room rents. In a building, add each unit type with how many, the bedrooms, how it rents (co-living by the room, mid-term furnished, or traditional 12-month) and its rent, plus a traditional rent for the lender. Then pick who pays the utilities: you in the co-living and mid-term units only, or you in every unit."],
    ["4. Getting it ready", "How many months until it is rented, the renovation items and the furnishing. Open each section to fill it in. Furnishing also takes your own total if you already have one. In a building, furnishing is figured for each co-living and mid-term unit from the unit mix. Traditional units are unfurnished."],
    ["5. Monthly operating costs", "These start with Hobknob's 12-month averages for a 5-bedroom co-living home. Change any of them to match your house and market. In a building, each cost is per unit, per room or for the whole building and multiplies out for you. Each tip shows where the starting number came from, and a note warns you if the total looks low for the income. Management is $61.50 per door: each co-living room and each private or traditional unit."],
    ["6. Buying it", "The price, the loan and the after-repair value. The price and the after-repair value are both required, so there are no numbers and no verdict until they are in. If you use hard money, pick your long-term plan to pay it off. On a 5+ unit building, enter the market cap rate instead of an after-repair value, because those buildings are valued on their income. House hacking works up to 4 units."],
    ["7. 5-year assumptions", "Appreciation and taxes for the 5-year return. It does not show for hard money, because that loan comes due."],
  ];
  const results = [
    ["The verdict", `Strong, Solid, Thin or Pass, based on cash-on-cash: ${TARGETS.cocStrong}% or more is strong, ${TARGETS.cocSolid}% is solid, ${TARGETS.cocThin}% is thin.`],
    ["Cash flow and cash-on-cash", "What the house makes each month after every cost, and that yearly cash flow compared to the cash you put in. On hard money deals these are the numbers after the hard money is paid off."],
    ["Lender DSCR", `The traditional rent divided by the loan payment with taxes and insurance. Most lenders want ${TARGETS.dscrMin} or higher. On a 5+ unit building it is the traditional NOI divided by the loan payment, and most commercial lenders want 1.20 to 1.25 or higher.`],
    ["Building results", "For 2 or more units you also see the price per unit and the cost per door. On 5+ units you see the value at your cap rate, and when the loan comes due (the balloon) and how much will still be owed."],
    ["What it takes", "Set a target cash-on-cash and it shows the average rent, or the most you can pay, to hit it."],
  ];
  const tools = [
    ["Your work saves as you type", "It stays in this browser. Save deal keeps a copy under My deals so you can come back to it."],
    ["New", "Starts a blank deal and clears the form, so save first if you want to keep the one you have."],
    ["Report", "Downloads a one-page summary of the deal to share or print."],
    ["Contractor documents", "Print a Scope of Work, Punch List and Rehab Estimate built from this deal. Type over any text to change it. For now they are built for one house, so for a building, edit them unit by unit."],
    ["Before you commit", "A checklist of what to confirm for your deal type and building size before you make an offer."],
    ["The ⓘ icons", "Tap one next to any field for a quick explanation."],
  ];
  const List = ({ items }) => (
    <ul className="space-y-2">
      {items.map(([t, x]) => <li key={t} className="text-[13px] leading-snug text-slate-700"><b className="text-slate-900">{/[?.]$/.test(t) ? t : `${t}.`}</b> {x}</li>)}
    </ul>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label="How to use the analyzer">
      <div className="relative w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl sm:p-6">
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X className="h-5 w-5" /></button>
        <h2 className="pr-8 text-lg font-extrabold text-slate-900">How to use the analyzer</h2>
        <p className="mt-1 text-[13px] leading-snug text-slate-600">Fill in the steps from top to bottom. The results update as you type. They sit on the right on a computer, and below the form on a phone. Every number is an estimate, so check it with your lender, contractor and local market before you make an offer.</p>
        <div className="mt-4 space-y-5">
          <div><div className="mb-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: BRAND }}>The steps</div><List items={steps} /></div>
          <div><div className="mb-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: BRAND }}>Reading the results</div><List items={results} /></div>
          <div><div className="mb-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: BRAND }}>Saving and other tools</div><List items={tools} /></div>
        </div>
        <button onClick={onClose} className="mt-5 w-full rounded-lg px-4 py-2.5 text-sm font-bold text-white" style={{ background: BRAND }}>Got it</button>
      </div>
    </div>
  );
}

// Address line at the top. Free U.S. Census check (standardized address, county, map pin) plus one-tap
// links to the public sites where students find beds, baths, sq ft and taxes. No paid data service.
const gsearch = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
function AddressBar({ d, set }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const addr = (d.address || "").trim();
  const lk = d.lookup && d.lookup.q === addr ? d.lookup : null;
  const lookUp = async (which) => {
    const q = (typeof which === "string" ? which : addr).trim();
    if (!q) return;
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/address?q=${encodeURIComponent(q)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error || "Address lookup failed. Try again in a minute.");
      else set("lookup", { q, ...j });
    } catch { setErr("Could not reach the address service. Check your connection."); }
    setBusy(false);
  };
  // Predictions as they type (like the old calculator). Picking one fills the box and runs the check.
  const [sugs, setSugs] = useState([]);
  const [src, setSrc] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const boxRef = useRef(null);
  const timer = useRef(null);
  const reqId = useRef(0);
  useEffect(() => {
    const onDoc = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("touchstart", onDoc); clearTimeout(timer.current); };
  }, []);
  const fetchSugs = (q) => {
    clearTimeout(timer.current);
    if (!q || q.trim().length < 4) { setSugs([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      const id = ++reqId.current;
      try {
        const r = await fetch(`/api/autocomplete?q=${encodeURIComponent(q.trim())}`);
        const j = r.ok ? await r.json() : {};
        if (id !== reqId.current) return; // an older answer arrived late, ignore it
        const list = j.suggestions || [];
        setSugs(list); setSrc(j.source || ""); setOpen(list.length > 0); setHi(-1);
      } catch { if (id === reqId.current) setSugs([]); }
    }, 300);
  };
  const pick = (s) => { clearTimeout(timer.current); reqId.current++; set("address", s); setOpen(false); setSugs([]); lookUp(s); };
  const onKey = (e) => {
    if (open && sugs.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, sugs.length - 1)); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); return; }
      if (e.key === "Escape") { setOpen(false); return; }
      if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(sugs[hi]); return; }
    }
    if (e.key === "Enter") { e.preventDefault(); setOpen(false); lookUp(); }
  };
  const links = addr ? [
    ["Zillow", gsearch(`${addr} zillow`)],
    ["Redfin", gsearch(`${addr} redfin`)],
    ["Realtor.com", gsearch(`${addr} realtor.com`)],
    ["Google Maps", `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`],
    ...(lk?.found && lk.lat != null ? [["Street View", `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lk.lat},${lk.lng}`]] : []),
    ["County property records", gsearch(`${lk?.county ? `${lk.county} ${lk.state} ` : ""}property records ${addr}`)],
  ] : [];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <label className="block">
        <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700"><MapPin className="h-3.5 w-3.5" />Property address</span>
        <div className="flex gap-2">
          <div ref={boxRef} className="relative flex-1">
            <input className={inputCls} value={d.address ?? ""} placeholder="123 Main St, Louisville, KY 40203" autoComplete="off"
              onChange={(e) => { set("address", e.target.value); fetchSugs(e.target.value); }}
              onFocus={() => sugs.length && setOpen(true)} onKeyDown={onKey} />
            {open && sugs.length > 0 && (
              <ul className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                {sugs.map((s, i) => (
                  <li key={s}>
                    <button type="button" onMouseEnter={() => setHi(i)} onClick={() => pick(s)}
                      className={`flex w-full items-start gap-2 px-3 py-2 text-left text-sm ${i === hi ? "bg-emerald-50 text-emerald-800" : "text-slate-700 hover:bg-slate-50"}`}>
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" /><span>{s}</span>
                    </button>
                  </li>
                ))}
                <li className="border-t border-slate-100 px-3 py-1 text-right text-[10px] text-slate-400">{src === "google" ? "powered by Google" : src === "osm" ? "© OpenStreetMap contributors" : ""}</li>
              </ul>
            )}
          </div>
          <button type="button" onClick={() => { setOpen(false); lookUp(); }} disabled={!addr || busy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white disabled:opacity-50" style={{ background: BRAND }}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}Look up
          </button>
        </div>
      </label>
      {err && <div className="mt-2 text-[12px] text-rose-600">{err}</div>}
      {lk && lk.found && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-700">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Address found</span>
          {lk.county && <span>{lk.county}, {lk.state}</span>}
          <span className="text-slate-500">Official match: {lk.matched}</span>
        </div>
      )}
      {lk && !lk.found && <div className="mt-2 text-[12px] text-amber-700">The Census address service could not match this address. Check the spelling and include the city and state. You can still use the links below.</div>}
      {links.length > 0 && (
        <div className="mt-3">
          <div className="flex flex-wrap gap-1.5">
            {links.map(([label, href]) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-600 hover:text-emerald-700">
                {label}<ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] leading-snug text-slate-600">Get the bedrooms, bathrooms and square feet from Zillow or Redfin and type them into step 2. County records show last year's property taxes. Divide by 12 and enter it in step 6 with the "use $" button.</p>
        </div>
      )}
    </section>
  );
}

// Printable contractor documents, filled in from this deal.
// Step 3 for a building: one row per unit type. Each row rents co-living by the room, private mid-term
// (furnished, utilities included) or traditional 12-month (unfurnished, tenant pays utilities unless the
// owner covers them). Every row gets a traditional rent, because lenders size the loan on it (Brian).
function UnitMix({ d, a, type, setMix, addMix, removeMix, set }) {
  const mf = a.mf;
  const rows = d.mix || [];
  const sel = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500";
  return (
    <div className="mb-4">
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-bold text-slate-800">Unit type {i + 1}</span>
              <div className="flex items-center gap-2">
                {type === "hack" && <button type="button" onClick={() => setMix(i, "live", !r.live)} className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${r.live ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}>{r.live ? "You live in one" : "I live in one"}</button>}
                {rows.length > 1 && <button type="button" onClick={() => removeMix(i)} aria-label={`Remove unit type ${i + 1}`} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"><X className="h-4 w-4" /></button>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <Field label="Name" className="col-span-2 sm:col-span-1"><Text value={r.label} onChange={(v) => setMix(i, "label", v)} placeholder="2 bed" /></Field>
              <Field label="How many"><Num value={r.count} onChange={(v) => setMix(i, "count", v)} /></Field>
              <Field label="Bedrooms" tip={r.use === "coliving" ? "Bedrooms in each unit that rent by the room." : "Bedrooms in each unit. Used for the furnishing estimate."}><Num value={r.beds} onChange={(v) => setMix(i, "beds", v)} /></Field>
              <Field label="Rented as" className="col-span-2 sm:col-span-1" tip="Co-living: each bedroom rents on its own, furnished, utilities included. Mid-term: the whole unit rents furnished, utilities included. Traditional: a normal 12-month lease, unfurnished, tenant pays utilities.">
                <select className={sel} value={r.use} onChange={(e) => setMix(i, "use", e.target.value)} aria-label="Rented as">
                  {Object.keys(MF_USES).map((k) => <option key={k} value={k}>{{ coliving: "Co-living", private: "Mid-term", traditional: "Traditional" }[k]}</option>)}
                </select>
              </Field>
              <Field label={r.use === "coliving" ? "Rent per room" : "Rent per unit"} hint="monthly"><Money value={r.rent} onChange={(v) => setMix(i, "rent", v)} placeholder="rent" /></Field>
              {r.use === "traditional"
                ? <Shown label="Traditional rent" hint="same" value={num(r.rent) > 0 ? fmt$(num(r.rent)) : "--"} />
                : <Field label="Traditional rent" hint="per unit" tip="What one of these units would rent for on a normal 12-month lease, unfurnished, tenant pays utilities. Lenders use this, not room or furnished rents, to size the loan."><Money value={r.tradRent} onChange={(v) => setMix(i, "tradRent", v)} placeholder="rent" /></Field>}
            </div>
          </div>
        ))}
      </div>
      {rows.length < MAX_MIX_ROWS && <button type="button" onClick={addMix} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"><Plus className="h-3.5 w-3.5" />Add a unit type</button>}
      {mf && (
        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-snug text-slate-700">
          <b>{mf.U} units</b>: {[mf.uCo ? `${mf.uCo} co-living with ${mf.rCo} rooms` : "", mf.uPriv ? `${mf.uPriv} private mid-term` : "", mf.uTrad ? `${mf.uTrad} traditional` : ""].filter(Boolean).join(", ") || "none yet"}. {a.rentedCount} doors that pay rent, {fmt$(a.grossRent)} a month at full occupancy.
        </div>
      )}
      {mf && mf.mismatch && mf.U > 0 && <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">The unit mix adds up to {mf.U} units, but step 2 says {mf.declared}. The math uses the unit mix.</div>}
      {type === "hack" && !rows.some((r) => r.live) && <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">Tap "I live in one" on the unit type you will live in, so that unit is not counted as rent.</div>}
      <p className="mt-2 text-[11.5px] text-slate-600">Find room rents near the property on Facebook Marketplace, Furnished Finder, PadSplit, Roomster and Airbnb. Check Furnished Finder and Airbnb monthly stays for furnished units, and Zillow rentals for traditional rents.</p>
      <div className="mt-3">
        <Field label="Who pays the utilities?">
          <Chips value={d.mfUtilities || "furnished"} onChange={(v) => set("mfUtilities", v)} opts={[["furnished", "You pay in co-living and mid-term units only"], ["all", "You pay in every unit"]]} />
        </Field>
        <p className="mt-1.5 text-[11.5px] text-slate-600">{d.mfUtilities === "all" ? "You cover the utilities in every unit, traditional ones too. That is common in buildings with one meter for everything." : "Co-living and mid-term units include utilities. Traditional tenants pay their own, and you still cover water, sewer, trash and the common areas."}</p>
      </div>
    </div>
  );
}

// Step 5 for a building: each line is per unit, per room or for the whole building, then multiplied out.
function MfExpenses({ d, a, setIn, set }) {
  const mf = a.mf;
  if (!mf) return null;
  const word = { unit: "unit", tenantPays: "traditional unit", included: "unit you cover", room: "co-living room", furnished: "furnished unit", coUnit: "co-living unit", building: "" };
  const total = a.opex + a.taxesMo + a.insMo;
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-3">
        {mf.lines.map((l) => {
          const src = (MF_EXPENSES.find((e) => e[0] === l.k) || [])[4];
          return (
            <Field key={l.k} label={l.label} hint={l.basis === "building" ? "for the building" : `per ${word[l.basis]} x ${l.count.toLocaleString()} = ${fmt$(l.amt)}`} tip={src || undefined}>
              <Money value={(d.mfExp || {})[l.k] ?? ""} onChange={(v) => setIn("mfExp", l.k, v)} placeholder={String(mfDefault(l.k, mf.U))} />
            </Field>
          );
        })}
        <Field label="Management per door" hint={d.selfManage ? "self-managed" : `x ${a.rentedCount} = ${fmt$(a.mgmt)}`} tip="Hobknob budgets $61.50 per door per month: each room in a co-living unit and each private or traditional unit. Keep it in even if you self-manage, so the deal still works the day you hire it out.">
          <Money value={d.selfManage ? "0" : d.mgmtPerRoom} onChange={(v) => set("mgmtPerRoom", v)} />
        </Field>
      </div>
      {a.effectiveIncome > 0 && a.expenseRatio != null && (
        <div className={`mt-3 rounded-lg px-3 py-2 text-[12px] leading-snug ${a.expenseRatio < 35 ? "border border-amber-200 bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-700"}`}>
          Operating costs, taxes and insurance come to {fmt$(total)} a month, <b>{pct(a.expenseRatio)} of the income</b>.{a.expenseRatio < 35 ? " That looks low. Market-rate apartments usually run about 35% to 45%, and co-living and utilities-included units run higher. Something may be missing." : " Market-rate apartments usually run about 35% to 45%. Co-living and utilities-included units run higher because you pay the utilities."}
        </div>
      )}
    </div>
  );
}

function ContractorDocs({ d, setIn, mfMode }) {
  const f = projectFacts(d);
  const docs = d.docs || {};
  const items = [
    ["scope", FileText, "Scope of Work", "Every job your contractor will do, room by room, who buys the materials, payment schedule and signatures.", () => buildScope(d)],
    ["punch", ClipboardList, "Punch List", `A room-by-room walkthrough for the end of the job. Built for ${f.rooms ? `${f.rooms} bedrooms` : f.units ? `${f.units} units` : "your rooms"} and ${f.bathCount} bathroom${f.bathCount === 1 ? "" : "s"}.`, () => buildPunch(d)],
    ["rehab", Calculator, "Rehab Estimate", "Take it to the walkthrough. Typical cost ranges, space for quantities and totals, plus your renovation budget from step 4.", () => buildRehab(d)],
  ];
  return (
    <Card title="Contractor documents" sub="Print these for your walkthrough and your contractor. They fill in with this deal's address, bedrooms, bathrooms and the renovation items you entered. Each one opens ready to print or save as a PDF.">
      {mfMode && <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-900">These documents are built for one house for now. For a building, use them as a starting point and edit them unit by unit, since you can type over any text.</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your name"><Text value={docs.ownerName} onChange={(v) => setIn("docs", "ownerName", v)} placeholder="Name or company" /></Field>
        <Field label="Contractor" hint="optional"><Text value={docs.contractor} onChange={(v) => setIn("docs", "contractor", v)} placeholder="Contractor or company" /></Field>
        <Field label="Your phone"><Text value={docs.ownerPhone} onChange={(v) => setIn("docs", "ownerPhone", v)} placeholder="(502) 555-0100" /></Field>
        <Field label="Your email"><Text value={docs.ownerEmail} onChange={(v) => setIn("docs", "ownerEmail", v)} placeholder="you@email.com" /></Field>
      </div>
      {!d.address && <div className="mt-2 text-[12px] text-amber-700">Add the property address at the top so it prints on every page.</div>}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {items.map(([key, Icon, title, desc, build]) => (
          <button key={key} type="button" onClick={() => openPrintable(build(), `${key}.html`)}
            className="flex flex-col items-start rounded-xl border-2 border-slate-200 bg-white p-3 text-left transition hover:border-emerald-600">
            <span className="flex items-center gap-2 text-sm font-bold text-slate-900"><Icon className="h-4 w-4 text-emerald-700" />{title}</span>
            <span className="mt-1 text-[11.5px] leading-snug text-slate-600">{desc}</span>
            <span className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-bold text-emerald-700"><Download className="h-3.5 w-3.5" />Open to print</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-snug text-slate-500">These are templates to start from, not legal contracts. Have a local attorney review any contract before you sign it, and confirm code requirements with your building department.</p>
    </Card>
  );
}

// Before-you-commit checklist, by deal type.
function Checklist({ type, mf }) {
  const [open, setOpen] = useState(false);
  const common = [
    "Zoning and occupancy rules: how many unrelated adults can live there, and whether rent-by-the-room is allowed.",
    "Fire and safety code for every bedroom: egress window, smoke and CO detectors, a door that locks.",
    "Parking: one spot per resident is a common local requirement for room rentals.",
    "Insurance quote for a policy that covers rent-by-the-room.",
    "HOA rules, if there is an HOA. Many ban short and mid-term rentals or room rentals.",
  ];
  const byType = {
    buy: ["Which rent your lender will use. Most qualify the loan on traditional rent, not room rents. Brian knows of only one lender that counts by-the-room income, and a few that count Airbnb income. Ask before you are under contract.", "Contractor bids for every conversion line, plus 10-15% for surprises."],
    creative: ["An attorney or title company experienced in Subject-To and seller financing.", "The mortgage statement, to verify the balance, payment and that it is current.", "A plan for the due-on-sale clause, and how payments will be made and verified."],
    hack: ["The lender's owner-occupancy rules: how long you must live there.", "Whether house rules and shared space still work for you as the person living there."],
  };
  // Buildings (2+ units): extra items. 5+ units: commercial loan terms too.
  const building = !mf ? [] : [
    "The rent roll and the last 12 months of income and expenses from the seller, plus the actual utility bills.",
    "Whether each unit has its own meters. That decides who can pay the utilities.",
    "City rules for renting by the room in a multi-unit building. Some cities license it or limit it, especially in bigger buildings.",
    ...(mf.commercial ? ["The commercial loan terms in writing: the rate, the amortization, when the balloon comes due, and any prepayment penalty."] : []),
  ];
  const items = [...common, ...(byType[type] || []), ...building];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-800"><Layers className="h-4 w-4" />Before you commit</span>
        {open ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
      </button>
      {open && <ul className="mt-3 space-y-1.5">{items.map((t) => <li key={t} className="flex gap-2 text-[12.5px] text-slate-700"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />{t}</li>)}</ul>}
    </section>
  );
}

// Downloadable one-page report.
function downloadReport(d, a, wit) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const row = (k, v) => `<tr><td>${esc(k)}</td><td class="n">${esc(v)}</td></tr>`;
  const name = d.name || d.address || "Co-living deal";
  const rents = [...(["coliving", "hybrid"].includes(d.model) ? d.rooms.map((r, i) => `Room ${i + 1}: ${fmt$(num(r.rent))}${r.owner && d.dealType === "hack" ? " (owner)" : ""}`) : []),
    ...(["private", "hybrid"].includes(d.model) ? d.units.map((u, i) => `Unit ${i + 1}: ${fmt$(num(u.rent))}${u.owner && d.dealType === "hack" ? " (owner)" : ""}`) : [])].join(", ");
  // Hard money lenders do not use DSCR. On those deals the report shows the DSCR of the long-term DSCR refinance, sized on the after-repair value.
  const rf = a.hard ? refiPlan(d, a) : null;
  const hl = a.headline;   // the final numbers once the hard money is paid off
  // What it takes, in words. Left out of the report when there is nothing to say.
  const witText = !wit ? "" : d.dealType === "hack"
    ? [wit.rentNeeded != null ? `To live for free, the other rooms need to average ${fmt$(wit.rentNeeded)} (now ${fmt$(wit.avgNow)}).` : "", wit.maxPrice != null ? `Or buy at ${fmt$(wit.maxPrice)} or less.` : ""].filter(Boolean).join(" ")
    : [`Target cash-on-cash: ${pct(num(d.targetCoc) || 15)}.`,
      wit.noCashLeft ? "None of your cash is left in the deal, so any positive cash flow beats the target." : wit.rentNeeded != null ? `Average rent needed: ${fmt$(wit.rentNeeded)} (now ${fmt$(wit.avgNow)}).` : "",
      wit.maxPrice != null ? `Most you can pay: ${fmt$(wit.maxPrice)}${a.price > 0 ? ` (now ${fmt$(a.price)})` : ""}.` : "",
      !wit.noCashLeft && wit.rentNeeded == null && wit.maxPrice == null ? "The target is out of reach by changing the rent or the price alone." : ""].filter(Boolean).join(" ");
  const dscrRows = a.hard
    ? (rf && rf.type === "dscr" && !rf.missingValue && rf.dscr != null ? row(`Lender DSCR on the ${fmt$(rf.newLoan)} refinance (traditional rent)`, rf.dscr.toFixed(2)) : "")
    : `${a.dscr ? row(a.mf && a.mf.commercial ? "Lender DSCR (traditional NOI / loan payment)" : "Lender DSCR (traditional rent)", a.dscr.toFixed(2)) : ""}${a.dscrRoom && !(a.mf && a.mf.commercial) ? row("DSCR using furnished rents (few lenders count this)", a.dscrRoom.toFixed(2)) : ""}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(name)} | Hobknob's Deal Analysis</title>
<style>body{font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#0f172a;max-width:760px;margin:24px auto;padding:0 16px}
h1{font-size:22px;margin:8px 0 2px}h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#475569;margin:22px 0 6px;border-bottom:2px solid #6cbb4a;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-size:13px}td{padding:5px 4px;border-bottom:1px solid #e2e8f0}td.n{text-align:right;font-family:ui-monospace,Menlo,monospace}
.v{border:2px solid #6cbb4a;border-radius:10px;padding:10px 12px;margin-top:10px}.muted{color:#64748b;font-size:11px;margin-top:24px}</style></head><body>
<img src="${location.origin}/academy-logo.png" alt="Hobknob Co-Living Academy" style="height:52px">
<h1>${esc(name)}</h1><div>${esc(d.address)} · ${esc(DEAL_TYPES[d.dealType])} · ${esc({ coliving: "Co-Living", private: "Private units", hybrid: "Hybrid" }[d.model])}</div>
<div class="v"><b>${esc(a.verdict.label)}</b><br>${esc(a.verdict.note)}</div>
<h2>Results</h2><table>
${row(hl.isFinal ? "Monthly cash flow (after the hard money is paid off)" : "Monthly cash flow", fmt$(hl.cashFlow))}${row("Cash needed", fmt$(a.cashIn))}${hl.isFinal ? row("Cash left in the deal", fmt$(Math.max(0, hl.cashIn))) : ""}${hl.isFinal && hl.refi.payment > 0 ? row("New loan payment", fmt$(hl.refi.payment)) : ""}${row("Cash-on-cash", hl.cashIn <= 0 && hl.cashFlow > 0 ? "\u221E (no cash left in the deal)" : pct(hl.coc))}
${a.mf ? row("Units in the building", `${a.mf.U} (${[a.mf.uCo ? `${a.mf.uCo} co-living, ${a.mf.rCo} rooms` : "", a.mf.uPriv ? `${a.mf.uPriv} private mid-term` : "", a.mf.uTrad ? `${a.mf.uTrad} traditional` : ""].filter(Boolean).join(", ")})`) + row("Price per unit", fmt$(a.pricePerUnit)) : ""}${a.mf && a.mf.commercial && a.arvUsed > 0 ? row(`Value at a ${pct(a.mf.cap)} cap rate (traditional income)`, fmt$(a.arvUsed)) : ""}${a.balloonDue > 0 && a.type === "buy" ? row(`Balloon due in ${a.balloonYears} years`, fmt$(a.balloonDue)) : ""}${a.expenseRatio != null && a.mf ? row("Expenses as a share of income", pct(a.expenseRatio)) : ""}
${row(a.mf ? "Cost per door" : "Cost per rentable room", fmt$(a.costPerRoom))}
${dscrRows}${hl.breakEvenOcc != null ? row("Break-even occupancy", pct(hl.breakEvenOcc)) : ""}
${a.hack ? row("Your monthly housing cost", fmt$(Math.max(0, a.hack.yourCost))) : ""}</table>
<h2>Monthly</h2><table>
${row("Rent at 100%", fmt$(a.grossRent))}${row(`Income at ${pct(a.occ * 100)} occupancy`, fmt$(a.effectiveIncome))}
${a.taxesMo ? row("Taxes", `-${fmt$(a.taxesMo)}`) : ""}${a.insMo ? row("Insurance", `-${fmt$(a.insMo)}`) : ""}
${a.opexLines.filter((l) => l.amt).map((l) => row(l.label, `-${fmt$(l.amt)}`)).join("")}${a.mgmt ? row("Property management", `-${fmt$(a.mgmt)}`) : ""}
${row("Net operating income", fmt$(a.noi))}${hl.isFinal ? `${hl.refi.payment > 0 ? row("New loan payment", `-${fmt$(hl.refi.payment)}`) : ""}${a.setupLoan && !a.setupLoan.payAtRefi ? row("Furnishing and holding loan", `-${fmt$(a.setupLoan.payment)}`) : ""}${row("Cash flow", fmt$(hl.cashFlow))}` : `${a.debtService ? row("Debt payments", `-${fmt$(a.debtService)}`) : ""}${row("Cash flow", fmt$(a.cashFlow))}`}</table>
<h2>Cash needed</h2><table>${a.cashInLines.map((l) => row(l.label, fmt$(l.amt))).join("")}${row("Total", fmt$(a.cashIn))}</table>
<h2>Rents</h2><div style="font-size:13px">${esc(rents || "none entered")}</div>
${a.five ? `<h2>5-year return</h2><table>${row("Cash flow", fmt$(a.five.cashflow5))}${row("Loan paid down", fmt$(a.five.paydown))}${row("Appreciation", fmt$(a.five.appreciation))}${row("Depreciation tax savings", fmt$(a.five.depreciationSavings))}${row("Total", fmt$(a.five.total))}</table>` : ""}
${witText ? `<h2>What it takes</h2><div style="font-size:13px">${esc(witText)}</div>` : ""}
${d.notes ? `<h2>Notes</h2><div style="font-size:13px;white-space:pre-wrap">${esc(d.notes)}</div>` : ""}
<p class="muted">Prepared with Hobknob's Deal Analyzer on ${new Date().toLocaleDateString()}. For education only. These are estimates, not guarantees, and real results vary. Not financial, legal or tax advice. Verify every number before you commit.</p>
</body></html>`;
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "deal"}-analysis.html`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
