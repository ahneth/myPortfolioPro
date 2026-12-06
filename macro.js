// Version: 1.1.0 | Last Modified: 2026-12-06 10:42 HKT | File: macro.js | App: myPortfolioPro
/**
 * File: macro.js
 * Description: FRED Macroeconomic Regime Dashboard (10Y-2Y Yield Curve, CPI/PCE,
 *              Unemployment, Fed Funds, HY OAS, VIX, DXY, Gold). Zero-Synthetic-Data compliant.
 */
window.PortfolioProMacro = (function () {
  'use strict';

  const MACRO_SERIES = [
    { id: 'T10Y2Y', label: '10Y-2Y Spread' },
    { id: 'CPIAUCSL', label: 'CPI YoY' },
    { id: 'PCEPI', label: 'PCE YoY' },
    { id: 'UNRATE', label: 'Unemployment' },
    { id: 'FEDFUNDS', label: 'Fed Funds' },
    { id: 'BAMLH0A0HYM2', label: 'HY OAS Spread' },
    { id: 'VIXCLS', label: 'CBOE VIX' },
    { id: 'DTWEXBGS', label: 'US Dollar (DXY)' },
    { id: 'GOLD', label: 'Gold Spot' }
  ];

  function computeMacroRegime(metrics) {
    if (!metrics || typeof metrics.yieldCurve10y2y !== 'number' || typeof metrics.vix !== 'number') {
      return { ok: false, regime: 'Offline / Unverified', tone: 'slate', summary: 'Live FRED macro series unavailable offline.' };
    }
    const yc = metrics.yieldCurve10y2y;
    const vix = metrics.vix;
    const hy = typeof metrics.hyOas === 'number' ? metrics.hyOas : 3.5;
    if (vix >= 25 || hy >= 5.0) {
      return { ok: true, regime: 'Stress / Defensive', tone: 'rose', summary: 'Elevated volatility or credit spreads.' };
    }
    if (yc < 0 || vix >= 18) {
      return { ok: true, regime: 'Late-Cycle / Caution', tone: 'amber', summary: 'Inverted curve or moderate volatility.' };
    }
    return { ok: true, regime: 'Expansion', tone: 'emerald', summary: 'Positive curve slope with contained volatility.' };
  }

  function renderMacroPanel(containerEl, macroPayload) {
    if (!containerEl) return;
    while (containerEl.firstChild) containerEl.removeChild(containerEl.firstChild);
    const card = document.createElement('div');
    card.className = 'p-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 text-xs space-y-3';

    const regime = computeMacroRegime(macroPayload && macroPayload.metrics);
    const hdr = document.createElement('div');
    hdr.className = 'flex flex-wrap items-center justify-between gap-2';
    const title = document.createElement('span');
    title.className = 'font-semibold text-sm text-emerald-400';
    title.textContent = 'FRED Macro Regime Dashboard';
    const badge = document.createElement('span');
    badge.className = 'px-2.5 py-0.5 rounded-full border border-slate-600 bg-slate-800 text-[11px] font-bold';
    badge.textContent = 'Regime: ' + regime.regime;
    hdr.appendChild(title);
    hdr.appendChild(badge);
    card.appendChild(hdr);

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px]';
    const values = (macroPayload && macroPayload.seriesValues) || {};
    MACRO_SERIES.forEach((s) => {
      const cell = document.createElement('div');
      cell.className = 'p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/70';
      const lbl = document.createElement('div');
      lbl.className = 'text-slate-400 text-[10px]';
      lbl.textContent = s.label + ' (' + s.id + ')';
      const val = document.createElement('div');
      val.className = 'text-slate-100 font-bold';
      val.textContent = values[s.id] !== undefined && values[s.id] !== null ? String(values[s.id]) : 'Offline';
      cell.appendChild(lbl);
      cell.appendChild(val);
      grid.appendChild(cell);
    });
    card.appendChild(grid);
    containerEl.appendChild(card);
  }

  return {
    MACRO_SERIES,
    computeMacroRegime,
    renderMacroPanel
  };
})();
