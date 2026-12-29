# finance-calculator

A fixed-rate home loan payment and a month-by-month rent-versus-buy comparison, with the formulas on the page.

The Retire tab carries a balance from a chosen age to a chosen end. Each year is a real S&P 500 year, redrawn in stretches, and the lines are the balances 9 in 10 and 3 in 4 of those markets beat. The median is left out: spending it supports runs out in half of markets. The top card holds that spending fixed and says how much to save this year to last in 9 of 10 markets (or 3 of 4, or half), then shows each later year's amount, rechecked from the balance you would have, if markets are typical (bars) or below average (dashed). The balance chart sits in a drop-down below it. The spending knob is what you keep after federal and California tax. The headline number is the spend that lasted in 9 out of 10 of those markets. The math is in `js/retirement-model.js`.

The Rent it out tab races two people with the same starting cash and the same monthly savings. One buys stocks. The other buys rentals and can borrow against the equity in them to buy more. It runs 300 simulated markets and says how often the rentals win, how the homes, debt, and leverage build, what more homes does to the range, and what each landlord advantage is worth. Passive is full price, typical rent, and a paid manager; Operator buys under market, renovates, and self-manages, with the hours counted as pay. Stocks on a broker's loan, with margin calls, run alongside. One home's cash flow, cap rate, and price map are below. The race is in `js/rental-race.js` and the single home in `js/rental-model.js`.

Live site: [https://rhianc.github.io/finance-calculator/](https://rhianc.github.io/finance-calculator/)

Open `index.html` in a browser, or serve the folder so the stylesheet and scripts load:

```bash
python3 -m http.server 8765
```

Then visit `http://127.0.0.1:8765/`.

The calculation lives in `js/model.js`. Check it with JavaScriptCore:

```bash
jsc test/model.test.js
jsc -m test/retirement.test.mjs
```

On macOS `jsc` lives at `/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc`.

The stock return is an expected (average) yearly return, 7.9% by default: the building-block forecast for November 2026, the method behind published long-run forecasts such as AQR's. The S&P 500's 1.1% dividend yield plus 3.0% real earnings growth, averaged with an earnings-yield view and valuations held flat, is 3.7% a year after inflation; the 2.2% inflation the bond market expects (10-year breakeven, also the default inflation) makes it 6.0% compounded. Forecasts made this way beat the historical average 10 and 20 years ahead on Shiller's data since 1906. Wealth multiplies, so a typical path compounds below the expected return. The housing pages compound the stocks at (1+μ)e^(−σ²/2) − 1 with the S&P 500's 19% volatility (16% in Last 35 years, which reproduces 1991–2025), then take off a 0.4% dividend-tax drag. The Retire page shows both the average and the compound real return of its shifted history. Every stock account is taxed on its gain when the comparison sells it, the same as the house. Rent has its own growth rate, which defaults to the home's appreciation so price-to-rent holds.

Federal brackets, the standard deduction, and the long-term gain bands follow tax year 2026. Household income sets the federal bracket, the state bracket for the selected state, the state income tax that uses up the SALT cap, and the tax on a sale, including the 3.8% net investment income tax. The SALT cap returns to $10,000 in 2030. Home appreciation starts from the FHFA purchase-only house price index, seasonally adjusted, compounded from 1991 Q1 through 2026 Q2 for the selected state and for major metros in that state. Insurance starts from the Insurify average premium for $300,000 of dwelling coverage and a $1,000 deductible, as of October 21, 2026, scaled to the home price. Flood is not included. Appreciation and insurance fill in when the state or city changes. Insurance also refills when the price changes. State income tax refills when income, filing status, or the state changes. Any of them can be edited. The page states the assumptions and what it leaves out.
