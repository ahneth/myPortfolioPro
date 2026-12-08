// Version: 1.4.1 | Last Modified: 2026-12-08 22:22 HKT | File: research.js | App: myPortfolioPro
/**
 * File: research.js
 * Description: Ticker Research Workbench — Live Worker/Yahoo OHLCV fetch(), Chart.js
 *              Price/Volume/SMA20/SMA50/RSI14 rendering & Benchmark Overlays (SPY, QQQ, HSI).
 *              Enforces Zero-Synthetic-Data (honest empty state when offline/unavailable).
 */
window.PortfolioProResearch = (function () {
  'use strict';

  const HORIZONS = ['1D', '1W', '1M', '6M', 'YTD', '1Y', '5Y', '15Y'];
  const BENCHMARKS = ['SPY', 'QQQ', 'HSI'];
  const INDICATORS = ['SMA20', 'SMA50', 'SMA200', 'RSI14', 'MACD', 'ATR14'];
  let _chartInstance = null;

  function computeSMA(values, period) {
    if (!Array.isArray(values) || period <= 0) return [];
    const out = [];
    for (let i = 0; i < values.length; i++) {
      if (i + 1 < period) { out.push(null); continue; }
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += Number(values[j]) || 0;
      out.push(Number((sum / period).toFixed(4)));
    }
    return out;
  }

  function computeEMA(values, period) {
    if (!Array.isArray(values) || period <= 0 || values.length === 0) return [];
    const k = 2 / (period + 1);
    const out = [];
    let ema = Number(values[0]) || 0;
    for (let i = 0; i < values.length; i++) {
      const val = Number(values[i]) || 0;
      ema = i === 0 ? val : (val * k + ema * (1 - k));
      out.push(Number(ema.toFixed(4)));
    }
    return out;
  }

  function computeRSI(closes, period) {
    const p = period || 14;
    if (!Array.isArray(closes) || closes.length <= p) return [];
    const out = new Array(closes.length).fill(null);
    let gains = 0;
    let losses = 0;
    for (let i = 1; i <= p; i++) {
      const diff = (Number(closes[i]) || 0) - (Number(closes[i - 1]) || 0);
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    let avgGain = gains / p;
    let avgLoss = losses / p;
    out[p] = avgLoss === 0 ? 100 : Number((100 - (100 / (1 + avgGain / avgLoss))).toFixed(2));
    for (let i = p + 1; i < closes.length; i++) {
      const diff = (Number(closes[i]) || 0) - (Number(closes[i - 1]) || 0);
      const g = diff > 0 ? diff : 0;
      const l = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (p - 1) + g) / p;
      avgLoss = (avgLoss * (p - 1) + l) / p;
      out[i] = avgLoss === 0 ? 100 : Number((100 - (100 / (1 + avgGain / avgLoss))).toFixed(2));
    }
    return out;
  }

  function computeMACD(closes) {
    if (!Array.isArray(closes) || closes.length === 0) return { macd: [], signal: [], histogram: [] };
    const ema12 = computeEMA(closes, 12);
    const ema26 = computeEMA(closes, 26);
    const macd = ema12.map((v, i) => Number((v - (ema26[i] || 0)).toFixed(4)));
    const signal = computeEMA(macd, 9);
    const histogram = macd.map((v, i) => Number((v - (signal[i] || 0)).toFixed(4)));
    return { macd, signal, histogram };
  }

  function computeATR(bars, period) {
    const p = period || 14;
    if (!Array.isArray(bars) || bars.length < 2) return [];
    const trs = [];
    for (let i = 0; i < bars.length; i++) {
      const h = Number(bars[i].high) || 0;
      const l = Number(bars[i].low) || 0;
      if (i === 0) { trs.push(h - l); continue; }
      const pc = Number(bars[i - 1].close) || 0;
      trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    }
    return computeSMA(trs, p);
  }

  function computeBenchmarkRelative(closes, benchCloses) {
    if (!Array.isArray(closes) || !Array.isArray(benchCloses) || !closes.length || !benchCloses.length) return [];
    const baseA = Number(closes[0]) || 1;
    const baseB = Number(benchCloses[0]) || 1;
    const n = Math.min(closes.length, benchCloses.length);
    const out = [];
    for (let i = 0; i < n; i++) {
      const relA = ((Number(closes[i]) || baseA) / baseA - 1) * 100;
      const relB = ((Number(benchCloses[i]) || baseB) / baseB - 1) * 100;
      out.push(Number((relA - relB).toFixed(2)));
    }
    return out;
  }

  async function _fetchChartJson(targetUrl) {
    const workerBase = (typeof window !== 'undefined' && window.CLOUDFLARE_WORKER_URL) || 'https://myportfolio-quotes.pages.dev';
    const candidates = [
      workerBase + '/?url=' + encodeURIComponent(targetUrl),
      targetUrl
    ];
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      try {
        const resp = await fetch(candidates[i]);
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return await resp.json();
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Fetch failed');
  }

  async function fetchHistoricalOHLCV(ticker, horizon, benchmark) {
    const sym = String(ticker || '').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
    const h = HORIZONS.includes(horizon) ? horizon : '1Y';
    const b = BENCHMARKS.includes(benchmark) ? benchmark : 'SPY';
    if (!sym) return { ok: false, offline: false, ticker: '', horizon: h, benchmark: b, bars: [], reason: 'Enter a valid ticker symbol.' };
    if (typeof fetch !== 'function') {
      return { ok: false, offline: true, ticker: sym, horizon: h, benchmark: b, bars: [], reason: 'Live market data unavailable offline (Zero-Synthetic-Data policy).' };
    }
    const rangeMap = { '1D': '1d', '1W': '5d', '1M': '1mo', '6M': '6mo', 'YTD': 'ytd', '1Y': '1y', '5Y': '5y', '15Y': '15y' };
    const intervalMap = { '1D': '5m', '1W': '15m', '1M': '1d', '6M': '1d', 'YTD': '1d', '1Y': '1d', '5Y': '1wk', '15Y': '1mo' };
    const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=' + (rangeMap[h] || '1y') + '&interval=' + (intervalMap[h] || '1d');
    try {
      const json = await _fetchChartJson(url);
      const res = json && json.chart && json.chart.result && json.chart.result[0];
      if (!res || !Array.isArray(res.timestamp)) throw new Error('Empty chart payload');
      const q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
      const bars = res.timestamp.map((ts, i) => ({
        t: ts * 1000,
        open: q.open ? q.open[i] : null,
        high: q.high ? q.high[i] : null,
        low: q.low ? q.low[i] : null,
        close: q.close ? q.close[i] : null,
        volume: q.volume ? q.volume[i] : 0
      })).filter((bar) => typeof bar.close === 'number' && !isNaN(bar.close));
      return { ok: true, offline: false, ticker: sym, horizon: h, benchmark: b, bars };
    } catch (err) {
      return { ok: false, offline: true, ticker: sym, horizon: h, benchmark: b, bars: [], reason: 'Live market feed unreachable (' + (err && err.message ? err.message : 'offline') + '). Zero synthetic data generated.' };
    }
  }

  function renderResearchSummary(containerEl, payload) {
    if (!containerEl) return;
    while (containerEl.firstChild) containerEl.removeChild(containerEl.firstChild);
    const box = document.createElement('div');
    box.className = 'p-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 text-xs space-y-3';
    if (!payload || !payload.ok || !Array.isArray(payload.bars) || payload.bars.length === 0) {
      const msg = document.createElement('p');
      msg.className = 'text-slate-400';
      msg.textContent = (payload && payload.reason) ? payload.reason : 'No OHLCV bars loaded yet. Click Analyze Ticker to fetch live data.';
      box.appendChild(msg);
      containerEl.appendChild(box);
      return;
    }
    const closes = payload.bars.map((b) => b.close);
    const sma20 = computeSMA(closes, 20);
    const sma50 = computeSMA(closes, 50);
    const rsi = computeRSI(closes, 14);
    const macd = computeMACD(closes);
    const atr = computeATR(payload.bars, 14);

    const title = document.createElement('div');
    title.className = 'font-semibold text-sm text-sky-400';
    title.textContent = payload.ticker + ' (' + payload.horizon + ' vs ' + payload.benchmark + ') — Last: ' + closes[closes.length - 1].toFixed(2);
    box.appendChild(title);

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'w-full h-56 relative';
    const canvas = document.createElement('canvas');
    canvas.id = 'mpp-research-chart-canvas';
    canvasWrap.appendChild(canvas);
    box.appendChild(canvasWrap);

    const metrics = document.createElement('div');
    metrics.className = 'grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]';
    const items = [
      ['SMA 20', sma20[sma20.length - 1] !== null ? sma20[sma20.length - 1] : 'N/A'],
      ['SMA 50', sma50[sma50.length - 1] !== null ? sma50[sma50.length - 1] : 'N/A'],
      ['RSI (14)', rsi[rsi.length - 1] !== null ? rsi[rsi.length - 1] : 'N/A'],
      ['ATR (14)', atr[atr.length - 1] !== null ? atr[atr.length - 1] : 'N/A']
    ];
    items.forEach(([lbl, val]) => {
      const cell = document.createElement('div');
      cell.className = 'p-2 rounded-lg bg-slate-800/80 border border-slate-700/70';
      const k = document.createElement('div');
      k.className = 'text-slate-400 text-[10px]';
      k.textContent = lbl;
      const v = document.createElement('div');
      v.className = 'text-slate-100 font-bold';
      v.textContent = String(val);
      cell.appendChild(k);
      cell.appendChild(v);
      metrics.appendChild(cell);
    });
    box.appendChild(metrics);
    containerEl.appendChild(box);

    if (typeof window !== 'undefined' && typeof window.Chart === 'function') {
      try {
        if (_chartInstance && typeof _chartInstance.destroy === 'function') _chartInstance.destroy();
        const labels = payload.bars.map((b) => new Date(b.t).toLocaleDateString());
        _chartInstance = new window.Chart(canvas.getContext('2d'), {
          type: 'line',
          data: {
            labels,
            datasets: [
              { label: payload.ticker + ' Close', data: closes, borderColor: '#38bdf8', borderWidth: 2, pointRadius: 0, tension: 0.15 },
              { label: 'SMA 20', data: sma20, borderColor: '#f59e0b', borderWidth: 1.5, pointRadius: 0, spanGaps: true },
              { label: 'SMA 50', data: sma50, borderColor: '#a855f7', borderWidth: 1.5, pointRadius: 0, spanGaps: true }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: '#cbd5e1', boxWidth: 10 } } },
            scales: { x: { ticks: { color: '#94a3b8', maxTicksLimit: 6 } }, y: { ticks: { color: '#94a3b8' } } }
          }
        });
      } catch (e) {}
    }
  }


  function buildResearchCsv(ticker, bars) {
    const clean = String(ticker || 'TICKER').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
    const disclaimer = '# Educational & Research Tool Only — Not investment advice. Zero PII / Zero Personal Balances.';
    const header = 'Date,Open,High,Low,Close,Volume';
    const rows = (Array.isArray(bars) ? bars : []).map((b) => [
      new Date(b.t).toISOString().slice(0, 10),
      b.open !== null && b.open !== undefined ? b.open : '',
      b.high !== null && b.high !== undefined ? b.high : '',
      b.low !== null && b.low !== undefined ? b.low : '',
      b.close !== null && b.close !== undefined ? b.close : '',
      b.volume || 0
    ].join(','));
    return {
      ok: true,
      zeroPii: true,
      filename: clean + '_research_pack.csv',
      csv: [disclaimer, header].concat(rows).join('\n')
    };
  }

  return {
    HORIZONS,
    buildResearchCsv,
    BENCHMARKS,
    INDICATORS,
    computeSMA,
    computeEMA,
    computeRSI,
    computeMACD,
    computeATR,
    computeBenchmarkRelative,
    fetchHistoricalOHLCV,
    renderResearchSummary
  };
})();
