
function mppSafeSetDom(el, htmlStr) {
  if (!el) return;
  if (!htmlStr) { el.textContent = ''; return; }
  if (typeof DOMParser === 'function') {
    const raw = String(htmlStr);
    const cleaned = raw.replace(/^\s*(<!--[\s\S]*?-->\s*)*/g, '');
    const tagMatch = cleaned.match(/^<([a-zA-Z0-9]+)/);
    const firstTag = tagMatch ? tagMatch[1].toLowerCase() : '';
    const elTag = (el.tagName || '').toLowerCase();
    let wrapOpen = '', wrapClose = '', selector = '';
    if (firstTag === 'tr' || (!firstTag && (elTag === 'tbody' || elTag === 'thead' || elTag === 'tfoot'))) {
      wrapOpen = '<table><tbody>'; wrapClose = '</tbody></table>'; selector = 'tbody';
    } else if (firstTag === 'td' || firstTag === 'th' || (!firstTag && elTag === 'tr')) {
      const rowParent = (elTag === 'thead' || firstTag === 'th') ? 'thead' : 'tbody';
      wrapOpen = `<table><${rowParent}><tr>`; wrapClose = `</tr></${rowParent}></table>`; selector = 'tr';
    } else if (['tbody', 'thead', 'tfoot', 'colgroup', 'caption'].includes(firstTag) || (!firstTag && elTag === 'table')) {
      wrapOpen = '<table>'; wrapClose = '</table>'; selector = 'table';
    } else if (firstTag === 'col' || (!firstTag && elTag === 'colgroup')) {
      wrapOpen = '<table><colgroup>'; wrapClose = '</colgroup></table>'; selector = 'colgroup';
    } else if (firstTag === 'option' || firstTag === 'optgroup' || (!firstTag && elTag === 'select')) {
      wrapOpen = '<select>'; wrapClose = '</select>'; selector = 'select';
    }
    const doc = new DOMParser().parseFromString(wrapOpen + raw + wrapClose, 'text/html');
    doc.querySelectorAll('script').forEach(s => s.remove());
    const container = selector ? doc.querySelector(selector) : doc.body;
    const nodes = container ? Array.from(container.childNodes) : Array.from(doc.body.childNodes);
    el.replaceChildren(...nodes);
  } else {
    el.textContent = String(htmlStr).replace(/<[^>]+>/g, '');
  }
}

var OFFICIAL_NAMES_MAP = {
  '3195.HK': 'Hang Seng S&P 500 Index ETF',
  '3433.HK': 'CSOP FTSE US Treasury 20+ Years Index ETF',
  '3476.HK': 'Hang Seng JPMorgan US Equity Premium Income Active ETF',
  '3077.HK': 'Premia US Treasury Floating Rate ETF',
  '2800.HK': 'Tracker Fund of Hong Kong',
  '2840.HK': 'SPDR Gold Trust'
};

/**
 * @file portfolio.js
 * @module PortfolioEngineAndExcelIO
 * @version 3.1.2
 * @build 20261031_1955
 * @description Application state persistence, startup ./historical_prices.json & ./company_news.json loaders,
 *   2018+ Dividend Ex-Date/Payout/Entitlement & Auto-Backfill Engine, 4-Pillar Technical & Qualitative Buy/Sell
 *   Signal Engine (0-100), 6-State Trend Regime & 12M Regression Analyzer, Nominal & Real (Inflation-Adjusted)
 *   XIRR Solver, Multi-Currency & GBp FX Normalizer, Configurable Quantitative Settings, and 8-Sheet SheetJS I/O.
 */

var STORAGE_KEY = 'MYPORTFOLIO_STATE_V1';
var TRADE_SIM_STORAGE_KEY = 'MYPORTFOLIO_TRADE_SIM_V1';

function saveTradeSimLocal(rows) {
  try {
    const clean = Array.isArray(rows) ? rows : [];
    localStorage.setItem(TRADE_SIM_STORAGE_KEY, JSON.stringify(clean));
  } catch (e) {
    console.warn('Could not save Trade Simulation rows to localStorage:', e);
  }
}
window.saveTradeSimLocal = saveTradeSimLocal;

function loadTradeSimLocal() {
  try {
    const raw = localStorage.getItem(TRADE_SIM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}
window.loadTradeSimLocal = loadTradeSimLocal;

/**
 * Default customizable parameters exposed in the Settings Page for full manual customization.
 */
var DEFAULT_QUANT_SETTINGS = {
  currency: 'HKD',
  hideMonetaryValues: false,      // Privacy toggle: hide monetary balances, P&L $, shares & avg cost
  githubRepo: 'ahneth/myPortfolio',
  githubBranch: 'main',
  githubToken: '',                // Base reporting currency ('HKD' | 'USD' | 'GBP')
  inflationRatePct: 2.2,          // Annual inflation rate (%) for Real XIRR (Fisher equation)
  riskFreeRatePct: 4.0,
  maxPositionWeightPct: 15.0,     // Max single-stock portfolio weight (%) before trim alert           // Risk-free rate (%) for Sharpe / Valuation comparison
  fxUsdHkd: 7.8453,               // USD -> HKD exchange rate
  fxGbpHkd: 10.4985,              // GBP -> HKD exchange rate (GBp pence auto-scaled by 0.01)
  fxGbpUsd: 1.3382,               // GBP -> USD exchange rate
  whtHkPct: 0.0,                  // HKEX (.HK) dividend withholding tax (%)
  whtUsPct: 30.0,                 // US (.US / NYSE / NASDAQ) dividend withholding tax (%)
  whtUkPct: 0.0,                  // London LSE (.L) dividend withholding tax (%)
  exDateAlertDays: 14,            // Days before Ex-Dividend date to highlight countdown alert
  autoDetectDividends: true,      // Auto-detect historical (2018+) & pending dividend entitlements
  rsiPeriod: 14,                  // Wilder RSI lookback period
  rsiOversold: 32,                // RSI oversold threshold (bullish trigger)
  rsiOverbought: 70,              // RSI overbought threshold (bearish/trim trigger)
  smaShortPeriod: 20,             // Short SMA period (days; or 2M on monthly fallback)
  smaMedPeriod: 50,               // Medium SMA period (days; or 3M on monthly fallback)
  smaLongPeriod: 200,             // Long SMA period (days; or 10M on monthly fallback)
  atrStopMultiplier: 2.0,         // ATR Stop-Loss distance multiplier (Price - k * ATR)
  stopLossFloorPct: 8.0,          // Stop-Loss max drawdown floor (%) below price/support
  peakTroughLookbackMonths: 12,   // Lookback window (months) for Previous Swing Peak & Trough
  recBuyPullbackPct: 6.0,         // Base pullback discount (%) for Recommended Buy Price
  recBuyTroughWeightPct: 40.0,    // Weight (%) given to Previous Trough / Reg Lower Band in Rec. Buy
  recSellTargetGainPct: 18.0,     // Base target gain (%) above price / Avg Cost for Recommended Sell Price
  recSellPeakWeightPct: 45.0,     // Weight (%) given to Previous Peak / Reg Upper Band in Rec. Sell
  signalStrongBuyMin: 78,         // Minimum score (0-100) for STRONG BUY badge
  signalBuyMin: 62,               // Minimum score (0-100) for ACCUMULATE badge
  signalHoldMin: 45,              // Minimum score (0-100) for HOLD badge
  weightMomentum: 30,             // Pillar 1 weight: Technical Momentum & Mean Reversion (%)
  weightTrend: 25,                // Pillar 2 weight: Trend & Moving Average Structure (%)
  weightValuation: 25,            // Pillar 3 weight: Valuation & Target Buy Margin (%)
  weightQuality: 20,              // Pillar 4 weight: Dividend Yield & Fundamental Quality (%)
  defaultDcfGrowthPct: 10.0,      // Default 5-Yr DCF growth rate (%)
  defaultDcfDiscountPct: 9.0,     // Default DCF discount rate / WACC (%)
  defaultDcfTerminalPct: 2.5,     // Default DCF terminal growth rate (%)
  benchmarkHk: '2800.HK',         // Primary HK benchmark ticker for 12M Alpha
  benchmarkUs: 'VOO',             // Primary US/Global benchmark ticker for 12M Alpha
  chartShowSma: true,             // Show SMA overlays on inline stock charts
  chartShowRegChannel: true,      // Show 12M linear regression channel on inline stock charts
  sectorOrder: [],                // User-customized drag-and-drop sector display order
  githubRepoSlug: '',             // Optional GitHub 'owner/repo' for 1-click workflow dispatch
  githubPat: ''                   // Optional GitHub PAT stored strictly in browser localStorage
};

/**
 * Verified 2018-2026 historical dividend ex-dates & per-share payouts for HKEX & US tickers.
 * Ensures portfolios starting in 2018 can immediately reconcile historical dividend entitlements
 * even offline, while merging seamlessly with live Yahoo Finance v8 events=div updates.
 */
var BASELINE_DIVIDEND_HISTORY_2018_2026 = {
  '2800.HK': [
    ['2018-04-27', 0.16, '2018-05-30'],
    ['2018-10-31', 0.79, '2018-11-30'],
    ['2019-04-29', 0.15, '2019-05-31'],
    ['2019-10-31', 0.78, '2019-11-29'],
    ['2020-04-28', 0.09, '2020-05-29'],
    ['2020-10-30', 0.66, '2020-11-30'],
    ['2021-04-29', 0.13, '2021-05-31'],
    ['2021-10-29', 0.54, '2021-11-30'],
    ['2022-04-28', 0.08, '2022-05-31'],
    ['2022-10-28', 0.56, '2022-11-30'],
    ['2023-04-28', 0.1, '2023-05-31'],
    ['2023-10-30', 0.55, '2023-11-30'],
    ['2024-04-29', 0.15, '2024-05-31'],
    ['2024-10-30', 0.62, '2024-11-29'],
    ['2025-04-29', 0.22, '2025-05-30'],
    ['2025-10-30', 0.55, '2025-11-28'],
    ['2026-04-29', 0.19, '2026-05-29'],
    ['2026-10-30', 0.57, '2026-11-30'],
  ],
  '3476.HK': [
    ['2025-08-01', 0.0957, '2025-08-11'],
    ['2025-09-01', 0.1059, '2025-09-09'],
    ['2025-10-02', 0.1067, '2025-10-14'],
    ['2025-11-03', 0.1051, '2025-11-12'],
    ['2025-12-01', 0.1067, '2025-12-09'],
    ['2026-01-02', 0.0957, '2026-01-12'],
    ['2026-02-02', 0.0988, '2026-02-10'],
    ['2026-03-02', 0.0879, '2026-03-10'],
    ['2026-04-01', 0.0871, '2026-04-14'],
    ['2026-05-05', 0.0871, '2026-05-13'],
    ['2026-06-01', 0.0926, '2026-06-09'],
    ['2026-07-02', 0.0918, '2026-07-10'],
    ['2026-08-03', 0.0934, '2026-08-11'],
    ['2026-09-01', 0.1028, '2026-09-10'],
    ['2026-10-02', 0.1004, '2026-10-13'],
    ['2026-11-02', 0.1004, '2026-11-10'],
  ],
  '3433.HK': [
    ['2024-04-18', 1.58, '2024-04-25'],
    ['2024-07-18', 1.52, '2024-07-25'],
    ['2024-10-18', 0.82, '2024-10-28'],
    ['2025-01-17', 0.85, '2025-01-27'],
    ['2025-04-22', 0.82, '2025-04-30'],
    ['2025-07-18', 0.84, '2025-07-28'],
    ['2025-10-17', 0.83, '2025-10-28'],
    ['2026-01-16', 0.83, '2026-01-29'],
    ['2026-04-22', 0.84, '2026-04-29'],
    ['2026-07-22', 0.84, '2026-07-29'],
    ['2026-10-20', 0.84, '2026-10-28'],
  ],
  '3077.HK': [
    ['2024-02-15', 56.1, '2024-02-21'],
    ['2024-05-10', 59.3, '2024-05-17'],
    ['2024-08-08', 52.3, '2024-08-13'],
    ['2024-11-08', 52.0, '2024-11-14'],
    ['2025-02-14', 46.1, '2025-02-20'],
    ['2025-05-14', 44.55, '2025-05-20'],
    ['2025-08-07', 37.58, '2025-08-12'],
    ['2025-11-05', 41.97, '2025-11-11'],
    ['2026-02-06', 37.66, '2026-02-12'],
    ['2026-05-07', 34.52, '2026-05-13'],
    ['2026-08-05', 32.17, '2026-08-11'],
    ['2026-11-05', 41.5565, '2026-11-11'],
  ],
  '0002.HK': [
    ['2024-03-08', 1.21, '2024-03-21'],
    ['2024-05-31', 0.63, '2024-06-14'],
    ['2024-09-02', 0.63, '2024-09-13'],
    ['2024-12-02', 0.63, '2024-12-13'],
    ['2025-03-07', 1.26, '2025-03-20'],
    ['2025-06-02', 0.63, '2025-06-13'],
    ['2025-09-02', 0.63, '2025-09-15'],
    ['2025-12-02', 0.63, '2025-12-15'],
    ['2026-03-11', 1.31, '2026-03-24'],
    ['2026-06-02', 0.63, '2026-06-15'],
    ['2026-09-02', 0.63, '2026-09-15'],
    ['2026-12-02', 0.63, '2026-12-15'],
  ],
  '0003.HK': [
    ['2024-06-06', 0.23, '2024-06-24'],
    ['2024-08-29', 0.12, '2024-09-11'],
    ['2025-06-06', 0.23, '2025-06-23'],
    ['2025-09-02', 0.12, '2025-09-15'],
    ['2026-06-03', 0.23, '2026-06-18'],
    ['2026-08-31', 0.12, '2026-09-11'],
  ],
  '0005.HK': [
    ['2024-03-07', 2.426355, '2024-04-25'],
    ['2024-05-09', 2.420133, '2024-06-21'],
    ['2024-08-15', 0.779073, '2024-09-27'],
    ['2024-11-07', 0.777313, '2024-12-19'],
    ['2025-03-06', 2.791007, '2025-04-25'],
    ['2025-05-08', 0.783972, '2025-06-20'],
    ['2025-08-14', 0.777678, '2025-09-26'],
    ['2025-11-06', 0.777722, '2025-12-18'],
    ['2026-03-12', 3.522942, '2026-04-30'],
    ['2026-05-14', 0.783188, '2026-06-26'],
    ['2026-08-13', 0.784088, '2026-09-25'],
    ['2026-11-05', 0.7845, '2026-12-17'],
  ],
  '0006.HK': [
    ['2024-05-27', 2.04, '2024-06-11'],
    ['2024-09-11', 0.78, '2024-09-24'],
    ['2025-05-26', 2.04, '2025-06-10'],
    ['2025-09-10', 0.78, '2025-09-23'],
    ['2026-05-26', 2.04, '2026-06-09'],
    ['2026-09-09', 0.78, '2026-09-22'],
  ],
  '0012.HK': [
    ['2024-06-05', 1.3, '2024-06-21'],
    ['2024-09-03', 0.5, '2024-09-17'],
    ['2025-06-05', 1.3, '2025-06-20'],
    ['2025-09-03', 0.5, '2025-09-17'],
    ['2026-06-04', 0.76, '2026-06-23'],
    ['2026-09-03', 0.5, '2026-09-17'],
  ],
  '0066.HK': [
    ['2024-05-24', 0.89, '2024-07-16'],
    ['2024-08-28', 0.42, '2024-09-17'],
    ['2025-05-23', 0.89, '2025-06-13'],
    ['2025-08-27', 0.42, '2025-09-16'],
    ['2026-05-29', 0.89, '2026-06-22'],
    ['2026-08-26', 0.42, '2026-09-15'],
  ],
  '0101.HK': [
    ['2024-05-08', 0.6, '2024-06-14'],
    ['2024-08-14', 0.12, '2024-09-25'],
    ['2025-05-07', 0.4, '2025-06-16'],
    ['2025-08-13', 0.12, '2025-09-24'],
    ['2026-05-06', 0.4, '2026-06-15'],
    ['2026-08-12', 0.12, '2026-09-25'],
  ],
  '0386.HK': [
    ['2024-07-08', 0.2194, '2024-07-26'],
    ['2024-09-05', 0.1593, '2024-09-26'],
    ['2025-06-09', 0.1523, '2025-06-27'],
    ['2025-09-04', 0.0967, '2025-09-25'],
    ['2026-06-08', 0.1289, '2026-06-26'],
    ['2026-09-21', 0.1223, '2026-10-14'],
  ],
  '0700.HK': [
    ['2024-05-17', 3.4, '2024-05-31'],
    ['2025-05-16', 4.5, '2025-05-30'],
    ['2026-05-15', 5.3, '2026-06-01'],
  ],
  '0857.HK': [
    ['2024-06-18', 0.25287, '2024-07-29'],
    ['2024-09-11', 0.24033, '2024-10-28'],
    ['2025-06-17', 0.2727, '2025-07-24'],
    ['2025-09-09', 0.24105, '2025-10-23'],
    ['2026-06-18', 0.2873, '2026-07-31'],
    ['2026-09-10', 0.30047, '2026-10-26'],
  ],
  '0939.HK': [
    ['2024-07-04', 0.438393, '2024-08-02'],
    ['2025-01-02', 0.213131, '2025-01-27'],
    ['2025-04-30', 0.221775, '2025-05-28'],
    ['2025-12-03', 0.204656, '2026-01-26'],
    ['2026-07-02', 0.234256, '2026-08-21'],
  ],
  '1088.HK': [
    ['2024-06-27', 2.491, '2024-08-21'],
    ['2025-06-26', 2.4486, '2025-08-20'],
    ['2025-10-30', 1.074, '2025-12-24'],
    ['2026-07-02', 1.185, '2026-08-26'],
    ['2026-10-08', 1.139, '2026-11-23'],
  ],
  '1093.HK': [
    ['2024-05-31', 0.14, '2024-06-26'],
    ['2024-10-31', 0.16, '2024-11-20'],
    ['2025-06-04', 0.1, '2025-07-18'],
    ['2025-10-17', 0.14, '2025-11-18'],
    ['2026-06-24', 0.15, '2026-07-15'],
    ['2026-10-20', 0.18, '2026-11-10'],
  ],
  '1288.HK': [
    ['2024-05-30', 0.25331, '2024-06-28'],
    ['2025-01-02', 0.126035, '2025-01-24'],
    ['2025-07-09', 0.137534, '2025-08-27'],
    ['2025-12-05', 0.131628, '2026-01-26'],
    ['2026-05-04', 0.149634, '2026-06-16'],
    ['2026-10-09', 0.152217, '2026-11-25'],
  ],
  '1299.HK': [
    ['2024-05-29', 1.1907, '2024-06-14'],
    ['2024-09-09', 0.445, '2024-09-25'],
    ['2025-05-28', 1.3098, '2025-06-12'],
    ['2025-09-05', 0.49, '2025-09-23'],
    ['2026-05-28', 1.4408, '2026-06-12'],
    ['2026-09-04', 0.539, '2026-09-22'],
  ],
  '1378.HK': [
    ['2024-05-22', 0.29, '2024-06-14'],
    ['2024-11-14', 0.59, '2024-12-06'],
    ['2025-05-21', 1.02, '2025-06-13'],
    ['2026-05-22', 1.65, '2026-06-12'],
  ],
  '1398.HK': [
    ['2024-07-08', 0.335715, '2024-08-19'],
    ['2025-01-02', 0.155291, '2025-01-24'],
    ['2025-07-03', 0.180384, '2025-08-22'],
    ['2025-12-04', 0.15575, '2026-01-26'],
    ['2026-05-04', 0.19441, '2026-06-16'],
    ['2026-10-09', 0.177332, '2026-11-25'],
  ],
  '2318.HK': [
    ['2024-06-07', 1.64678, '2024-07-26'],
    ['2024-09-04', 1.02048, '2024-10-18'],
    ['2025-05-15', 1.76266, '2025-06-30'],
    ['2025-09-10', 1.04048, '2025-10-24'],
    ['2026-06-02', 2.011291, '2026-07-15'],
    ['2026-09-02', 1.13347, '2026-10-16'],
  ],
  '2388.HK': [
    ['2024-07-02', 1.145, '2024-07-15'],
    ['2024-09-12', 0.57, '2024-09-27'],
    ['2025-05-14', 0.29, '2025-05-29'],
    ['2025-06-30', 1.419, '2025-07-17'],
    ['2025-09-11', 0.29, '2025-09-26'],
    ['2025-11-12', 0.29, '2025-11-26'],
    ['2026-05-13', 0.29, '2026-05-28'],
    ['2026-06-29', 1.255, '2026-07-17'],
    ['2026-09-10', 0.5288, '2026-09-25'],
    ['2026-11-12', 0.29, '2026-11-26'],
  ],
  'VOO': [
    ['2018-03-26', 1.093, '2018-03-29'],
    ['2018-06-28', 1.157, '2018-07-02'],
    ['2018-09-26', 1.206, '2018-09-28'],
    ['2018-12-18', 1.289, '2018-12-20'],
    ['2019-03-22', 1.455, '2019-03-26'],
    ['2019-06-27', 1.386, '2019-07-01'],
    ['2019-09-26', 1.301, '2019-09-30'],
    ['2019-12-23', 1.429, '2019-12-26'],
    ['2020-03-10', 1.178, '2020-03-12'],
    ['2020-06-29', 1.433, '2020-07-01'],
    ['2020-09-28', 1.308, '2020-09-30'],
    ['2020-12-22', 1.383, '2020-12-24'],
    ['2021-03-26', 1.263, '2021-03-30'],
    ['2021-06-28', 1.333, '2021-06-30'],
    ['2021-09-27', 1.308, '2021-09-29'],
    ['2021-12-21', 1.496, '2021-12-23'],
    ['2022-03-24', 1.374, '2022-03-28'],
    ['2022-06-28', 1.432, '2022-06-30'],
    ['2022-09-27', 1.468, '2022-09-29'],
    ['2022-12-20', 1.672, '2022-12-22'],
    ['2023-03-24', 1.487, '2023-03-28'],
    ['2023-06-29', 1.576, '2023-07-03'],
    ['2023-09-27', 1.493, '2023-09-29'],
    ['2023-12-20', 1.812, '2023-12-22'],
    ['2024-03-22', 1.543, '2024-03-26'],
    ['2024-06-28', 1.783, '2024-07-02'],
    ['2024-09-27', 1.638, '2024-10-01'],
    ['2024-12-20', 1.739, '2024-12-24'],
    ['2025-03-27', 1.682, '2025-03-31'],
    ['2025-06-27', 1.795, '2025-07-01'],
    ['2025-09-26', 1.71, '2025-09-30'],
    ['2025-12-22', 1.815, '2025-12-24'],
    ['2026-03-26', 1.745, '2026-03-30'],
    ['2026-06-26', 1.84, '2026-06-30'],
    ['2026-09-25', 1.79, '2026-09-29'],
  ],
  'AAPL': [
    ['2024-02-09', 0.24, '2024-02-15'],
    ['2024-05-10', 0.25, '2024-05-16'],
    ['2024-08-12', 0.25, '2024-08-15'],
    ['2024-11-08', 0.25, '2024-11-14'],
    ['2025-02-10', 0.25, '2025-02-13'],
    ['2025-05-12', 0.26, '2025-05-15'],
    ['2025-08-11', 0.26, '2025-08-14'],
    ['2025-11-10', 0.26, '2025-11-13'],
    ['2026-02-09', 0.26, '2026-02-12'],
    ['2026-05-11', 0.27, '2026-05-14'],
    ['2026-08-10', 0.27, '2026-08-13'],
  ],
  'MSFT': [
    ['2024-02-14', 0.75, '2024-03-14'],
    ['2024-05-15', 0.75, '2024-06-13'],
    ['2024-08-15', 0.75, '2024-09-12'],
    ['2024-11-21', 0.83, '2024-12-12'],
    ['2025-02-20', 0.83, '2025-03-13'],
    ['2025-05-15', 0.83, '2025-06-12'],
    ['2025-08-21', 0.83, '2025-09-11'],
    ['2025-11-20', 0.9, '2025-12-11'],
    ['2026-02-19', 0.9, '2026-03-12'],
    ['2026-05-21', 0.9, '2026-06-11'],
    ['2026-08-20', 0.9, '2026-09-10'],
  ],
};

function createEmptyState() {
  return {
    settings: {
      ...DEFAULT_QUANT_SETTINGS,
      apiProvider: 'yahoo',
      apiKey: '',
      deviceOverride: 'auto',
      darkMode: true,
      lastApiSync: null,
      yahooDefaultApplied: true,
      appVersion: '3.1.2',
      buildId: '20261031_1955',
      collapsedSectors: {}
    },
    cashBalance: 0,
    initialCash: 0,
    transactions: [],
    prices: {},
    historicalPrices: {},
    dividends: [],
    dividendSchedules: {},
    technicals: {},
    companyNews: [],
    watchlist: [],
    tradeSimRows: [],
    fundamentals: {}
  };
}

var state = null;
var portfolio = null;
var allocationViewMode = 'sector';
var historyRangeMonths = 24;
var portfolioHistoryMode = 'return';

var selectedHoldingsTicker = null;
var holdingsStockRangeMonths = 24;

var selectedWatchlistTicker = null;
var watchlistStockRangeMonths = 24;
var tradesCashflowRangeMonths = 120;

var charts = {
  projectedDivCalendar: null,
  scorecardStacked: null,
  multiCompare: null,
  monthlyHistory: null,
  holdingsStockHistory: null,
  watchlistStockHistory: null,
  tradesBalanceCashflow: null,
  allocation: null,
  dividends: null,
  pnlBreakdown: null
};

function isLegacyInvalidHistory(series) {
  if (!Array.isArray(series) || series.length === 0) return true;
  if (series.length >= 6) {
    const vols = series.map(r => Number(r?.volume || 0)).filter(v => v > 0);
    if (vols.length >= 6 && new Set(vols).size === 1) {
      return true;
    }
    if (vols.length >= 6) {
      const diffCounts = {};
      let maxDiffHits = 0;
      for (let i = 1; i < vols.length; i++) {
        const d = vols[i] - vols[i - 1];
        diffCounts[d] = (diffCounts[d] || 0) + 1;
        if (diffCounts[d] > maxDiffHits) maxDiffHits = diffCounts[d];
      }
      if (maxDiffHits >= Math.max(3, Math.floor((vols.length - 1) * 0.4))) {
        return true;
      }
    }
    const day25Count = series.filter(r => String(r?.date || '').endsWith('-25')).length;
    if (day25Count >= Math.ceil(series.length * 0.80)) {
      return true;
    }
  }
  return false;
}

function cleanseCachedPortfolioData() {
  if (!state) return { purgedSeries: 0, purgedTech: 0, purgedNews: 0 };
  let purgedSeries = 0;
  let purgedTech = 0;
  let purgedNews = 0;

  Object.keys(state.historicalPrices || {}).forEach(sym => {
    if (isLegacyInvalidHistory(state.historicalPrices[sym])) {
      delete state.historicalPrices[sym];
      purgedSeries++;
    } else if (Array.isArray(state.historicalPrices[sym])) {
      state.historicalPrices[sym] = state.historicalPrices[sym].map(r => {
        const rawC = Fin.round(Number(r.rawClose ?? r.close), 4);
        const adjC = Fin.round(Number(r.adjClose ?? r.close), 4);
        const rawH = Number(r.high);
        const rawL = Number(r.low);
        const hi = (Number.isFinite(rawH) && rawH > 0) ? Fin.round(Math.max(rawH, rawC), 4) : rawC;
        const lo = (Number.isFinite(rawL) && rawL > 0) ? Fin.round(Math.min(rawL, rawC), 4) : rawC;
        return {
          ...r,
          close: rawC,
          rawClose: rawC,
          adjClose: adjC,
          high: hi,
          low: lo
        };
      });
    }
  });

  Object.keys(state.technicals || {}).forEach(sym => {
    const tObj = state.technicals[sym];
    const hasValidHistory = Array.isArray(state.historicalPrices?.[sym]) && state.historicalPrices[sym].length > 0;
    if (!tObj || !tObj.computedAt || !hasValidHistory) {
      delete state.technicals[sym];
      purgedTech++;
    }
  });

  if (Array.isArray(state.companyNews)) {
    const beforeLen = state.companyNews.length;
    state.companyNews = state.companyNews.filter(a => {
      if (!a || typeof a !== 'object') return false;
      if (a.sourceApi === 'Curated Baseline') return false;
      if (String(a.id || '').startsWith('curated_')) return false;
      return true;
    });
    purgedNews = beforeLen - state.companyNews.length;
  }

  return { purgedSeries, purgedTech, purgedNews };
}
window.cleanseCachedPortfolioData = cleanseCachedPortfolioData;

function compareHoldingsBySectorAndTicker(a, b) {
  const secA = String(a?.sector || 'Equities').trim();
  const secB = String(b?.sector || 'Equities').trim();
  const isEtfA = MarketAPI.isEtfSector(secA, a?.ticker, a?.companyName);
  const isEtfB = MarketAPI.isEtfSector(secB, b?.ticker, b?.companyName);

  if (isEtfA !== isEtfB) {
    return isEtfA ? -1 : 1;
  }
  const secCmp = secA.localeCompare(secB, undefined, { sensitivity: 'base' });
  if (secCmp !== 0) return secCmp;

  return String(a?.ticker || '').localeCompare(String(b?.ticker || ''), undefined, { sensitivity: 'base' });
}

/**
 * Builds or updates a ticker's complete dividend schedule (2018-present history + cadence + yields + next Ex-Date)
 */
function buildDividendScheduleForTicker(rawTicker, rawEventsMap = null, fallbackPrice = 0, fallbackCurrency = null) {
  const sym = MarketAPI.normalizeTicker(rawTicker);
  if (!sym) return null;
  const staticMeta = MarketAPI.getStaticProfile(sym);
  const currency = fallbackCurrency || state?.prices?.[sym]?.currency || state?.fundamentals?.[sym]?.currency || staticMeta.currency || 'HKD';
  const currentPrice = Number(fallbackPrice || state?.prices?.[sym]?.price || 0);
  const payLagDays = sym.endsWith('.HK') ? 25 : (sym.endsWith('.L') ? 28 : 5);
  const fxUsdHkd = Number(state?.settings?.fxUsdHkd || 7.8453);

  const baseRows = BASELINE_DIVIDEND_HISTORY_2018_2026[sym] || [];
  const baseByEx = {};
  baseRows.forEach(row => {
    const exStr = row[0];
    const amt = Number(row[1]);
    const explicitPay = row[2] || null;
    const exMs = new Date(exStr + 'T00:00:00Z').getTime();
    const payStr = explicitPay || new Date(exMs + payLagDays * 86400 * 1000).toISOString().split('T')[0];
    baseByEx[exStr] = {
      exDate: exStr,
      payDate: payStr,
      payDateEstimated: !explicitPay,
      amount: Fin.round(amt, 6),
      currency,
      _priority: 3 // Verified official HKEX / Exchange record with exact payDate & HKD rate
    };
  });

  const candidates = Object.values(baseByEx);

  // Merge live Yahoo v8 events.dividends map if passed (only for dates not already covered or newer dates)
  if (rawEventsMap && typeof rawEventsMap === 'object') {
    Object.values(rawEventsMap).forEach(ev => {
      const ts = Number(ev?.date || 0);
      let amt = Number(ev?.amount || 0);
      if (ts > 0 && amt > 0) {
        // If 3476.HK or 3077.HK reports raw USD dividend on HKD counter, convert to HKD
        if (sym === '3476.HK' && amt < 0.03) amt = amt * fxUsdHkd;
        else if (sym === '3077.HK' && amt < 10.0) amt = amt * fxUsdHkd;
        const exStr = new Date(ts * 1000).toISOString().split('T')[0];
        const payStr = new Date((ts + payLagDays * 86400) * 1000).toISOString().split('T')[0];
        candidates.push({
          exDate: exStr,
          payDate: payStr,
          payDateEstimated: true,
          amount: Fin.round(amt, 6),
          currency,
          source: 'live',
          _priority: 2
        });
      }
    });
  }

  // Always preserve live-synced Cloudflare/Yahoo dividends from state.dividendSchedules[sym].history:
  // Baseline records carry _priority: 3 (winning any same-cycle deduplication), while newer post-baseline
  // live events (exDate > maxBaseExDate or source === 'live') are retained across recalculatePortfolio() runs.
  const existingHist = state?.dividendSchedules?.[sym]?.history;
  const maxBaseExDate = baseRows.length > 0
    ? baseRows.reduce((maxD, r) => (r[0] > maxD ? r[0] : maxD), '')
    : '';
  if (Array.isArray(existingHist)) {
    existingHist.forEach(h => {
      if (!h || !h.exDate || !(Number(h.amount) > 0)) return;
      const isNewerThanBaseline = baseRows.length === 0 || h.exDate > maxBaseExDate || h.source === 'live';
      if (!isNewerThanBaseline) return;
      candidates.push({
        exDate: h.exDate,
        payDate: h.payDate || h.exDate,
        payDateEstimated: h.payDateEstimated !== false,
        amount: Fin.round(Number(h.amount), 6),
        currency: h.currency || currency,
        source: h.source || (h.exDate > maxBaseExDate ? 'live' : undefined),
        _priority: (h.source === 'live' || h.payDateEstimated === false) ? 2 : 1
      });
    });
  }

  // Sort chronologically and deduplicate any two events within the same payout cycle window
  // (18 days for Monthly ETFs like 3476.HK; 35 days for Quarterly/Semi-Annual/Annual tickers)
  candidates.sort((a, b) => a.exDate.localeCompare(b.exDate) || (b._priority - a._priority));
  const minCycleGapDays = (sym === '3476.HK') ? 18 : 35;
  const deduped = [];
  candidates.forEach(item => {
    const itemMs = new Date(item.exDate + 'T00:00:00Z').getTime();
    const cleanItem = {
      exDate: item.exDate,
      payDate: item.payDate,
      payDateEstimated: item.payDateEstimated,
      amount: Fin.round(Number(item.amount), 6),
      currency: item.currency || currency,
      ...(item.source ? { source: item.source } : {}),
      _priority: item._priority || 1
    };
    if (deduped.length === 0) {
      deduped.push(cleanItem);
      return;
    }
    const prev = deduped[deduped.length - 1];
    const prevMs = new Date(prev.exDate + 'T00:00:00Z').getTime();
    const diffDays = Math.abs(Math.round((itemMs - prevMs) / (86400 * 1000)));
    if (diffDays <= minCycleGapDays) {
      // Same dividend distribution cycle: keep the higher-priority / official record
      if (cleanItem._priority > prev._priority) {
        deduped[deduped.length - 1] = cleanItem;
      }
    } else {
      deduped.push(cleanItem);
    }
  });

  const history = deduped.map(({ _priority, ...rest }) => rest).sort((a, b) => a.exDate.localeCompare(b.exDate));
  const nowMs = Date.now();
  const todayStr = new Date(nowMs).toISOString().split('T')[0];
  const cutoffTtmStr = new Date(nowMs - 370 * 86400 * 1000).toISOString().split('T')[0];

  const pastHistory = history.filter(h => h.exDate <= todayStr);
  let ttmEvents = pastHistory.filter(h => h.exDate >= cutoffTtmStr);

  const recentH = (pastHistory.length >= 2 ? pastHistory : history).slice(-8);
  const gaps = [];
  for (let i = 1; i < recentH.length; i++) {
    const d1 = new Date(recentH[i - 1].exDate + 'T00:00:00Z').getTime();
    const d2 = new Date(recentH[i].exDate + 'T00:00:00Z').getTime();
    const diffDays = Math.round((d2 - d1) / (86400 * 1000));
    if (diffDays > 5) gaps.push(diffDays);
  }
  const avgGapDays = gaps.length > 0 ? (gaps.reduce((a, b) => a + b, 0) / gaps.length) : 365;

  let frequency = 'None';
  let paymentsPerYear = 0;
  if (history.length >= 3 && avgGapDays <= 45) {
    frequency = 'Monthly';
    paymentsPerYear = 12;
  } else if (history.length >= 2 && avgGapDays <= 130) {
    frequency = 'Quarterly';
    paymentsPerYear = 4;
  } else if (history.length >= 2 && avgGapDays <= 260) {
    frequency = 'Semi-Annual';
    paymentsPerYear = 2;
  } else if (history.length > 0) {
    frequency = 'Annual';
    paymentsPerYear = 1;
  }

  if (paymentsPerYear > 0 && ttmEvents.length > paymentsPerYear) {
    ttmEvents = ttmEvents.slice(-paymentsPerYear);
  }
  const ttmDiv = Fin.round(ttmEvents.reduce((s, h) => s + Number(h.amount || 0), 0), 4);

  let fwdDiv = 0;
  if (history.length > 0 && paymentsPerYear > 0) {
    const recentN = pastHistory.length >= paymentsPerYear ? pastHistory.slice(-paymentsPerYear) : history.slice(-paymentsPerYear);
    fwdDiv = Fin.round(recentN.reduce((s, h) => s + Number(h.amount || 0), 0), 4);
  }

  const effPrice = (currency === 'GBp' || currency === 'GBX') && fwdDiv < 20 ? currentPrice * 0.01 : currentPrice;
  const fallbackYield = Number(state?.fundamentals?.[sym]?.divYield || 0);
  const trailingYieldPct = (ttmDiv > 0 && effPrice > 0) ? Fin.round((ttmDiv / effPrice) * 100, 2) : fallbackYield;
  const forwardYieldPct = (fwdDiv > 0 && effPrice > 0) ? Fin.round((fwdDiv / effPrice) * 100, 2) : trailingYieldPct;

  const cfg = state?.settings || DEFAULT_QUANT_SETTINGS;
  let whtPct = Number(cfg.whtUsPct ?? 30.0);
  if (sym.endsWith('.HK')) whtPct = Number(cfg.whtHkPct ?? 0.0);
  else if (sym.endsWith('.L')) whtPct = Number(cfg.whtUkPct ?? 0.0);

  const netYieldPct = Fin.round(trailingYieldPct * (1 - whtPct / 100), 2);

  const byYear = {};
  pastHistory.forEach(h => {
    const yr = parseInt(h.exDate.slice(0, 4), 10);
    byYear[yr] = (byYear[yr] || 0) + Number(h.amount || 0);
  });
  let divCagr3Y = null;
  const refYr = new Date().getFullYear() - 1;
  if (byYear[refYr - 3] > 0 && byYear[refYr] > 0) {
    divCagr3Y = Fin.round((Math.pow(byYear[refYr] / byYear[refYr - 3], 1 / 3) - 1) * 100, 2);
  }

  // Next Ex-Date Resolution (Confirmed future entry in history OR Seasonal Projection)
  const futureEvents = history.filter(h => h.exDate > todayStr);
  let nextExDate = null;
  let nextPayDate = null;
  let nextEstAmount = null;
  let nextStatus = 'NONE';

  if (futureEvents.length > 0) {
    nextExDate = futureEvents[0].exDate;
    nextPayDate = futureEvents[0].payDate;
    nextEstAmount = futureEvents[0].amount;
    nextStatus = 'CONFIRMED_ANNOUNCED';
  } else if (history.length > 0 && paymentsPerYear > 0) {
    const oneYearAgoStr = new Date(nowMs - 365 * 86400 * 1000).toISOString().split('T')[0];
    const candidates1Y = history.filter(h => h.exDate > oneYearAgoStr);
    const tpl = candidates1Y.length > 0 ? candidates1Y[0] : history[history.length - 1];
    const tplDate = new Date(tpl.exDate + 'T00:00:00Z');
    let projDate = new Date(tplDate.getTime() + 365 * 86400 * 1000);
    if (projDate.toISOString().split('T')[0] <= todayStr) {
      const lastEvDate = new Date(history[history.length - 1].exDate + 'T00:00:00Z');
      projDate = new Date(lastEvDate.getTime() + Math.round(365 / Math.max(1, paymentsPerYear)) * 86400 * 1000);
    }
    nextExDate = projDate.toISOString().split('T')[0];
    nextPayDate = new Date(projDate.getTime() + payLagDays * 86400 * 1000).toISOString().split('T')[0];
    nextEstAmount = tpl.amount;
    nextStatus = 'PROJECTED_SEASONAL';
  }

  let daysToExDate = null;
  if (nextExDate) {
    const diffMs = new Date(nextExDate + 'T00:00:00Z').getTime() - new Date(todayStr + 'T00:00:00Z').getTime();
    daysToExDate = Math.round(diffMs / (86400 * 1000));
  }

  return {
    currency,
    frequency,
    paymentsPerYear,
    ttmDivPerShare: ttmDiv,
    forwardDivPerShare: fwdDiv,
    trailingYieldPct,
    forwardYieldPct,
    withholdingTaxPct: whtPct,
    netYieldPct,
    divCagr3Y,
    nextExDate,
    nextPayDate,
    nextEstAmount,
    nextStatus,
    daysToExDate,
    history
  };
}
window.buildDividendScheduleForTicker = buildDividendScheduleForTicker;

/**
 * Loads ./historical_prices.json on startup and merges prices, quotes, fundamentals, FX rates,
 * 2018+ dividend histories, and daily technical indicators into state.
 */
function ingestHistoricalPricesData(data) {
  if (!data || typeof data !== 'object') return 0;
  if (typeof invalidateStockMetricsCache === 'function') invalidateStockMetricsCache();
  window.EXTERNAL_HISTORICAL_PRICES = data;
  const histGeneratedAt = data?._meta?.generatedAt || data?.generatedAt || null;
  if (histGeneratedAt && state && state.settings) {
    state.settings.lastHistoricalPricesUpdate = histGeneratedAt;
  }
  let loadedSeriesCount = 0;

  if (data.fxRates && typeof data.fxRates === 'object') {
    if (Number(data.fxRates.USDHKD) > 0 && !state.settings._userCustomFx) {
      state.settings.fxUsdHkd = Fin.round(Number(data.fxRates.USDHKD), 4);
    }
    if (Number(data.fxRates.GBPUSD) > 0 && !state.settings._userCustomFx) {
      state.settings.fxGbpUsd = Fin.round(Number(data.fxRates.GBPUSD), 4);
    }
    if (Number(data.fxRates.GBPHKD) > 0 && !state.settings._userCustomFx) {
      state.settings.fxGbpHkd = Fin.round(Number(data.fxRates.GBPHKD), 4);
    }
  }

  const ingestHistorySeries = (rawSym, rawList) => {
    const sym = MarketAPI.normalizeTicker(rawSym);
    if (!sym || !Array.isArray(rawList) || rawList.length === 0) return;
    if (isLegacyInvalidHistory(rawList)) return;

    // Detect if this series contains Yahoo 1st-of-month bars where BST/local midnight was shifted
    // to the last day of the prior month in UTC (e.g. "2026-09-30" for 2026-10-01 BST on SPYL.L / VWRA.L)
    const hasFirstOfMonthBars = rawList.some(r => r && typeof r.date === 'string' && r.date.endsWith('-01'));

    const byMonthMap = {};
    rawList
      .filter(r => r && r.month && Number(r.close) > 0)
      .forEach(r => {
        let monthStr = String(r.month).slice(0, 7);
        let dateStr = String(r.date || `${monthStr}-01`).slice(0, 10);

        if ((hasFirstOfMonthBars || sym.endsWith('.L')) && /^\d{4}-\d{2}-(28|29|30|31)$/.test(dateStr)) {
          const parts = dateStr.split('-').map(Number);
          const nextDay = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1));
          if (nextDay.getUTCDate() === 1) {
            const ny = nextDay.getUTCFullYear();
            const nm = String(nextDay.getUTCMonth() + 1).padStart(2, '0');
            monthStr = `${ny}-${nm}`;
            dateStr = `${monthStr}-01`;
          }
        }

        const rawC = Fin.round(Number(r.rawClose ?? r.close), 4);
        const adjC = Fin.round(Number(r.adjClose ?? r.close), 4);
        const rawH = Number(r.high);
        const rawL = Number(r.low);
        const hi = (Number.isFinite(rawH) && rawH > 0) ? Fin.round(Math.max(rawH, rawC), 4) : rawC;
        const lo = (Number.isFinite(rawL) && rawL > 0) ? Fin.round(Math.min(rawL, rawC), 4) : rawC;
        const prevM = byMonthMap[monthStr];
        byMonthMap[monthStr] = {
          month: monthStr,
          date: dateStr,
          close: rawC,
          rawClose: rawC,
          adjClose: adjC,
          high: (prevM && prevM.high > 0) ? Fin.round(Math.max(prevM.high, hi), 4) : hi,
          low: (prevM && prevM.low > 0) ? Fin.round(Math.min(prevM.low, lo), 4) : lo,
          volume: (prevM ? (prevM.volume || 0) : 0) + parseInt(r.volume || 0, 10)
        };
      });

    const cleaned = Object.values(byMonthMap).sort((a, b) => a.month.localeCompare(b.month));
    if (cleaned.length > 0) {
      state.historicalPrices[sym] = cleaned;
      loadedSeriesCount++;
    }
  };

  [data.prices, data.historicalPrices, data.history]
    .filter(m => m && typeof m === 'object' && !Array.isArray(m))
    .forEach(mapObj => {
      Object.entries(mapObj).forEach(([k, v]) => ingestHistorySeries(k, v));
    });

  if (data.quotes && typeof data.quotes === 'object') {
    Object.entries(data.quotes).forEach(([k, q]) => {
      const sym = MarketAPI.normalizeTicker(k);
      if (sym && q && Number(q.price) > 0) {
        const existing = state.prices[sym];
        const incomingTs = Date.parse(q.lastUpdated || data._meta?.generatedAt || '') || 0;
        const existingTs = Date.parse(existing?.lastUpdated || '') || 0;
        const isFreshLiveInSession = Boolean(existing?._isLiveQuote) && (Date.now() - existingTs < 15 * 60 * 1000);
        // Never overwrite a fresh live price from the current session or a strictly newer price with an older snapshot quote
        if (existing && Number(existing.price) > 0 && (isFreshLiveInSession || (existingTs > 0 && incomingTs > 0 && existingTs > incomingTs))) {
          if (!existing.high52w && q.high52w) existing.high52w = q.high52w;
          if (!existing.low52w && q.low52w) existing.low52w = q.low52w;
          return;
        }
        const price = Number(q.price);
        let prevPrice = Number(q.prevPrice || price);
        if (!prevPrice || prevPrice <= 0 || Math.abs((price - prevPrice) / prevPrice) > 0.40) {
          prevPrice = price;
        }
        const change = Fin.round(price - prevPrice, 4);
        const changePct = prevPrice > 0 ? Fin.round(((price - prevPrice) / prevPrice) * 100, 2) : 0;
        state.prices[sym] = {
          ...(existing || {}),
          ...q,
          price,
          prevPrice,
          change,
          changePct,
          lastUpdated: q.lastUpdated || data._meta?.generatedAt || new Date().toISOString()
        };
      }
    });
  }

  if (data.fundamentals && typeof data.fundamentals === 'object') {
    Object.entries(data.fundamentals).forEach(([k, f]) => {
      const sym = MarketAPI.normalizeTicker(k);
      if (sym && f && typeof f === 'object') {
        const prev = state.fundamentals[sym] || {};
        const wlItem = (Array.isArray(state?.watchlist) ? state.watchlist.find(w => w.ticker === sym) : null);
        const merged = { ...prev, ...f };
        if (prev._userCustomSector && prev.sector) {
          merged.sector = prev.sector;
          merged._userCustomSector = true;
        } else if (wlItem && wlItem.sector) {
          merged.sector = wlItem.sector;
        } else if (prev.sector && prev.sector !== 'Equities' && (!f.sector || f.sector === 'Index ETF')) {
          merged.sector = prev.sector;
        }
        if (prev._userCustomName && prev.name) {
          merged.name = prev.name;
          merged._userCustomName = true;
        }
        if (prev.customBuyPrice !== undefined) merged.customBuyPrice = prev.customBuyPrice;
        if (prev.customSellPrice !== undefined) merged.customSellPrice = prev.customSellPrice;
        if (prev.customStopLoss !== undefined) merged.customStopLoss = prev.customStopLoss;
        state.fundamentals[sym] = merged;
      }
    });
  }

  if (data.dividends && typeof data.dividends === 'object') {
    if (!state.dividendSchedules) state.dividendSchedules = {};
    Object.entries(data.dividends).forEach(([k, dObj]) => {
      const sym = MarketAPI.normalizeTicker(k);
      if (sym && dObj && typeof dObj === 'object') {
        const prevHist = state.dividendSchedules[sym]?.history || [];
        const incomingHist = Array.isArray(dObj.history) ? dObj.history : [];
        state.dividendSchedules[sym] = {
          ...(state.dividendSchedules[sym] || {}),
          ...dObj,
          history: incomingHist.length >= prevHist.length ? incomingHist : prevHist
        };
        const mergedSched = buildDividendScheduleForTicker(sym, null, state.prices?.[sym]?.price || 0, dObj.currency);
        if (mergedSched) {
          state.dividendSchedules[sym] = mergedSched;
        }
      }
    });
  }

  if (data.technicals && typeof data.technicals === 'object') {
    if (!state.technicals) state.technicals = {};
    Object.entries(data.technicals).forEach(([k, tObj]) => {
      const sym = MarketAPI.normalizeTicker(k);
      if (sym && tObj && typeof tObj === 'object' && tObj.computedAt) {
        state.technicals[sym] = { ...(state.technicals[sym] || {}), ...tObj };
      }
    });
  }

  cleanseCachedPortfolioData();
  return loadedSeriesCount;
}

function normalizeNewsArticleSchema(art) {
  if (!art || typeof art !== 'object') return null;
  const ticker = MarketAPI.normalizeTicker(art.ticker || '');
  const staticProf = MarketAPI.getStaticProfile(ticker);
  const rawCat = String(art.catalyst || 'CORPORATE').toUpperCase();
  let canonicalCat = 'CORPORATE';
  if (rawCat.includes('DIVIDEND') || rawCat.includes('CAPITAL') || rawCat.includes('YIELD')) canonicalCat = 'DIVIDEND';
  else if (rawCat.includes('BUYBACK') || rawCat.includes('REPURCHASE')) canonicalCat = 'BUYBACK';
  else if (rawCat.includes('EARNING') || rawCat.includes('GUIDANCE') || rawCat.includes('PROFIT')) canonicalCat = 'EARNINGS';
  else if (rawCat.includes('ANALYST') || rawCat.includes('VALUATION') || rawCat.includes('RATING')) canonicalCat = 'ANALYST';
  else if (rawCat.includes('MACRO') || rawCat.includes('ETF') || rawCat.includes('REGULAT')) canonicalCat = 'MACRO / ETF';
  else if (['DIVIDEND', 'BUYBACK', 'EARNINGS', 'ANALYST', 'MACRO / ETF', 'CORPORATE'].includes(rawCat)) canonicalCat = rawCat;

  const rawSent = String(art.sentimentLabel || art.sentiment || '').toUpperCase();
  const score = Number(art.sentimentScore ?? 0);
  let sentimentLabel = 'NEUTRAL';
  if (rawSent.includes('BULL') || score >= 0.18) sentimentLabel = 'BULLISH';
  else if (rawSent.includes('BEAR') || score <= -0.18) sentimentLabel = 'BEARISH';

  return {
    ...art,
    ticker,
    companyName: art.companyName || art.entityName || staticProf.name || ticker,
    entityName: art.entityName || art.companyName || staticProf.name || ticker,
    catalyst: canonicalCat,
    sentimentLabel,
    sentiment: sentimentLabel.charAt(0) + sentimentLabel.slice(1).toLowerCase(),
    sentimentScore: Fin.round(score, 2)
  };
}

var MAX_NEWS_RETENTION_DAYS = 92; // 3 months (~92 days)

function isNewsWithinThreeMonths(publishedAt) {
  if (!publishedAt) return false;
  const pubMs = new Date(publishedAt).getTime();
  if (!Number.isFinite(pubMs) || pubMs <= 0) return false;
  const cutoffMs = Date.now() - (MAX_NEWS_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  return pubMs >= cutoffMs;
}
window.isNewsWithinThreeMonths = isNewsWithinThreeMonths;

function ingestCompanyNewsData(data) {
  if (!data || typeof data !== 'object') return 0;
  const newsGeneratedAt = data?._meta?.generatedAt || data?.generatedAt || null;
  if (newsGeneratedAt && state && state.settings) {
    state.settings.lastNewsAnalysisUpdate = newsGeneratedAt;
  }
  if (!Array.isArray(state.companyNews)) state.companyNews = [];
  // Prune any existing cached articles older than 3 months
  state.companyNews = state.companyNews.filter(a => a && isNewsWithinThreeMonths(a.publishedAt));
  if (!Array.isArray(data.articles)) return 0;

  const existingUrls = new Set(state.companyNews.map(a => a?.url).filter(Boolean));
  let added = 0;
  data.articles.forEach(rawArt => {
    if (!rawArt || rawArt.sourceApi === 'Curated Baseline' || String(rawArt.id || '').startsWith('curated_')) return;
    if (!isNewsWithinThreeMonths(rawArt.publishedAt)) return;
    const art = normalizeNewsArticleSchema(rawArt);
    if (art && art.url && isNewsWithinThreeMonths(art.publishedAt) && !existingUrls.has(art.url)) {
      existingUrls.add(art.url);
      state.companyNews.push(art);
      added++;
    }
  });
  state.companyNews = state.companyNews
    .map(a => normalizeNewsArticleSchema(a))
    .filter(a => a && isNewsWithinThreeMonths(a.publishedAt));
  state.companyNews.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  return added;
}

async function loadHistoricalPricesFromJson(silent = true, renderWhenDone = true) {
  if (typeof syncHistoricalPricesFromCloudflare === 'function') {
    const res = await syncHistoricalPricesFromCloudflare(!silent);
    window.__HISTORICAL_PRICES_JSON_LOADED__ = Boolean(res && res.loadedSeries > 0);
    return window.__HISTORICAL_PRICES_JSON_LOADED__;
  }
  return false;
}

async function loadCompanyNewsFromJson(silent = true) {
  if (typeof syncCompanyNewsLive === 'function') {
    const cnt = await syncCompanyNewsLive(!silent);
    return cnt > 0;
  }
  return false;
}

function initAppState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      state = JSON.parse(stored);
    } else {
      state = createEmptyState();
    }
  } catch (e) {
    console.error('Failed to parse localStorage state, initializing clean state:', e);
    state = createEmptyState();
  }

  state.settings = {
    ...DEFAULT_QUANT_SETTINGS,
    ...(state.settings || {})
  };
  if (!state.settings.collapsedSectors) state.settings.collapsedSectors = {};
  if (!state.prices) state.prices = {};
  if (!state.historicalPrices) state.historicalPrices = {};
  if (!state.fundamentals) state.fundamentals = {};
  if (!state.dividendSchedules) state.dividendSchedules = {};
  if (!state.technicals) state.technicals = {};
  if (!Array.isArray(state.companyNews)) state.companyNews = [];
  if (!state.transactions) state.transactions = [];
  if (!state.dividends) state.dividends = [];
  if (!state.watchlist) state.watchlist = [];
  const localSimRows = loadTradeSimLocal();
  if (Array.isArray(localSimRows)) {
    // Dedicated tiny localStorage key is authoritative (immune to main state quota/debounce)
    state.tradeSimRows = localSimRows;
  } else if (!Array.isArray(state.tradeSimRows)) {
    state.tradeSimRows = [];
  }

  if (!state.settings.yahooDefaultApplied) {
    state.settings.apiProvider = 'yahoo';
    state.settings.yahooDefaultApplied = true;
  }

  state.transactions.forEach(tx => {
    if (tx.ticker && tx.type !== 'DEPOSIT' && tx.type !== 'WITHDRAW') {
      tx.ticker = MarketAPI.normalizeTicker(tx.ticker);
    }
  });
  state.dividends.forEach(div => {
    if (div.ticker) div.ticker = MarketAPI.normalizeTicker(div.ticker);
  });
  const seenWl = new Set();
  state.watchlist = (state.watchlist || []).filter(w => {
    if (!w || !w.ticker) return false;
    w.ticker = MarketAPI.normalizeTicker(w.ticker);
    if (seenWl.has(w.ticker)) return false;
    seenWl.add(w.ticker);
    return true;
  });
  const seenSim = new Set();
  state.tradeSimRows = (state.tradeSimRows || []).filter(r => {
    if (!r || !r.ticker) return false;
    r.ticker = MarketAPI.normalizeTicker(r.ticker);
    if (!r.ticker || seenSim.has(r.ticker)) return false;
    seenSim.add(r.ticker);
    r.id = r.id || ('sim_' + r.ticker);
    r.side = (String(r.side || 'BUY').toUpperCase() === 'SELL') ? 'SELL' : 'BUY';
    r.shares = Math.max(0, Number(r.shares) || 0);
    return true;
  });

  ['prices', 'historicalPrices', 'fundamentals', 'dividendSchedules', 'technicals'].forEach(mapKey => {
    const mapObj = state[mapKey] || {};
    const normalizedMap = {};
    Object.keys(mapObj).forEach(k => {
      const normKey = MarketAPI.normalizeTicker(k);
      const val = mapObj[k];
      const existing = normalizedMap[normKey];
      if (!existing) {
        normalizedMap[normKey] = val;
      } else if (Array.isArray(val)) {
        if (val.length > (Array.isArray(existing) ? existing.length : 0)) {
          normalizedMap[normKey] = val;
        }
      } else if (val && typeof val === 'object') {
        normalizedMap[normKey] = (k === normKey) ? { ...existing, ...val } : { ...val, ...existing };
      }
    });
    state[mapKey] = normalizedMap;
  });

  cleanseCachedPortfolioData();

  // Ensure baseline 2018-2026 dividend schedules are initialized for all active/watched/known tickers
  const allKnownTickers = Array.from(new Set([
    ...Object.keys(BASELINE_DIVIDEND_HISTORY_2018_2026),
    ...state.transactions.map(t => t.ticker).filter(Boolean),
    ...state.watchlist.map(w => w.ticker).filter(Boolean),
    ...(state.tradeSimRows || []).map(r => r.ticker).filter(Boolean)
  ]));
  allKnownTickers.forEach(sym => {
    const staticProfile = MarketAPI.getStaticProfile(sym);
    const existingFund = state.fundamentals[sym] || {};
    const canonicalCurr = (typeof TICKER_STATIC_DIRECTORY !== 'undefined' && TICKER_STATIC_DIRECTORY[sym]?.currency)
      ? TICKER_STATIC_DIRECTORY[sym].currency
      : (existingFund.currency || staticProfile.currency);
    state.fundamentals[sym] = {
      ...existingFund,
      name: (existingFund.name && existingFund.name !== sym) ? existingFund.name : staticProfile.name,
      sector: (existingFund.sector && existingFund.sector !== 'Equities') ? existingFund.sector : staticProfile.sector,
      currency: (existingFund._userCustomCurrency && existingFund.currency) ? existingFund.currency : canonicalCurr
    };
    if (state.prices[sym] && !existingFund._userCustomCurrency && TICKER_STATIC_DIRECTORY?.[sym]?.currency) {
      state.prices[sym].currency = TICKER_STATIC_DIRECTORY[sym].currency;
    }
    const sched = buildDividendScheduleForTicker(sym);
    if (sched) {
      state.dividendSchedules[sym] = sched;
    }
  });

  state.settings.appVersion = (typeof APP_VERSION_MANIFEST !== 'undefined') ? APP_VERSION_MANIFEST.appVersion : '3.0.0';
  state.settings.buildId = (typeof APP_VERSION_MANIFEST !== 'undefined') ? APP_VERSION_MANIFEST.buildId : '20261030_2330';

  if (state.settings.darkMode === false) {
    document.documentElement.classList.remove('dark');
  } else {
    document.documentElement.classList.add('dark');
  }

  // Sanitize any stale or corrupted prevPrice / changePct (>40%) in localStorage state.prices
  Object.keys(state.prices || {}).forEach(sym => {
    const pObj = state.prices[sym];
    if (pObj && Number(pObj.price) > 0) {
      const p = Number(pObj.price);
      let pp = Number(pObj.prevPrice || p);
      if (!pp || pp <= 0 || Math.abs((p - pp) / pp) > 0.40 || Math.abs(Number(pObj.changePct || 0)) > 40) {
        pp = p;
        pObj.prevPrice = pp;
        pObj.change = 0;
        pObj.changePct = 0;
      }
    }
  });
  cleanseCachedPortfolioData();

  recalculatePortfolio();
  saveState();
}

var _saveStateTimer = null;
var _saveStatePending = false;

function flushSaveState() {
  if (_saveStateTimer) {
    clearTimeout(_saveStateTimer);
    _saveStateTimer = null;
  }
  if (!state) return;
  _saveStatePending = false;
  if (Array.isArray(state.tradeSimRows)) {
    saveTradeSimLocal(state.tradeSimRows);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    // QuotaExceededError fallback: trim cached news & retry so user data never silently fails to save
    try {
      if (Array.isArray(state.companyNews) && state.companyNews.length > 30) {
        state.companyNews = state.companyNews.slice(0, 30);
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e2) {
      console.warn('Could not save state to localStorage:', e2);
    }
  }
}
window.flushSaveState = flushSaveState;

function saveState(immediate = false) {
  if (!state) return;
  if (immediate) {
    flushSaveState();
    return;
  }
  _saveStatePending = true;
  if (_saveStateTimer) clearTimeout(_saveStateTimer);
  _saveStateTimer = setTimeout(() => {
    flushSaveState();
  }, 150);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    if (_saveStatePending) flushSaveState();
  });
  window.addEventListener('pagehide', () => {
    if (_saveStatePending) flushSaveState();
  });
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && _saveStatePending) {
      flushSaveState();
    }
  });
}

var _stockMetricsCache = new Map();
var _stockMetricsCacheEpoch = 1;

function invalidateStockMetricsCache() {
  _stockMetricsCacheEpoch++;
  if (_stockMetricsCache) _stockMetricsCache.clear();
}
window.invalidateStockMetricsCache = invalidateStockMetricsCache;

/**
 * Computes 52-week range, MoM/QoQ/YoY, Technical Indicators (SMA, RSI, MACD, Bollinger, ATR),
 * 6-State Trend Regime, 12M Log-Linear Regression (Slope & R^2), Benchmark Alpha,
 * Dividend Schedule Metrics, and 4-Pillar Composite Buy/Sell Signal Score (0-100) using
 * the user's customizable parameters in state.settings.
 */
function computeStockPriceMetrics(rawTicker, fallbackCurrentPrice = 0, explicitPosWeightPct = null, explicitAvgCost = null) {
  const ticker = MarketAPI.normalizeTicker(rawTicker);
  const cfg = state?.settings || DEFAULT_QUANT_SETTINGS;
  const priceObj = state?.prices?.[ticker] || {};
  const fundObj = state?.fundamentals?.[ticker] || {};
  const rawHist = state?.historicalPrices?.[ticker];
  const hist = Array.isArray(rawHist) ? rawHist : [];
  const preTech = state?.technicals?.[ticker] || {};

  const getBarRawPrice = (bar) => {
    if (!bar) return 0;
    const p = Number(bar.rawClose ?? bar.close ?? 0);
    return (!isNaN(p) && p > 0) ? p : 0;
  };

  const latestBar = hist.length > 0 ? hist[hist.length - 1] : null;
  const currentPrice = Number(priceObj.price || fallbackCurrentPrice || getBarRawPrice(latestBar) || 0);

  const wlMatchForCache = (state?.watchlist || []).find(w => w.ticker === ticker);
  const custBKey = fundObj.customBuyPrice ?? wlMatchForCache?.customBuyPrice ?? '';
  const custSKey = fundObj.customSellPrice ?? wlMatchForCache?.customSellPrice ?? '';
  const custStKey = fundObj.customStopLoss ?? wlMatchForCache?.customStopLoss ?? '';
  const divEventsLen = state?.dividendSchedules?.[ticker]?.events?.length || 0;
  const cacheKey = `${_stockMetricsCacheEpoch}|${ticker}|${currentPrice}|${hist.length}|${latestBar?.month || ''}|${getBarRawPrice(latestBar)}|${explicitPosWeightPct ?? ''}|${explicitAvgCost ?? ''}|${custBKey}|${custSKey}|${custStKey}|${fundObj.pe || ''}|${fundObj.roe || ''}|${divEventsLen}`;
  if (_stockMetricsCache && _stockMetricsCache.has(cacheKey)) {
    return _stockMetricsCache.get(cacheKey);
  }

  let low52w = Number(priceObj.low52w || fundObj.low52w || 0);
  let high52w = Number(priceObj.high52w || fundObj.high52w || 0);

  if (hist.length > 0) {
    const trailing12 = hist.slice(-12);
    const lows = trailing12.map(r => Number(r.low ?? r.rawClose ?? r.close ?? 0)).filter(v => !isNaN(v) && v > 0);
    const highs = trailing12.map(r => Number(r.high ?? r.rawClose ?? r.close ?? 0)).filter(v => !isNaN(v) && v > 0);
    if ((!low52w || low52w <= 0) && lows.length > 0) low52w = Math.min(...lows);
    if ((!high52w || high52w <= 0) && highs.length > 0) high52w = Math.max(...highs);
  }

  if (low52w > 0 && currentPrice > 0 && currentPrice < low52w) low52w = currentPrice;
  if (high52w > 0 && currentPrice > 0 && currentPrice > high52w) high52w = currentPrice;

  low52w = low52w > 0 ? Fin.round(low52w, 4) : null;
  high52w = high52w > 0 ? Fin.round(high52w, 4) : null;

  let pos52wPct = null;
  if (low52w !== null && high52w !== null && currentPrice > 0) {
    if (high52w > low52w) {
      pos52wPct = Fin.round(Math.max(0, Math.min(100, ((currentPrice - low52w) / (high52w - low52w)) * 100)), 1);
    } else if (high52w === low52w) {
      pos52wPct = 50.0;
    }
  }

  let momPct = null;
  let qoqPct = null;
  let yoyPct = null;
  let momRefMonth = null;
  let qoqRefMonth = null;
  let yoyRefMonth = null;

  const n = hist.length;
  const refCurrent = currentPrice > 0 ? currentPrice : getBarRawPrice(latestBar);

  if (n >= 2 && refCurrent > 0) {
    const momBar = hist[n - 2];
    const momBase = getBarRawPrice(momBar);
    if (momBase > 0) {
      momPct = Fin.round(((refCurrent - momBase) / momBase) * 100, 2);
      momRefMonth = momBar.month;
    }
  } else if (fundObj.momPct !== undefined && fundObj.momPct !== null && !isNaN(Number(fundObj.momPct))) {
    momPct = Fin.round(Number(fundObj.momPct), 2);
  }

  if (n >= 4 && refCurrent > 0) {
    const qoqBar = hist[n - 4];
    const qoqBase = getBarRawPrice(qoqBar);
    if (qoqBase > 0) {
      qoqPct = Fin.round(((refCurrent - qoqBase) / qoqBase) * 100, 2);
      qoqRefMonth = qoqBar.month;
    }
  } else if (fundObj.qoqPct !== undefined && fundObj.qoqPct !== null && !isNaN(Number(fundObj.qoqPct))) {
    qoqPct = Fin.round(Number(fundObj.qoqPct), 2);
  }

  if (n >= 12 && refCurrent > 0) {
    const yoyBar = n >= 13 ? hist[n - 13] : hist[0];
    const yoyBase = getBarRawPrice(yoyBar);
    if (yoyBase > 0) {
      yoyPct = Fin.round(((refCurrent - yoyBase) / yoyBase) * 100, 2);
      yoyRefMonth = yoyBar.month;
    }
  } else if (fundObj.yoyPct !== undefined && fundObj.yoyPct !== null && !isNaN(Number(fundObj.yoyPct))) {
    yoyPct = Fin.round(Number(fundObj.yoyPct), 2);
  }

  // Dividend Schedule & Yield Metrics
  const divInfo = buildDividendScheduleForTicker(ticker, null, refCurrent);

  // Technicals & Trend Regimes (from precomputed daily technicals in historical_prices.json OR computed from monthly series)
  let sma20 = preTech.sma20 || null;
  let sma50 = preTech.sma50 || null;
  let sma200 = preTech.sma200 || null;
  let rsi14 = preTech.rsi14 ?? null;
  let atr14 = preTech.atr14 || (refCurrent > 0 ? Fin.round(refCurrent * 0.022, 4) : 0);
  let macdHist = preTech.macd?.histogram ?? 0;
  let bbPctB = preTech.bollinger?.pctB ?? (pos52wPct !== null ? Fin.round(pos52wPct / 100, 2) : 0.5);
  let regTrendAnnualPct = preTech.regTrendAnnualPct ?? yoyPct ?? 0;
  let regR2 = preTech.regR2 ?? null;

  if (hist.length >= 3) {
    const closes = hist.map(b => getBarRawPrice(b)).filter(v => v > 0);
    if (!sma20 && closes.length >= 2) sma20 = Fin.round(closes.slice(-2).reduce((a, b) => a + b, 0) / 2, 4);
    if (!sma50 && closes.length >= 4) sma50 = Fin.round(closes.slice(-4).reduce((a, b) => a + b, 0) / 4, 4);
    if (!sma200 && closes.length >= 10) sma200 = Fin.round(closes.slice(-10).reduce((a, b) => a + b, 0) / Math.min(10, closes.length), 4);

    if (rsi14 === null && closes.length >= 5) {
      let gains = 0;
      let losses = 0;
      const win = closes.slice(-Math.min(14, closes.length));
      for (let i = 1; i < win.length; i++) {
        const d = win[i] - win[i - 1];
        if (d > 0) gains += d;
        else losses -= d;
      }
      rsi14 = losses === 0 ? 75.0 : Fin.round(100 - 100 / (1 + gains / losses), 1);
    }

    if (regR2 === null && closes.length >= 6) {
      const m12 = closes.slice(-12);
      const nm = m12.length;
      const xs = m12.map((_, idx) => idx);
      const ys = m12.map(p => Math.log(p));
      const xm = xs.reduce((a, b) => a + b, 0) / nm;
      const ym = ys.reduce((a, b) => a + b, 0) / nm;
      let cov = 0, vx = 0, vy = 0;
      for (let i = 0; i < nm; i++) {
        cov += (xs[i] - xm) * (ys[i] - ym);
        vx += (xs[i] - xm) ** 2;
        vy += (ys[i] - ym) ** 2;
      }
      const slope = vx > 0 ? cov / vx : 0;
      regR2 = (vx > 0 && vy > 0) ? Fin.round((cov * cov) / (vx * vy), 2) : 0;
      regTrendAnnualPct = Fin.round((Math.exp(slope * 12) - 1) * 100, 2);
    }
  } else if (rsi14 === null && pos52wPct !== null) {
    // Estimate oscillator position from 52W range when daily/monthly history has not been synced yet
    rsi14 = Fin.round(28 + (pos52wPct * 0.44), 1);
  }

  // Benchmark 12M Alpha (Bug #5 Fix: 0.00% against self; identical YoY horizon for benchmark)
  const benchSym = MarketAPI.normalizeTicker(ticker.endsWith('.HK') ? (cfg.benchmarkHk || '2800.HK') : (cfg.benchmarkUs || 'VOO'));
  let alpha12mPct = null;
  if (ticker === benchSym) {
    alpha12mPct = 0.0;
  } else if (yoyPct !== null) {
    const benchHist = state?.historicalPrices?.[benchSym] || [];
    const benchPriceObj = state?.prices?.[benchSym] || {};
    let benchYoy = null;
    if (benchHist.length >= 12) {
      const bCur = Number(benchPriceObj.price || getBarRawPrice(benchHist[benchHist.length - 1]) || 0);
      const bOldBar = benchHist.length >= 13 ? benchHist[benchHist.length - 13] : benchHist[0];
      const bOld = getBarRawPrice(bOldBar);
      if (bCur > 0 && bOld > 0) {
        benchYoy = ((bCur - bOld) / bOld) * 100;
      }
    }
    if (benchYoy !== null) {
      alpha12mPct = Fin.round(yoyPct - benchYoy, 2);
    } else if (preTech.alpha12mPct !== undefined && preTech.alpha12mPct !== null) {
      alpha12mPct = Fin.round(Number(preTech.alpha12mPct), 2);
    }
  }

  // 6-State Market Regime Classification (UX #3 Fix: Golden Cross with shallow SMA20 consolidation stays Stage 2)
  let regime = preTech.regime || 'Range-Bound Consolidation';
  if (refCurrent > 0 && sma20 && sma50 && sma200) {
    if (refCurrent >= sma20 && sma20 >= sma50 * 0.985 && sma50 > sma200) {
      regime = 'Stage 2 Strong Uptrend';
    } else if (refCurrent >= sma50 && sma50 > sma200) {
      regime = 'Stage 2 Uptrend (Consolidating)';
    } else if (sma50 > sma200 && (refCurrent < sma20 || (rsi14 !== null && rsi14 <= 45))) {
      regime = 'Bullish Pullback (Buy-the-Dip)';
    } else if (refCurrent > sma50 && sma50 <= sma200 && (momPct || 0) > 0) {
      regime = 'Stage 1 Bullish Inflection';
    } else if (refCurrent < sma50 && sma50 > sma200) {
      regime = 'Stage 3 Topping / Distribution';
    } else if (refCurrent < sma50 && sma50 < sma200) {
      regime = 'Stage 4 Confirmed Downtrend';
    }
  } else if (pos52wPct !== null) {
    if (pos52wPct >= 70 && (yoyPct === null || yoyPct > 0)) regime = 'Stage 2 Strong Uptrend';
    else if (pos52wPct <= 35) regime = 'Bullish Pullback (Buy-the-Dip)';
    else regime = 'Range-Bound Consolidation';
  }

  // 4-Pillar Composite Buy/Sell Signal Score (0 - 100) — v3.6.0 with optional per-ticker Asset-Class Profile weights
  const wlEntryForProfile = (Array.isArray(state?.watchlist) ? state.watchlist.find(w => w.ticker === ticker) : null);
  const assetProfile = String(fundObj.assetProfile || wlEntryForProfile?.assetProfile || 'auto').toLowerCase();
  const ASSET_PROFILE_WEIGHTS = {
    'core-index': { mom: 25, trend: 35, val: 25, qual: 15 },
    'dividend':   { mom: 15, trend: 20, val: 30, qual: 35 },
    'growth':     { mom: 35, trend: 35, val: 20, qual: 10 },
    'cash-bond':  { mom: 15, trend: 15, val: 35, qual: 35 }
  };
  const profW = ASSET_PROFILE_WEIGHTS[assetProfile] || null;
  const wMom = profW ? profW.mom : Number(cfg.weightMomentum ?? 30);
  const wTrend = profW ? profW.trend : Number(cfg.weightTrend ?? 25);
  const wVal = profW ? profW.val : Number(cfg.weightValuation ?? 25);
  const wQual = profW ? profW.qual : Number(cfg.weightQuality ?? 20);
  const wSum = Math.max(1, wMom + wTrend + wVal + wQual);

  const rsiLow = Number(cfg.rsiOversold ?? 32);
  const rsiHigh = Number(cfg.rsiOverbought ?? 70);
  const reasons = [];

  // Pillar 1: Momentum & Mean Reversion (normalized 0..1)
  let p1Norm = 0.50;
  if (regime === 'Stage 4 Confirmed Downtrend') {
    // In confirmed Stage 4 downtrends, low RSI is a symptom of capital erosion, NOT an oversold buy bounce
    p1Norm = 0.12;
    reasons.push('Stage 4 Downtrend: Momentum breakdown below key SMAs');
  } else if (rsi14 !== null) {
    if (rsi14 >= 85) {
      p1Norm = 0.05;
      reasons.push(`Extreme Overbought: RSI(${cfg.rsiPeriod || 14}) at ${rsi14} (>= 85) — Offload/Trim risk`);
    } else if (rsi14 >= rsiHigh) {
      p1Norm = 0.15;
      reasons.push(`Overbought: RSI(${cfg.rsiPeriod || 14}) at ${rsi14} (>= ${rsiHigh}) — Consider trimming`);
    } else if (rsi14 <= rsiLow) {
      p1Norm = 0.88;
      reasons.push(`RSI(${cfg.rsiPeriod || 14}) oversold at ${rsi14} (<= ${rsiLow}) in constructive structure`);
    } else if (rsi14 <= rsiLow + 12) {
      p1Norm = 0.72;
      reasons.push(`RSI(${cfg.rsiPeriod || 14}) in accumulation zone (${rsi14})`);
    }
  }
  if (pos52wPct !== null) {
    if (pos52wPct >= 92 && (rsi14 === null || rsi14 >= 68)) {
      p1Norm = Math.max(0.05, p1Norm - 0.12);
      reasons.push(`Stretched near 52W High (${pos52wPct}% of 52W range)`);
    } else if (pos52wPct <= 22 && regime !== 'Stage 4 Confirmed Downtrend') {
      p1Norm = Math.min(1.0, p1Norm + 0.15);
      reasons.push(`Trading near 52W Low (${pos52wPct}% of 52W range)`);
    }
  }
  p1Norm = Math.max(0, Math.min(1, p1Norm));

  // Pillar 2: Trend Structure (normalized 0..1)
  let p2Norm = 0.50;
  if (regime === 'Stage 4 Confirmed Downtrend') {
    p2Norm = 0.05;
    reasons.push('Downtrend structure: Price < SMA50 < SMA200');
  } else if (regime === 'Stage 3 Topping / Distribution') {
    p2Norm = 0.22;
    reasons.push('Stage 3 Topping / Distribution below 50-SMA');
  } else if (regime === 'Stage 2 Strong Uptrend') {
    p2Norm = 0.82;
    reasons.push('Golden Cross & Stage 2 Uptrend intact');
  } else if (regime === 'Stage 2 Uptrend (Consolidating)') {
    p2Norm = 0.72;
    reasons.push('Uptrend consolidating above 50/200 SMA');
  } else if (regime === 'Bullish Pullback (Buy-the-Dip)') {
    p2Norm = 0.68;
    reasons.push('Bullish pullback above 200-SMA support');
  } else if (sma50 && sma200 && refCurrent > 0) {
    if (refCurrent > sma50 && sma50 > sma200) p2Norm = 0.78;
    else if (refCurrent < sma200) p2Norm = 0.20;
  }

  if ((momPct || 0) > 0 && (qoqPct || 0) > 0) {
    p2Norm = Math.min(1.0, p2Norm + 0.10);
  } else if ((momPct || 0) < 0 && (qoqPct || 0) < 0 && p2Norm > 0.25) {
    p2Norm = Math.max(0.05, p2Norm - 0.14);
  }
  p2Norm = Math.max(0, Math.min(1, p2Norm));

  // Compute Previous Swing Peak, Previous Swing Trough & 12M Log-Linear Regression Band Bounds
  const lookbackMos = Math.max(3, Math.min(60, parseInt(cfg.peakTroughLookbackMonths ?? 12, 10) || 12));
  let prevPeak = high52w;
  let prevTrough = low52w;
  let regUpperNow = null;
  let regLowerNow = null;

  if (hist.length > 0) {
    const winBars = hist.slice(-lookbackMos);
    const winHighs = winBars.map(r => Number(r.high ?? r.rawClose ?? r.close ?? 0)).filter(v => Number.isFinite(v) && v > 0);
    const winLows = winBars.map(r => Number(r.low ?? r.rawClose ?? r.close ?? 0)).filter(v => Number.isFinite(v) && v > 0);
    if (winHighs.length > 0) prevPeak = Math.max(...winHighs, refCurrent || 0);
    if (winLows.length > 0) prevTrough = Math.min(...winLows, refCurrent > 0 ? refCurrent : Infinity);
  }
  if (hist.length >= 6) {
    const mReg = hist.slice(-Math.min(lookbackMos, hist.length)).map(b => getBarRawPrice(b)).filter(v => v > 0);
    if (mReg.length >= 6) {
      const nm = mReg.length;
      const xs = mReg.map((_, idx) => idx);
      const ys = mReg.map(p => Math.log(Math.max(0.0001, p)));
      const xm = xs.reduce((a, b) => a + b, 0) / nm;
      const ym = ys.reduce((a, b) => a + b, 0) / nm;
      let cov = 0, vx = 0;
      for (let i = 0; i < nm; i++) {
        cov += (xs[i] - xm) * (ys[i] - ym);
        vx += (xs[i] - xm) ** 2;
      }
      const slope = vx > 0 ? cov / vx : 0;
      const intercept = ym - slope * xm;
      const residuals = ys.map((y, i) => y - (intercept + slope * i));
      const stdRes = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / nm);
      const lastX = nm - 1;
      regUpperNow = Fin.round(Math.exp(intercept + slope * lastX + stdRes), 4);
      regLowerNow = Fin.round(Math.exp(intercept + slope * lastX - stdRes), 4);
    }
  }

  prevPeak = (prevPeak && prevPeak > 0) ? Fin.round(prevPeak, 4) : (refCurrent > 0 ? Fin.round(refCurrent * 1.12, 4) : null);
  prevTrough = (prevTrough && prevTrough > 0 && prevTrough < Infinity) ? Fin.round(prevTrough, 4) : (refCurrent > 0 ? Fin.round(refCurrent * 0.88, 4) : null);

  // Resolve Average Cost for active holding if available
  let avgCost = explicitAvgCost;
  if ((avgCost === null || avgCost === undefined) && portfolio?.activeHoldings) {
    const heldObj = portfolio.activeHoldings.find(h => h.ticker === ticker);
    if (heldObj && heldObj.avgCost > 0) avgCost = Number(heldObj.avgCost);
  }
  avgCost = (Number.isFinite(Number(avgCost)) && Number(avgCost) > 0) ? Number(avgCost) : 0;

  // Preliminary technical support anchor for Pillar 3 Valuation scoring
  const recBuyPullbackPct = Math.max(0.5, Number(cfg.recBuyPullbackPct ?? 6.0));
  const recBuyTroughWeight = Math.max(0, Math.min(1, Number(cfg.recBuyTroughWeightPct ?? 40.0) / 100));
  const recSellTargetGainPct = Math.max(1.0, Number(cfg.recSellTargetGainPct ?? 18.0));
  const recSellPeakWeight = Math.max(0, Math.min(1, Number(cfg.recSellPeakWeightPct ?? 45.0) / 100));
  const stopMult = Math.max(0.5, Number(cfg.atrStopMultiplier ?? 2.0));
  const stopFloorPct = Math.max(1.0, Number(cfg.stopLossFloorPct ?? 8.0));

  let prelimSupport = refCurrent > 0 ? refCurrent * (1 - recBuyPullbackPct / 100) : 0;
  if (refCurrent > 0) {
    const smaAnchor = sma50 || sma20 || sma200 || prelimSupport;
    const troughAnchor = (prevTrough && regLowerNow) ? (0.55 * prevTrough + 0.45 * regLowerNow) : (prevTrough || regLowerNow || prelimSupport);
    prelimSupport = (1 - recBuyTroughWeight) * Math.min(prelimSupport, smaAnchor) + recBuyTroughWeight * troughAnchor;
  }

  // Pillar 3: Valuation & Support Margin (normalized 0..1)
  let p3Norm = 0.50;
  if (prelimSupport > 0 && refCurrent > 0) {
    const distFromSupportPct = ((refCurrent - prelimSupport) / prelimSupport) * 100;
    if (refCurrent <= prelimSupport * 1.015) {
      p3Norm += 0.35;
      reasons.push(`Trading at/below technical buy support (${Fin.currency(prelimSupport, false, priceObj.currency)})`);
    } else if (distFromSupportPct <= 5.5) {
      p3Norm += 0.18;
      reasons.push(`Within ${distFromSupportPct.toFixed(1)}% of recommended buy support (${Fin.currency(prelimSupport, false, priceObj.currency)})`);
    } else if (distFromSupportPct >= 24.0) {
      p3Norm -= 0.32;
      reasons.push(`Extended +${distFromSupportPct.toFixed(1)}% above support — Profit-taking zone`);
    } else if (distFromSupportPct >= 15.0) {
      p3Norm -= 0.18;
    }
  }

  const pe = Number(fundObj.pe || 0);
  const fwdPe = Number(fundObj.fwdPe || 0);
  if (pe > 26 || fwdPe > 23) {
    p3Norm = Math.max(0.08, p3Norm - 0.30);
    reasons.push(`Stretched valuation multiple (P/E ${pe || fwdPe}x)`);
  } else if ((fwdPe > 0 && fwdPe <= 10.5) || (pe > 0 && pe <= 10.5)) {
    if (rsi14 === null || rsi14 < 80) {
      p3Norm = Math.min(1.0, p3Norm + 0.20);
      reasons.push(`Attractive low P/E (${fwdPe || pe}x)`);
    }
  }
  p3Norm = Math.max(0, Math.min(1, p3Norm));

  // Pillar 4: Dividend Yield & Fundamental Quality (normalized 0..1)
  let p4Norm = 0.50;
  const netYield = Number(divInfo?.netYieldPct || fundObj.divYield || 0);
  const roe = Number(fundObj.roe || 0);
  if (netYield >= 5.0 && regime !== 'Stage 4 Confirmed Downtrend') {
    p4Norm += 0.28;
    reasons.push(`High Net Dividend Yield (${netYield.toFixed(2)}%)`);
  } else if (netYield >= 3.2 && regime !== 'Stage 4 Confirmed Downtrend') {
    p4Norm += 0.16;
    reasons.push(`Solid Net Dividend Yield (${netYield.toFixed(2)}%)`);
  } else if (netYield === 0 && (fundObj.sector || '').includes('ETF')) {
    p4Norm = 0.40;
  }

  if (roe >= 12.0) {
    p4Norm = Math.min(1.0, p4Norm + 0.15);
  } else if (roe > 0 && roe < 4.5) {
    p4Norm = Math.max(0.10, p4Norm - 0.20);
    reasons.push(`Weak Return on Equity (ROE ${roe}%)`);
  }

  const tickerArticles = (state?.companyNews || []).filter(a => a.ticker === ticker);
  if (tickerArticles.length > 0) {
    const avgSent = tickerArticles.reduce((s, a) => s + Number(a.sentimentScore || 0), 0) / tickerArticles.length;
    if (avgSent >= 0.25) {
      p4Norm = Math.min(1.0, p4Norm + 0.08);
      reasons.push('Bullish recent news & catalyst sentiment');
    } else if (avgSent <= -0.25) {
      p4Norm = Math.max(0.08, p4Norm - 0.16);
      reasons.push('Bearish news headlines & negative catalyst sentiment');
    }
  }
  p4Norm = Math.max(0, Math.min(1, p4Norm));

  const scoreMom = Fin.round((p1Norm * wMom / wSum) * 100, 1);
  const scoreTrend = Fin.round((p2Norm * wTrend / wSum) * 100, 1);
  const scoreVal = Fin.round((p3Norm * wVal / wSum) * 100, 1);
  const scoreQual = Fin.round((p4Norm * wQual / wSum) * 100, 1);
  let signalScore = Math.max(0, Math.min(100, Math.round(scoreMom + scoreTrend + scoreVal + scoreQual)));

  // Portfolio Concentration Penalty (when active holding weight > maxPositionWeightPct)
  let posWt = explicitPosWeightPct;
  if (posWt === null && portfolio?.totalStockMarketValue > 0) {
    const activeH = (portfolio?.activeHoldings || []).find(h => h.ticker === ticker);
    if (activeH) {
      posWt = ((activeH.marketValueBase || activeH.marketValue) / portfolio.totalStockMarketValue) * 100;
    }
  }
  const maxWt = Number(cfg.maxPositionWeightPct ?? 15.0);
  if (posWt !== null && posWt > maxWt) {
    signalScore = Math.max(0, signalScore - 12);
    reasons.unshift(`Overweight position (${posWt.toFixed(1)}% > ${maxWt}% max) — Rebalance trim recommended`);
  }

  let signalLabel = 'HOLD';
  if (signalScore >= Number(cfg.signalStrongBuyMin ?? 78)) signalLabel = 'STRONG BUY';
  else if (signalScore >= Number(cfg.signalBuyMin ?? 62)) signalLabel = 'ACCUMULATE';
  else if (signalScore >= Number(cfg.signalHoldMin ?? 45)) signalLabel = 'HOLD';
  else if (signalScore >= 30) signalLabel = 'TRIM / OFFLOAD';
  else signalLabel = 'SELL / AVOID';

  // =========================================================================
  // QUANTITATIVE RECOMMENDED BUY PRICE, RECOMMENDED SELL PRICE & STOP LOSS
  // Combines Current Price, Avg Cost, Trend SMAs, Prev Peak/Trough, Reg Channel & Signal
  // =========================================================================
  let recommendedBuyPrice = null;
  let recommendedSellPrice = null;
  let recommendedStopLoss = null;
  let effectiveBuyPullbackPct = recBuyPullbackPct;
  let effectiveSellGainPct = recSellTargetGainPct;
  let effectiveStopFloorPct = stopFloorPct;

  if (refCurrent > 0) {
    // Shared Ticker Volatility Envelope (v3.6.0: applied across Buy, Sell & Stop Loss)
    // Low-volatility Treasury/money-market ETFs (e.g. 3077.HK) automatically scale within their actual trading band,
    // while equities and broad equity ETFs retain full Settings defaults (6% / 18% / 8%).
    const hasVolHistory = hist.length >= 3 && prevPeak > 0 && prevTrough > 0 && prevPeak > prevTrough;
    const span12mPct = hasVolHistory ? ((prevPeak - prevTrough) / refCurrent) * 100 : null;
    const atrPct = (atr14 && atr14 > 0) ? (atr14 / refCurrent) * 100 : null;

    const volBuyCapCandidates = [];
    if (span12mPct !== null && Number.isFinite(span12mPct)) volBuyCapCandidates.push(span12mPct * 0.35);
    if (atrPct !== null && Number.isFinite(atrPct)) volBuyCapCandidates.push(atrPct * 1.1);
    const volBuyCapPct = volBuyCapCandidates.length > 0
      ? Math.max(0.35, Math.max(...volBuyCapCandidates))
      : recBuyPullbackPct;
    effectiveBuyPullbackPct = Math.min(recBuyPullbackPct, volBuyCapPct);

    const volCapCandidates = [];
    if (span12mPct !== null && Number.isFinite(span12mPct)) volCapCandidates.push(span12mPct * 0.90);
    if (atrPct !== null && Number.isFinite(atrPct)) volCapCandidates.push(atrPct * 3.0);
    const volGainCapPct = volCapCandidates.length > 0
      ? Math.max(0.75, Math.max(...volCapCandidates))
      : recSellTargetGainPct;
    effectiveSellGainPct = Math.min(recSellTargetGainPct, volGainCapPct);

    const volStopCapCandidates = [];
    if (span12mPct !== null && Number.isFinite(span12mPct)) volStopCapCandidates.push(span12mPct * 0.65);
    if (atrPct !== null && Number.isFinite(atrPct)) volStopCapCandidates.push(atrPct * 2.0);
    const volStopCapPct = volStopCapCandidates.length > 0
      ? Math.max(0.60, Math.max(...volStopCapCandidates))
      : stopFloorPct;
    effectiveStopFloorPct = Math.min(stopFloorPct, volStopCapPct);

    // 1. Recommended Buy Price removed in v3.10.0 (Option 2: manual Watchlist Entry Alert only)
    recommendedBuyPrice = null;

    // 2. Recommended Sell Price (Volatility-Adaptive Take-Profit / Resistance Target)
    const costOrPriceBase = avgCost > 0 ? Math.max(refCurrent, avgCost) : refCurrent;
    const gainTarget = costOrPriceBase * (1 + effectiveSellGainPct / 100);
    let peakResistance = (prevPeak && regUpperNow)
      ? Math.max(prevPeak, 0.55 * prevPeak + 0.45 * regUpperNow)
      : (prevPeak || regUpperNow || gainTarget);

    // Volatility-scaled resistance guard (2.0% for normal equities, tighter for low-volatility ETFs)
    const minResMarginPct = Math.min(2.0, Math.max(0.5, effectiveSellGainPct * 0.40));
    if (peakResistance <= refCurrent * (1 + minResMarginPct / 100)) {
      const atrExtension = (atr14 && atr14 > 0)
        ? refCurrent + Math.min(3.0 * atr14, refCurrent * (effectiveSellGainPct / 100))
        : refCurrent * (1 + effectiveSellGainPct / 100);
      peakResistance = Math.max(refCurrent * (1 + effectiveSellGainPct / 100), atrExtension);
    }

    let rawRecSell = (1 - recSellPeakWeight) * gainTarget + recSellPeakWeight * peakResistance;

    if (signalLabel.includes('SELL') || (signalLabel.includes('TRIM') && (rsi14 !== null && rsi14 >= rsiHigh))) {
      const tightMargin = Math.min(0.035, Math.max(0.008, (effectiveSellGainPct / 100) * 0.6));
      rawRecSell = Math.min(rawRecSell, refCurrent * (1 + tightMargin));
    } else if (regime === 'Stage 2 Strong Uptrend' && signalLabel === 'STRONG BUY') {
      rawRecSell = Math.max(rawRecSell, costOrPriceBase * (1 + (effectiveSellGainPct * 1.2) / 100));
    }

    const minSellFloorMult = 1 + Math.min(0.015, Math.max(0.005, (effectiveSellGainPct / 100) * 0.5));
    recommendedSellPrice = Fin.round(Math.max(refCurrent * minSellFloorMult, rawRecSell), 2);

    // 3. Recommended Stop Loss (Volatility-Adaptive ATR Stop + Swing Trough / SMA Support + Profit Protection)
    const atrStop = atr14 > 0 ? (refCurrent - stopMult * atr14) : (refCurrent * (1 - effectiveStopFloorPct / 100));
    const maxDrawdownStop = refCurrent * (1 - effectiveStopFloorPct / 100);
    const supportBuf = 1 - Math.min(0.02, (effectiveStopFloorPct / 100) * 0.25);
    let supportStop = maxDrawdownStop;
    if (prevTrough && prevTrough < refCurrent && prevTrough >= refCurrent * 0.84) {
      supportStop = prevTrough * supportBuf;
    } else if (sma50 && sma50 < refCurrent && sma50 >= refCurrent * 0.88) {
      supportStop = sma50 * supportBuf;
    } else if (sma200 && sma200 < refCurrent && sma200 >= refCurrent * 0.85) {
      supportStop = sma200 * supportBuf;
    }

    let rawStop = 0.65 * Math.max(maxDrawdownStop, atrStop) + 0.35 * supportStop;
    if (avgCost > 0 && refCurrent >= avgCost * 1.14) {
      rawStop = Math.max(rawStop, Math.min(refCurrent * 0.96, avgCost * 1.01));
    }
    // Dynamic Stop Ceiling strictly below Current Price (v3.10.0: independent of removed Recommended Buy)
    const stopGapFromCurrent = Math.min(0.025, (effectiveStopFloorPct / 100) * 0.5);
    const stopCeiling = refCurrent * (1 - stopGapFromCurrent);
    recommendedStopLoss = Fin.round(Math.max(0.01, Math.min(stopCeiling, rawStop)), 2);
  }

  const suggestedStopLoss = recommendedStopLoss;
  const wlEntryForCustom = (Array.isArray(state?.watchlist) ? state.watchlist.find(w => w.ticker === ticker) : null);
  const rawCustBuy = Number(wlEntryForCustom?.customBuyPrice ?? 0);
  const rawCustSell = Number(fundObj.customSellPrice ?? wlEntryForCustom?.customSellPrice ?? 0);
  const rawCustStop = Number(fundObj.customStopLoss ?? wlEntryForCustom?.customStopLoss ?? 0);
  const customBuyPrice = (Number.isFinite(rawCustBuy) && rawCustBuy > 0) ? Fin.round(rawCustBuy, 4) : null;
  const customSellPrice = (Number.isFinite(rawCustSell) && rawCustSell > 0) ? Fin.round(rawCustSell, 4) : null;
  const customStopLoss = (Number.isFinite(rawCustStop) && rawCustStop > 0) ? Fin.round(rawCustStop, 4) : null;

  // v3.6.0: Implied Risk/Reward Ratio & Stale Custom Pin Drift (>15% from quant recommended)
  const activeSellTarget = customSellPrice || recommendedSellPrice;
  const activeStopTarget = customStopLoss || recommendedStopLoss;
  let riskRewardRatio = null;
  if (refCurrent > 0 && activeSellTarget > refCurrent && activeStopTarget > 0 && activeStopTarget < refCurrent) {
    riskRewardRatio = Fin.round((activeSellTarget - refCurrent) / (refCurrent - activeStopTarget), 2);
  }

  const staleCustomPins = [];
  const checkPinDrift = (type, cust, rec) => {
    if (cust > 0 && rec > 0) {
      const driftPct = Fin.round(((cust - rec) / rec) * 100, 1);
      if (Math.abs(driftPct) > 15.0) {
        staleCustomPins.push({ type, custom: cust, recommended: rec, driftPct });
      }
    }
  };
  // v3.10.0: BUY drift check removed (Watchlist Entry Alert is strictly manual)
  checkPinDrift('SELL', customSellPrice, recommendedSellPrice);
  checkPinDrift('STOP', customStopLoss, recommendedStopLoss);
  const hasStaleCustomPin = staleCustomPins.length > 0;

  const _computedResult = {
    low52w,
    high52w,
    prevPeak,
    prevTrough,
    regUpperNow,
    regLowerNow,
    pos52wPct,
    momPct,
    qoqPct,
    yoyPct,
    momRefMonth,
    qoqRefMonth,
    yoyRefMonth,
    divInfo,
    sma20,
    sma50,
    sma200,
    rsi14,
    atr14,
    recommendedBuyPrice,
    recommendedSellPrice,
    recommendedStopLoss,
    customBuyPrice,
    customSellPrice,
    customStopLoss,
    suggestedStopLoss,
    assetProfile,
    effectiveBuyPullbackPct: Fin.round(effectiveBuyPullbackPct, 2),
    effectiveSellGainPct: Fin.round(effectiveSellGainPct, 2),
    effectiveStopFloorPct: Fin.round(effectiveStopFloorPct, 2),
    riskRewardRatio,
    staleCustomPins,
    hasStaleCustomPin,
    bbPctB,
    regime,
    regTrendAnnualPct,
    regR2,
    alpha12mPct,
    benchSym,
    signalScore,
    signalLabel,
    pillarBreakdown: {
      momentum: scoreMom,
      trend: scoreTrend,
      valuation: scoreVal,
      quality: scoreQual
    },
    signalReasons: reasons.length > 0 ? reasons.slice(0, 4) : ['Balanced technical and valuation profile']
  };
  if (_stockMetricsCache) {
    if (_stockMetricsCache.size > 400) _stockMetricsCache.clear();
    _stockMetricsCache.set(cacheKey, _computedResult);
  }
  return _computedResult;
}

/**
 * Reconciles user's dated transaction ledger (2018-present) against historical dividend ex-dates.
 * Returns all unlogged dividend entitlements where shares held strictly before exDate > 0.
 */
function computeAllEligibleDividendEntitlements() {
  if (!state) return [];
  const txByTicker = {};
  (state.transactions || []).forEach(tx => {
    const sym = MarketAPI.normalizeTicker(tx.ticker);
    if (!sym || tx.type === 'DEPOSIT' || tx.type === 'WITHDRAW') return;
    if (!txByTicker[sym]) txByTicker[sym] = [];
    txByTicker[sym].push(tx);
  });

  const todayStr = new Date().toISOString().split('T')[0];
  const entitlements = [];

  Object.keys(txByTicker).sort().forEach(sym => {
    const txs = txByTicker[sym].sort((a, b) => (new Date(a.date) - new Date(b.date)) || ((a.type === 'BUY' ? 0 : 1) - (b.type === 'BUY' ? 0 : 1)));
    const sched = buildDividendScheduleForTicker(sym);
    if (sched) state.dividendSchedules[sym] = sched;
    if (!sched || !Array.isArray(sched.history)) return;

    sched.history.forEach(ev => {
      const exDate = ev.exDate;
      if (!exDate || exDate > todayStr) return;

      let eligibleShares = 0;
      txs.forEach(tx => {
        if (tx.date < exDate) {
          if (tx.type === 'BUY' || tx.type === 'DRIP') eligibleShares += Number(tx.shares || 0);
          else if (tx.type === 'SELL') eligibleShares -= Number(tx.shares || 0);
        }
      });

      eligibleShares = Fin.round(Math.max(0, eligibleShares), 4);
      if (eligibleShares > 0) {
        const amtPerShare = Fin.round(Number(ev.amount || 0), 6);
        const grossAmt = Fin.round(eligibleShares * amtPerShare, 2);
        const whtPct = Number(sched.withholdingTaxPct || 0);
        const netAmt = Fin.round(grossAmt * (1 - whtPct / 100), 2);
        entitlements.push({
          id: `AUTO-DIV-${sym}-${exDate}`,
          divId: `DIV-${sym}-${exDate}`,
          ticker: sym,
          exDate,
          payDate: ev.payDate || exDate,
          payDateEstimated: Boolean(ev.payDateEstimated),
          eligibleShares,
          amountPerShare: amtPerShare,
          grossAmount: grossAmt,
          withholdingTaxPct: whtPct,
          totalAmount: netAmt,
          currency: sched.currency || 'HKD'
        });
      }
    });
  });

  return entitlements.sort((a, b) => b.payDate.localeCompare(a.payDate) || b.exDate.localeCompare(a.exDate));
}
window.computeAllEligibleDividendEntitlements = computeAllEligibleDividendEntitlements;

function detectUnloggedDividendEntitlements() {
  if (!state || state.settings?.autoDetectDividends === false) return [];
  const allEligible = computeAllEligibleDividendEntitlements();
  const existingKeys = new Set(
    (state.dividends || []).map(d => `${MarketAPI.normalizeTicker(d.ticker)}_${d.exDate || d.payDate}`)
  );
  return allEligible.filter(e => !existingKeys.has(`${e.ticker}_${e.exDate}`));
}
window.detectUnloggedDividendEntitlements = detectUnloggedDividendEntitlements;

function approveDetectedDividend(detId) {
  const list = portfolio?.detectedDividends || detectUnloggedDividendEntitlements();
  const item = list.find(d => d.id === detId);
  if (!item) return;

  state.dividends.push({
    id: `DIV-${item.ticker}-${item.exDate}`,
    ticker: item.ticker,
    payDate: item.payDate,
    exDate: item.exDate,
    amountPerShare: item.amountPerShare,
    totalAmount: item.totalAmount,
    currency: item.currency,
    isDrip: false,
    dripShares: 0,
    notes: `Auto-verified cash payout (${Fin.shares(item.eligibleShares)} sh held prior to Ex-Date ${item.exDate})`
  });

  recalculatePortfolio();
  saveState();
  renderAll();
  showToast(`Posted ${Fin.currency(item.totalAmount, false, item.currency)} cash dividend for ${item.ticker} (${item.exDate})`, 'success');
}
window.approveDetectedDividend = approveDetectedDividend;

function approveAllDetectedDividends() {
  const list = portfolio?.detectedDividends || detectUnloggedDividendEntitlements();
  if (!list || list.length === 0) {
    showToast('No pending unlogged dividends to backfill.', 'info');
    return;
  }

  const baseCurr = state?.settings?.currency || 'HKD';
  let totalAdded = 0;
  let totalCashBase = 0;
  list.forEach(item => {
    state.dividends.push({
      id: `DIV-${item.ticker}-${item.exDate}`,
      ticker: item.ticker,
      payDate: item.payDate,
      exDate: item.exDate,
      amountPerShare: item.amountPerShare,
      totalAmount: item.totalAmount,
      currency: item.currency,
      isDrip: false,
      dripShares: 0,
      notes: `Auto-verified cash payout (${Fin.shares(item.eligibleShares)} sh held prior to Ex-Date ${item.exDate})`
    });
    totalAdded++;
    totalCashBase += Fin.convertCurrency(item.totalAmount, item.currency, baseCurr);
  });

  recalculatePortfolio();
  saveState();
  renderAll();
  showToast(`Backfilled ${totalAdded} dividend payouts (+${Fin.currency(totalCashBase, false, baseCurr)}) into Cash Balance!`, 'success');
}
window.approveAllDetectedDividends = approveAllDetectedDividends;

function recalculatePortfolio() {
  if (typeof invalidateStockMetricsCache === 'function') invalidateStockMetricsCache();
  const baseCurr = state?.settings?.currency || 'HKD';
  let runningCash = Fin.round(state.initialCash || 0, 2);
  let totalRealizedPnL = 0;
  const holdingsMap = {};

  const txTypeRank = { DEPOSIT: 0, BUY: 1, DRIP: 2, SELL: 3, WITHDRAW: 4 };
  const sortedTx = [...state.transactions].sort((a, b) => {
    const dDiff = new Date(a.date) - new Date(b.date);
    if (dDiff !== 0) return dDiff;
    return (txTypeRank[a.type] ?? 5) - (txTypeRank[b.type] ?? 5);
  });
  const hasExplicitDeposits = sortedTx.some(t => t.type === 'DEPOSIT');

  sortedTx.forEach(tx => {
    const fees = Fin.round(tx.fees || 0, 2);
    const shares = Fin.round(tx.shares || 0, 4);
    const price = Fin.round(tx.price || 0, 4);
    const tCurr = state.prices[tx.ticker]?.currency || state.fundamentals[tx.ticker]?.currency || MarketAPI.getStaticProfile(tx.ticker).currency || baseCurr;

    if (tx.type === 'DEPOSIT') {
      runningCash = Fin.round(runningCash + (tx.amount || 0), 2);
    } else if (tx.type === 'WITHDRAW') {
      runningCash = Fin.round(runningCash - (tx.amount || 0), 2);
    } else if (tx.type === 'BUY') {
      const totalOutlayNative = Fin.round(shares * price + fees, 2);
      const totalOutlayBase = Fin.convertCurrency(totalOutlayNative, tCurr, baseCurr);
      runningCash = Fin.round(runningCash - totalOutlayBase, 2);

      if (!holdingsMap[tx.ticker]) {
        holdingsMap[tx.ticker] = {
          ticker: tx.ticker,
          shares: 0,
          totalCostBasis: 0,
          cumulativeBuyCostBasis: 0,
          historicalBuyShares: 0,
          lastTradePrice: price,
          avgCost: 0,
          realizedGain: 0,
          totalDividends: 0,
          lots: []
        };
      }
      const h = holdingsMap[tx.ticker];
      const unitCost = shares > 0 ? totalOutlayNative / shares : price;
      h.lots.push({ shares, unitCost, date: tx.date });
      h.shares = Fin.round(h.shares + shares, 4);
      h.totalCostBasis = Fin.round(h.totalCostBasis + totalOutlayNative, 2);
      h.cumulativeBuyCostBasis = Fin.round((h.cumulativeBuyCostBasis || 0) + totalOutlayNative, 2);
      h.historicalBuyShares = Fin.round((h.historicalBuyShares || 0) + shares, 4);
      h.lastTradePrice = price;
      h.avgCost = h.shares > 0 ? Fin.round(h.totalCostBasis / h.shares, 4) : 0;

    } else if (tx.type === 'DRIP') {
      if (!holdingsMap[tx.ticker]) {
        holdingsMap[tx.ticker] = {
          ticker: tx.ticker,
          shares: 0,
          totalCostBasis: 0,
          cumulativeBuyCostBasis: 0,
          historicalBuyShares: 0,
          lastTradePrice: price,
          avgCost: 0,
          realizedGain: 0,
          totalDividends: 0,
          lots: []
        };
      }
      const h = holdingsMap[tx.ticker];
      const dripValue = Fin.round(shares * price, 2);
      h.lots.push({ shares, unitCost: price, date: tx.date });
      h.shares = Fin.round(h.shares + shares, 4);
      h.totalCostBasis = Fin.round(h.totalCostBasis + dripValue, 2);
      h.cumulativeBuyCostBasis = Fin.round((h.cumulativeBuyCostBasis || 0) + dripValue, 2);
      h.historicalBuyShares = Fin.round((h.historicalBuyShares || 0) + shares, 4);
      h.lastTradePrice = price;
      h.avgCost = h.shares > 0 ? Fin.round(h.totalCostBasis / h.shares, 4) : 0;

    } else if (tx.type === 'SELL') {
      const grossProceeds = Fin.round(shares * price, 2);
      const netProceedsNative = Fin.round(grossProceeds - fees, 2);
      const netProceedsBase = Fin.convertCurrency(netProceedsNative, tCurr, baseCurr);
      runningCash = Fin.round(runningCash + netProceedsBase, 2);

      if (!holdingsMap[tx.ticker]) {
        holdingsMap[tx.ticker] = {
          ticker: tx.ticker,
          shares: 0,
          totalCostBasis: 0,
          cumulativeBuyCostBasis: 0,
          historicalBuyShares: 0,
          lastTradePrice: price,
          avgCost: 0,
          realizedGain: 0,
          totalDividends: 0,
          lots: []
        };
      }
      holdingsMap[tx.ticker].lastTradePrice = price;
      const h = holdingsMap[tx.ticker];
      let remToSell = shares;
      let soldCostBasis = 0;
      while (remToSell > 0.0001 && h.lots && h.lots.length > 0) {
        const frontLot = h.lots[0];
        const take = Math.min(remToSell, frontLot.shares);
        soldCostBasis += take * frontLot.unitCost;
        frontLot.shares = Fin.round(frontLot.shares - take, 4);
        remToSell = Fin.round(remToSell - take, 4);
        if (frontLot.shares <= 0.0001) {
          h.lots.shift();
        }
      }
      if (remToSell > 0.0001) {
        soldCostBasis += remToSell * h.avgCost;
      }
      soldCostBasis = Fin.round(soldCostBasis, 2);
      const tradeRealizedGainNative = Fin.round(netProceedsNative - soldCostBasis, 2);

      tx.realizedGain = tradeRealizedGainNative;
      h.realizedGain = Fin.round(h.realizedGain + tradeRealizedGainNative, 2);
      totalRealizedPnL = Fin.round(totalRealizedPnL + Fin.convertCurrency(tradeRealizedGainNative, tCurr, baseCurr), 2);

      if (h.lots && h.lots.length > 0) {
        h.shares = Fin.round(h.lots.reduce((s, l) => s + l.shares, 0), 4);
        h.totalCostBasis = Fin.round(h.lots.reduce((s, l) => s + l.shares * l.unitCost, 0), 2);
      } else {
        h.shares = Fin.round(h.shares - shares, 4);
        h.totalCostBasis = Fin.round(h.totalCostBasis - soldCostBasis, 2);
      }

      if (h.shares <= 0.0001) {
        h.shares = 0;
        h.totalCostBasis = 0;
        h.avgCost = 0;
        h.lots = [];
      } else {
        h.avgCost = Fin.round(h.totalCostBasis / h.shares, 4);
      }
    }
  });

  // If the ledger is a trade-only import (BUY/SELL without explicit DEPOSIT rows), treat BUY lots as externally funded
  if (!hasExplicitDeposits && (state.initialCash || 0) <= 0 && runningCash < 0) {
    runningCash = 0;
  }

  // Self-healing Dividend Ledger Reconciliation:
  // Rebuilds auto-verified dividend records from canonical deduplicated HKEX/Yahoo entitlements,
  // automatically purging any duplicate or legacy baseline entries previously saved in localStorage.
  if (state.settings?.autoDetectDividends !== false && state.transactions.length > 0) {
    const canonicalEntitlements = computeAllEligibleDividendEntitlements();
    const canonicalByTicker = {};
    canonicalEntitlements.forEach(e => {
      if (!canonicalByTicker[e.ticker]) canonicalByTicker[e.ticker] = [];
      canonicalByTicker[e.ticker].push(e);
    });

    // Preserve only genuine user-entered manual dividends that do not collide with canonical auto-verified payouts
    const manualDividends = (state.dividends || []).filter(d => {
      const idStr = String(d.id || '');
      const notesStr = String(d.notes || '');
      const isAuto = idStr.startsWith('DIV-') || idStr.startsWith('AUTO-DIV-') || notesStr.includes('Auto-verified') || notesStr.includes('Auto-backfilled');
      if (isAuto) return false;
      const sym = MarketAPI.normalizeTicker(d.ticker);
      const dDate = d.exDate || d.payDate || '';
      const dMs = new Date(dDate + 'T00:00:00Z').getTime();
      const cList = canonicalByTicker[sym] || [];
      const minGap = (sym === '3476.HK') ? 18 : 35;
      const collides = cList.some(c => {
        const cMs = new Date(c.exDate + 'T00:00:00Z').getTime();
        return Math.abs(Math.round((dMs - cMs) / (86400 * 1000))) <= minGap;
      });
      return !collides;
    });

    const todayIsoStr = new Date().toISOString().slice(0, 10);
    const autoVerifiedDividends = canonicalEntitlements.map(item => {
      const isUnpaid = Boolean(item.payDate && item.payDate > todayIsoStr);
      return {
        id: item.divId,
        ticker: item.ticker,
        payDate: item.payDate,
        payDateEstimated: Boolean(item.payDateEstimated),
        exDate: item.exDate,
        amountPerShare: item.amountPerShare,
        totalAmount: item.totalAmount,
        currency: item.currency,
        isDrip: false,
        dripShares: 0,
        isPaid: !isUnpaid,
        isPending: isUnpaid,
        notes: isUnpaid
          ? `Pending cash payout — Payable ${item.payDate}${item.payDateEstimated ? ' (Est.)' : ''} (${Fin.shares(item.eligibleShares)} sh held prior to Ex-Date ${item.exDate})`
          : `Auto-verified cash payout (${Fin.shares(item.eligibleShares)} sh held prior to Ex-Date ${item.exDate})`
      };
    });

    state.dividends = [...autoVerifiedDividends, ...manualDividends].sort((a, b) =>
      String(b.payDate || b.exDate || '').localeCompare(String(a.payDate || a.exDate || ''))
    );
  }

  // Dividends
  let totalDividendsEarned = 0;
  let cashDividendsTotal = 0;
  let dripDividendsTotal = 0;
  let paidDividendsTotal = 0;
  let pendingDividendsTotal = 0;
  let paidDividendsCount = 0;
  let pendingDividendsCount = 0;
  const nowIsoDate = new Date().toISOString().slice(0, 10);

  state.dividends.forEach(div => {
    div.isDrip = false;
    div.dripShares = 0;
    const isUnpaid = Boolean(div.payDate && div.payDate > nowIsoDate);
    div.isPaid = !isUnpaid;
    div.isPending = isUnpaid;
    const amt = Number(div.totalAmount) || 0;
    const dCurr = div.currency || state.prices[div.ticker]?.currency || MarketAPI.getStaticProfile(div.ticker).currency || baseCurr;
    const amtBase = Fin.convertCurrency(amt, dCurr, baseCurr);
    totalDividendsEarned = Fin.round(totalDividendsEarned + amtBase, 2);
    cashDividendsTotal = Fin.round(cashDividendsTotal + amtBase, 2);
    if (isUnpaid) {
      pendingDividendsTotal = Fin.round(pendingDividendsTotal + amtBase, 2);
      pendingDividendsCount += 1;
    } else {
      paidDividendsTotal = Fin.round(paidDividendsTotal + amtBase, 2);
      paidDividendsCount += 1;
    }
    runningCash = Fin.round(runningCash + amtBase, 2);
    if (holdingsMap[div.ticker]) {
      holdingsMap[div.ticker].totalDividends = Fin.round(holdingsMap[div.ticker].totalDividends + amt, 2);
    }
  });

  state.cashBalance = runningCash;

  const activeHoldings = [];
  const allHoldings = [];
  let totalStockMarketValue = 0;
  let totalStockCostBasis = 0;
  let totalCumulativeBuyCostBasis = 0;
  let totalDayPnLBase = 0;
  let estimatedAnnualForwardDivBase = 0;

  // Pre-compute total stock market value in base currency for accurate concentration weight checks
  let preTotalStockMvBase = 0;
  Object.keys(holdingsMap).forEach(ticker => {
    const h = holdingsMap[ticker];
    if (h.shares > 0.0001) {
      const staticProfile = MarketAPI.getStaticProfile(ticker);
      const priceObj = state.prices[ticker] || { price: h.avgCost };
      const currentPrice = Fin.round(priceObj.price || h.avgCost, 4);
      const currency = priceObj.currency || state.fundamentals[ticker]?.currency || staticProfile.currency;
      preTotalStockMvBase += Fin.convertCurrency(Fin.round(h.shares * currentPrice, 2), currency, baseCurr);
    }
  });

  Object.keys(holdingsMap).forEach(ticker => {
    const h = holdingsMap[ticker];
    const isActive = h.shares > 0.0001;
    const staticProfile = MarketAPI.getStaticProfile(ticker);
    const fallbackRefPrice = h.avgCost || h.lastTradePrice || 0;
    const priceObj = state.prices[ticker] || { price: fallbackRefPrice, change: 0, changePct: 0 };
    const currentPrice = Fin.round(priceObj.price || fallbackRefPrice, 4);
    const rawChangePct = Number(priceObj.changePct || 0);
    const validChange = Math.abs(rawChangePct) <= 40 ? Number(priceObj.change || 0) : 0;
    const validChangePct = Math.abs(rawChangePct) <= 40 ? rawChangePct : 0;

    const dayPnL = isActive ? Fin.round(h.shares * validChange, 2) : 0;
    const marketValue = isActive ? Fin.round(h.shares * currentPrice, 2) : 0;
    const unrealizedGain = isActive ? Fin.round(marketValue - h.totalCostBasis, 2) : 0;
    const unrealizedGainPct = (isActive && h.totalCostBasis > 0) ? Fin.round((unrealizedGain / h.totalCostBasis) * 100, 2) : 0;
    const fund = state.fundamentals[ticker] || {};
    const wlMatch = (Array.isArray(state?.watchlist) ? state.watchlist.find(w => w.ticker === ticker) : null);
    const txWithSector = [...(state?.transactions || [])].reverse().find(tx => tx.ticker === ticker && tx.sector);
    const currency = (fund._userCustomCurrency && fund.currency) ? fund.currency : (priceObj.currency || fund.currency || staticProfile.currency);
    const companyName = (fund._userCustomName && fund.name)
      ? fund.name
      : ((OFFICIAL_NAMES_MAP[ticker]) || ((fund.name && fund.name !== ticker) ? fund.name : (wlMatch?.name && wlMatch.name !== ticker ? wlMatch.name : staticProfile.name)));
    let resolvedSector = '';
    if (fund._userCustomSector && fund.sector) {
      resolvedSector = fund.sector;
    } else if (txWithSector && txWithSector.sector) {
      resolvedSector = txWithSector.sector;
    } else if (wlMatch && wlMatch.sector) {
      resolvedSector = wlMatch.sector;
    } else if (fund.sector && fund.sector !== 'Equities') {
      resolvedSector = fund.sector;
    } else if (staticProfile.sector && staticProfile.sector !== 'Equities') {
      resolvedSector = staticProfile.sector;
    } else {
      resolvedSector = MarketAPI.isEtfSector('', ticker, companyName) ? 'Index ETF' : 'Equities';
    }
    const sector = String(resolvedSector || 'Equities').trim() || 'Equities';
    const mvBaseCandidate = Fin.convertCurrency(marketValue, currency, baseCurr);
    const posWeightPct = (isActive && preTotalStockMvBase > 0) ? (mvBaseCandidate / preTotalStockMvBase) * 100 : 0;
    const priceMetrics = computeStockPriceMetrics(ticker, currentPrice, posWeightPct, isActive ? h.avgCost : null);
    const divInfo = priceMetrics.divInfo || {};

    // Annualized Forward Yield on Cost (or cumulative YoC; for 0-share closed holdings, use cumulativeBuyCostBasis)
    const annualDivNative = isActive ? (Number(divInfo.forwardDivPerShare || divInfo.ttmDivPerShare || 0) * h.shares) : 0;
    const forwardYoC = (isActive && h.totalCostBasis > 0 && annualDivNative > 0)
      ? Fin.round((annualDivNative / h.totalCostBasis) * 100, 2)
      : 0;
    const refCostForYoC = isActive ? h.totalCostBasis : (h.cumulativeBuyCostBasis || 0);
    const cumYoC = refCostForYoC > 0 ? Fin.round((h.totalDividends / refCostForYoC) * 100, 2) : 0;
    const yieldOnCost = isActive ? (cumYoC > 0 ? cumYoC : forwardYoC) : cumYoC;

    const dayPnLBase = Fin.convertCurrency(dayPnL, currency, baseCurr);
    const marketValueBase = Fin.convertCurrency(marketValue, currency, baseCurr);
    const costBasisBase = Fin.convertCurrency(h.totalCostBasis, currency, baseCurr);
    const cumBuyCost = (h.cumulativeBuyCostBasis && h.cumulativeBuyCostBasis > 0) ? h.cumulativeBuyCostBasis : h.totalCostBasis;
    const cumulativeBuyCostBasisBase = Fin.convertCurrency(cumBuyCost, currency, baseCurr);
    const historicalCostBasis = refCostForYoC;
    const historicalCostBasisBase = Fin.convertCurrency(historicalCostBasis, currency, baseCurr);
    const annualDivBase = Fin.convertCurrency(annualDivNative, currency, baseCurr);
    const realizedGainBase = Fin.convertCurrency(h.realizedGain || 0, currency, baseCurr);
    const totalDividendsBase = Fin.convertCurrency(h.totalDividends || 0, currency, baseCurr);

    // Compute Per-Stock Annualized XIRR (Nominal & Inflation-Adjusted Real) from dated BUY/SELL/Dividend cash flows + terminal Market Value
    const stockXirrFlowsNative = [];
    const stockXirrFlowsBase = [];
    const evalDateIso = new Date().toISOString().split('T')[0];

    sortedTx.forEach(tx => {
      if (tx.ticker !== ticker || !tx.date) return;
      if (tx.type === 'BUY') {
        const outlay = (Number(tx.shares) || 0) * (Number(tx.price) || 0) + (Number(tx.fees) || 0);
        if (outlay > 0) {
          stockXirrFlowsNative.push({ date: tx.date, amount: -outlay });
          stockXirrFlowsBase.push({ date: tx.date, amount: -Fin.convertCurrency(outlay, currency, baseCurr) });
        }
      } else if (tx.type === 'SELL') {
        const proceeds = (Number(tx.shares) || 0) * (Number(tx.price) || 0) - (Number(tx.fees) || 0);
        if (proceeds > 0) {
          stockXirrFlowsNative.push({ date: tx.date, amount: proceeds });
          stockXirrFlowsBase.push({ date: tx.date, amount: Fin.convertCurrency(proceeds, currency, baseCurr) });
        }
      }
    });

    state.dividends.forEach(div => {
      if (div.ticker !== ticker) return;
      const dDate = div.payDate || div.exDate;
      if (!dDate) return;
      const dAmt = Number(div.totalAmount) || 0;
      if (dAmt > 0) {
        const dCurr = div.currency || currency;
        stockXirrFlowsNative.push({ date: dDate, amount: Fin.convertCurrency(dAmt, dCurr, currency) });
        stockXirrFlowsBase.push({ date: dDate, amount: Fin.convertCurrency(dAmt, dCurr, baseCurr) });
      }
    });

    if (marketValue > 0) {
      stockXirrFlowsNative.push({ date: evalDateIso, amount: marketValue });
      stockXirrFlowsBase.push({ date: evalDateIso, amount: marketValueBase });
    }

    const stockXirrPct = Fin.xirr(stockXirrFlowsNative);
    const infRateSetting = Number(state.settings?.inflationRatePct ?? 2.2);
    const stockRealXirrPct = stockXirrPct !== null ? Fin.realReturn(stockXirrPct, infRateSetting) : null;

    const holdingRecord = {
      ticker,
      companyName,
      sector,
      currency,
      isActive,
      shares: h.shares,
      avgCost: h.avgCost,
      totalCostBasis: h.totalCostBasis,
      costBasisBase,
      cumulativeBuyCostBasis: cumBuyCost || 0,
      cumulativeBuyCostBasisBase,
      historicalCostBasis,
      historicalCostBasisBase,
      currentPrice,
      priceChange: validChange,
      priceChangePct: validChangePct,
      dayPnL,
      dayPnLBase,
      low52w: priceMetrics.low52w,
      high52w: priceMetrics.high52w,
      pos52wPct: priceMetrics.pos52wPct,
      momPct: priceMetrics.momPct,
      qoqPct: priceMetrics.qoqPct,
      yoyPct: priceMetrics.yoyPct,
      momRefMonth: priceMetrics.momRefMonth,
      qoqRefMonth: priceMetrics.qoqRefMonth,
      yoyRefMonth: priceMetrics.yoyRefMonth,
      divInfo,
      sma20: priceMetrics.sma20,
      sma50: priceMetrics.sma50,
      sma200: priceMetrics.sma200,
      rsi14: priceMetrics.rsi14,
      atr14: priceMetrics.atr14,
      prevPeak: priceMetrics.prevPeak,
      prevTrough: priceMetrics.prevTrough,
      recommendedBuyPrice: priceMetrics.recommendedBuyPrice,
      recommendedSellPrice: priceMetrics.recommendedSellPrice,
      recommendedStopLoss: priceMetrics.recommendedStopLoss,
      customBuyPrice: priceMetrics.customBuyPrice,
      customSellPrice: priceMetrics.customSellPrice,
      customStopLoss: priceMetrics.customStopLoss,
      suggestedStopLoss: priceMetrics.suggestedStopLoss,
      assetProfile: priceMetrics.assetProfile || 'auto',
      riskRewardRatio: priceMetrics.riskRewardRatio,
      staleCustomPins: priceMetrics.staleCustomPins || [],
      hasStaleCustomPin: Boolean(priceMetrics.hasStaleCustomPin),
      regime: priceMetrics.regime,
      regTrendAnnualPct: priceMetrics.regTrendAnnualPct,
      regR2: priceMetrics.regR2,
      alpha12mPct: priceMetrics.alpha12mPct,
      benchSym: priceMetrics.benchSym,
      signalScore: priceMetrics.signalScore,
      signalLabel: priceMetrics.signalLabel,
      pillarBreakdown: priceMetrics.pillarBreakdown,
      signalReasons: priceMetrics.signalReasons,
      marketValue,
      marketValueBase,
      unrealizedGain,
      unrealizedGainPct,
      totalDividends: h.totalDividends,
      totalDividendsBase,
      yieldOnCost,
      xirrPct: stockXirrPct,
      realXirrPct: stockRealXirrPct,
      xirrFlowsBase: stockXirrFlowsBase,
      forwardYoC,
      annualForwardDivNative: Fin.round(annualDivNative, 2),
      annualForwardDivBase: Fin.round(annualDivBase, 2),
      realizedGain: h.realizedGain,
      realizedGainBase,
      totalReturn: Fin.round(unrealizedGain + (h.realizedGain || 0) + (h.totalDividends || 0), 2),
      totalReturnBase: Fin.round(Fin.convertCurrency(unrealizedGain, currency, baseCurr) + realizedGainBase + totalDividendsBase, 2),
      totalReturnPct: cumBuyCost > 0 ? Fin.round(((unrealizedGain + (h.realizedGain || 0) + (h.totalDividends || 0)) / cumBuyCost) * 100, 2) : 0
    };

    allHoldings.push(holdingRecord);
    totalCumulativeBuyCostBasis = Fin.round(totalCumulativeBuyCostBasis + cumulativeBuyCostBasisBase, 2);
    if (isActive) {
      activeHoldings.push(holdingRecord);
      totalStockMarketValue = Fin.round(totalStockMarketValue + marketValueBase, 2);
      totalStockCostBasis = Fin.round(totalStockCostBasis + costBasisBase, 2);
      totalDayPnLBase = Fin.round(totalDayPnLBase + dayPnLBase, 2);
      estimatedAnnualForwardDivBase = Fin.round(estimatedAnnualForwardDivBase + annualDivBase, 2);
    }
  });

  activeHoldings.sort(compareHoldingsBySectorAndTicker);
  allHoldings.sort(compareHoldingsBySectorAndTicker);

  const totalPortfolioValue = Fin.round(Math.max(0, state.cashBalance) + totalStockMarketValue, 2);
  const totalUnrealizedGain = Fin.round(totalStockMarketValue - totalStockCostBasis, 2);
  const totalUnrealizedGainPct = totalStockCostBasis > 0 ? Fin.round((totalUnrealizedGain / totalStockCostBasis) * 100, 2) : 0;

  // Compute Portfolio Nominal XIRR & Real (Inflation-Adjusted) XIRR over exact dated cash flows
  const xirrFlows = [];
  sortedTx.forEach(tx => {
    if (!tx.date) return;
    const tCurr = state.prices[tx.ticker]?.currency || state.fundamentals[tx.ticker]?.currency || MarketAPI.getStaticProfile(tx.ticker).currency || baseCurr;
    if (tx.type === 'BUY') {
      const outlayBase = Fin.convertCurrency((tx.shares || 0) * (tx.price || 0) + (tx.fees || 0), tCurr, baseCurr);
      if (outlayBase > 0) xirrFlows.push({ date: tx.date, amount: -outlayBase });
    } else if (tx.type === 'SELL') {
      const procBase = Fin.convertCurrency((tx.shares || 0) * (tx.price || 0) - (tx.fees || 0), tCurr, baseCurr);
      if (procBase > 0) xirrFlows.push({ date: tx.date, amount: procBase });
    }
  });

  state.dividends.forEach(div => {
    if (!div.payDate || div.isDrip) return;
    const dCurr = div.currency || state.prices[div.ticker]?.currency || MarketAPI.getStaticProfile(div.ticker).currency || baseCurr;
    const amtBase = Fin.convertCurrency(div.totalAmount || 0, dCurr, baseCurr);
    if (amtBase > 0) xirrFlows.push({ date: div.payDate, amount: amtBase });
  });

  if (totalStockMarketValue > 0) {
    xirrFlows.push({ date: new Date().toISOString().split('T')[0], amount: totalStockMarketValue });
  }

  const nominalXirrPct = Fin.xirr(xirrFlows);
  const inflationRatePct = Number(state.settings?.inflationRatePct ?? 2.2);
  const realXirrPct = nominalXirrPct !== null ? Fin.realReturn(nominalXirrPct, inflationRatePct) : null;

  const detectedDividends = detectUnloggedDividendEntitlements();

  const prevTotalMvBase = totalStockMarketValue - totalDayPnLBase;
  const totalDayPnLPct = prevTotalMvBase > 0 ? Fin.round((totalDayPnLBase / prevTotalMvBase) * 100, 2) : 0;

  portfolio = {
    baseCurrency: baseCurr,
    totalPortfolioValue,
    cashBalance: state.cashBalance,
    totalStockMarketValue,
    totalStockCostBasis,
    totalCumulativeBuyCostBasis,
    totalDayPnL: totalDayPnLBase,
    totalDayPnLPct,
    totalUnrealizedGain,
    totalUnrealizedGainPct,
    totalRealizedPnL,
    totalDividendsEarned,
    cashDividendsTotal,
    dripDividendsTotal,
    paidDividendsTotal,
    pendingDividendsTotal,
    paidDividendsCount,
    pendingDividendsCount,
    estimatedAnnualForwardDivBase,
    nominalXirrPct,
    realXirrPct,
    inflationRatePct,
    detectedDividends,
    activeHoldings,
    allHoldings,
    allHoldingsMap: holdingsMap
  };
}

// ============================================================================
// 9. SHEETJS 8-SHEET EXCEL EXPORT & RESTORE
// ============================================================================
function exportPortfolioToExcel() {
  try {
    const wb = XLSX.utils.book_new();
    const baseCurr = portfolio.baseCurrency || 'HKD';

    // 1. Account_Summary
    const summaryData = [
      { Metric: `Total Portfolio Value (${baseCurr})`, Value: Fin.currency(portfolio.totalPortfolioValue, false, baseCurr) },
      { Metric: `Available Cash Balance (${baseCurr})`, Value: Fin.currency(portfolio.cashBalance, false, baseCurr) },
      { Metric: `Total Stock Market Value (${baseCurr})`, Value: Fin.currency(portfolio.totalStockMarketValue, false, baseCurr) },
      { Metric: `Active Invested Cost Basis (${baseCurr})`, Value: Fin.currency(portfolio.totalStockCostBasis, false, baseCurr) },
      { Metric: `Unrealized P&L (${baseCurr})`, Value: Fin.currency(portfolio.totalUnrealizedGain, true, baseCurr) },
      { Metric: 'Unrealized P&L (%)', Value: Fin.percent(portfolio.totalUnrealizedGainPct, true) },
      { Metric: `Realized P&L (${baseCurr})`, Value: Fin.currency(portfolio.totalRealizedPnL, true, baseCurr) },
      { Metric: `Total Dividends Earned (${baseCurr})`, Value: Fin.currency(portfolio.totalDividendsEarned, false, baseCurr) },
      { Metric: 'Nominal XIRR (Annualized %)', Value: portfolio.nominalXirrPct !== null ? Fin.percent(portfolio.nominalXirrPct, true) : 'N/A' },
      { Metric: `Real XIRR (Inflation-Adjusted @ ${portfolio.inflationRatePct}%)`, Value: portfolio.realXirrPct !== null ? Fin.percent(portfolio.realXirrPct, true) : 'N/A' },
      { Metric: 'Active Positions Count', Value: portfolio.activeHoldings.length },
      { Metric: 'Export Timestamp', Value: new Date().toISOString() }
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryData), 'Account_Summary');

    // 2. Holdings
    const holdingsData = portfolio.activeHoldings.map(h => ({
      Ticker: h.ticker,
      'Company Name': h.companyName,
      Sector: h.sector,
      Currency: h.currency || 'HKD',
      'Shares Held': h.shares,
      'Avg Cost Basis ($)': h.avgCost,
      'Total Cost Basis ($)': h.totalCostBasis,
      'Current Price ($)': h.currentPrice,
      '52W Low ($)': h.low52w ?? '',
      '52W High ($)': h.high52w ?? '',
      '52W Position (%)': h.pos52wPct ?? '',
      'MoM (%)': h.momPct ?? '',
      'QoQ (%)': h.qoqPct ?? '',
      'YoY (%)': h.yoyPct ?? '',
      'Net Div Yield (%)': h.divInfo?.netYieldPct ?? '',
      'Next Ex-Date': h.divInfo?.nextExDate ?? '',
      'Trend Regime': h.regime ?? '',
      'RSI (14)': h.rsi14 ?? '',
      'Signal Score (0-100)': h.signalScore ?? '',
      'Signal Action': h.signalLabel ?? '',
      'Market Value ($)': h.marketValue,
      'Unrealized P&L ($)': h.unrealizedGain,
      'Unrealized P&L (%)': h.unrealizedGainPct,
      'Yield on Cost (%)': h.yieldOnCost,
      'Total Dividends ($)': h.totalDividends
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(holdingsData), 'Holdings');

    // 3. Transactions
    const txData = state.transactions.map(t => ({
      'Transaction ID': t.id,
      Date: t.date,
      Type: t.type,
      Ticker: t.ticker || 'CASH',
      Shares: t.shares || 0,
      'Price per Share ($)': t.price || 0,
      'Fees ($)': t.fees || 0,
      'Net Total ($)': t.type === 'DEPOSIT' || t.type === 'WITHDRAW' ? t.amount : (t.type === 'BUY' ? Fin.round(t.shares * t.price + (t.fees || 0), 2) : Fin.round(Math.max(0, t.shares * t.price - (t.fees || 0)), 2)),
      'Realized Gain/Loss ($)': t.realizedGain || 0,
      Notes: t.notes || ''
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txData), 'Transactions');

    // 4. Dividends
    const divData = state.dividends.map(d => ({
      'Dividend ID': d.id,
      Ticker: d.ticker,
      'Pay Date': d.payDate,
      'Ex Date': d.exDate || '',
      'Payout Per Share ($)': d.amountPerShare || 0,
      'Total Payout ($)': d.totalAmount,
      'DRIP Reinvested': d.isDrip ? 'YES' : 'NO',
      'DRIP Shares Added': d.dripShares || 0,
      Notes: d.notes || ''
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(divData), 'Dividends');

    // 5. Watchlist_Fundamentals
    const allTickers = Array.from(new Set([
      ...state.watchlist.map(w => w.ticker),
      ...Object.keys(state.fundamentals)
    ]));
    const wlData = allTickers.map(ticker => {
      const w = state.watchlist.find(item => item.ticker === ticker) || {};
      const f = state.fundamentals[ticker] || {};
      const curP = state.prices[ticker]?.price || 0;
      const m = computeStockPriceMetrics(ticker, curP);
      return {
        Ticker: ticker,
        'Company Name': w.name || f.name || ticker,
        Sector: w.sector || f.sector || 'Equities',
        'Current Price ($)': curP,
        '52W Low ($)': m.low52w ?? '',
        '52W High ($)': m.high52w ?? '',
        '52W Position (%)': m.pos52wPct ?? '',
        'MoM (%)': m.momPct ?? '',
        'QoQ (%)': m.qoqPct ?? '',
        'YoY (%)': m.yoyPct ?? '',
        'Target Buy Price ($)': w.targetBuyPrice || 0,
        'On Watchlist': w.ticker ? 'YES' : 'NO',
        'Signal Score (0-100)': m.signalScore ?? '',
        'Signal Action': m.signalLabel ?? '',
        'Trend Regime': m.regime ?? '',
        'Next Ex-Date': m.divInfo?.nextExDate ?? '',
        'P/E Ratio': f.pe || '',
        'Forward P/E': f.fwdPe || '',
        'EPS ($)': f.eps || '',
        'Book Value/Share ($)': f.bvps || '',
        'Market Cap': f.marketCap || '',
        'Debt to Equity': f.debtEquity || '',
        'ROE (%)': f.roe || '',
        'Free Cash Flow': f.fcf || '',
        'FCF Per Share ($)': f.fcfPerShare || '',
        'Div Yield (%)': m.divInfo?.trailingYieldPct || f.divYield || ''
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wlData), 'Watchlist_Fundamentals');

    // 6. Historical_Prices
    const histRows = [];
    Object.keys(state.historicalPrices).forEach(ticker => {
      const series = state.historicalPrices[ticker] || [];
      if (isLegacyInvalidHistory(series)) return;
      series.forEach(r => {
        histRows.push({
          Ticker: ticker,
          Month: r.month,
          'Close Price ($)': r.close,
          'High ($)': r.high || r.close,
          'Low ($)': r.low || r.close,
          Volume: r.volume || 0
        });
      });
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(histRows), 'Historical_Prices');

    // 7. Technical_Signals
    const sigRows = allTickers.map(ticker => {
      const curP = state.prices[ticker]?.price || 0;
      const m = computeStockPriceMetrics(ticker, curP);
      return {
        Ticker: ticker,
        'Price ($)': curP,
        'Signal Score': m.signalScore,
        'Signal Label': m.signalLabel,
        'Trend Regime': m.regime,
        'RSI (14)': m.rsi14 ?? '',
        'SMA 20': m.sma20 ?? '',
        'SMA 50': m.sma50 ?? '',
        'SMA 200': m.sma200 ?? '',
        'ATR (14)': m.atr14 ?? '',
        'Suggested Stop-Loss': m.suggestedStopLoss ?? '',
        '12M Reg Trend (%)': m.regTrendAnnualPct ?? '',
        '12M Reg R2': m.regR2 ?? '',
        '12M Benchmark Alpha (%)': m.alpha12mPct ?? '',
        'Top Triggers': (m.signalReasons || []).join(' | ')
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sigRows), 'Technical_Signals');

    // 8. Dividend_Calendar
    const divCalRows = allTickers.map(ticker => {
      const curP = state.prices[ticker]?.price || 0;
      const d = buildDividendScheduleForTicker(ticker, null, curP) || {};
      return {
        Ticker: ticker,
        Currency: d.currency || '',
        Frequency: d.frequency || 'None',
        'TTM Div / Share': d.ttmDivPerShare || 0,
        'Forward Div / Share': d.forwardDivPerShare || 0,
        'Trailing Yield (%)': d.trailingYieldPct || 0,
        'Withholding Tax (%)': d.withholdingTaxPct || 0,
        'Net Yield (%)': d.netYieldPct || 0,
        '3Y Div CAGR (%)': d.divCagr3Y ?? '',
        'Next Ex-Date': d.nextExDate || '',
        'Next Pay Date': d.nextPayDate || '',
        'Est Next Payout / Sh': d.nextEstAmount || '',
        'Schedule Status': d.nextStatus || ''
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(divCalRows), 'Dividend_Calendar');

    // 9. Quant_Settings (Bug #6 Fix: lossless round-trip of all customizable settings)
    const quantKeys = Object.keys(DEFAULT_QUANT_SETTINGS).filter(k => k !== 'githubPat');
    const quantRows = quantKeys.map(k => ({
      Parameter: k,
      Value: state.settings[k] !== undefined ? state.settings[k] : DEFAULT_QUANT_SETTINGS[k]
    }));
    if (state.settings._userCustomFx) {
      quantRows.push({ Parameter: '_userCustomFx', Value: 'true' });
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(quantRows), 'Quant_Settings');

    // 10. Trade_Simulation (v3.7.1: lossless round-trip of inline Trade Simulation rows)
    const simRows = (state.tradeSimRows || []).map((r, idx) => {
      const m = (typeof computeTradeSimRowMetrics === 'function') ? computeTradeSimRowMetrics(r) : null;
      return {
        'Row ID': r.id || `SIM-${idx + 1}`,
        'Ticker': r.ticker,
        'Action': (String(r.side || 'BUY').toUpperCase() === 'SELL') ? 'SELL' : 'BUY',
        'Sim Shares': Number(r.shares) || 0,
        'Currency': m ? m.curr : '',
        'Live Price': m ? m.curPrice : '',
        'Est. Cost (Native)': m ? m.signedCostNative : '',
        'Est. Cost (Base)': m ? m.signedCostBase : '',
        'Before Shares': m ? m.beforeShares : '',
        'After Shares': m ? m.afterShares : '',
        'Before Avg Cost': m ? m.beforeAvgCost : '',
        'After Avg Cost': m ? m.afterAvgCost : ''
      };
    });
    const simSheetData = simRows.length > 0
      ? simRows
      : [{ 'Row ID': '', 'Ticker': '', 'Action': '', 'Sim Shares': '' }];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(simSheetData), 'Trade_Simulation');

    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `myPortfolio_Backup_${dateStr}.xlsx`);
    if (state && state.settings) {
      state.settings.lastBackupAt = new Date().toISOString();
      saveState(true);
      if (typeof updateBackupAgeBadge === 'function') updateBackupAgeBadge();
    }
    showToast('Exported 10-sheet myPortfolio backup (.xlsx) including Trade Simulation!', 'success');
  } catch (err) {
    console.error('Excel export failed:', err);
    showToast('Export failed: ' + err.message, 'error');
  }
}

function restorePortfolioFromExcel(file) {
  const statusMsg = document.getElementById('import-status-msg');
  if (statusMsg) mppSafeSetDom(statusMsg, '<span class="text-indigo-400">Validating and restoring workbook...</span>');

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, { type: 'array' });

      if (!wb.SheetNames.includes('Transactions') && !wb.SheetNames.includes('Holdings')) {
        throw new Error('Invalid backup workbook: missing Transactions or Holdings sheet.');
      }

      const normalizeExcelDate = (val) => {
        if (!val) return new Date().toISOString().split('T')[0];
        if (typeof val === 'number' && val > 20000 && val < 90000) {
          const utcDays = Math.floor(val - 25569);
          return new Date(utcDays * 86400 * 1000).toISOString().split('T')[0];
        }
        return String(val).trim().slice(0, 10);
      };

      if (wb.SheetNames.includes('Transactions')) {
        const rawTx = XLSX.utils.sheet_to_json(wb.Sheets['Transactions']);
        state.transactions = rawTx
          .filter(row => row && (row['Type'] || row['Transaction ID']) && !String(row['Transaction ID'] || '').toUpperCase().includes('TOTAL'))
          .map((row, idx) => {
            const type = String(row['Type'] || 'BUY').trim().toUpperCase();
            const rawTicker = String(row['Ticker'] || '').trim().toUpperCase();
            return {
              id: row['Transaction ID'] || `TX-${idx + 1}`,
              date: normalizeExcelDate(row['Date']),
              type,
              ticker: (type === 'DEPOSIT' || type === 'WITHDRAW' || rawTicker === 'CASH') ? '' : MarketAPI.normalizeTicker(rawTicker),
              shares: Number(row['Shares']) || 0,
              price: Number(row['Price per Share ($)']) || 0,
              fees: Number(row['Fees ($)']) || 0,
              amount: Number(row['Net Total ($)']) || 0,
              notes: row['Notes'] || ''
            };
          });

        // Bug #2 Fix: If a DEPOSIT row has amount === 0 because its Excel 'Net Total ($)' cell was an
        // un-cached formula (=SUM(H3:H80)), automatically compute the funded capital from total BUY cost basis.
        const zeroDeposits = state.transactions.filter(t => t.type === 'DEPOSIT' && (!t.amount || t.amount <= 0));
        if (zeroDeposits.length > 0) {
          const totalBuyOutlay = state.transactions
            .filter(t => t.type === 'BUY')
            .reduce((sum, t) => sum + Fin.round((t.shares || 0) * (t.price || 0) + (t.fees || 0), 2), 0);
          if (totalBuyOutlay > 0) {
            zeroDeposits[0].amount = Fin.round(totalBuyOutlay, 2);
          }
        }
      }

      if (wb.SheetNames.includes('Holdings')) {
        const rawHoldings = XLSX.utils.sheet_to_json(wb.Sheets['Holdings']);
        rawHoldings.forEach(row => {
          const t = MarketAPI.normalizeTicker(row['Ticker'] || '');
          if (!t) return;
          const curP = Number(row['Current Price ($)'] || row['Current Market Price ($)']) || 0;
          const currency = row['Currency'] || MarketAPI.getStaticProfile(t).currency;
          if (curP > 0) {
            state.prices[t] = { price: curP, prevPrice: curP, change: 0, changePct: 0, currency, lastUpdated: new Date().toISOString() };
          }
          const staticProfile = MarketAPI.getStaticProfile(t);
          const low52 = Number(row['52W Low ($)']) > 0 ? Number(row['52W Low ($)']) : (state.fundamentals[t]?.low52w || null);
          const high52 = Number(row['52W High ($)']) > 0 ? Number(row['52W High ($)']) : (state.fundamentals[t]?.high52w || null);
          state.fundamentals[t] = {
            ...(state.fundamentals[t] || {}),
            name: row['Company Name'] || state.fundamentals[t]?.name || staticProfile.name,
            sector: row['Sector'] || state.fundamentals[t]?.sector || staticProfile.sector,
            currency,
            low52w: low52,
            high52w: high52
          };
        });
      }

      if (wb.SheetNames.includes('Dividends')) {
        const rawDiv = XLSX.utils.sheet_to_json(wb.Sheets['Dividends']);
        state.dividends = rawDiv.map((row, idx) => ({
          id: row['Dividend ID'] || `DIV-${idx + 1}`,
          ticker: MarketAPI.normalizeTicker(row['Ticker'] || ''),
          payDate: normalizeExcelDate(row['Pay Date']),
          exDate: row['Ex Date'] ? normalizeExcelDate(row['Ex Date']) : '',
          amountPerShare: Number(row['Payout Per Share ($)']) || 0,
          totalAmount: Number(row['Total Payout ($)']) || 0,
          isDrip: (row['DRIP Reinvested'] || '').toString().toUpperCase() === 'YES',
          dripShares: Number(row['DRIP Shares Added']) || 0,
          notes: row['Notes'] || ''
        }));
      }

      if (wb.SheetNames.includes('Watchlist_Fundamentals')) {
        const rawWl = XLSX.utils.sheet_to_json(wb.Sheets['Watchlist_Fundamentals']);
        state.watchlist = [];
        rawWl.forEach(row => {
          const t = MarketAPI.normalizeTicker(row['Ticker'] || '');
          if (!t) return;
          const staticProfile = MarketAPI.getStaticProfile(t);
          if ((row['On Watchlist'] || 'YES').toString().toUpperCase() !== 'NO' && Number(row['Target Buy Price ($)']) > 0) {
            state.watchlist.push({
              ticker: t,
              name: row['Company Name'] || staticProfile.name || t,
              sector: row['Sector'] || staticProfile.sector || 'Equities',
              targetBuyPrice: Number(row['Target Buy Price ($)']) || 0
            });
          }
          state.fundamentals[t] = {
            ...(state.fundamentals[t] || {}),
            name: row['Company Name'] || state.fundamentals[t]?.name || staticProfile.name || t,
            sector: row['Sector'] || state.fundamentals[t]?.sector || staticProfile.sector || 'Equities',
            pe: Number(row['P/E Ratio']) || 0,
            fwdPe: Number(row['Forward P/E']) || 0,
            eps: Number(row['EPS ($)']) || 0,
            bvps: Number(row['Book Value/Share ($)']) || 0,
            marketCap: row['Market Cap'] || '',
            debtEquity: Number(row['Debt to Equity']) || 0,
            roe: Number(row['ROE (%)']) || 0,
            fcf: row['Free Cash Flow'] || '',
            fcfPerShare: Number(row['FCF Per Share ($)']) || 0,
            divYield: Number(row['Div Yield (%)']) || 0
          };
        });
      }

      if (wb.SheetNames.includes('Historical_Prices')) {
        const rawHist = XLSX.utils.sheet_to_json(wb.Sheets['Historical_Prices']);
        const importedHist = {};
        rawHist.forEach(row => {
          const t = MarketAPI.normalizeTicker(row['Ticker'] || '');
          if (!t || !row['Month']) return;
          if (!importedHist[t]) importedHist[t] = [];
          importedHist[t].push({
            month: String(row['Month']).slice(0, 7),
            close: Number(row['Close Price ($)']) || 0,
            high: Number(row['High ($)']) || 0,
            low: Number(row['Low ($)']) || 0,
            volume: Number(row['Volume']) || 0
          });
        });
        Object.entries(importedHist).forEach(([sym, series]) => {
          if (!isLegacyInvalidHistory(series) && series.length > 0) {
            state.historicalPrices[sym] = series.sort((a, b) => a.month.localeCompare(b.month));
          }
        });
      }

      if (wb.SheetNames.includes('Quant_Settings')) {
        const rawQs = XLSX.utils.sheet_to_json(wb.Sheets['Quant_Settings']);
        rawQs.forEach(row => {
          const k = String(row['Parameter'] || '').trim();
          const v = row['Value'];
          if (!k || v === undefined || v === null || v === '') return;
          if (k === '_userCustomFx') {
            state.settings._userCustomFx = (String(v).toLowerCase() === 'true' || v === true);
            return;
          }
          if (Object.prototype.hasOwnProperty.call(DEFAULT_QUANT_SETTINGS, k)) {
            const defVal = DEFAULT_QUANT_SETTINGS[k];
            if (typeof defVal === 'boolean') {
              state.settings[k] = (String(v).toLowerCase() === 'true' || v === true);
            } else if (typeof defVal === 'number') {
              const numVal = parseFloat(v);
              if (!isNaN(numVal)) state.settings[k] = numVal;
            } else {
              state.settings[k] = String(v).trim();
            }
          }
        });
      }

      if (wb.SheetNames.includes('Trade_Simulation')) {
        const rawSim = XLSX.utils.sheet_to_json(wb.Sheets['Trade_Simulation']);
        const seenImportSim = new Set();
        state.tradeSimRows = [];
        rawSim.forEach((row, idx) => {
          const sym = MarketAPI.normalizeTicker(row['Ticker'] || '');
          if (!sym || seenImportSim.has(sym)) return;
          seenImportSim.add(sym);
          const side = (String(row['Action'] || row['Side'] || 'BUY').trim().toUpperCase() === 'SELL') ? 'SELL' : 'BUY';
          const shares = Math.max(0, Number(row['Sim Shares'] ?? row['Shares'] ?? 0) || 0);
          state.tradeSimRows.push({
            id: String(row['Row ID'] || `sim_${Date.now()}_${idx}`),
            ticker: sym,
            side,
            shares
          });
        });
      }

      saveTradeSimLocal(state.tradeSimRows || []);
      recalculatePortfolio();
      saveState(true);
      renderAll(true);
      if (typeof checkAndRunDailyCloudflareSync === 'function') {
        checkAndRunDailyCloudflareSync(true);
      }

      const detectedCount = portfolio?.detectedDividends?.length || 0;
      if (statusMsg) {
        mppSafeSetDom(statusMsg, `<span class="text-emerald-500 font-bold"><i class="fa-solid fa-check"></i> Workbook restored (${detectedCount} historical dividends auto-detected)!</span>`);
      }
      showToast(`Portfolio restored! ${detectedCount > 0 ? `${detectedCount} historical dividends (2018+) ready for 1-click backfill in Dividends tab.` : ''}`, 'success');
    } catch (err) {
      if (typeof AppLogger !== 'undefined') AppLogger.error('Excel-IO', `Excel restore error: ${err.message}`, err);
      if (statusMsg) mppSafeSetDom(statusMsg, `<span class="text-rose-500 font-bold">${err.message}</span>`);
      showToast('Restore failed: ' + err.message, 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}

window.STORAGE_KEY = STORAGE_KEY;
window.DEFAULT_QUANT_SETTINGS = DEFAULT_QUANT_SETTINGS;
window.BASELINE_DIVIDEND_HISTORY_2018_2026 = BASELINE_DIVIDEND_HISTORY_2018_2026;
window.createEmptyState = createEmptyState;
window.isLegacyInvalidHistory = isLegacyInvalidHistory;
window.compareHoldingsBySectorAndTicker = compareHoldingsBySectorAndTicker;
window.loadHistoricalPricesFromJson = loadHistoricalPricesFromJson;
window.loadCompanyNewsFromJson = loadCompanyNewsFromJson;
window.initAppState = initAppState;
window.saveState = saveState;
window.computeStockPriceMetrics = computeStockPriceMetrics;
window.recalculatePortfolio = recalculatePortfolio;
window.exportPortfolioToExcel = exportPortfolioToExcel;
window.restorePortfolioFromExcel = restorePortfolioFromExcel;

window.ingestHistoricalPricesData = ingestHistoricalPricesData;
window.ingestCompanyNewsData = ingestCompanyNewsData;
window.normalizeNewsArticleSchema = normalizeNewsArticleSchema;

// =========================================================================
// v3.9.0: PERIODIC REALIZED & UNREALIZED P&L, DIVIDENDS, BUY/SELL & FEES SCORECARD
// Supports 'monthly' (YYYY-MM), 'quarterly' (YYYY Q#), and 'yearly' (YYYY)
// =========================================================================
function computePeriodicTradeScorecard(granularity = 'yearly') {
  const mode = ['monthly', 'quarterly', 'yearly'].includes(granularity) ? granularity : 'yearly';
  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  const toPeriodKey = (ym) => {
    const y = ym.slice(0, 4);
    if (mode === 'yearly') return y;
    if (mode === 'quarterly') {
      const m = parseInt(ym.slice(5, 7), 10) || 1;
      return `${y} Q${Math.ceil(m / 3)}`;
    }
    return ym;
  };

  const periodMap = {};
  const ensurePeriod = (key) => {
    if (!periodMap[key]) {
      periodMap[key] = {
        period: key,
        year: key,
        buys: 0,
        sells: 0,
        wins: 0,
        losses: 0,
        buyAmountBase: 0,
        sellAmountBase: 0,
        unrealizedPnlBase: 0,
        realizedPnlBase: 0,
        dividendsBase: 0,
        feesBase: 0
      };
    }
    return periodMap[key];
  };

  const sortedTx = [...(state?.transactions || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
  const sortedDiv = [...(state?.dividends || [])].sort((a, b) => new Date(a.payDate || a.exDate) - new Date(b.payDate || b.exDate));

  // Build ordered list of months from earliest activity through current month
  const allMonthSet = new Set();
  sortedTx.forEach(tx => { const m = String(tx.date || '').slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) allMonthSet.add(m); });
  sortedDiv.forEach(d => { const m = String(d.payDate || d.exDate || '').slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) allMonthSet.add(m); });
  const nowMonth = new Date().toISOString().slice(0, 7);
  if (allMonthSet.size > 0) allMonthSet.add(nowMonth);

  const sortedMonths = Array.from(allMonthSet).sort();
  // Also fill contiguous months between first and last for accurate quarter/year-end unrealized snapshots
  const fullMonths = [];
  if (sortedMonths.length > 0) {
    let [y, m] = sortedMonths[0].split('-').map(Number);
    const [endY, endM] = sortedMonths[sortedMonths.length - 1].split('-').map(Number);
    while (y < endY || (y === endY && m <= endM)) {
      fullMonths.push(`${y}-${String(m).padStart(2, '0')}`);
      m++;
      if (m > 12) { m = 1; y++; }
    }
  }

  // Build fast price lookup per ticker per month
  const priceLookupCache = {};
  const resolveMonthPrice = (sym, ym, isCurrentMonth) => {
    if (isCurrentMonth) {
      const lp = Number(state?.prices?.[sym]?.price || 0);
      if (lp > 0) return lp;
    }
    if (!priceLookupCache[sym]) {
      const arr = Array.isArray(state?.historicalPrices?.[sym]) ? state.historicalPrices[sym] : [];
      const map = {};
      arr.forEach(b => {
        const bm = String(b.month || b.date || '').slice(0, 7);
        const bp = Number(b.rawClose ?? b.close ?? 0);
        if (bm && bp > 0) map[bm] = bp;
      });
      priceLookupCache[sym] = { map, months: Object.keys(map).sort() };
    }
    const entry = priceLookupCache[sym];
    if (entry.map[ym]) return entry.map[ym];
    let fallback = 0;
    for (let i = 0; i < entry.months.length; i++) {
      if (entry.months[i] <= ym) fallback = entry.map[entry.months[i]];
      else break;
    }
    return fallback || Number(state?.prices?.[sym]?.price || 0);
  };

  const posMap = {};
  let txPtr = 0;
  let divPtr = 0;

  fullMonths.forEach((ym, mIdx) => {
    const isLatestMonth = (mIdx === fullMonths.length - 1);
    const pKey = toPeriodKey(ym);
    let monthHadActivity = false;

    while (txPtr < sortedTx.length && String(sortedTx[txPtr].date || '').slice(0, 7) <= ym) {
      const tx = sortedTx[txPtr++];
      const type = String(tx.type || '').toUpperCase();
      if (type !== 'BUY' && type !== 'SELL') continue;
      const sym = MarketAPI.normalizeTicker(tx.ticker);
      if (!sym) continue;
      const curr = tx.currency || state?.prices?.[sym]?.currency || state?.fundamentals?.[sym]?.currency || MarketAPI.getStaticProfile(sym).currency || baseCurr;
      const shares = Number(tx.shares || 0);
      const price = Number(tx.price || 0);
      const fees = Number(tx.fees || 0);
      if (shares <= 0) continue;

      const pRow = ensurePeriod(pKey);
      monthHadActivity = true;
      if (!posMap[sym]) posMap[sym] = { shares: 0, cost: 0, curr };
      const pos = posMap[sym];
      pos.curr = curr;

      const feesBase = Fin.convertCurrency(fees, curr, baseCurr);
      pRow.feesBase = Fin.round(pRow.feesBase + feesBase, 2);

      if (type === 'BUY') {
        pRow.buys++;
        const buyGrossNative = shares * price + fees;
        pRow.buyAmountBase = Fin.round(pRow.buyAmountBase + Fin.convertCurrency(buyGrossNative, curr, baseCurr), 2);
        pos.cost += buyGrossNative;
        pos.shares += shares;
      } else if (type === 'SELL') {
        pRow.sells++;
        const avgC = pos.shares > 0 ? (pos.cost / pos.shares) : 0;
        const sellShares = Math.min(shares, pos.shares > 0 ? pos.shares : shares);
        const costRemoved = sellShares * avgC;
        const proceedsNet = shares * price - fees;
        pRow.sellAmountBase = Fin.round(pRow.sellAmountBase + Fin.convertCurrency(proceedsNet, curr, baseCurr), 2);
        const realNative = proceedsNet - costRemoved;
        const realBase = Fin.convertCurrency(realNative, curr, baseCurr);
        pRow.realizedPnlBase = Fin.round(pRow.realizedPnlBase + realBase, 2);
        if (realNative > 0.005) pRow.wins++;
        else if (realNative < -0.005) pRow.losses++;
        pos.shares = Math.max(0, pos.shares - sellShares);
        pos.cost = Math.max(0, pos.cost - costRemoved);
        if (pos.shares < 0.0001) { pos.shares = 0; pos.cost = 0; }
      }
    }

    while (divPtr < sortedDiv.length && String(sortedDiv[divPtr].payDate || sortedDiv[divPtr].exDate || '').slice(0, 7) <= ym) {
      const d = sortedDiv[divPtr++];
      const sym = MarketAPI.normalizeTicker(d.ticker || '');
      const curr = d.currency || state?.prices?.[sym]?.currency || state?.fundamentals?.[sym]?.currency || (sym ? MarketAPI.getStaticProfile(sym).currency : baseCurr) || baseCurr;
      const amtBase = Fin.convertCurrency(Number(d.totalAmount || 0), curr, baseCurr);
      const pRow = ensurePeriod(pKey);
      monthHadActivity = true;
      pRow.dividendsBase = Fin.round(pRow.dividendsBase + amtBase, 2);
    }

    // Compute period-end Unrealized P&L across active positions at end of ym
    let activeCount = 0;
    let unrBase = 0;
    Object.entries(posMap).forEach(([sym, pos]) => {
      if (pos.shares > 0.0001) {
        activeCount++;
        const px = resolveMonthPrice(sym, ym, isLatestMonth);
        const mvNative = pos.shares * (px > 0 ? px : (pos.cost / pos.shares));
        unrBase += Fin.convertCurrency(mvNative - pos.cost, pos.curr, baseCurr);
      }
    });
    if (periodMap[pKey] || activeCount > 0 || monthHadActivity) {
      const pRow = ensurePeriod(pKey);
      pRow.closingUnrealizedBase = isLatestMonth && Number.isFinite(Number(portfolio?.totalUnrealizedGain))
        ? Fin.round(Number(portfolio.totalUnrealizedGain), 2)
        : Fin.round(unrBase, 2);
    }
  });

  // Compute period-specific Unrealized P&L change (closingUnrealized - priorClosingUnrealized)
  // so Monthly sums cleanly to Quarterly, Quarterly to Yearly, and Yearly to ALL-TIME.
  const chronoRows = Object.values(periodMap).sort((a, b) => a.period.localeCompare(b.period));
  let prevClosingUnr = 0;
  chronoRows.forEach(r => {
    const closingUnr = Number(r.closingUnrealizedBase || 0);
    r.unrealizedPnlBase = Fin.round(closingUnr - prevClosingUnr, 2);
    prevClosingUnr = closingUnr;
  });

  const rows = chronoRows
    .slice()
    .reverse()
    .map(r => {
      const closed = r.wins + r.losses;
      return {
        ...r,
        winRatePct: closed > 0 ? Fin.round((r.wins / closed) * 100, 1) : null,
        totalCashGainBase: Fin.round(r.realizedPnlBase + r.dividendsBase, 2)
      };
    });

  const totals = rows.reduce((acc, r) => {
    acc.buys += r.buys;
    acc.sells += r.sells;
    acc.wins += r.wins;
    acc.losses += r.losses;
    acc.buyAmountBase = Fin.round(acc.buyAmountBase + r.buyAmountBase, 2);
    acc.sellAmountBase = Fin.round(acc.sellAmountBase + r.sellAmountBase, 2);
    acc.realizedPnlBase = Fin.round(acc.realizedPnlBase + r.realizedPnlBase, 2);
    acc.dividendsBase = Fin.round(acc.dividendsBase + r.dividendsBase, 2);
    acc.feesBase = Fin.round(acc.feesBase + r.feesBase, 2);
    acc.totalCashGainBase = Fin.round(acc.totalCashGainBase + r.totalCashGainBase, 2);
    return acc;
  }, { buys: 0, sells: 0, wins: 0, losses: 0, buyAmountBase: 0, sellAmountBase: 0, unrealizedPnlBase: Fin.round(Number(portfolio?.totalUnrealizedGain ?? (rows[0]?.unrealizedPnlBase || 0)), 2), realizedPnlBase: 0, dividendsBase: 0, feesBase: 0, totalCashGainBase: 0 });
  const totClosed = totals.wins + totals.losses;
  totals.winRatePct = totClosed > 0 ? Fin.round((totals.wins / totClosed) * 100, 1) : null;

  return { mode, baseCurr, rows, years: rows, totals };
}
window.computePeriodicTradeScorecard = computePeriodicTradeScorecard;
window.computeAnnualTradeScorecard = () => computePeriodicTradeScorecard('yearly');

// =========================================================================
// v3.8.0: CROSS-DEVICE COMPACT SYNC CODE (EXPORT & RESTORE)
// =========================================================================
function generateCrossDeviceSyncCode() {
  if (!state) return '';
  const slimFunds = {};
  Object.entries(state.fundamentals || {}).forEach(([sym, f]) => {
    if (!f || typeof f !== 'object') return;
    const entry = {};
    ['name', 'sector', 'currency', 'assetProfile', 'customBuyPrice', 'customSellPrice', 'customStopLoss', '_userCustomName', '_userCustomSector', '_userCustomCurrency'].forEach(k => {
      if (f[k] !== undefined && f[k] !== null && f[k] !== '') entry[k] = f[k];
    });
    if (Object.keys(entry).length > 0) slimFunds[sym] = entry;
  });
  const safeSettings = { ...(state.settings || {}) };
  delete safeSettings.githubPat;

  const payload = {
    v: '3.8',
    ts: new Date().toISOString(),
    initialCash: Number(state.initialCash || 0),
    transactions: state.transactions || [],
    dividends: state.dividends || [],
    watchlist: state.watchlist || [],
    tradeSimRows: state.tradeSimRows || [],
    fundamentals: slimFunds,
    settings: safeSettings
  };
  const jsonStr = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
  if (state.settings) {
    state.settings.lastBackupAt = new Date().toISOString();
    saveState(true);
    if (typeof updateBackupAgeBadge === 'function') updateBackupAgeBadge();
  }
  return 'MP38:' + b64;
}
window.generateCrossDeviceSyncCode = generateCrossDeviceSyncCode;

function restoreFromCrossDeviceSyncCode(rawCode) {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed.startsWith('MP38:')) {
    throw new Error('Invalid Sync Code format (must start with MP38:).');
  }
  const b64 = trimmed.slice(5).replace(/\s+/g, '');
  const jsonStr = decodeURIComponent(escape(atob(b64)));
  const payload = JSON.parse(jsonStr);
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.transactions)) {
    throw new Error('Sync Code payload is corrupted or incomplete.');
  }

  const prevPat = state?.settings?.githubPat || '';
  state.initialCash = Number(payload.initialCash || 0);
  state.transactions = payload.transactions || [];
  state.dividends = Array.isArray(payload.dividends) ? payload.dividends : [];
  state.watchlist = Array.isArray(payload.watchlist) ? payload.watchlist : [];
  state.tradeSimRows = Array.isArray(payload.tradeSimRows) ? payload.tradeSimRows : [];
  if (payload.fundamentals && typeof payload.fundamentals === 'object') {
    Object.entries(payload.fundamentals).forEach(([sym, f]) => {
      state.fundamentals[sym] = { ...(state.fundamentals[sym] || {}), ...f };
    });
  }
  if (payload.settings && typeof payload.settings === 'object') {
    state.settings = {
      ...DEFAULT_QUANT_SETTINGS,
      ...(state.settings || {}),
      ...payload.settings,
      githubPat: prevPat
    };
  }
  saveTradeSimLocal(state.tradeSimRows);
  if (typeof invalidateStockMetricsCache === 'function') invalidateStockMetricsCache();
  recalculatePortfolio();
  saveState(true);
  if (typeof renderAll === 'function') renderAll(true);
  if (typeof checkAndRunDailyCloudflareSync === 'function') checkAndRunDailyCloudflareSync(true);
  return {
    txCount: state.transactions.length,
    divCount: state.dividends.length,
    wlCount: state.watchlist.length,
    simCount: state.tradeSimRows.length
  };
}
window.restoreFromCrossDeviceSyncCode = restoreFromCrossDeviceSyncCode;
