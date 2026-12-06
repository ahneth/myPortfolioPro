// Version: 1.1.1 | Last Modified: 2026-12-06 22:34 HKT | File: sectors.js | App: myPortfolioPro
/**
 * File: sectors.js
 * Description: 11-Sector SPDR ETF Relative Rotation Heatmap (XLK–XLC vs SPY)
 *              with live fetch() batch retrieval. Zero-Synthetic-Data compliant.
 */
window.PortfolioProSectors = (function () {
  'use strict';

  const SECTOR_ETFS = [
    { symbol: 'XLK', name: 'Technology' },
    { symbol: 'XLF', name: 'Financials' },
    { symbol: 'XLV', name: 'Healthcare' },
    { symbol: 'XLE', name: 'Energy' },
    { symbol: 'XLI', name: 'Industrials' },
    { symbol: 'XLY', name: 'Consumer Discretionary' },
    { symbol: 'XLP', name: 'Consumer Staples' },
    { symbol: 'XLU', name: 'Utilities' },
    { symbol: 'XLRE', name: 'Real Estate' },
    { symbol: 'XLB', name: 'Materials' },
    { symbol: 'XLC', name: 'Communication Services' }
  ];
  const HORIZONS = ['1W', '1M', '3M', 'YTD'];

  function classifyQuadrant(relStrengthPct, momentumPct) {
    const rs = Number(relStrengthPct) || 0;
    const mom = Number(momentumPct) || 0;
    if (rs >= 0 && mom >= 0) return 'Leading';
    if (rs >= 0 && mom < 0) return 'Weakening';
    if (rs < 0 && mom < 0) return 'Lagging';
    return 'Improving';
  }

  function mapPortfolioSectorWeights(holdings) {
    if (!Array.isArray(holdings) || holdings.length === 0) return {};
    let totalVal = 0;
    const bySector = {};
    holdings.forEach((h) => {
      const val = Math.max(0, Number(h && h.marketValue) || 0);
      const sec = String((h && h.sector) || 'Unclassified');
      totalVal += val;
      bySector[sec] = (bySector[sec] || 0) + val;
    });
    if (totalVal <= 0) return {};
    const weights = {};
    Object.keys(bySector).forEach((k) => {
      weights[k] = Number(((bySector[k] / totalVal) * 100).toFixed(1));
    });
    return weights;
  }

  function _pctReturn(closes, lookback) {
    if (!Array.isArray(closes) || closes.length < 2) return null;
    const last = closes[closes.length - 1];
    const idx = Math.max(0, closes.length - 1 - lookback);
    const base = closes[idx];
    if (!base) return null;
    return Number((((last - base) / base) * 100).toFixed(2));
  }

  async function fetchSectorRotationData() {
    if (typeof fetch !== 'function') return [];
    const workerBase = (typeof window !== 'undefined' && window.CLOUDFLARE_WORKER_URL) || 'https://myportfolio-quotes.pages.dev';
    const symbols = ['SPY'].concat(SECTOR_ETFS.map((s) => s.symbol));
    const seriesBySym = {};
    await Promise.all(symbols.map(async (sym) => {
      const target = 'https://query1.finance.yahoo.com/v8/finance/chart/' + sym + '?range=1y&interval=1d';
      try {
        const resp = await fetch(workerBase + '/?url=' + encodeURIComponent(target));
        if (!resp.ok) return;
        const json = await resp.json();
        const res = json && json.chart && json.chart.result && json.chart.result[0];
        const closes = (res && res.indicators && res.indicators.quote && res.indicators.quote[0] && res.indicators.quote[0].close) || [];
        seriesBySym[sym] = closes.filter((v) => typeof v === 'number' && !isNaN(v));
      } catch (e) {}
    }));
    const spy = seriesBySym.SPY || [];
    if (!spy.length) return [];
    const spy1W = _pctReturn(spy, 5) || 0;
    const spy1M = _pctReturn(spy, 21) || 0;
    const spy3M = _pctReturn(spy, 63) || 0;
    const spyYtd = _pctReturn(spy, Math.min(252, spy.length - 1)) || 0;
    return SECTOR_ETFS.map((etf) => {
      const c = seriesBySym[etf.symbol] || [];
      if (!c.length) return null;
      const r1W = Number(((_pctReturn(c, 5) || 0) - spy1W).toFixed(2));
      const r1M = Number(((_pctReturn(c, 21) || 0) - spy1M).toFixed(2));
      const r3M = Number(((_pctReturn(c, 63) || 0) - spy3M).toFixed(2));
      const rYtd = Number(((_pctReturn(c, Math.min(252, c.length - 1)) || 0) - spyYtd).toFixed(2));
      return { symbol: etf.symbol, name: etf.name, rel1W: r1W, rel1M: r1M, rel3M: r3M, relYTD: rYtd, mom1W: r1W };
    }).filter(Boolean);
  }

  function renderSectorsPanel(containerEl, sectorRows, holdings) {
    if (!containerEl) return;
    while (containerEl.firstChild) containerEl.removeChild(containerEl.firstChild);
    const weights = mapPortfolioSectorWeights(holdings);
    const card = document.createElement('div');
    card.className = 'p-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 text-xs space-y-3';

    const hdr = document.createElement('div');
    hdr.className = 'flex flex-wrap items-center justify-between gap-2';
    const title = document.createElement('span');
    title.className = 'font-semibold text-sm text-sky-400';
    title.textContent = '11-Sector Relative Rotation Heatmap (vs SPY)';
    hdr.appendChild(title);
    card.appendChild(hdr);

    if (!Array.isArray(sectorRows) || sectorRows.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-slate-400';
      empty.textContent = 'Live sector ETF quotes (XLK–XLC) unavailable offline — zero synthetic returns generated.';
      card.appendChild(empty);
      containerEl.appendChild(card);
      return;
    }

    const tbl = document.createElement('table');
    tbl.className = 'w-full text-left font-mono text-[11px]';
    const thead = document.createElement('thead');
    const trH = document.createElement('tr');
    ['ETF', 'Sector', '1W', '1M', '3M', 'YTD', 'Quad', 'Port %'].forEach((col) => {
      const th = document.createElement('th');
      th.className = 'py-1 pr-2 text-slate-400 border-b border-slate-700';
      th.textContent = col;
      trH.appendChild(th);
    });
    thead.appendChild(trH);
    tbl.appendChild(thead);

    const tbody = document.createElement('tbody');
    sectorRows.forEach((r) => {
      const tr = document.createElement('tr');
      const quad = classifyQuadrant(r.rel1M, r.mom1W);
      const wt = weights[r.name] !== undefined ? weights[r.name] + '%' : '0.0%';
      [r.symbol, r.name, r.rel1W + '%', r.rel1M + '%', r.rel3M + '%', r.relYTD + '%', quad, wt].forEach((val) => {
        const td = document.createElement('td');
        td.className = 'py-1 pr-2 border-b border-slate-800';
        td.textContent = val !== null && val !== undefined ? String(val) : 'N/A';
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    card.appendChild(tbl);
    containerEl.appendChild(card);
  }

  return {
    SECTOR_ETFS,
    HORIZONS,
    classifyQuadrant,
    mapPortfolioSectorWeights,
    fetchSectorRotationData,
    renderSectorsPanel
  };
})();
