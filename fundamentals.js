// Version: 1.4.1 | Last Modified: 2026-12-08 22:22 HKT | File: fundamentals.js | App: myPortfolioPro
/**
 * File: fundamentals.js
 * Description: Company Fundamentals & Live SEC EDGAR XBRL CompanyFacts Integration.
 *              Enforces Zero-Synthetic-Data (honest empty state when offline/unavailable).
 */
window.PortfolioProFundamentals = (function () {
  'use strict';

  function sanitizeTicker(ticker) {
    return String(ticker || '').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
  }

  function buildEdgarUrls(ticker, cik) {
    const cleanTicker = sanitizeTicker(ticker);
    const digits = String(cik || '').replace(/[^0-9]/g, '');
    const paddedCik = digits ? digits.padStart(10, '0') : '';
    return {
      ticker: cleanTicker,
      edgarSearchUrl: 'https://www.sec.gov/edgar/searchedgar/companysearch?query=' + encodeURIComponent(cleanTicker || 'AAPL'),
      filings10kUrl: paddedCik
        ? 'https://www.sec.gov/edgar/browse/?CIK=' + paddedCik
        : 'https://www.sec.gov/edgar/searchedgar/companysearch?query=' + encodeURIComponent(cleanTicker || 'AAPL'),
      companyFactsUrl: paddedCik ? 'https://data.sec.gov/api/xbrl/companyfacts/CIK' + paddedCik + '.json' : ''
    };
  }

  function _extractSeries(facts, tags, formFilter, limit) {
    const usGaap = facts && facts.facts && facts.facts['us-gaap'];
    if (!usGaap) return [];
    for (let i = 0; i < tags.length; i++) {
      const node = usGaap[tags[i]];
      const units = node && node.units && (node.units.USD || node.units.shares);
      if (Array.isArray(units) && units.length) {
        const filtered = units.filter((u) => !formFilter || u.form === formFilter);
        const byEnd = new Map();
        filtered.forEach((u) => {
          if (u.end && typeof u.val === 'number') byEnd.set(u.end, { end: u.end, val: u.val, form: u.form || '' });
        });
        return Array.from(byEnd.values()).sort((a, b) => a.end.localeCompare(b.end)).slice(-limit);
      }
    }
    return [];
  }

  function parseCompanyFacts(xbrlJson) {
    if (!xbrlJson || !xbrlJson.facts) {
      return {
        ok: false,
        annual: [],
        quarterly: [],
        ratios: null,
        message: 'SEC EDGAR XBRL data unavailable offline — use direct 10-K / 10-Q EDGAR links.'
      };
    }
    const revAnnual = _extractSeries(xbrlJson, ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'], '10-K', 5);
    const niAnnual = _extractSeries(xbrlJson, ['NetIncomeLoss'], '10-K', 5);
    const ocfAnnual = _extractSeries(xbrlJson, ['NetCashProvidedByUsedInOperatingActivities'], '10-K', 5);
    const eqAnnual = _extractSeries(xbrlJson, ['StockholdersEquity'], '10-K', 5);
    const debtAnnual = _extractSeries(xbrlJson, ['LongTermDebt', 'LongTermDebtNoncurrent'], '10-K', 5);
    const revQtr = _extractSeries(xbrlJson, ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax'], '10-Q', 8);

    const latestRev = revAnnual.length ? revAnnual[revAnnual.length - 1].val : null;
    const latestNi = niAnnual.length ? niAnnual[niAnnual.length - 1].val : null;
    const latestOcf = ocfAnnual.length ? ocfAnnual[ocfAnnual.length - 1].val : null;
    const latestEq = eqAnnual.length ? eqAnnual[eqAnnual.length - 1].val : null;
    const latestDebt = debtAnnual.length ? debtAnnual[debtAnnual.length - 1].val : null;

    const netMarginPct = (latestRev && latestNi !== null) ? Number(((latestNi / latestRev) * 100).toFixed(2)) : null;
    const debtToEquity = (latestEq && latestDebt !== null) ? Number((latestDebt / latestEq).toFixed(2)) : null;

    return {
      ok: true,
      annual: revAnnual.map((r, idx) => ({
        period: r.end,
        revenue: r.val,
        netIncome: niAnnual[idx] ? niAnnual[idx].val : null,
        operatingCashFlow: ocfAnnual[idx] ? ocfAnnual[idx].val : null
      })),
      quarterly: revQtr,
      ratios: { netMarginPct, debtToEquity, latestFcfProxy: latestOcf }
    };
  }

  async function fetchCompanyFundamentals(ticker) {
    const clean = sanitizeTicker(ticker);
    if (!clean || typeof fetch !== 'function') {
      return parseCompanyFacts(null);
    }
    const workerBase = (typeof window !== 'undefined' && window.CLOUDFLARE_WORKER_URL) || 'https://myportfolio-quotes.pages.dev';
    try {
      const mapResp = await fetch(workerBase + '/?url=' + encodeURIComponent('https://www.sec.gov/files/company_tickers.json'));
      if (!mapResp.ok) throw new Error('SEC ticker map HTTP ' + mapResp.status);
      const mapJson = await mapResp.json();
      const entry = Object.values(mapJson || {}).find((it) => it && String(it.ticker || '').toUpperCase() === clean);
      if (!entry || !entry.cik_str) return parseCompanyFacts(null);
      const urls = buildEdgarUrls(clean, String(entry.cik_str));
      const factsResp = await fetch(workerBase + '/?url=' + encodeURIComponent(urls.companyFactsUrl));
      if (!factsResp.ok) throw new Error('SEC XBRL HTTP ' + factsResp.status);
      const factsJson = await factsResp.json();
      return parseCompanyFacts(factsJson);
    } catch (e) {
      return parseCompanyFacts(null);
    }
  }

  function renderFundamentalsPanel(containerEl, ticker, parsed) {
    if (!containerEl) return;
    while (containerEl.firstChild) containerEl.removeChild(containerEl.firstChild);
    const urls = buildEdgarUrls(ticker, '');
    const card = document.createElement('div');
    card.className = 'p-4 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 text-xs space-y-3';

    const hdr = document.createElement('div');
    hdr.className = 'flex flex-wrap items-center justify-between gap-2';
    const title = document.createElement('span');
    title.className = 'font-semibold text-sm text-emerald-400';
    title.textContent = (urls.ticker || 'TICKER') + ' — SEC EDGAR Fundamentals (5Y / 8Q)';
    const link = document.createElement('a');
    link.href = urls.filings10kUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-sky-300 hover:bg-slate-700 text-[11px] font-semibold';
    link.textContent = 'Open SEC 10-K / 10-Q Filings ↗';
    hdr.appendChild(title);
    hdr.appendChild(link);
    card.appendChild(hdr);

    if (!parsed || !parsed.ok || !parsed.annual.length) {
      const empty = document.createElement('p');
      empty.className = 'text-slate-400';
      empty.textContent = (parsed && parsed.message) ? parsed.message : 'SEC EDGAR XBRL CompanyFacts offline — click above to inspect official 10-K/10-Q filings directly.';
      card.appendChild(empty);
    } else {
      const tbl = document.createElement('table');
      tbl.className = 'w-full text-left font-mono text-[11px]';
      const thead = document.createElement('thead');
      const trH = document.createElement('tr');
      ['Period', 'Revenue', 'Net Income', 'Op Cash Flow'].forEach((hText) => {
        const th = document.createElement('th');
        th.className = 'py-1 pr-3 text-slate-400 border-b border-slate-700';
        th.textContent = hText;
        trH.appendChild(th);
      });
      thead.appendChild(trH);
      tbl.appendChild(thead);
      const tbody = document.createElement('tbody');
      parsed.annual.forEach((row) => {
        const tr = document.createElement('tr');
        [row.period, row.revenue, row.netIncome, row.operatingCashFlow].forEach((val) => {
          const td = document.createElement('td');
          td.className = 'py-1 pr-3 border-b border-slate-800';
          td.textContent = val !== null && val !== undefined ? String(val) : 'N/A';
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      card.appendChild(tbl);
    }
    const dcfBox = document.createElement('div');
    dcfBox.className = 'pt-3 border-t border-slate-700/80 space-y-2';
    const dcfTitle = document.createElement('div');
    dcfTitle.className = 'font-semibold text-sky-300';
    dcfTitle.textContent = 'Interactive DCF Sensitivity Lab';
    const dcfVal = document.createElement('div');
    dcfVal.id = 'mpp-dcf-fair-value';
    dcfVal.className = 'font-mono text-emerald-400 font-bold';
    const baseOcf = (parsed && parsed.ratios && parsed.ratios.latestFcfProxy) ? parsed.ratios.latestFcfProxy : 0;
    const updateDcf = () => {
      const g = Number((document.getElementById('mpp-dcf-growth') || {}).value || 8);
      const w = Number((document.getElementById('mpp-dcf-wacc') || {}).value || 9);
      const m = Number((document.getElementById('mpp-dcf-multiple') || {}).value || 15);
      if (baseOcf <= 0) {
        dcfVal.textContent = 'Implied Fair Value: Offline (load SEC XBRL FCF first)';
        return;
      }
      const res = computeDCFValuation({ baseFcf: baseOcf, fcfGrowthPct: g, waccPct: w, terminalMultiple: m, sharesOut: 15000000000, netDebt: 0 });
      dcfVal.textContent = res.ok ? ('Implied Value: $' + res.impliedPerShare + ' (g=' + g + '%, WACC=' + w + '%, ' + m + 'x)') : 'N/A';
    };
    const sliders = document.createElement('div');
    sliders.className = 'grid grid-cols-1 sm:grid-cols-3 gap-2';
    [
      ['mpp-dcf-growth', 'FCF Growth %', 0, 25, 8],
      ['mpp-dcf-wacc', 'WACC %', 5, 16, 9],
      ['mpp-dcf-multiple', 'Terminal Mult', 8, 30, 15]
    ].forEach(([sid, slbl, smin, smax, sval]) => {
      const wrap = document.createElement('label');
      wrap.className = 'flex flex-col gap-1 text-[10px] text-slate-400';
      wrap.textContent = slbl;
      const inp = document.createElement('input');
      inp.id = sid;
      inp.type = 'range';
      inp.min = String(smin);
      inp.max = String(smax);
      inp.value = String(sval);
      inp.addEventListener('input', updateDcf);
      wrap.appendChild(inp);
      sliders.appendChild(wrap);
    });
    dcfBox.appendChild(dcfTitle);
    dcfBox.appendChild(sliders);
    dcfBox.appendChild(dcfVal);
    card.appendChild(dcfBox);
    updateDcf();
    containerEl.appendChild(card);
  }


  function computeDCFValuation(params) {
    const p = params || {};
    const baseFcf = Number(p.baseFcf) || 0;
    const g = (Number(p.fcfGrowthPct) || 8) / 100;
    const wacc = Math.max(0.02, (Number(p.waccPct) || 9) / 100);
    const termMult = Math.max(1, Number(p.terminalMultiple) || 15);
    const shares = Math.max(1, Number(p.sharesOut) || 1);
    const netDebt = Number(p.netDebt) || 0;
    if (baseFcf <= 0) return { ok: false, impliedPerShare: null, enterpriseValue: null, equityValue: null };
    let pvFcf = 0;
    let fcf = baseFcf;
    for (let yr = 1; yr <= 5; yr++) {
      fcf = fcf * (1 + g);
      pvFcf += fcf / Math.pow(1 + wacc, yr);
    }
    const pvTerm = (fcf * termMult) / Math.pow(1 + wacc, 5);
    const ev = pvFcf + pvTerm;
    const eq = ev - netDebt;
    return {
      ok: true,
      enterpriseValue: Math.round(ev),
      equityValue: Math.round(eq),
      impliedPerShare: Number((eq / shares).toFixed(2))
    };
  }

  return {
    buildEdgarUrls,
    computeDCFValuation,
    parseCompanyFacts,
    fetchCompanyFundamentals,
    renderFundamentalsPanel
  };
})();
