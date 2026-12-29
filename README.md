# finance-calculator

A fixed-rate home loan payment and a month-by-month rent-versus-buy comparison, with the formulas on the page.

Each page opens with one chart, the answer, and the main sliders. Everything else is a closed row that shows its own short answer, so a page can be read without opening anything. `js/page.js` runs the rows: what is inside is worked out, and any chart or math library loaded, only when a row opens. The price map is a small canvas (`js/heatmap.js`). The retirement math runs in workers (`js/start-worker.js`), so the page never freezes.

The Retire tab says what to save this year so the money lasts in 9 of 10 markets (or 3 of 4, or half). Each year is a real S&P 500 year, redrawn in stretches. The chart shows that amount for every year until you retire, rechecked from the balance you would have: bars if markets are typical, a dashed line if they are weak (1 in 4). When that is more than the 401(k) takes, it draws what is needed and marks the limit. Lower down, your balance at every age: bars for a typical market, a dashed line for the level 9 in 10 markets beat, and the age it runs out. Spending is what you keep after federal and state tax. An employer match goes in on top of your own deposit; it starts at 4% of pay, the median plan's. Pay is taxed by the state you live in and withdrawals by the state you retire in, with each state's break for retirees (`js/state-retire.js`): some leave 401(k) withdrawals alone, some leave out part, and eight still tax some Social Security. Those amounts are 2026's where published and the latest year's otherwise. Swings can be changed there too, which stretches or shrinks the real years around their average. Social Security is worked out from pay with the 2026 formula and cut to the 78% the fund could pay after 2032, until you type your own. The math is in `js/retirement-model.js`.

On the Rent it out tab the rent follows the price and the place. Move it and your difference from the usual rent is kept, as a percent, when either changes.

The Live in it tab says how often buying beats renting, by how long you stay, the range of outcomes on each side, which one Kelly's rule picks, and the rent, price, and loan rate where the answer flips. The odds come from lognormal distributions, not simulation (`js/odds.js`). `test/odds.test.js` checks them against full simulated markets: the odds agree within about 2 in 100, about 500 times faster.

The Rent it out tab asks how much of your money belongs in rentals instead of stocks. It tries bet sizes (property per dollar of net worth), down payments, and ways of paying for the next home, and picks the smallest bet within 2% of the best average log wealth, the Kelly bet. Then it draws the path that follows, what has to be true for rentals to win, what each thing going wrong does, and where an edge comes from. Passive is full price, typical rent, and a paid manager; Operator buys under market, renovates, and self-manages, with the hours charged at the pay you set. It simulates 300 markets, in mirrored pairs to cut the noise, because buying and forced sales depend on the path: a lognormal fit missed by up to 10% on the largest bets. The simulation is in `js/rental-race.js` and the single home in `js/rental-model.js`.

Stocks and home prices each have their own group of inputs, with a live breakdown (`js/growth.js`): the average year, what swings take off it, and what the money or the home is worth after a bad, typical, and good run. Stock swings start at 19% (the S&P 500's real returns, 1928 to 2025) and home price swings at 8.5% (one metro, Case-Shiller, 1991 to 2026). The live-in rent starts at what a home like it rents for and stays put once you type one. The address keeps every number you change, so links, refreshes, and tab switches hold them.

Mortgage rates wander on both tabs (`js/rates.js`), as much as Freddie Mac's yearly averages did from 1990 to 2026 and as likely up as down, and a loan is refinanced when three years of lower interest cover the cost. The live-in page follows the average loan over 200 rate paths, which `test/odds.test.js` checks against refinancing market by market. The rental page refinances home by home, and only with a job, some equity, and lenders that are lending.

The Live in it tab also checks whether you can carry the home (`js/carry.js`): cash to close, months of bills left in savings, debts against income, what is left each month, and a forced sale. It compares down payments on the same monthly budget, and reruns the odds with one thing changed at a time.

Both tabs list the best and worst metros for the inputs you typed, using each metro's typical house, rent, taxes, and insurance. The place data is in `js/markets.js`, with its sources.

Live site: [https://rhianc.github.io/finance-calculator/](https://rhianc.github.io/finance-calculator/)

Open `index.html` in a browser, or serve the folder so the stylesheet and scripts load:

```bash
python3 -m http.server 8765
```

Then visit `http://127.0.0.1:8765/`.

The calculation lives in `js/model.js`. Check it with JavaScriptCore:

```bash
jsc test/model.test.js
jsc test/odds.test.js
jsc -m test/retirement.test.mjs
```

On macOS `jsc` lives at `/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc`.

The stock return is an expected (average) yearly return, 7.9% by default: the building-block forecast for November 2026, the method behind published long-run forecasts such as AQR's. The S&P 500's 1.1% dividend yield plus 3.0% real earnings growth, averaged with an earnings-yield view and valuations held flat, is 3.7% a year after inflation; the 2.2% inflation the bond market expects (10-year breakeven, also the default inflation) makes it 6.0% compounded. Forecasts made this way beat the historical average 10 and 20 years ahead on Shiller's data since 1906. Wealth multiplies, so a typical path compounds below the expected return. The housing pages compound the stocks at (1+μ)e^(−σ²/2) − 1 with the S&P 500's 19% volatility (16% in Last 35 years, which reproduces 1991–2025), then take off a 0.4% dividend-tax drag. The Retire page shows both the average and the compound real return of its shifted history. Every stock account is taxed on its gain when the comparison sells it, the same as the house. Rent has its own growth rate, which defaults to the home's appreciation so price-to-rent holds.

Federal brackets, the standard deduction, and the long-term gain bands follow tax year 2026. Income and the brackets rise with inflation. Household income sets the federal bracket, the state bracket for the selected state, the state income tax that uses up the SALT cap, and the tax on a sale, including the 3.8% net investment income tax. The SALT cap returns to $10,000 in 2030. Home appreciation starts from the FHFA purchase-only house price index, seasonally adjusted, compounded from 1991 Q1 through 2026 Q2 for the selected state and for major metros in that state. Insurance starts from the Insurify average premium for $300,000 of dwelling coverage and a $1,000 deductible, as of October 21, 2026, scaled to the building's share of the price and never under that $300,000. Upkeep follows the building's share too, and averages 1% of the price. Rents and prices are Zillow's single-family rent and value indexes for November 2026. Property tax is what a new buyer pays, by metro: Census county rates, or the Lincoln Institute's rate on a newly bought home where a cap keeps long-time owners' bills low, and more for rentals in states that tax them more. Flood is not included. Appreciation and insurance fill in when the state or city changes. Insurance also refills when the price changes. State income tax refills when income, filing status, or the state changes. Any of them can be edited. The page states the assumptions and what it leaves out.
