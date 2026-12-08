// Version: 1.4.1 | Last Modified: 2026-12-08 22:22 HKT | File: catalysts.js | App: myPortfolioPro
/**
 * File: catalysts.js
 * Description: Live News Catalyst Feed (Earnings, Guidance, M&A, Macro)
 *              & Mandatory Non-Dismissible Educational Non-Advice Disclaimer.
 */
window.PortfolioProCatalysts = (function () {
  'use strict';

  const CATALYST_TYPES = ['Earnings', 'Guidance', 'M&A', 'Macro'];
  const EDUCATIONAL_DISCLAIMER = 'Educational & Research Tool Only — Not investment, financial, legal, or tax advice. Verify all figures against official SEC EDGAR filings.';

  function classifyCatalyst(headline) {
    const h = String(headline || '').toLowerCase();
    if (/earnings|eps|quarter|q1|q2|q3|q4|revenue beat|results/.test(h)) return 'Earnings';
    if (/guidance|outlook|forecast|raises|cuts|target/.test(h)) return 'Guidance';
    if (/acquire|acquisition|merger|buyout|m&a|deal|stake/.test(h)) return 'M&A';
    return 'Macro';
  }

  async function fetchCompanyNews(ticker) {
    const clean = String(ticker || '').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
    if (!clean || typeof fetch !== 'function') return [];
    const workerBase = (typeof window !== 'undefined' && window.CLOUDFLARE_WORKER_URL) || 'https://myportfolio-quotes.pages.dev';
    const targetUrl = 'https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(clean) + '&quotesCount=1&newsCount=10';
    try {
      const resp = await fetch(workerBase + '/?url=' + encodeURIComponent(targetUrl));
      if (!resp.ok) throw new Error('News HTTP ' + resp.status);
      const json = await resp.json();
      return Array.isArray(json && json.news) ? json.news : [];
    } catch (e) {
      return [];
    }
  }

  function renderCatalystFeed(containerEl, items) {
    if (!containerEl) return;
    while (containerEl.firstChild) containerEl.removeChild(containerEl.firstChild);
    const wrap = document.createElement('div');
    wrap.className = 'p-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 text-xs space-y-2';

    const hdr = document.createElement('div');
    hdr.className = 'font-semibold text-sm text-amber-400';
    hdr.textContent = 'Catalyst Feed (Earnings • Guidance • M&A • Macro)';
    wrap.appendChild(hdr);

    if (!Array.isArray(items) || items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-slate-400';
      empty.textContent = 'No live catalyst headlines loaded offline (Zero-Synthetic-Data policy).';
      wrap.appendChild(empty);
    } else {
      items.slice(0, 10).forEach((item) => {
        const row = document.createElement('div');
        row.className = 'flex items-start justify-between gap-2 py-1.5 border-b border-slate-800';
        const tag = document.createElement('span');
        const cat = classifyCatalyst(item.title || '');
        tag.className = 'px-2 py-0.5 rounded-full bg-slate-800 border border-slate-600 text-[10px] font-bold text-sky-300 shrink-0';
        tag.textContent = cat;
        const txt = document.createElement('span');
        txt.className = 'text-slate-200 flex-1';
        txt.textContent = String(item.title || '');
        row.appendChild(tag);
        row.appendChild(txt);
        wrap.appendChild(row);
      });
    }
    containerEl.appendChild(wrap);
  }

  return {
    CATALYST_TYPES,
    EDUCATIONAL_DISCLAIMER,
    classifyCatalyst,
    fetchCompanyNews,
    renderCatalystFeed
  };
})();
