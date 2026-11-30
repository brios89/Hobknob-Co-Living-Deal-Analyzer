# Hobknob's Deal Analyzer: Project Guide

Name shown in the app (Brian, Nov 2026): "Hobknob's Deal Analyzer". It is part of the Hobknob Co-Living Academy.

## Who you're working with
- Brian Rios ("B"), founder of Hobknob Mid-Term Rentals and the Hobknob Co-Living Academy. He calls his AI "Ace."
- Direct, honest pushback over polite agreement. Plain English, analogies welcome.
- HARD RULE: never guess. Read the actual code before answering or editing, and prove a change works before calling it done.
- Copy rules: no em dashes or semicolons in UI text. Never make guarantees. Hobknob co-living homes are for "gentlemen" or "ladies," never "male" or "female." No outside course or company names in the UI. Exception (Brian, Nov 2026): the rental sites named in the rent tips in step 3 (Facebook Marketplace, Furnished Finder, PadSplit, Roomster, Airbnb) are fine.

## What this app is
A deal analyzer for Academy students. Students type the property facts and rents, the app does the math. No property-data APIs, so nothing bills per lookup.
- Deal types: Buy & Convert, Creative Buy (Sub-To or Seller Finance), House Hack.
- No rental arbitrage. Brian does not teach it and has never done it, so it was removed on purpose. Do not add it back.
- Management default: $61.50 per rented room or unit per month (`MGMT_PER_ROOM`).
- Rental models: Co-Living by the room, Private units, Hybrid.
- Step order (Brian, Nov 2026): 1 deal type, 2 property, 3 rent, 4 getting it ready, 5 monthly operating costs, 6 buying it, 7 5-year assumptions. Any "step N" text in the UI must match this order. The "How to use" guide (HowToUse in App.jsx, opened from the header) walks through the same steps, so update it whenever a step, verdict threshold or tool changes.
- HOA dues only count for Private units. For co-living and hybrid the HOA field is hidden and left out of the math, because in Brian's experience about 99% of HOAs do not allow renting by the room. Private units show a caution that many HOAs ban leases under 12 months or renting at all.
- Buy & Convert has a "Hard money / private lender" option (interest only, points, short term). Defaults: 90% of purchase, 100% of rehab, 12%, 2 points, 12 months. The "no money in" view must always carry the skin-in-the-game warning. No 5-year view for hard money because the loan comes due. The hard money section has a "Long-term plan" (refiPlan in calc.js): DSCR refinance, either cash-out (defaults 75% of value, 7.5%, 30 yrs, 3% costs) or rate and term (loan just covers the payoff plus closing costs, up to 80% of value, 7.25%; Brian: you usually get a little back at closing, usually under $1,000), private money lender (student's own terms), or pay it off in cash. Furnishing and holding costs on hard money deals can be paid in cash, added to the hard money loan, or covered by a separate loan (student's terms, optional payoff at the refinance). analyze() loops a few passes because financing them changes the holding cost.
- Multifamily (Brian, Nov 2026, phase 1 built): step 2 asks "Units in the building" (1 = a house, the original single-house path, unchanged). 2 or more turns step 3 into a unit mix (up to 8 rows): each row has a count, bedrooms, how it rents (co-living by the room, private mid-term furnished, or traditional 12-month unfurnished), rent, and a traditional rent per unit for lenders. `multifamily()` in calc.js expands the mix into rooms and units so the main math runs unchanged. Utilities: the owner pays in co-living and mid-term units only, or in every unit. Management stays $61.50 per door (each co-living room and each private or traditional unit). Building expenses are per unit, per room or per building, with researched defaults in `MF_EXPENSES` (sources in the code comments and the field tips). Payroll starts at $0 under 50 units. 2 to 4 units: residential loans, ARV from comps, DSCR on the traditional rent of the rented units. 5+ units: commercial, the market cap rate is required instead of an ARV, value = traditional NOI / cap rate, DSCR = traditional NOI / loan payment, and a balloon (default 7 years). House hacking only up to 4 units. Phase 2 (not built yet): contractor documents per unit.
- Purchase price is required for every deal type (Brian, Nov 2026). Without it the verdict is "Add the purchase price". While any required input is missing (verdict tone "none"), the cash flow and cash-on-cash cards and the phone bar show "--" instead of numbers.
- After-repair value is required for Buy & Convert and House Hack (Brian, Nov 2026). No verdict until it is entered. If a bank, DSCR or FHA loan is more than lenders allow for that value (80%, FHA 96.5%), the verdict fails and step 6 (Buying it) explains why.
- Lender DSCR uses the traditional / whole-house rent the student enters, not room rents. Brian knows of only one lender that counts by-the-room income and a few that count Airbnb income. The furnished-rent DSCR is shown only as a secondary number.
- Hard money lenders do not use DSCR. On hard money deals the results card is "Lender DSCR (refinance)": the DSCR of the long-term DSCR refinance, which is sized on the after-repair value only (no price + rehab fallback). It shows "--" until the ARV is entered, explains itself when the plan is private money or cash, and turns red when the refinance does not cover the payoff. A hard money loan bigger than the ARV fails the verdict. The downloaded report follows the same rule. On hard money deals with a long-term plan (and an ARV for a DSCR refinance), everything headline is the final picture after the payoff (Brian, Nov 2026): the top cards (cash flow, cash-on-cash, break-even), the verdict, the phone bar, the Monthly breakdown, What it takes and the report. analyze() puts these in `a.headline` (final when there is one) and keeps the hard money months in `a.hardPhase`. The top grid adds "Cash left in the deal" and "New loan payment" cards. "Cash needed" stays the upfront cash to buy, set up and fill it.
- Access: a student passcode checked by `api/auth.js` against the `ACADEMY_PASSCODE` env var in Vercel. It fails closed when the variable is missing.
- Free trial (Brian, Nov 2026): an optional second passcode, `TRIAL_PASSCODE` in Vercel. It stops working at 12:00 am Eastern on `TRIAL_ENDS` (YYYY-MM-DD, default 2027-01-01, so the trial runs through Dec 31, 2026), checked on every visit, so no redeploy is needed for it to end. Trial users see a green banner with days left and a "Join the Academy" button to https://www.learncoliving.com. After the end they get a "Your free trial has ended" screen with the same button and a box for the student passcode. Saved deals stay in their browser, so they carry over when they buy. With no `ACADEMY_PASSCODE`, nobody gets in, trial included.

## Architecture
- `src/calc.js`: all deal math as pure functions (`analyze`, `whatItTakes`). Defaults come from Brian's Deal Analyzer sheet. Test math here first.
- `src/App.jsx`: the whole UI. Saved deals and the autosaved draft live in the student's browser (localStorage keys `academy.deals.v1`, `academy.draft.v1`).
- `src/docs.js`: printable, editable contractor documents (type over any text, click boxes to check, download as HTML that keeps edits or as a Word .doc) (Scope of Work, Punch List, Rehab Estimate) built from the deal. Started from Brian's sample forms, corrected and expanded for co-living. Cost ranges are national ballparks (Nov 2026). Never invent a range. Use "Get local bids" when none was verified. Never print the student's budget on the Scope of Work.
- `api/auth.js`: passcode check only.
- Deploy: Vercel auto-deploys the GitHub repo.

## Validated numbers (do not break)
The Falls example from Brian's sheet (5 rooms at $799, $181,000, 80% LTV, 7% / 30 yrs, $7,000 closing, $16,100 furnishing, 0 months to rent, Hobknob default expenses, management set to $50 per room as on the sheet) must show $1,050/mo cash flow, $59,300 cash needed, 21.24% cash-on-cash.

## Working rules
1. `npm run build` must pass before claiming done.
2. Wording is B's call. Do not rename labels he approved without asking.
3. Verdict thresholds (20/12/8% cash-on-cash) live in `TARGETS` in calc.js and are B's to tune.
