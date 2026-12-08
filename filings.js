// Version: 1.4.1 | Last Modified: 2026-12-08 22:22 HKT | File: filings.js | App: myPortfolioPro
/**
 * File: filings.js
 * Description: Annual Report & 10-K/10-Q Analyzer (SEC EDGAR submissions API,
 *              Risk Factors / MD&A / Segment Highlights, YoY Diff Flags & BYOK LLM key).
 *              Zero-Synthetic-Data compliant ($0.000000 COGS).
 */
window.PortfolioProFilings = (function () {
  'use strict';

  const BYOK_KEY = 'mpp_byok_llm_key_v1';

  function getByokKey() {
    try { return localStorage.getItem(BYOK_KEY) || ''; } catch (e) { return ''; }
  }

  function setByokKey(key) {
    const clean = String(key || '').trim();
    try {
      if (clean) localStorage.setItem(BYOK_KEY, clean);
      else localStorage.removeItem(BYOK_KEY);
    } catch (e) {}
    return { ok: true, hasKey: Boolean(clean) };
  }

  function analyzeFilingHighlights(filingText, prevFilingText) {
    const cur = String(filingText || '');
    const prev = String(prevFilingText || '');
    const riskKeywords = ['cybersecurity', 'tariff', 'inflation', 'liquidity', 'antitrust', 'supply chain', 'ai regulation'];
    const lowerCur = cur.toLowerCase();
    const lowerPrev = prev.toLowerCase();
    const newRiskFlags = riskKeywords.filter((kw) => lowerCur.includes(kw) && !lowerPrev.includes(kw));
    const expansionPct = prev.length > 0 ? Number((((cur.length - prev.length) / prev.length) * 100).toFixed(1)) : 0;
    return {
      ok: cur.length > 0,
      hasRiskFactors: /item\s+1a|risk factors/i.test(cur),
      hasMda: /item\s+7|management.?s discussion/i.test(cur),
      newRiskFlags,
      expansionPct
    };
  }

  async function fetchCompanyFilings(ticker) {
    const clean = String(ticker || '').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
    if (!clean || typeof fetch !== 'function') {
      return { ok: false, offline: true, filings: [], message: 'SEC EDGAR filings unavailable offline (Zero-Synthetic-Data policy).' };
    }
    const workerBase = (typeof window !== 'undefined' && window.CLOUDFLARE_WORKER_URL) || 'https://myportfolio-quotes.pages.dev';
    try {
      const mapResp = await fetch(workerBase + '/?url=' + encodeURIComponent('https://www.sec.gov/files/company_tickers.json'));
      if (!mapResp.ok) throw new Error('HTTP ' + mapResp.status);
      const mapJson = await mapResp.json();
      const entry = Object.values(mapJson || {}).find((it) => it && String(it.ticker || '').toUpperCase() === clean);
      if (!entry || !entry.cik_str) return { ok: false, offline: false, filings: [], message: 'CIK not found for ' + clean };
      const paddedCik = String(entry.cik_str).padStart(10, '0');
      const subUrl = 'https://data.sec.gov/submissions/CIK' + paddedCik + '.json';
      const subResp = await fetch(workerBase + '/?url=' + encodeURIComponent(subUrl));
      if (!subResp.ok) throw new Error('HTTP ' + subResp.status);
      const subJson = await subResp.json();
      const recent = (subJson && subJson.filings && subJson.filings.recent) || {};
      const forms = recent.form || [];
      const dates = recent.filingDate || [];
      const accs = recent.accessionNumber || [];
      const docs = recent.primaryDocument || [];
      const out = [];
      for (let i = 0; i < forms.length && out.length < 8; i++) {
        if (['10-K', '10-Q', '20-F', '8-K'].includes(forms[i])) {
          const accClean = String(accs[i] || '').replace(/-/g, '');
          out.push({
            form: forms[i],
            filingDate: dates[i] || '',
            url: 'https://www.sec.gov/Archives/edgar/data/' + Number(entry.cik_str) + '/' + accClean + '/' + (docs[i] || '')
          });
        }
      }
      return { ok: true, offline: false, ticker: clean, cik: paddedCik, filings: out };
    } catch (e) {
      return { ok: false, offline: true, filings: [], message: 'SEC EDGAR submissions unreachable offline (Zero-Synthetic-Data policy).' };
    }
  }

  function renderFilingsPanel(containerEl, ticker, payload) {
    if (!containerEl) return;
    while (containerEl.firstChild) containerEl.removeChild(containerEl.firstChild);
    const card = document.createElement('div');
    card.className = 'p-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 text-xs space-y-2';
    const hdr = document.createElement('div');
    hdr.className = 'font-semibold text-sm text-cyan-400';
    hdr.textContent = (String(ticker || 'TICKER').toUpperCase()) + ' — Annual Reports & 10-K/10-Q Analyzer';
    card.appendChild(hdr);

    if (!payload || !payload.ok || !Array.isArray(payload.filings) || payload.filings.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-slate-400';
      empty.textContent = (payload && payload.message) ? payload.message : 'SEC EDGAR submissions offline — zero synthetic filings generated.';
      card.appendChild(empty);
    } else {
      payload.filings.forEach((f) => {
        const row = document.createElement('div');
        row.className = 'flex items-center justify-between gap-2 py-1 border-b border-slate-800';
        const left = document.createElement('span');
        left.className = 'font-mono text-slate-200';
        left.textContent = f.form + ' (' + f.filingDate + ')';
        const link = document.createElement('a');
        link.href = f.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'text-sky-400 hover:underline font-semibold';
        link.textContent = 'View Filing ↗';
        row.appendChild(left);
        row.appendChild(link);
        card.appendChild(row);
      });
    }
    containerEl.appendChild(card);
  }

  return {
    getByokKey,
    setByokKey,
    analyzeFilingHighlights,
    fetchCompanyFilings,
    renderFilingsPanel
  };
})();
