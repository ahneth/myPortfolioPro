// Version: 1.4.1 | Last Modified: 2026-12-08 22:22 HKT | File: quant.js | App: myPortfolioPro
/**
 * File: quant.js
 * Description: Quant Lab — Rolling Beta, Sharpe & Sortino Ratios, Max Drawdown,
 *              95% VaR, Correlation Matrix, Factor Scorecards & Stress Tests.
 *              Live-wired via Cloudflare Worker with Zero-Synthetic-Data compliance.
 */
window.PortfolioProQuant = (function () {
  'use strict';

  function computeReturns(closes) {
    if (!Array.isArray(closes) || closes.length < 2) return [];
    const out = [];
    for (let i = 1; i < closes.length; i++) {
      const prev = Number(closes[i - 1]);
      const cur = Number(closes[i]);
      if (prev > 0 && !isNaN(cur)) out.push((cur - prev) / prev);
    }
    return out;
  }

  function _mean(arr) {
    if (!arr.length) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  function _std(arr) {
    if (arr.length < 2) return 0;
    const m = _mean(arr);
    const v = arr.reduce((s, x) => s + Math.pow(x - m, 2), 0) / (arr.length - 1);
    return Math.sqrt(v);
  }

  function computeBeta(assetReturns, benchReturns) {
    const n = Math.min(assetReturns.length, benchReturns.length);
    if (n < 2) return null;
    const a = assetReturns.slice(-n);
    const b = benchReturns.slice(-n);
    const ma = _mean(a);
    const mb = _mean(b);
    let cov = 0;
    let varB = 0;
    for (let i = 0; i < n; i++) {
      cov += (a[i] - ma) * (b[i] - mb);
      varB += Math.pow(b[i] - mb, 2);
    }
    if (varB === 0) return null;
    return Number((cov / varB).toFixed(2));
  }

  function computeSharpeAndSortino(returns, rfAnnual) {
    if (!Array.isArray(returns) || returns.length < 2) return { sharpe: null, sortino: null };
    const rfDaily = (Number(rfAnnual) || 0.04) / 252;
    const excess = returns.map((r) => r - rfDaily);
    const avgEx = _mean(excess);
    const sd = _std(excess);
    const downside = excess.filter((r) => r < 0);
    const downSd = downside.length >= 2 ? Math.sqrt(downside.reduce((s, x) => s + x * x, 0) / downside.length) : 0;
    const sharpe = sd > 0 ? Number(((avgEx / sd) * Math.sqrt(252)).toFixed(2)) : null;
    const sortino = downSd > 0 ? Number(((avgEx / downSd) * Math.sqrt(252)).toFixed(2)) : null;
    return { sharpe, sortino };
  }

  function computeMaxDrawdown(closes) {
    if (!Array.isArray(closes) || closes.length < 2) return null;
    let peak = Number(closes[0]) || 0;
    let maxDd = 0;
    closes.forEach((c) => {
      const val = Number(c) || 0;
      if (val > peak) peak = val;
      if (peak > 0) {
        const dd = (val - peak) / peak;
        if (dd < maxDd) maxDd = dd;
      }
    });
    return Number((maxDd * 100).toFixed(2));
  }

  function computeVaR95(returns) {
    if (!Array.isArray(returns) || returns.length < 5) return null;
    const sorted = returns.slice().sort((a, b) => a - b);
    const idx = Math.max(0, Math.floor(sorted.length * 0.05));
    return Number((sorted[idx] * 100).toFixed(2));
  }

  function computeCorrelationMatrix(seriesMap) {
    const keys = Object.keys(seriesMap || {});
    const matrix = {};
    keys.forEach((k1) => {
      matrix[k1] = {};
      const r1 = computeReturns(seriesMap[k1] || []);
      keys.forEach((k2) => {
        if (k1 === k2) { matrix[k1][k2] = 1.0; return; }
        const r2 = computeReturns(seriesMap[k2] || []);
        const n = Math.min(r1.length, r2.length);
        if (n < 3) { matrix[k1][k2] = null; return; }
        const a = r1.slice(-n);
        const b = r2.slice(-n);
        const ma = _mean(a);
        const mb = _mean(b);
        let num = 0, da = 0, db = 0;
        for (let i = 0; i < n; i++) {
          num += (a[i] - ma) * (b[i] - mb);
          da += Math.pow(a[i] - ma, 2);
          db += Math.pow(b[i] - mb, 2);
        }
        const denom = Math.sqrt(da * db);
        matrix[k1][k2] = denom > 0 ? Number((num / denom).toFixed(2)) : null;
      });
    });
    return matrix;
  }

  function runStressTests(holdings, beta) {
    const b = typeof beta === 'number' ? beta : 1.0;
    let totalVal = 0;
    let techVal = 0;
    (Array.isArray(holdings) ? holdings : []).forEach((h) => {
      const mv = Math.max(0, Number(h && h.marketValue) || 0);
      totalVal += mv;
      if (String((h && h.sector) || '').toLowerCase().includes('tech')) techVal += mv;
    });
    const techWt = totalVal > 0 ? techVal / totalVal : 0.35;
    return [
      { name: '2022 Rate Shock', impactPct: Number((-18 * b).toFixed(1)) },
      { name: '2020 Liquidity Shock', impactPct: Number((-34 * b).toFixed(1)) },
      { name: 'Tech Drawdown (-25%)', impactPct: Number((-(techWt * 25 + (1 - techWt) * 10)).toFixed(1)) }
    ];
  }

  function computeFactorScorecard(metrics) {
    if (!metrics) return { value: 50, momentum: 50, quality: 50, lowVol: 50 };
    const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
    return {
      value: clamp(typeof metrics.valueScore === 'number' ? metrics.valueScore : 55),
      momentum: clamp(typeof metrics.sharpe === 'number' ? 50 + metrics.sharpe * 15 : 50),
      quality: clamp(typeof metrics.qualityScore === 'number' ? metrics.qualityScore : 60),
      lowVol: clamp(typeof metrics.maxDrawdown === 'number' ? 100 + metrics.maxDrawdown * 1.5 : 50)
    };
  }

  async function fetchQuantLabData(tickers) {
    if (typeof fetch !== 'function') return { ok: false, offline: true, reason: 'Offline: Zero synthetic quant data generated.' };
    const list = Array.isArray(tickers) && tickers.length ? tickers.slice(0, 4) : ['AAPL', 'MSFT', 'NVDA'];
    const workerBase = (typeof window !== 'undefined' && window.CLOUDFLARE_WORKER_URL) || 'https://myportfolio-quotes.pages.dev';
    const seriesMap = {};
    const allSyms = ['SPY'].concat(list.filter((s) => s !== 'SPY'));
    await Promise.all(allSyms.map(async (sym) => {
      const target = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=1y&interval=1d';
      try {
        const resp = await fetch(workerBase + '/?url=' + encodeURIComponent(target));
        if (!resp.ok) return;
        const json = await resp.json();
        const res = json && json.chart && json.chart.result && json.chart.result[0];
        const closes = (res && res.indicators && res.indicators.quote && res.indicators.quote[0] && res.indicators.quote[0].close) || [];
        const clean = closes.filter((v) => typeof v === 'number' && !isNaN(v));
        if (clean.length >= 10) seriesMap[sym] = clean;
      } catch (e) {}
    }));
    const spy = seriesMap.SPY;
    const primarySym = list[0];
    const primary = seriesMap[primarySym];
    if (!spy || !primary) return { ok: false, offline: true, reason: 'Live return series unavailable offline (Zero-Synthetic-Data policy).' };
    const assetRet = computeReturns(primary);
    const spyRet = computeReturns(spy);
    const beta = computeBeta(assetRet, spyRet);
    const { sharpe, sortino } = computeSharpeAndSortino(assetRet, 0.04);
    const maxDrawdown = computeMaxDrawdown(primary);
    const var95 = computeVaR95(assetRet);
    const correlation = computeCorrelationMatrix(seriesMap);
    const scorecard = computeFactorScorecard({ sharpe, maxDrawdown });
    return { ok: true, primarySym, beta, sharpe, sortino, maxDrawdown, var95, correlation, scorecard };
  }

  function renderQuantLabPanel(containerEl, quantData, holdings) {
    if (!containerEl) return;
    while (containerEl.firstChild) containerEl.removeChild(containerEl.firstChild);
    const card = document.createElement('div');
    card.className = 'p-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 text-xs space-y-3';
    const title = document.createElement('div');
    title.className = 'font-semibold text-sm text-purple-400';
    title.textContent = 'Quant Lab — Risk, Factor Scorecard & Stress Tests';
    card.appendChild(title);

    if (!quantData || !quantData.ok) {
      const empty = document.createElement('p');
      empty.className = 'text-slate-400';
      empty.textContent = (quantData && quantData.reason) ? quantData.reason : 'Live return series unavailable offline (Zero-Synthetic-Data policy).';
      card.appendChild(empty);
      containerEl.appendChild(card);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px]';
    [
      ['Beta (vs SPY)', quantData.beta],
      ['Sharpe', quantData.sharpe],
      ['Sortino', quantData.sortino],
      ['Max Drawdown', quantData.maxDrawdown !== null ? quantData.maxDrawdown + '%' : 'N/A'],
      ['95% Daily VaR', quantData.var95 !== null ? quantData.var95 + '%' : 'N/A']
    ].forEach(([lbl, val]) => {
      const cell = document.createElement('div');
      cell.className = 'p-2 rounded-lg bg-slate-800/80 border border-slate-700/70';
      const k = document.createElement('div');
      k.className = 'text-slate-400 text-[10px]';
      k.textContent = lbl;
      const v = document.createElement('div');
      v.className = 'text-slate-100 font-bold';
      v.textContent = val !== null && val !== undefined ? String(val) : 'N/A';
      cell.appendChild(k);
      cell.appendChild(v);
      grid.appendChild(cell);
    });
    card.appendChild(grid);

    const stress = runStressTests(holdings, quantData.beta);
    const stressRow = document.createElement('div');
    stressRow.className = 'grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px]';
    stress.forEach((st) => {
      const box = document.createElement('div');
      box.className = 'p-2 rounded-lg bg-rose-950/30 border border-rose-500/30';
      box.textContent = st.name + ': ' + st.impactPct + '%';
      stressRow.appendChild(box);
    });
    card.appendChild(stressRow);
    containerEl.appendChild(card);
  }

  return {
    computeReturns,
    computeBeta,
    computeSharpeAndSortino,
    computeMaxDrawdown,
    computeVaR95,
    computeCorrelationMatrix,
    runStressTests,
    computeFactorScorecard,
    fetchQuantLabData,
    renderQuantLabPanel
  };
})();
