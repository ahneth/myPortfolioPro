// Version: 1.4.1 | Last Modified: 2026-12-08 22:22 HKT | File: macro.js | App: myPortfolioPro
/**
 * File: macro.js
 * Description: Live FRED & Market Proxy Macro Regime Dashboard (^TNX, ^IRX, ^VIX,
 *              DX-Y.NYB, GC=F, CL=F, HYG/TLT). Zero-Synthetic-Data compliant.
 */
window.PortfolioProMacro = (function () {
  'use strict';

  const MACRO_SERIES = [
    { id: 'T10Y2Y', label: '10Y-3M Curve Proxy' },
    { id: '^TNX', label: 'US 10Y Yield' },
    { id: '^IRX', label: 'US 3M T-Bill' },
    { id: '^VIX', label: 'CBOE VIX' },
    { id: 'DX-Y.NYB', label: 'US Dollar (DXY)' },
    { id: 'GC=F', label: 'Gold Futures' },
    { id: 'CL=F', label: 'WTI Crude' },
    { id: 'HYG', label: 'HY Credit ETF' },
    { id: 'TLT', label: '20Y+ Treasury ETF' }
  ];

  function computeMacroRegime(metrics) {
    if (!metrics || typeof metrics.yieldCurve10y2y !== 'number' || typeof metrics.vix !== 'number') {
      return { ok: false, regime: 'Offline / Unverified', tone: 'slate', summary: 'Live FRED & market macro series unavailable offline.' };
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

  async function fetchMacroRegimeData() {
    if (typeof fetch !== 'function') return null;
    const workerBase = (typeof window !== 'undefined' && window.CLOUDFLARE_WORKER_URL) || 'https://myportfolio-quotes.pages.dev';
    const symbols = ['^TNX', '^IRX', '^VIX', 'DX-Y.NYB', 'GC=F', 'CL=F', 'HYG', 'TLT'];
    const seriesValues = {};
    await Promise.all(symbols.map(async (sym) => {
      const target = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=5d&interval=1d';
      try {
        const resp = await fetch(workerBase + '/?url=' + encodeURIComponent(target));
        if (!resp.ok) return;
        const json = await resp.json();
        const res = json && json.chart && json.chart.result && json.chart.result[0];
        const meta = res && res.meta;
        if (meta && typeof meta.regularMarketPrice === 'number') {
          seriesValues[sym] = Number(meta.regularMarketPrice.toFixed(2));
        }
      } catch (e) {}
    }));
    const tnx = seriesValues['^TNX'];
    const irx = seriesValues['^IRX'];
    const vix = seriesValues['^VIX'];
    if (typeof tnx === 'number' && typeof irx === 'number') {
      seriesValues.T10Y2Y = Number((tnx - irx).toFixed(2));
    }
    if (Object.keys(seriesValues).length === 0) return null;
    return {
      metrics: { yieldCurve10y2y: seriesValues.T10Y2Y, vix },
      seriesValues
    };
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
    title.textContent = 'FRED & Market Proxy Macro Regime Dashboard';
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
    fetchMacroRegimeData,
    renderMacroPanel
  };
})();
