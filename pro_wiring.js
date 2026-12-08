// Version: 1.4.1 | Last Modified: 2026-12-08 22:22 HKT | File: pro_wiring.js | App: myPortfolioPro
/**
 * File: pro_wiring.js
 * Description: External deferred controller wiring #mpp-mobile-portfolio-submenu and
 *              the 4 myPortfolioPro analytical tabs (Research, Sectors, Macro, Quant Lab).
 */
(function wirePortfolioProV140() {
  'use strict';
  var lastBars = [];

  function runResearch() {
    var tEl = document.getElementById('mpp-research-ticker');
    var hEl = document.getElementById('mpp-research-horizon');
    var bEl = document.getElementById('mpp-research-benchmark');
    var ticker = tEl ? tEl.value : 'AAPL';
    var horizon = hEl ? hEl.value : '1Y';
    var bench = bEl ? bEl.value : 'SPY';
    var chartPanel = document.getElementById('mpp-research-chart-panel');
    var fundPanel = document.getElementById('mpp-fundamentals-panel');
    var catPanel = document.getElementById('mpp-catalysts-panel');
    var filPanel = document.getElementById('mpp-filings-panel');
    if (window.PortfolioProResearch) {
      window.PortfolioProResearch.fetchHistoricalOHLCV(ticker, horizon, bench).then(function (res) {
        lastBars = (res && Array.isArray(res.bars)) ? res.bars : [];
        window.PortfolioProResearch.renderResearchSummary(chartPanel, res);
      });
    }
    if (window.PortfolioProFundamentals) {
      window.PortfolioProFundamentals.fetchCompanyFundamentals(ticker).then(function (parsed) {
        window.PortfolioProFundamentals.renderFundamentalsPanel(fundPanel, ticker, parsed);
      });
    }
    if (window.PortfolioProCatalysts) {
      window.PortfolioProCatalysts.fetchCompanyNews(ticker).then(function (news) {
        window.PortfolioProCatalysts.renderCatalystFeed(catPanel, news);
      });
    }
    if (window.PortfolioProFilings) {
      window.PortfolioProFilings.fetchCompanyFilings(ticker).then(function (fData) {
        window.PortfolioProFilings.renderFilingsPanel(filPanel, ticker, fData);
      });
    }
  }

  function exportResearch() {
    var tEl = document.getElementById('mpp-research-ticker');
    var ticker = tEl ? tEl.value : 'AAPL';
    if (!window.PortfolioProResearch || typeof window.PortfolioProResearch.buildResearchCsv !== 'function') return;
    var pack = window.PortfolioProResearch.buildResearchCsv(ticker, lastBars);
    try {
      var blob = new Blob([pack.csv], { type: 'text/csv;charset=utf-8;' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = pack.filename;
      a.click();
    } catch (e) {}
  }

  function runSectors() {
    var secPanel = document.getElementById('mpp-sectors-panel');
    if (secPanel && window.PortfolioProSectors) {
      var holdings = (window.state && Array.isArray(window.state.holdings)) ? window.state.holdings : [];
      window.PortfolioProSectors.fetchSectorRotationData().then(function (rows) {
        window.PortfolioProSectors.renderSectorsPanel(secPanel, rows, holdings);
      });
    }
  }

  function runMacro() {
    var macPanel = document.getElementById('mpp-macro-panel');
    if (macPanel && window.PortfolioProMacro) {
      window.PortfolioProMacro.fetchMacroRegimeData().then(function (payload) {
        window.PortfolioProMacro.renderMacroPanel(macPanel, payload);
      });
    }
  }

  function runQuant() {
    var qPanel = document.getElementById('mpp-quant-panel');
    if (qPanel && window.PortfolioProQuant) {
      var holdings = (window.state && Array.isArray(window.state.holdings)) ? window.state.holdings : [];
      var tickers = holdings.map(function (h) { return h && h.ticker; }).filter(Boolean);
      window.PortfolioProQuant.fetchQuantLabData(tickers).then(function (qData) {
        window.PortfolioProQuant.renderQuantLabPanel(qPanel, qData, holdings);
      });
    }
  }


  var VALUATION_PRESETS = {
    conservative: { growth: '6.0', discount: '10.5', terminal: '2.0', graham: '18.0' },
    base:         { growth: '10.0', discount: '9.0', terminal: '2.5', graham: '22.5' },
    growth:       { growth: '15.0', discount: '8.5', terminal: '3.0', graham: '25.0' }
  };

  function applyValuationPreset(presetKey) {
    var cfg = VALUATION_PRESETS[presetKey] || VALUATION_PRESETS.base;
    var map = {
      'fund-param-growth': cfg.growth,
      'fund-param-discount': cfg.discount,
      'fund-param-terminal': cfg.terminal,
      'fund-param-graham': cfg.graham
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.value = map[id];
        try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      }
    });
    return { ok: true, preset: presetKey, values: cfg };
  }
  window.applyValuationPreset = applyValuationPreset;

  function init() {
    document.querySelectorAll('#mpp-mobile-portfolio-submenu [data-subtab]').forEach(function (b) {
      b.addEventListener('click', function () {
        var target = b.getAttribute('data-subtab');
        if (target && typeof window.switchTab === 'function') window.switchTab(target);
      });
    });
    var btn = document.getElementById('mpp-btn-run-research');
    if (btn) btn.addEventListener('click', runResearch);
    var syncBadge = document.getElementById('mpp-fundamentals-sync-status');
    var btnFundSync = document.getElementById('btn-fetch-fundamentals-api');
    if (btnFundSync && syncBadge) {
      btnFundSync.addEventListener('click', function () {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          syncBadge.textContent = 'Sync: Offline';
          return;
        }
        var now = new Date();
        var hh = String(now.getHours()).padStart(2, '0');
        var mm = String(now.getMinutes()).padStart(2, '0');
        syncBadge.textContent = 'Synced ' + hh + ':' + mm;
      });
    }
    document.querySelectorAll('#mpp-valuation-preset-chips [data-preset]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        applyValuationPreset(chip.getAttribute('data-preset'));
      });
    });
    var btnExp = document.getElementById('mpp-btn-export-research');
    if (btnExp) btnExp.addEventListener('click', exportResearch);
    runResearch();
    runSectors();
    runMacro();
    runQuant();
  }

  if (document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();
