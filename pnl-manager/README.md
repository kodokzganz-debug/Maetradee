# MAETRADE P&L Manager

Android-first trading journal and performance workspace. The original root application remains untouched; this app is developed in parallel under `pnl-manager/`.

## Current foundation

- React + TypeScript + Vite.
- Dark purple glassmorphism responsive dashboard.
- Domain types for accounts, trades, expenses, and risk profiles.
- Pure financial calculation engine for net P&L, win rate, profit factor, expectancy, realized R, equity curve, and maximum drawdown.
- Unit tests for financial calculation edge cases.

## Financial conventions

- `grossPnl` is the broker-reported gross result in the account currency. The app does not guess contract sizes, tick values, pip values, or instrument-specific conversion rules.
- `commission` and `otherFees` are non-negative expense amounts and are subtracted.
- `swap` is signed: positive values are credits and negative values are charges.
- `netPnl = grossPnl - commission + swap - otherFees`.
- Realized R is `netPnl / riskAmount`; average realized R only includes closed trades with a positive recorded initial risk.
- Profit factor is null when there are profits but no losing trades, avoiding a misleading infinite display.
- Drawdown is measured from the highest equity reached, including the account's initial balance.

## Run locally

```bash
npm install
npm run dev
npm test
npm run build
```

## Not connected yet

Authentication, database persistence, multi-account data isolation, broker CSV import, expenses UI, configurable risk limits, and production analytics wiring are planned implementation stages. Demo dashboard figures remain illustrative until connected to persisted user data.
