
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


// A5 + v3.15.0: Custom Chart.js HUD Vertical Crosshair & Selection Marker Plugin
var hudCrosshairPlugin = {
  id: 'hudCrosshair',
  afterDraw: (chart) => {
    const activeEls = (chart.getActiveElements && chart.getActiveElements().length)
      ? chart.getActiveElements()
      : (chart.tooltip?._active || []);
    let selIdx = null;
    let x = null;
    if (activeEls && activeEls.length > 0 && activeEls[0]?.element) {
      selIdx = activeEls[0].index;
      x = activeEls[0].element.x;
    } else if (Number.isInteger(chart._selectedIndex) && chart.scales?.x) {
      selIdx = chart._selectedIndex;
      const px = chart.scales.x.getPixelForValue(selIdx);
      if (Number.isFinite(px)) x = px;
    }
    if (x === null || !chart.chartArea) return;

    const ctx = chart.ctx;
    const topY = chart.chartArea.top;
    const bottomY = chart.chartArea.bottom;
    const isDark = document.documentElement.classList.contains('dark');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x, bottomY);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.35)' : 'rgba(15, 23, 42, 0.28)';
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (chart._drawSelectionMarkers && Number.isInteger(selIdx)) {
      (chart.data?.datasets || []).forEach((ds, dsIdx) => {
        if (!chart.isDatasetVisible(dsIdx)) return;
        const meta = chart.getDatasetMeta(dsIdx);
        if (!meta || meta.type === 'bar') return;
        const pt = meta.data?.[selIdx];
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
        const rawVal = ds.data?.[selIdx];
        if (rawVal === null || rawVal === undefined || !Number.isFinite(Number(rawVal))) return;
        const col = Array.isArray(ds.borderColor) ? ds.borderColor[selIdx] : (ds.borderColor || '#10b981');
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.stroke();
      });
    }
    ctx.restore();
  }
};

function renderDockedChartDetail(elId, badgeText, rows, extraRightHtml = '') {
  const el = document.getElementById(elId);
  if (!el) return;
  const parts = [];
  if (badgeText) {
    parts.push(`<span class="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 text-slate-900 dark:text-white font-bold">${badgeText}</span>`);
  }
  (rows || []).forEach(r => {
    const sw = r.color
      ? `<span class="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style="background:${r.color};"></span>`
      : '';
    parts.push(`<span class="inline-flex items-center gap-1.5">${sw}<span class="text-slate-500 dark:text-slate-400">${r.label}:</span> <strong class="${r.valueClass || 'text-slate-900 dark:text-white'}">${r.value}</strong></span>`);
  });
  if (extraRightHtml) parts.push(extraRightHtml);
  mppSafeSetDom(el, parts.join(''));
}
// v3.15.1: Shared compact integer Y-axis formatters (no decimals, K for thousands, currency shown once below bottom tick)
function formatCompactYAxisCurrency(v, index, ticks, currency, showSign = false, hideMoney = false, useK = true) {
  const isBottom = Array.isArray(ticks) && ticks.length > 0
    && (ticks[0].value <= ticks[ticks.length - 1].value ? index === 0 : index === ticks.length - 1);
  const currTag = currency ? String(currency) : '';
  if (hideMoney) {
    return (isBottom && currTag) ? ['••••', currTag] : '••••';
  }
  const num = Number(v || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : (showSign && num > 0 ? '+' : '');
  const label = (useK && abs >= 1000)
    ? `${sign}${Math.round(abs / 1000).toLocaleString()}K`
    : `${sign}${Math.round(abs).toLocaleString()}`;
  return (isBottom && currTag) ? [label, currTag] : label;
}

function formatCompactYAxisPercent(v, showSign = true) {
  const n = Math.round(Number(v || 0));
  return `${(showSign && n > 0) ? '+' : ''}${n}%`;
}
// v3.17.5: Zero-Dependency Touch Pinch/Spread Zoom + Horizontal Swipe Pan (and Desktop Wheel/Drag) using True Data-Slice Viewports
function attachTimeAxisZoomPan(chart, opts = {}) {
  if (!chart || !chart.canvas) return;
  const canvas = chart.canvas;
  if (typeof canvas.addEventListener !== 'function') return;

  if (typeof canvas._cleanupTimeZoomPan === 'function') {
    canvas._cleanupTimeZoomPan();
  }

  const PER_POINT_KEYS = [
    'backgroundColor',
    'borderColor',
    'borderWidth',
    'pointBackgroundColor',
    'pointBorderColor',
    'pointRadius',
    'pointHoverRadius',
    'pointStyle',
    'pointBorderWidth'
  ];

  const snapshotDatasets = (dsList, fullLen) => (dsList || []).map(ds => {
    const snap = {
      data: Array.isArray(ds.data) ? ds.data.slice() : [],
      arrProps: {}
    };
    PER_POINT_KEYS.forEach(k => {
      if (Array.isArray(ds[k]) && ds[k].length === fullLen) {
        snap.arrProps[k] = ds[k].slice();
      }
    });
    return snap;
  });

  let fullLabels = Array.isArray(chart.data?.labels) ? chart.data.labels.slice() : [];
  let fullDatasets = snapshotDatasets(chart.data?.datasets, fullLabels.length);

  const getTotalLen = () => fullLabels.length;
  const getMinSpan = (n) => Math.min(3, Math.max(1, n - 1));
  const totalN = getTotalLen();
  const defMin = (Number.isInteger(opts.defaultMin) && totalN > 0) ? Math.max(0, Math.min(totalN - 1, opts.defaultMin)) : 0;
  const defMax = (Number.isInteger(opts.defaultMax) && totalN > 0) ? Math.max(defMin, Math.min(totalN - 1, opts.defaultMax)) : Math.max(0, totalN - 1);
  const onViewportChange = typeof opts.onViewportChange === 'function' ? opts.onViewportChange : null;
  const resetLabel = opts.resetLabel || ((defMin > 0 || defMax < totalN - 1) ? 'Reset 1Y' : 'Reset');
  const stateKey = opts.stateKey || canvas.id || '';
  if (typeof window !== 'undefined' && !window._chartZoomState) {
    window._chartZoomState = {};
  }
  const zoomStore = (typeof window !== 'undefined' && stateKey) ? window._chartZoomState : null;

  let curMin = 0;
  let curMax = Math.max(0, totalN - 1);
  chart._viewOffset = 0;
  chart._viewEnd = curMax;
  chart._fullLen = totalN;

  const getRange = () => {
    const n = getTotalLen();
    return {
      min: Math.max(0, Math.min(Math.max(0, n - 1), curMin)),
      max: Math.max(0, Math.min(Math.max(0, n - 1), curMax)),
      n
    };
  };

  const parentEl = canvas.parentElement;
  if (parentEl) {
    parentEl.querySelectorAll('.chart-zoom-reset-btn, .chart-zoom-controls').forEach(el => el.remove());
  }
  let ctrlBar = null;
  let zoomOutBtn = null;
  let zoomInBtn = null;
  let resetBtn = null;

  const zoomByFactor = (factor) => {
    const { min, max, n } = getRange();
    if (n <= 2) return;
    const minSpan = getMinSpan(n);
    const origSpan = Math.max(1, max - min);
    const newSpan = Math.max(minSpan, Math.min(n - 1, origSpan * factor));
    const ratio = (max >= n - 1) ? 1.0 : 0.5;
    const anchor = min + origSpan * ratio;
    applyRange(anchor - newSpan * ratio, anchor + newSpan * (1 - ratio), false, true);
  };

  if (parentEl && totalN > 4) {
    ctrlBar = document.createElement('div');
    ctrlBar.className = 'chart-zoom-controls absolute top-1.5 right-1.5 z-20 flex items-center gap-1 bg-slate-900/70 dark:bg-slate-900/80 backdrop-blur-sm p-0.5 rounded-lg border border-slate-600/50 shadow';

    zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.title = 'Zoom Out (show wider time range)';
    zoomOutBtn.className = 'w-5 h-5 rounded flex items-center justify-center text-white/90 hover:bg-indigo-600 text-[10px] font-bold transition disabled:opacity-35 disabled:pointer-events-none';
    mppSafeSetDom(zoomOutBtn, '<i class="fa-solid fa-minus"></i>');
    zoomOutBtn.addEventListener('click', (e) => { e.stopPropagation(); zoomByFactor(1.4); });

    zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.title = 'Zoom In (narrower time range)';
    zoomInBtn.className = 'w-5 h-5 rounded flex items-center justify-center text-white/90 hover:bg-indigo-600 text-[10px] font-bold transition disabled:opacity-35 disabled:pointer-events-none';
    mppSafeSetDom(zoomInBtn, '<i class="fa-solid fa-plus"></i>');
    zoomInBtn.addEventListener('click', (e) => { e.stopPropagation(); zoomByFactor(0.7); });

    resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'hidden px-1.5 h-5 rounded text-white text-[10px] font-semibold hover:bg-indigo-600 transition flex items-center gap-1';
    mppSafeSetDom(resetBtn, `<i class="fa-solid fa-rotate-left text-[9px]"></i> ${resetLabel}`);
    resetBtn.addEventListener('click', (e) => { e.stopPropagation(); resetZoom(); });

    ctrlBar.appendChild(resetBtn);
    ctrlBar.appendChild(zoomOutBtn);
    ctrlBar.appendChild(zoomInBtn);
    parentEl.appendChild(ctrlBar);
  }

  const syncResetButton = (showReset) => {
    const { min, max, n } = getRange();
    const minSpan = getMinSpan(n);
    if (zoomOutBtn) zoomOutBtn.disabled = (min <= 0 && max >= n - 1);
    if (zoomInBtn) zoomInBtn.disabled = ((max - min) <= minSpan);
    if (resetBtn) {
      if (showReset) resetBtn.classList.remove('hidden');
      else resetBtn.classList.add('hidden');
    }
  };

  const applyRange = (newMin, newMax, silent = false, persist = true) => {
    const n = getTotalLen();
    if (n <= 1 || !chart.data) return;
    const minSpan = getMinSpan(n);
    let lo = Math.round(newMin);
    let hi = Math.round(newMax);
    if (hi - lo < minSpan) {
      const mid = (lo + hi) / 2;
      lo = Math.round(mid - minSpan / 2);
      hi = lo + minSpan;
    }
    if (lo < 0) {
      hi = Math.min(n - 1, hi - lo);
      lo = 0;
    }
    if (hi > n - 1) {
      lo = Math.max(0, lo - (hi - (n - 1)));
      hi = n - 1;
    }

    const prevOffset = chart._viewOffset || 0;
    const prevFullSel = Number.isInteger(chart._selectedIndex) ? (prevOffset + chart._selectedIndex) : (n - 1);

    curMin = lo;
    curMax = hi;
    chart._viewOffset = lo;
    chart._viewEnd = hi;
    chart._fullLen = n;

    // Allow dynamic rebasing callbacks (benchmarks / multi-compare) to update fullDatasets before slicing
    if (onViewportChange) {
      try { onViewportChange(lo, hi, fullDatasets); } catch (_) {}
    }

    // Stop any pending Chart.js animations before slicing so stale pre-slice coordinates never overwrite visible points
    if (chart.options) chart.options.animation = false;
    if (typeof chart.stop === 'function') chart.stop();
    // True data-slice viewport: keep CategoryScale min/max undefined so Chart.js 4 never desyncs ticks & points
    if (chart.options?.scales?.x) {
      chart.options.scales.x.min = undefined;
      chart.options.scales.x.max = undefined;
    }
    chart.data.labels = fullLabels.slice(lo, hi + 1);
    (chart.data.datasets || []).forEach((ds, idx) => {
      const snap = fullDatasets[idx];
      if (!snap) return;
      ds.data = snap.data.slice(lo, hi + 1);
      Object.keys(snap.arrProps).forEach(k => {
        ds[k] = snap.arrProps[k].slice(lo, hi + 1);
      });
    });

    if (chart.options?.scales?.yVol) {
      const volDs = (chart.data?.datasets || []).find(d => d._isVolume);
      if (volDs && Array.isArray(volDs.data)) {
        let maxV = 0;
        for (let i = 0; i < volDs.data.length; i++) {
          const v = Number(volDs.data[i] || 0);
          if (v > maxV) maxV = v;
        }
        if (maxV > 0) chart.options.scales.yVol.max = maxV * 4.8;
      }
    }

    const visLen = hi - lo + 1;
    if (Number.isInteger(chart._selectedIndex)) {
      let nextVisSel = prevFullSel - lo;
      if (nextVisSel < 0 || nextVisSel >= visLen) nextVisSel = visLen - 1;
      chart._selectedIndex = nextVisSel;
    }

    const isAtDefault = (lo === defMin && hi === defMax);
    if (persist && zoomStore) {
      if (isAtDefault) {
        delete zoomStore[stateKey];
      } else {
        zoomStore[stateKey] = {
          span: Math.max(1, hi - lo),
          pinnedToRight: (hi >= n - 1),
          startLabel: fullLabels[lo] !== undefined ? String(fullLabels[lo]) : null,
          endLabel: fullLabels[hi] !== undefined ? String(fullLabels[hi]) : null
        };
      }
    }
    syncResetButton(!isAtDefault);
    if (!silent) chart.update('none');
    if (typeof chart._renderDetail === 'function' && Number.isInteger(chart._selectedIndex)) {
      try { chart._renderDetail(chart._selectedIndex); } catch (_) {}
    }
  };

  const resetZoom = () => {
    if (zoomStore) delete zoomStore[stateKey];
    applyRange(defMin, defMax, false, false);
  };

  let mode = null;
  let pinchStartDist = 0;
  let pinchStartMin = 0;
  let pinchStartMax = 0;
  let pinchAnchorRatio = 0.5;
  let panStartX = 0;
  let panStartY = 0;
  let panStartMin = 0;
  let panStartMax = 0;
  let panLocked = false;
  let lastTapTs = 0;

  const touchDist = (t0, t1) => Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

  const onTouchStart = (e) => {
    const { min, max, n } = getRange();
    if (n <= 3) return;
    if (e.touches.length === 2) {
      mode = 'pinch';
      pinchStartDist = Math.max(10, touchDist(e.touches[0], e.touches[1]));
      pinchStartMin = min;
      pinchStartMax = max;
      const rect = canvas.getBoundingClientRect();
      const midX = ((e.touches[0].clientX + e.touches[1].clientX) / 2) - rect.left;
      const area = chart.chartArea || { left: 0, right: rect.width || 1 };
      const areaW = Math.max(1, area.right - area.left);
      pinchAnchorRatio = Math.max(0, Math.min(1, (midX - area.left) / areaW));
      e.preventDefault();
    } else if (e.touches.length === 1) {
      mode = 'pan';
      panStartX = e.touches[0].clientX;
      panStartY = e.touches[0].clientY;
      panStartMin = min;
      panStartMax = max;
      panLocked = false;
    }
  };

  const onTouchMove = (e) => {
    const { n } = getRange();
    if (mode === 'pinch' && e.touches.length === 2) {
      e.preventDefault();
      const dist = Math.max(10, touchDist(e.touches[0], e.touches[1]));
      const scale = dist / pinchStartDist;
      const origSpan = Math.max(1, pinchStartMax - pinchStartMin);
      const minSpan = getMinSpan(n);
      const newSpan = Math.max(minSpan, Math.min(n - 1, origSpan / scale));
      const anchor = pinchStartMin + origSpan * pinchAnchorRatio;
      const newMin = anchor - newSpan * pinchAnchorRatio;
      applyRange(newMin, newMin + newSpan);
    } else if (mode === 'pan' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - panStartX;
      const dy = e.touches[0].clientY - panStartY;
      if (!panLocked) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          mode = null;
          return;
        }
        panLocked = true;
      }
      e.preventDefault();
      const span = panStartMax - panStartMin;
      const area = chart.chartArea || { left: 0, right: canvas.clientWidth || 300 };
      const areaW = Math.max(1, area.right - area.left);
      const shift = -Math.round((dx / areaW) * span);
      applyRange(panStartMin + shift, panStartMax + shift);
    }
  };

  const onTouchEnd = (e) => {
    if (mode === 'pan' && !panLocked && e.changedTouches && e.changedTouches.length === 1) {
      const now = Date.now();
      if (now - lastTapTs < 320) {
        const { min, max } = getRange();
        if (min !== defMin || max !== defMax) resetZoom();
        lastTapTs = 0;
      } else {
        lastTapTs = now;
      }
    }
    if (!e.touches || e.touches.length === 0) {
      mode = null;
      panLocked = false;
    }
  };

  let mousePanning = false;
  let mouseStartX = 0;
  let mouseStartMin = 0;
  let mouseStartMax = 0;

  const onWheel = (e) => {
    if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const { min, max, n } = getRange();
    if (n <= 3) return;
    e.preventDefault();
    const origSpan = Math.max(1, max - min);
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey && !e.metaKey) {
      const step = Math.sign(e.deltaX) * Math.max(1, Math.round(origSpan * 0.15));
      applyRange(min + step, max + step);
      return;
    }
    const factor = e.deltaY > 0 ? 1.18 : 0.84;
    const minSpan = getMinSpan(n);
    const newSpan = Math.max(minSpan, Math.min(n - 1, origSpan * factor));
    const rect = canvas.getBoundingClientRect();
    const area = chart.chartArea || { left: 0, right: rect.width || 1 };
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - area.left) / Math.max(1, area.right - area.left)));
    const anchor = min + origSpan * ratio;
    applyRange(anchor - newSpan * ratio, anchor + newSpan * (1 - ratio));
  };

  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    const { min, max, n } = getRange();
    if (min <= 0 && max >= n - 1) return;
    mousePanning = true;
    mouseStartX = e.clientX;
    mouseStartMin = min;
    mouseStartMax = max;
  };

  const onMouseMove = (e) => {
    if (!mousePanning) return;
    const span = mouseStartMax - mouseStartMin;
    const area = chart.chartArea || { left: 0, right: canvas.clientWidth || 300 };
    const areaW = Math.max(1, area.right - area.left);
    const shift = -Math.round(((e.clientX - mouseStartX) / areaW) * span);
    applyRange(mouseStartMin + shift, mouseStartMax + shift);
  };

  const onMouseUp = () => { mousePanning = false; };
  const onDblClick = () => {
    const { min, max } = getRange();
    if (min !== defMin || max !== defMax) resetZoom();
  };

  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: true });
  canvas.addEventListener('touchcancel', onTouchEnd, { passive: true });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('dblclick', onDblClick);

  let initMin = defMin;
  let initMax = defMax;
  let restoredFromState = false;

  if (zoomStore && zoomStore[stateKey] && totalN > 1) {
    const saved = zoomStore[stateKey];
    const lbls = fullLabels.map(l => String(l));
    const minSpan = getMinSpan(totalN);
    if (saved.pinnedToRight) {
      initMax = totalN - 1;
      initMin = Math.max(0, initMax - Math.max(minSpan, saved.span || 11));
      restoredFromState = true;
    } else if (saved.startLabel && saved.endLabel && lbls.length > 0) {
      let loIdx = lbls.findIndex(l => l >= saved.startLabel);
      let hiIdx = -1;
      for (let i = lbls.length - 1; i >= 0; i--) {
        if (lbls[i] <= saved.endLabel) { hiIdx = i; break; }
      }
      if (loIdx < 0) loIdx = 0;
      if (hiIdx < 0) hiIdx = totalN - 1;
      if (hiIdx - loIdx < minSpan) {
        hiIdx = Math.min(totalN - 1, loIdx + Math.max(minSpan, saved.span || 11));
        loIdx = Math.max(0, hiIdx - Math.max(minSpan, saved.span || 11));
      }
      initMin = loIdx;
      initMax = hiIdx;
      restoredFromState = true;
    } else if (Number.isInteger(saved.span)) {
      initMax = totalN - 1;
      initMin = Math.max(0, initMax - Math.max(minSpan, saved.span));
      restoredFromState = true;
    }
  }

  if (totalN > 1 && (restoredFromState || defMin > 0 || defMax < totalN - 1)) {
    applyRange(initMin, initMax, false, false);
  } else {
    if (onViewportChange && totalN > 0) {
      try { onViewportChange(0, totalN - 1, fullDatasets); } catch (_) {}
    }
    syncResetButton(false);
  }

  canvas._cleanupTimeZoomPan = () => {
    canvas.removeEventListener('touchstart', onTouchStart);
    canvas.removeEventListener('touchmove', onTouchMove);
    canvas.removeEventListener('touchend', onTouchEnd);
    canvas.removeEventListener('touchcancel', onTouchEnd);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('dblclick', onDblClick);
  };
  chart._applyZoomRange = applyRange;
  chart._resetZoom = resetZoom;
  chart._getZoomRange = getRange;
  chart._syncFullData = (newLabels, newDsList) => {
    if (Array.isArray(newLabels)) fullLabels = newLabels.slice();
    if (Array.isArray(newDsList)) {
      fullDatasets = snapshotDatasets(newDsList, fullLabels.length);
    }
    const { min, max } = getRange();
    applyRange(min, max, true, false);
  };
  chart._reapplyZoom = () => {
    const { min, max } = getRange();
    applyRange(min, max, true, false);
  };
}
window.attachTimeAxisZoomPan = attachTimeAxisZoomPan;


if (typeof Chart !== 'undefined' && !Chart.registry?.plugins?.get('hudCrosshair')) {
  Chart.register(hudCrosshairPlugin);
}

// v3.6.1: Global state for Benchmark Comparison Overlay & 12M Projected Dividend Calendar
var portfolioBenchmarkTicker = 'NONE';
var projectedDivMode = 'stacked';
var projectedDivTickerFilter = '';
window.setProjectedDivTickerFilter = function(sym) {
  projectedDivTickerFilter = String(sym || '').trim().toUpperCase();
  if (typeof renderProjectedDividendCalendarChart === 'function') renderProjectedDividendCalendarChart();
};
window.setPortfolioBenchmarkTicker = function(sym) {
  portfolioBenchmarkTicker = sym || 'NONE';
  if (typeof renderMonthlyHistoryChart === 'function') renderMonthlyHistoryChart();
};
window.setProjectedDivMode = function(m) {
  projectedDivMode = m || 'stacked';
  if (typeof renderProjectedDividendCalendarChart === 'function') renderProjectedDividendCalendarChart();
};

/**
 * @file charts.js
 * @module PortfolioChartsModule
 * @version 3.1.0
 * @build 20261031_1650
 * @description Chart.js controllers for:
 *   1. Dashboard "Portfolio Historical Balance & Return" (FX-normalized to Base Currency)
 *   2. Holdings & Watchlist Inline Stock Charts with SMA Overlays & 12M Log-Linear Regression Trend Channel
 *   3. Asset Allocation (FX-normalized), Monthly Dividends & P&L Breakdown charts
 */

function renderCharts() {
  if (typeof Chart === 'undefined') {
    if (typeof AppLogger !== 'undefined') {
      AppLogger.warn('Charts', 'Chart.js library is not yet available; skipping chart rendering.');
    }
    return;
  }
  const dashPane = document.getElementById('tab-content-dashboard');
  const isDashVisible = !dashPane || !dashPane.classList.contains('hidden');
  if (isDashVisible) {
    try { renderMonthlyHistoryChart(); } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderMonthlyHistoryChart failed: ${err.message}`, err); }
    try { renderAllocationChart(); } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderAllocationChart failed: ${err.message}`, err); }
    try { if (typeof renderScorecardStackedChart === 'function') renderScorecardStackedChart(); } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderScorecardStackedChart failed: ${err.message}`, err); }
    try { renderHoldingsCorrelationHeatmap(); } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderHoldingsCorrelationHeatmap failed: ${err.message}`, err); }
    try { renderMultiTickerCompareChart(); } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderMultiTickerCompareChart failed: ${err.message}`, err); }
  } else if (typeof window.markTabDirty === 'function') {
    window.markTabDirty('dashboard');
  }
  try {
    const holdingsPane = document.getElementById('tab-content-holdings');
    if (holdingsPane && !holdingsPane.classList.contains('hidden')) {
      renderInlineStockChart('holdings');
    }
  } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderInlineStockChart(holdings) failed: ${err.message}`, err); }
  try {
    const watchlistPane = document.getElementById('tab-content-watchlist');
    if (watchlistPane && !watchlistPane.classList.contains('hidden')) {
      renderInlineStockChart('watchlist');
    }
  } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderInlineStockChart(watchlist) failed: ${err.message}`, err); }
  try {
    const tradesPane = document.getElementById('tab-content-transactions');
    if (tradesPane && !tradesPane.classList.contains('hidden')) {
      renderTradesBalanceCashflowChart();
    }
  } catch (err) { if (typeof AppLogger !== 'undefined') AppLogger.error('Charts', `renderTradesBalanceCashflowChart failed: ${err.message}`, err); }
}

function computeMonthlyPortfolioSeries(rangeMonths, onlyFromEarliestActivity = false) {
  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  const heldTickers = portfolio.activeHoldings.map(h => h.ticker);
  const allTxTickers = Array.from(new Set(
    state.transactions.filter(t => t.ticker).map(t => t.ticker)
  ));
  const relevantTickers = Array.from(new Set([...heldTickers, ...allTxTickers]));

  if (relevantTickers.length === 0 && state.transactions.length === 0 && state.dividends.length === 0) {
    return null;
  }

  const monthSet = new Set();
  let hasRealHistoricalSeries = false;
  relevantTickers.forEach(t => {
    const series = state.historicalPrices[t];
    if (Array.isArray(series) && series.length > 0) {
      hasRealHistoricalSeries = true;
      series.forEach(r => {
        if (r && r.month) monthSet.add(r.month);
      });
    }
  });

  state.transactions.forEach(tx => {
    if (tx && tx.date && String(tx.date).length >= 7) {
      monthSet.add(String(tx.date).slice(0, 7));
    }
  });
  state.dividends.forEach(d => {
    if (d && d.payDate && String(d.payDate).length >= 7) {
      monthSet.add(String(d.payDate).slice(0, 7));
    }
  });

  if ((!hasRealHistoricalSeries && state.transactions.length === 0) || monthSet.size === 0) {
    return null;
  }

  const allMonths = Array.from(monthSet).filter(Boolean).sort();
  if (allMonths.length === 0) return null;

  const txMonths = state.transactions
    .filter(tx => tx.date)
    .map(tx => String(tx.date).slice(0, 7))
    .sort();
  const divMonths = state.dividends
    .filter(d => d.payDate)
    .map(d => String(d.payDate).slice(0, 7))
    .sort();
  const earliestTxMonth = txMonths.length > 0 ? txMonths[0] : null;
  const activityMonths = [...txMonths, ...divMonths].sort();
  const earliestActivityMonth = activityMonths.length > 0 ? activityMonths[0] : earliestTxMonth;

  const fullRecords = [];

  const sortedTx = [...state.transactions].sort((a, b) => new Date(a.date) - new Date(b.date));
  const sortedDiv = [...state.dividends].sort((a, b) => new Date(a.payDate) - new Date(b.payDate));

  const histByTicker = {};
  const histCursor = {};
  relevantTickers.forEach(t => {
    const arr = Array.isArray(state.historicalPrices[t]) ? state.historicalPrices[t] : [];
    const byMonth = new Map();
    arr.forEach(bar => {
      if (bar && bar.month) byMonth.set(bar.month, bar);
    });
    histByTicker[t] = { arr, byMonth };
    histCursor[t] = 0;
  });

  const resolveBarForMonth = (ticker, monthStr) => {
    const entry = histByTicker[ticker];
    if (!entry || entry.arr.length === 0) return null;
    if (entry.byMonth.has(monthStr)) return entry.byMonth.get(monthStr);
    const arr = entry.arr;
    let idx = histCursor[ticker] || 0;
    while (idx + 1 < arr.length && arr[idx + 1].month <= monthStr) {
      idx++;
    }
    while (idx > 0 && arr[idx].month > monthStr) {
      idx--;
    }
    histCursor[ticker] = idx;
    return arr[idx].month <= monthStr ? arr[idx] : arr[0];
  };

  let txPtr = 0;
  let divPtr = 0;
  let runningCash = Fin.round(state.initialCash || 0, 2);
  let runningRealized = 0;
  let runningDividends = 0;
  let runningDividendsNoTx = 0;
  let divNoTxPtr = 0;
  const posMap = {};

  allMonths.forEach((monthStr, monthIdx) => {
    const isLatestMonth = (monthIdx === allMonths.length - 1);
    const hasTxUpToMonth = Boolean(earliestTxMonth && monthStr >= earliestTxMonth);

    let monthMarketVal = 0;
    let monthCostBasis = 0;
    let monthCash = 0;
    let cumRealized = 0;
    let cumDividends = 0;

    let monthDepositInflow = 0;
    let monthDividendInflow = 0;
    let monthSellInflow = 0;
    let monthBuyOutflow = 0;
    let monthWithdrawOutflow = 0;

    if (hasTxUpToMonth) {
      while (txPtr < sortedTx.length && (sortedTx[txPtr].date || '').slice(0, 7) <= monthStr) {
        const tx = sortedTx[txPtr++];
        const txMonth = (tx.date || '').slice(0, 7);
        const isCurrentMonthTx = (txMonth === monthStr);
        const fees = Fin.round(tx.fees || 0, 2);
        const shares = Fin.round(tx.shares || 0, 4);
        const price = Fin.round(tx.price || 0, 4);
        const tCurr = state.prices[tx.ticker]?.currency || state.fundamentals[tx.ticker]?.currency || MarketAPI.getStaticProfile(tx.ticker).currency || baseCurr;

        if (tx.type === 'DEPOSIT') {
          const depAmt = Fin.round(tx.amount || 0, 2);
          runningCash = Fin.round(runningCash + depAmt, 2);
          if (isCurrentMonthTx && depAmt > 0) {
            monthDepositInflow = Fin.round(monthDepositInflow + depAmt, 2);
          }
        } else if (tx.type === 'WITHDRAW') {
          const wdrAmt = Fin.round(tx.amount || 0, 2);
          runningCash = Fin.round(runningCash - wdrAmt, 2);
          if (isCurrentMonthTx && wdrAmt > 0) {
            monthWithdrawOutflow = Fin.round(monthWithdrawOutflow + wdrAmt, 2);
          }
        } else if (tx.type === 'BUY') {
          const outlayNative = Fin.round(shares * price + fees, 2);
          const outlayBase = Fin.convertCurrency(outlayNative, tCurr, baseCurr);
          runningCash = Fin.round(runningCash - outlayBase, 2);
          if (isCurrentMonthTx && outlayBase > 0) {
            monthBuyOutflow = Fin.round(monthBuyOutflow + outlayBase, 2);
          }
          if (!posMap[tx.ticker]) posMap[tx.ticker] = { shares: 0, costNative: 0, avgNative: 0, currency: tCurr };
          posMap[tx.ticker].shares = Fin.round(posMap[tx.ticker].shares + shares, 4);
          posMap[tx.ticker].costNative = Fin.round(posMap[tx.ticker].costNative + outlayNative, 2);
          posMap[tx.ticker].avgNative = posMap[tx.ticker].shares > 0 ? posMap[tx.ticker].costNative / posMap[tx.ticker].shares : 0;
        } else if (tx.type === 'DRIP') {
          const dripVal = Fin.round(shares * price, 2);
          if (!posMap[tx.ticker]) posMap[tx.ticker] = { shares: 0, costNative: 0, avgNative: 0, currency: tCurr };
          posMap[tx.ticker].shares = Fin.round(posMap[tx.ticker].shares + shares, 4);
          posMap[tx.ticker].costNative = Fin.round(posMap[tx.ticker].costNative + dripVal, 2);
          posMap[tx.ticker].avgNative = posMap[tx.ticker].shares > 0 ? posMap[tx.ticker].costNative / posMap[tx.ticker].shares : 0;
        } else if (tx.type === 'SELL') {
          const netProceedsNative = Fin.round(shares * price - fees, 2);
          const netProceedsBase = Fin.convertCurrency(netProceedsNative, tCurr, baseCurr);
          runningCash = Fin.round(runningCash + netProceedsBase, 2);
          if (isCurrentMonthTx && netProceedsBase > 0) {
            monthSellInflow = Fin.round(monthSellInflow + netProceedsBase, 2);
          }
          if (!posMap[tx.ticker]) posMap[tx.ticker] = { shares: 0, costNative: 0, avgNative: 0, currency: tCurr };
          const soldCostNative = Fin.round(shares * posMap[tx.ticker].avgNative, 2);
          runningRealized = Fin.round(runningRealized + Fin.convertCurrency(netProceedsNative - soldCostNative, tCurr, baseCurr), 2);
          posMap[tx.ticker].shares = Fin.round(posMap[tx.ticker].shares - shares, 4);
          posMap[tx.ticker].costNative = Fin.round(posMap[tx.ticker].costNative - soldCostNative, 2);
          if (posMap[tx.ticker].shares <= 0.0001) {
            posMap[tx.ticker] = { shares: 0, costNative: 0, avgNative: 0, currency: tCurr };
          } else {
            posMap[tx.ticker].avgNative = posMap[tx.ticker].costNative / posMap[tx.ticker].shares;
          }
        }
      }

      while (divPtr < sortedDiv.length && (sortedDiv[divPtr].payDate || '').slice(0, 7) <= monthStr) {
        const d = sortedDiv[divPtr++];
        const divMonth = (d.payDate || '').slice(0, 7);
        const isCurrentMonthDiv = (divMonth === monthStr);
        const dCurr = d.currency || state.prices[d.ticker]?.currency || MarketAPI.getStaticProfile(d.ticker).currency || baseCurr;
        const amtBase = Fin.convertCurrency(d.totalAmount || 0, dCurr, baseCurr);
        runningDividends = Fin.round(runningDividends + amtBase, 2);
        if (!d.isDrip) {
          runningCash = Fin.round(runningCash + amtBase, 2);
          if (isCurrentMonthDiv && amtBase > 0) {
            monthDividendInflow = Fin.round(monthDividendInflow + amtBase, 2);
          }
        }
      }

      monthCash = runningCash;
      cumRealized = runningRealized;
      cumDividends = runningDividends;

      Object.keys(posMap).forEach(ticker => {
        const p = posMap[ticker];
        if (p.shares > 0.0001) {
          let closePrice = state.prices[ticker]?.price || p.avgNative;
          const refBar = resolveBarForMonth(ticker, monthStr);
          if (refBar) {
            closePrice = Number(refBar.rawClose ?? refBar.close);
          }
          const liveTickerPx = Number(state.prices[ticker]?.price);
          if (isLatestMonth && Number.isFinite(liveTickerPx) && liveTickerPx > 0) {
            closePrice = liveTickerPx;
          }
          monthMarketVal += Fin.convertCurrency(p.shares * closePrice, p.currency, baseCurr);
          monthCostBasis += Fin.convertCurrency(p.costNative, p.currency, baseCurr);
        }
      });
    } else {
      monthCash = Math.max(0, portfolio.cashBalance);
      portfolio.activeHoldings.forEach(h => {
        let closePrice = h.currentPrice;
        const refBar = resolveBarForMonth(h.ticker, monthStr);
        if (refBar) {
          closePrice = refBar.close;
        }
        monthMarketVal += Fin.convertCurrency(h.shares * closePrice, h.currency, baseCurr);
        monthCostBasis += h.costBasisBase;
      });
      while (divNoTxPtr < sortedDiv.length && (sortedDiv[divNoTxPtr].payDate || '').slice(0, 7) <= monthStr) {
        const d = sortedDiv[divNoTxPtr++];
        const divMonth = (d.payDate || '').slice(0, 7);
        const isCurrentMonthDiv = (divMonth === monthStr);
        const dCurr = d.currency || state.prices[d.ticker]?.currency || MarketAPI.getStaticProfile(d.ticker).currency || baseCurr;
        const amtBase = Fin.convertCurrency(d.totalAmount || 0, dCurr, baseCurr);
        runningDividendsNoTx = Fin.round(runningDividendsNoTx + amtBase, 2);
        if (!d.isDrip && isCurrentMonthDiv && amtBase > 0) {
          monthDividendInflow = Fin.round(monthDividendInflow + amtBase, 2);
        }
      }
      cumDividends = runningDividendsNoTx;
      cumRealized = portfolio.totalRealizedPnL || 0;
    }

    const clampedCash = Fin.round(Math.max(0, monthCash), 2);
    const roundedMv = Fin.round(monthMarketVal, 2);
    const totalBalance = Fin.round(roundedMv + clampedCash, 2);
    const unrealized = Fin.round(roundedMv - monthCostBasis, 2);
    const accumReturnDollar = Fin.round(unrealized + cumRealized + cumDividends, 2);
    const accumReturnPct = monthCostBasis > 0 ? Fin.round((accumReturnDollar / monthCostBasis) * 100, 2) : 0;

    fullRecords.push({
      month: monthStr,
      balance: totalBalance,
      cashBalance: clampedCash,
      holdingsValue: roundedMv,
      costBasis: Fin.round(monthCostBasis + clampedCash, 2),
      accumReturnDollar,
      accumReturnPct,
      inflowDeposit: monthDepositInflow,
      inflowDividend: monthDividendInflow,
      inflowSell: monthSellInflow,
      outflowBuy: monthBuyOutflow,
      outflowWithdraw: monthWithdrawOutflow
    });
  });

  let filteredRecords = fullRecords;
  const startMonthBound = earliestTxMonth || earliestActivityMonth;
  if (onlyFromEarliestActivity && startMonthBound) {
    const activeFiltered = fullRecords.filter(r => r.month >= startMonthBound);
    if (activeFiltered.length > 0) {
      filteredRecords = activeFiltered;
    }
  }
  const sliced = (rangeMonths >= 120) ? filteredRecords : filteredRecords.slice(-rangeMonths);

  return {
    labels: sliced.map(r => r.month),
    balanceSeries: sliced.map(r => r.balance),
    cashBalanceSeries: sliced.map(r => r.cashBalance),
    holdingsValueSeries: sliced.map(r => r.holdingsValue),
    costBasisSeries: sliced.map(r => r.costBasis),
    accumReturnDollarSeries: sliced.map(r => r.accumReturnDollar),
    accumReturnPctSeries: sliced.map(r => r.accumReturnPct),
    inflowDepositsSeries: sliced.map(r => r.inflowDeposit),
    inflowDividendsSeries: sliced.map(r => r.inflowDividend),
    inflowSellsSeries: sliced.map(r => r.inflowSell),
    outflowBuysSeries: sliced.map(r => r.outflowBuy),
    outflowWithdrawalsSeries: sliced.map(r => r.outflowWithdraw)
  };
}


function computeBenchmarkReturnSeries(benchTicker, labels, startOffsetPct = 0) {
  if (!benchTicker || benchTicker === 'NONE' || !Array.isArray(labels) || labels.length === 0) return null;
  const sym = MarketAPI.normalizeTicker(benchTicker);
  const hist = state?.historicalPrices?.[sym] || [];
  const priceMap = {};
  hist.forEach(bar => {
    const m = String(bar.date || bar.month || '').slice(0, 7);
    const p = Number(bar.rawClose ?? bar.close ?? bar.adjClose ?? 0);
    if (m && p > 0) priceMap[m] = p;
  });
  const liveP = Number(state?.prices?.[sym]?.price || 0);
  if (liveP > 0 && labels.length > 0) {
    priceMap[labels[labels.length - 1]] = liveP;
  }
  const offset = Number.isFinite(Number(startOffsetPct)) ? Number(startOffsetPct) : 0;
  let basePrice = null;
  let lastKnown = null;
  // Seed lastKnown from the latest benchmark bar <= labels[0] so the benchmark starts at labels[0] with zero gap
  const firstLabel = labels[0];
  const sortedBenchMonths = Object.keys(priceMap).sort();
  for (let i = 0; i < sortedBenchMonths.length; i++) {
    if (sortedBenchMonths[i] <= firstLabel) {
      lastKnown = priceMap[sortedBenchMonths[i]];
    } else {
      break;
    }
  }
  const out = labels.map(m => {
    if (priceMap[m] > 0) lastKnown = priceMap[m];
    if (basePrice === null && lastKnown > 0) basePrice = lastKnown;
    if (basePrice > 0 && lastKnown > 0) {
      const relPct = ((lastKnown - basePrice) / basePrice) * 100;
      return Fin.round(offset + relPct, 2);
    }
    return null;
  });
  return out.some(v => v !== null) ? out : null;
}

function renderDashboardRiskStrip(seriesData) {
  const maxDdEl = document.getElementById('risk-stat-maxdd');
  const maxDdSubEl = document.getElementById('risk-stat-maxdd-sub');
  const volEl = document.getElementById('risk-stat-vol');
  const sharpeEl = document.getElementById('risk-stat-sharpe');
  const sharpeSubEl = document.getElementById('risk-stat-sharpe-sub');
  const top3El = document.getElementById('risk-stat-top3');
  const top3SubEl = document.getElementById('risk-stat-top3-sub');
  const fxEl = document.getElementById('risk-stat-fx');
  const fxSubEl = document.getElementById('risk-stat-fx-sub');

  const retPctArr = Array.isArray(seriesData?.accumReturnPctSeries) ? seriesData.accumReturnPctSeries : [];
  if (retPctArr.length >= 2) {
    const wealth = retPctArr.map(r => Math.max(0.01, 1 + (Number(r) || 0) / 100));
    let peak = wealth[0];
    let maxDd = 0;
    const monthlyRets = [];
    for (let i = 0; i < wealth.length; i++) {
      if (wealth[i] > peak) peak = wealth[i];
      const dd = peak > 0 ? ((wealth[i] - peak) / peak) * 100 : 0;
      if (dd < maxDd) maxDd = dd;
      if (i > 0 && wealth[i - 1] > 0) {
        monthlyRets.push((wealth[i] - wealth[i - 1]) / wealth[i - 1]);
      }
    }
    if (maxDdEl) maxDdEl.textContent = `${Fin.round(maxDd, 2).toFixed(2)}%`;
    if (maxDdSubEl) maxDdSubEl.textContent = `${retPctArr.length}M window`;

    if (monthlyRets.length >= 2) {
      const meanM = monthlyRets.reduce((a, b) => a + b, 0) / monthlyRets.length;
      const variance = monthlyRets.reduce((s, r) => s + (r - meanM) ** 2, 0) / (monthlyRets.length - 1);
      const annVolPct = Math.sqrt(Math.max(0, variance)) * Math.sqrt(12) * 100;
      const annRetPct = meanM * 12 * 100;
      const rfPct = Number(state?.settings?.riskFreeRatePct ?? 4.0);
      const sharpe = annVolPct > 0.1 ? (annRetPct - rfPct) / annVolPct : null;

      if (volEl) volEl.textContent = `${Fin.round(annVolPct, 2).toFixed(2)}%`;
      if (sharpeEl) {
        sharpeEl.textContent = sharpe !== null ? sharpe.toFixed(2) : '—';
        sharpeEl.className = `text-base sm:text-lg font-bold num-font mt-0.5 ${sharpe === null ? 'text-slate-400' : (sharpe >= 1.0 ? 'text-emerald-500' : (sharpe >= 0.4 ? 'text-amber-500' : 'text-rose-500'))}`;
      }
      if (sharpeSubEl) sharpeSubEl.textContent = `Rf ${rfPct.toFixed(1)}%`;
    }
  }

  // Top-3 Concentration %
  const active = (portfolio?.activeHoldings || []).slice().sort((a, b) => (b.marketValueBase || 0) - (a.marketValueBase || 0));
  const totMv = Number(portfolio?.totalStockMarketValue || 0);
  if (active.length > 0 && totMv > 0) {
    const top3 = active.slice(0, 3);
    const top3Sum = top3.reduce((s, h) => s + Number(h.marketValueBase || 0), 0);
    const top3Pct = Fin.round((top3Sum / totMv) * 100, 1);
    if (top3El) top3El.textContent = `${top3Pct.toFixed(1)}%`;
    if (top3SubEl) top3SubEl.textContent = top3.map(h => h.ticker).join(' · ');
  } else {
    if (top3El) top3El.textContent = '—';
    if (top3SubEl) top3SubEl.textContent = 'No active positions';
  }

  // Live FX Rates
  const fxUsd = Number(state?.settings?.fxUsdHkd || 7.8453);
  const fxGbp = Number(state?.settings?.fxGbpHkd || (fxUsd * Number(state?.settings?.fxGbpUsd || 1.275)));
  if (fxEl) fxEl.textContent = `USD ${fxUsd.toFixed(3)} · GBP ${fxGbp.toFixed(2)}`;
  if (fxSubEl) {
    if (state?.settings?._userCustomFx) {
      fxSubEl.textContent = 'Manual FX override';
    } else if (state?.settings?.lastFxUpdate) {
      const dt = new Date(state.settings.lastFxUpdate);
      fxSubEl.textContent = `Synced ${dt.toLocaleDateString()} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    } else {
      fxSubEl.textContent = 'Auto-synced daily';
    }
  }
}
window.renderDashboardRiskStrip = renderDashboardRiskStrip;

function renderMonthlyHistoryChart() {
  const ctx = document.getElementById('chart-monthly-history');
  const emptyOverlay = document.getElementById('chart-history-empty');
  const emptyText = document.getElementById('chart-history-empty-text');
  const subtitle = document.getElementById('historical-chart-subtitle');
  const metricSummaryBadge = document.getElementById('portfolio-history-metric-badge');
  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';

  if (!ctx) return;

  const isDark = document.documentElement.classList.contains('dark');
  const isMobile = DeviceDetector.profile.effectiveMode === 'mobile';

  const seriesData = computeMonthlyPortfolioSeries(180, true);
  if (!seriesData || seriesData.labels.length === 0 || (portfolio.activeHoldings.length === 0 && state.transactions.length === 0)) {
    if (charts.monthlyHistory) {
      charts.monthlyHistory.destroy();
      charts.monthlyHistory = null;
    }
    if (emptyOverlay) emptyOverlay.classList.remove('hidden');
    if (emptyText) {
      if (portfolio.activeHoldings.length > 0 || state.transactions.length > 0) {
        emptyText.textContent = 'No historical monthly price data available yet. Click "Sync" to run the GitHub Python workflow and load historical_prices.json.';
      } else {
        emptyText.textContent = 'Record a stock trade and click "Sync" to load historical_prices.json and view your monthly portfolio balance and return.';
      }
    }
    if (metricSummaryBadge) metricSummaryBadge.textContent = 'No Historical Data';
    return;
  }

  if (emptyOverlay) emptyOverlay.classList.add('hidden');

  const {
    labels,
    balanceSeries,
    costBasisSeries,
    accumReturnDollarSeries,
    accumReturnPctSeries
  } = seriesData;
  try { renderDashboardRiskStrip(seriesData); } catch (_) {}
  const mhDefaultMin = Math.max(0, labels.length - 12);
  const mhDefaultMax = Math.max(0, labels.length - 1);
  const baseFullBench = (portfolioBenchmarkTicker && portfolioBenchmarkTicker !== 'NONE')
    ? computeBenchmarkReturnSeries(portfolioBenchmarkTicker, labels, 0)
    : null;
  const computeAlignedBench = (loIdx) => {
    if (!baseFullBench || !labels.length) return null;
    const i = Math.max(0, Math.min(labels.length - 1, loIdx || 0));
    const startPct = Number(accumReturnPctSeries[i] || 0);
    let anchor = baseFullBench[i];
    if (anchor === null || anchor === undefined) {
      for (let k = i; k < baseFullBench.length; k++) {
        if (baseFullBench[k] !== null && baseFullBench[k] !== undefined) { anchor = baseFullBench[k]; break; }
      }
    }
    if (anchor === null || anchor === undefined) return baseFullBench;
    const offset = startPct - anchor;
    return baseFullBench.map(v => (v !== null && v !== undefined ? Fin.round(v + offset, 2) : null));
  };
  const benchSeries = computeAlignedBench(mhDefaultMin);

  const latestBalance = balanceSeries[balanceSeries.length - 1] || 0;
  const latestReturnDollar = accumReturnDollarSeries[accumReturnDollarSeries.length - 1] || 0;
  const latestReturnPct = accumReturnPctSeries[accumReturnPctSeries.length - 1] || 0;
  const hideMoney = Fin.isPrivacyMode();
  const existingChart = charts.monthlyHistory;

  if (hideMoney) {
    if (subtitle) {
      subtitle.textContent = `Monthly Accumulative Total Return (%) including Unrealized Gains, Realized P&L & Dividends (${labels.length} months • Monetary Values Hidden)`;
    }
    if (metricSummaryBadge) {
      const signColor = latestReturnPct >= 0
        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30';
      metricSummaryBadge.className = `text-xs font-mono font-bold px-2.5 py-1 rounded-lg border ${signColor}`;
      metricSummaryBadge.textContent = `Total Return: ${Fin.percent(latestReturnPct, true)}`;
    }

    const isPositiveEnd = latestReturnPct >= 0;
    const lineColor = isPositiveEnd ? '#10b981' : '#f43f5e';
    const fillColor = isPositiveEnd ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)';
    const sig = JSON.stringify({ mode: 'privacy', range: historyRangeMonths, isDark, baseCurr, labelsLen: labels.length, bench: benchSeries ? portfolioBenchmarkTicker : 'NONE' });

    const expectedPrivDs = benchSeries ? 2 : 1;
    if (existingChart && existingChart._renderSig === sig && existingChart.data?.datasets?.length === expectedPrivDs) {
      existingChart.data.datasets[0].borderColor = lineColor;
      existingChart.data.datasets[0].backgroundColor = fillColor;
      existingChart.data.datasets[0].pointBackgroundColor = lineColor;
      const curLo = typeof existingChart._getZoomRange === 'function' ? existingChart._getZoomRange().min : mhDefaultMin;
      const dsUpdate = [{ data: accumReturnPctSeries }];
      if (benchSeries && existingChart.data.datasets[1]) {
        dsUpdate.push({ data: computeAlignedBench(curLo) || benchSeries });
      }
      if (typeof existingChart._syncFullData === 'function') {
        existingChart._syncFullData(labels, dsUpdate);
      } else {
        existingChart.data.labels = labels;
        existingChart.data.datasets[0].data = accumReturnPctSeries;
        if (dsUpdate[1]) existingChart.data.datasets[1].data = dsUpdate[1].data;
      }
      existingChart.update('none');
      if (typeof existingChart._renderDetail === 'function') {
        const visLast = Math.max(0, (existingChart.data.labels?.length || 1) - 1);
        existingChart._selectedIndex = Math.min(existingChart._selectedIndex ?? visLast, visLast);
        existingChart._renderDetail(existingChart._selectedIndex);
      }
      return;
    }
    if (existingChart) existingChart.destroy();

    charts.monthlyHistory = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Accumulative Return (%)',
            data: accumReturnPctSeries,
            borderColor: lineColor,
            backgroundColor: fillColor,
            borderWidth: 1.75,
            fill: {
              target: 'origin',
              above: 'rgba(16, 185, 129, 0.16)',
              below: 'rgba(249, 115, 22, 0.22)'
            },
            tension: 0.32,
            pointRadius: isMobile ? 1.2 : 2.2,
            pointHoverRadius: 4.5,
            pointBackgroundColor: lineColor
          },
          ...(benchSeries ? [{
            label: `Benchmark ${portfolioBenchmarkTicker} (%)`,
            data: benchSeries,
            borderColor: '#f59e0b',
            borderDash: [5, 4],
            borderWidth: 1.5,
            fill: false,
            tension: 0.3,
            pointRadius: 0,
            pointHoverRadius: 3.5
          }] : [])
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
      animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
            ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: isMobile ? 9 : 10 }, maxTicksLimit: isMobile ? 6 : 12 }
          },
          y: {
            position: 'left',
            grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
            ticks: {
              color: isDark ? '#94a3b8' : '#64748b',
              font: { size: isMobile ? 9 : 10 },
              precision: 0,
              callback: (v) => formatCompactYAxisPercent(v, true)
            }
          }
        },
        plugins: {
          legend: {
            labels: { color: isDark ? '#cbd5e1' : '#334155', font: { size: 11 } }
          },
          tooltip: {
            enabled: false,
            external: (context) => {
              const items = context?.tooltip?.dataPoints;
              if (!items || !items.length) return;
              const idx = items[0].dataIndex;
              const ch = context.chart;
              ch._selectedIndex = idx;
              if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
            }
          }
        },
        onClick: (evt, activeEls, ch) => {
          if (activeEls && activeEls.length > 0) {
            const idx = activeEls[0].index;
            ch._selectedIndex = idx;
            if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
            ch.draw();
          }
        }
      }
    });
    const renderMhPrivDetail = (idx) => {
      const ch = charts.monthlyHistory;
      if (!ch) return;
      const curLabels = ch.data.labels || [];
      if (!curLabels.length) return;
      const i = Math.max(0, Math.min(curLabels.length - 1, idx));
      const rows = (ch.data.datasets || []).map(ds => {
        const v = ds.data?.[i];
        if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
        return { label: ds.label, value: Fin.percent(v, true), color: ds.borderColor, valueClass: Number(v) >= 0 ? 'text-emerald-500' : 'text-rose-500' };
      }).filter(Boolean);
      renderDockedChartDetail('monthly-history-detail', curLabels[i], rows);
    };
    charts.monthlyHistory._renderSig = sig;
    charts.monthlyHistory._drawSelectionMarkers = true;
    charts.monthlyHistory._renderDetail = renderMhPrivDetail;
    charts.monthlyHistory._selectedIndex = labels.length - 1;
    renderMhPrivDetail(labels.length - 1);
    attachTimeAxisZoomPan(charts.monthlyHistory, {
      defaultMin: mhDefaultMin,
      defaultMax: mhDefaultMax,
      onViewportChange: (lo, hi, fullDs) => {
        if (baseFullBench && fullDs?.[1]) {
          const aligned = computeAlignedBench(lo);
          if (aligned) fullDs[1].data = aligned;
        }
      }
    });
    return;
  }

  if (portfolioHistoryMode === 'return') {
    if (subtitle) {
      subtitle.textContent = `Monthly Accumulative Total Return (${baseCurr} & %) including Unrealized Gains, Realized P&L & Dividends (${labels.length} months)`;
    }
    if (metricSummaryBadge) {
      const signColor = latestReturnDollar >= 0
        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30';
      metricSummaryBadge.className = `text-xs font-mono font-bold px-2.5 py-1 rounded-lg border ${signColor}`;
      metricSummaryBadge.textContent = `Total Return: ${Fin.currency(latestReturnDollar, true, baseCurr)} (${Fin.percent(latestReturnPct, true)})`;
    }

    const isPositiveEnd = latestReturnDollar >= 0;
    const lineColor = isPositiveEnd ? '#10b981' : '#f43f5e';
    const fillColor = isPositiveEnd ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)';
    const sig = JSON.stringify({ mode: 'return', range: historyRangeMonths, isDark, baseCurr, labelsLen: labels.length, bench: benchSeries ? portfolioBenchmarkTicker : 'NONE' });

    const expectedRetDs = benchSeries ? 3 : 2;
    if (existingChart && existingChart._renderSig === sig && existingChart.data?.datasets?.length === expectedRetDs) {
      existingChart.data.datasets[0].borderColor = lineColor;
      existingChart.data.datasets[0].backgroundColor = fillColor;
      existingChart.data.datasets[0].pointBackgroundColor = lineColor;
      const curLo = typeof existingChart._getZoomRange === 'function' ? existingChart._getZoomRange().min : mhDefaultMin;
      const dsUpdate = [{ data: accumReturnDollarSeries }, { data: accumReturnPctSeries }];
      if (benchSeries && existingChart.data.datasets[2]) {
        dsUpdate.push({ data: computeAlignedBench(curLo) || benchSeries });
      }
      if (typeof existingChart._syncFullData === 'function') {
        existingChart._syncFullData(labels, dsUpdate);
      } else {
        existingChart.data.labels = labels;
        existingChart.data.datasets[0].data = accumReturnDollarSeries;
        existingChart.data.datasets[1].data = accumReturnPctSeries;
        if (dsUpdate[2]) existingChart.data.datasets[2].data = dsUpdate[2].data;
      }
      existingChart.update('none');
      return;
    }
    if (existingChart) existingChart.destroy();

    charts.monthlyHistory = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `Accumulative Total Return (${baseCurr})`,
            data: accumReturnDollarSeries,
            borderColor: lineColor,
            backgroundColor: fillColor,
            borderWidth: 1.75,
            fill: {
              target: 'origin',
              above: 'rgba(16, 185, 129, 0.16)',
              below: 'rgba(249, 115, 22, 0.22)'
            },
            tension: 0.32,
            pointRadius: isMobile ? 1.2 : 2.2,
            pointHoverRadius: 4.5,
            pointBackgroundColor: lineColor,
            yAxisID: 'y'
          },
          {
            label: 'Accumulative Return (%)',
            data: accumReturnPctSeries,
            borderColor: '#6366f1',
            borderDash: [4, 4],
            borderWidth: 1.5,
            fill: false,
            tension: 0.32,
            pointRadius: 0,
            pointHoverRadius: 3.5,
            yAxisID: 'y1'
          },
          ...(benchSeries ? [{
            label: `Benchmark ${portfolioBenchmarkTicker} (%)`,
            data: benchSeries,
            borderColor: '#f59e0b',
            borderDash: [5, 4],
            borderWidth: 1.5,
            fill: false,
            tension: 0.3,
            pointRadius: 0,
            pointHoverRadius: 3.5,
            yAxisID: 'y1'
          }] : [])
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
      animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
            ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: isMobile ? 9 : 10 }, maxTicksLimit: isMobile ? 6 : 12 }
          },
          y: {
            position: 'left',
            grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
            ticks: {
              color: isDark ? '#94a3b8' : '#64748b',
              font: { size: isMobile ? 9 : 10 },
              precision: 0,
              callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, baseCurr, true, false)
            }
          },
          y1: {
            position: 'right',
            grid: { drawOnChartArea: false },
            ticks: {
              color: '#6366f1',
              font: { size: isMobile ? 9 : 10 },
              precision: 0,
              callback: (v) => formatCompactYAxisPercent(v, true)
            }
          }
        },
        plugins: {
          legend: {
            labels: { color: isDark ? '#cbd5e1' : '#334155', font: { size: 11 } }
          },
          tooltip: {
            enabled: false,
            external: (context) => {
              const items = context?.tooltip?.dataPoints;
              if (!items || !items.length) return;
              const idx = items[0].dataIndex;
              const ch = context.chart;
              ch._selectedIndex = idx;
              if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
            }
          }
        },
        onClick: (evt, activeEls, ch) => {
          if (activeEls && activeEls.length > 0) {
            const idx = activeEls[0].index;
            ch._selectedIndex = idx;
            if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
            ch.draw();
          }
        }
      }
    });
    const renderMhReturnDetail = (idx) => {
      const ch = charts.monthlyHistory;
      if (!ch) return;
      const curLabels = ch.data.labels || [];
      if (!curLabels.length) return;
      const i = Math.max(0, Math.min(curLabels.length - 1, idx));
      const rows = (ch.data.datasets || []).map(ds => {
        const v = ds.data?.[i];
        if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
        const isPct = ds.yAxisID === 'y1';
        const valStr = isPct ? Fin.percent(v, true) : (Fin.isPrivacyMode() ? '••••••' : Fin.currency(v, true, baseCurr));
        const valCls = Number(v) >= 0 ? 'text-emerald-500' : 'text-rose-500';
        return { label: ds.label.replace(/\s*\([^)]*\)$/, ''), value: valStr, color: ds.borderColor, valueClass: valCls };
      }).filter(Boolean);
      renderDockedChartDetail('monthly-history-detail', curLabels[i], rows);
    };
    charts.monthlyHistory._renderSig = sig;
    charts.monthlyHistory._drawSelectionMarkers = true;
    charts.monthlyHistory._renderDetail = renderMhReturnDetail;
    charts.monthlyHistory._selectedIndex = labels.length - 1;
    renderMhReturnDetail(labels.length - 1);
    attachTimeAxisZoomPan(charts.monthlyHistory, {
      defaultMin: mhDefaultMin,
      defaultMax: mhDefaultMax,
      onViewportChange: (lo, hi, fullDs) => {
        if (baseFullBench && fullDs?.[2]) {
          const aligned = computeAlignedBench(lo);
          if (aligned) fullDs[2].data = aligned;
        }
      }
    });
    return;
  }

  if (subtitle) {
    subtitle.textContent = `Monthly Portfolio Balance vs. Invested Capital (${baseCurr}) across ${labels.length} months`;
  }
  if (metricSummaryBadge) {
    metricSummaryBadge.className = 'text-xs font-mono font-bold px-2.5 py-1 rounded-lg border bg-brand-500/10 text-brand-600 dark:text-brand-400 border-brand-500/30';
    metricSummaryBadge.textContent = `Balance: ${Fin.currency(latestBalance, false, baseCurr)}`;
  }

  const sig = JSON.stringify({ mode: 'balance', range: historyRangeMonths, isDark, baseCurr, labelsLen: labels.length });
  if (existingChart && existingChart._renderSig === sig && existingChart.data?.datasets?.length === 2) {
    if (typeof existingChart._syncFullData === 'function') {
      existingChart._syncFullData(labels, [{ data: balanceSeries }, { data: costBasisSeries }]);
    } else {
      existingChart.data.labels = labels;
      existingChart.data.datasets[0].data = balanceSeries;
      existingChart.data.datasets[1].data = costBasisSeries;
    }
    existingChart.update('none');
    return;
  }
  if (existingChart) existingChart.destroy();

  charts.monthlyHistory = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: `Monthly Portfolio Balance (${baseCurr})`,
          data: balanceSeries,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.14)',
          borderWidth: 1.75,
          fill: true,
          tension: 0.32,
          pointRadius: isMobile ? 1.2 : 2.2,
          pointHoverRadius: 4.5,
          pointBackgroundColor: '#10b981'
        },
        {
          label: `Invested Capital & Cash Basis (${baseCurr})`,
          data: costBasisSeries,
          borderColor: '#f59e0b',
          borderDash: [5, 5],
          borderWidth: 1.5,
          fill: false,
          tension: 0.2,
          pointRadius: 0,
          pointHoverRadius: 3.5
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
          ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: isMobile ? 9 : 10 }, maxTicksLimit: isMobile ? 6 : 12 }
        },
        y: {
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: isMobile ? 9 : 10 },
            precision: 0,
            callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, baseCurr, false, false)
          }
        }
      },
      plugins: {
        legend: {
          labels: { color: isDark ? '#cbd5e1' : '#334155', font: { size: 11 } }
        },
        tooltip: {
          enabled: false,
          external: (context) => {
            const items = context?.tooltip?.dataPoints;
            if (!items || !items.length) return;
            const idx = items[0].dataIndex;
            const ch = context.chart;
            ch._selectedIndex = idx;
            if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          }
        }
      },
      onClick: (evt, activeEls, ch) => {
        if (activeEls && activeEls.length > 0) {
          const idx = activeEls[0].index;
          ch._selectedIndex = idx;
          if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          ch.draw();
        }
      }
    }
  });
  const renderMhBalDetail = (idx) => {
    const ch = charts.monthlyHistory;
    if (!ch) return;
    const curLabels = ch.data.labels || [];
    if (!curLabels.length) return;
    const i = Math.max(0, Math.min(curLabels.length - 1, idx));
    const hide = Fin.isPrivacyMode();
    const rows = (ch.data.datasets || []).map(ds => {
      const v = ds.data?.[i];
      if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
      return {
        label: ds.label.replace(/\s*\([^)]*\)$/, ''),
        value: hide ? '••••••' : Fin.currency(v, false, baseCurr),
        color: ds.borderColor
      };
    }).filter(Boolean);
    renderDockedChartDetail('monthly-history-detail', curLabels[i], rows);
  };
  charts.monthlyHistory._renderSig = sig;
  charts.monthlyHistory._drawSelectionMarkers = true;
  charts.monthlyHistory._renderDetail = renderMhBalDetail;
  charts.monthlyHistory._selectedIndex = labels.length - 1;
  renderMhBalDetail(labels.length - 1);
  attachTimeAxisZoomPan(charts.monthlyHistory, { defaultMin: mhDefaultMin, defaultMax: mhDefaultMax });
}

/**
 * Renders the inline historical monthly price chart below Holdings or Watchlist
 * with optional SMA and 12M Log-Linear Regression Trend Channel overlays.
 */
function renderInlineStockChart(tabType) {
  const isHoldings = tabType === 'holdings';
  const ticker = isHoldings ? selectedHoldingsTicker : selectedWatchlistTicker;
  const rangeMonths = isHoldings ? holdingsStockRangeMonths : watchlistStockRangeMonths;

  const cardEl = document.getElementById(isHoldings ? 'holdings-stock-chart-card' : 'watchlist-stock-chart-card');
  const canvasEl = document.getElementById(isHoldings ? 'chart-holdings-stock-history' : 'chart-watchlist-stock-history');
  const titleEl = document.getElementById(isHoldings ? 'holdings-chart-stock-title' : 'watchlist-chart-stock-title');
  const subEl = document.getElementById(isHoldings ? 'holdings-chart-stock-subtitle' : 'watchlist-chart-stock-subtitle');
  const statsEl = document.getElementById(isHoldings ? 'holdings-chart-period-stats' : 'watchlist-chart-period-stats');
  const emptyEl = document.getElementById(isHoldings ? 'holdings-chart-empty' : 'watchlist-chart-empty');
  const legendId = isHoldings ? 'holdings-chart-legend' : 'watchlist-chart-legend';
  let legendEl = document.getElementById(legendId);
  if (!legendEl && cardEl) {
    legendEl = document.createElement('div');
    legendEl.id = legendId;
    legendEl.className = 'mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs';
    cardEl.appendChild(legendEl);
  }

  if (!cardEl || !canvasEl) return;

  const chartKey = isHoldings ? 'holdingsStockHistory' : 'watchlistStockHistory';

  if (!ticker) {
    if (charts[chartKey]) {
      charts[chartKey].destroy();
      charts[chartKey] = null;
    }
    cardEl.classList.add('hidden');
    if (legendEl) legendEl.textContent = '';
    return;
  }

  cardEl.classList.remove('hidden');
  const showSma = state?.settings?.chartShowSma !== false;
  const showReg = state?.settings?.chartShowRegChannel !== false;
  document.querySelectorAll('.btn-toggle-chart-sma').forEach(btn => {
    btn.className = `btn-toggle-chart-sma px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
      showSma
        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
    }`;
  });
  document.querySelectorAll('.btn-toggle-chart-reg').forEach(btn => {
    btn.className = `btn-toggle-chart-reg px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
      showReg
        ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/40'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
    }`;
  });

  const series = state.historicalPrices[ticker] || [];
  const fund = state.fundamentals[ticker] || {};
  const priceObj = state.prices[ticker] || {};
  const currency = priceObj.currency || fund.currency || (ticker.endsWith('.HK') ? 'HKD' : (ticker.endsWith('.L') ? 'GBp' : 'USD'));
  const companyName = fund.name || ticker;
  const holdingForCalc = (portfolio?.allHoldings || portfolio?.activeHoldings || []).find(h => h.ticker === ticker);
  const pm = typeof computeStockPriceMetrics === 'function'
    ? computeStockPriceMetrics(ticker, priceObj.price || 0, null, (holdingForCalc && holdingForCalc.isActive !== false && holdingForCalc.avgCost > 0) ? holdingForCalc.avgCost : null)
    : null;

  const sigColorCls = (typeof getSignalBadgeColorClasses === 'function')
    ? getSignalBadgeColorClasses(pm?.signalLabel)
    : (() => {
        const lbl = String(pm?.signalLabel || 'HOLD').toUpperCase();
        if (lbl === 'STRONG BUY') return 'bg-emerald-500 text-white border-emerald-400 shadow-sm shadow-emerald-500/30';
        if (lbl === 'ACCUMULATE') return 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30';
        if (lbl.includes('TRIM')) return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
        if (lbl.includes('SELL')) return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';
        return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
      })();

  const sigPill = pm
    ? `<button type="button" onclick="openSignalDetailModal('${ticker}')" class="px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition hover:scale-105 ${sigColorCls}" title="Click for full 4-Pillar Technical & Qualitative Signal Breakdown">${pm.signalLabel} (${pm.signalScore}/100)</button>`
    : '';

  if (titleEl) {
    mppSafeSetDom(titleEl, `<span class="font-mono text-brand-600 dark:text-brand-400">${ticker}</span> <span class="text-slate-400 font-normal">&mdash;</span> <span>${companyName}</span>`);
  }

  if (series.length === 0) {
    if (charts[chartKey]) {
      charts[chartKey].destroy();
      charts[chartKey] = null;
    }
    if (emptyEl) {
      emptyEl.classList.remove('hidden');
      mppSafeSetDom(emptyEl, `
        <i class="fa-solid fa-chart-line text-3xl mb-2 opacity-35"></i>
        <span class="font-medium text-slate-500 dark:text-slate-300">No historical monthly price data available for ${ticker}</span>
        <span class="text-xs text-slate-400 mt-1">Click "Sync Market Data" at the top (with GitHub Token in Settings) or run <code>update_historical_prices.py --tickers ${ticker}</code> to populate <code>historical_prices.json</code>.</span>
      `);
    }
    if (subEl) subEl.textContent = `Regime: ${pm?.regime || 'Awaiting History'} • RSI(14): ${pm?.rsi14 ?? '-'} • Next Ex-Date: ${pm?.divInfo?.nextExDate || '-'}`;
    if (statsEl) mppSafeSetDom(statsEl, sigPill);
    if (legendEl) legendEl.textContent = '';
    return;
  }
  if (emptyEl) emptyEl.classList.add('hidden');

  const sliced = series.slice();
  const labels = sliced.map(r => r.month);
  // Always use unadjusted rawClose so Monthly Close is on the exact same price scale as Monthly High, Monthly Low, and Avg Cost
  const closeData = sliced.map(r => {
    const rc = Number(r.rawClose);
    const c = Number(r.close);
    return (Number.isFinite(rc) && rc > 0) ? rc : c;
  });
  const highData = sliced.map((r, i) => {
    const c = closeData[i];
    const h = Number(r.high);
    return (Number.isFinite(h) && h > 0) ? Math.max(h, c) : c;
  });
  const lowData = sliced.map((r, i) => {
    const c = closeData[i];
    const l = Number(r.low);
    return (Number.isFinite(l) && l > 0) ? Math.min(l, c) : c;
  });

  // Reflect current live price & month-to-date High/Low in the very last data point
  const livePx = Number(priceObj.price);
  const dayHi = Number(priceObj.dayHigh || priceObj.regularMarketDayHigh || 0);
  const dayLo = Number(priceObj.dayLow || priceObj.regularMarketDayLow || 0);
  const prevPx = Number(priceObj.prevPrice || 0);
  if (closeData.length > 0) {
    const lastIdx = closeData.length - 1;
    if (Number.isFinite(livePx) && livePx > 0) {
      closeData[lastIdx] = livePx;
      highData[lastIdx] = Math.max(highData[lastIdx], livePx);
      lowData[lastIdx] = Math.min(lowData[lastIdx], livePx);
    }
    if (Number.isFinite(dayHi) && dayHi > 0) {
      highData[lastIdx] = Math.max(highData[lastIdx], dayHi);
    }
    if (Number.isFinite(dayLo) && dayLo > 0) {
      lowData[lastIdx] = Math.min(lowData[lastIdx], dayLo);
    }
    if (Number.isFinite(prevPx) && prevPx > 0 && highData[lastIdx] === lowData[lastIdx]) {
      highData[lastIdx] = Math.max(highData[lastIdx], prevPx);
      lowData[lastIdx] = Math.min(lowData[lastIdx], prevPx);
    }
  }

  // v3.7.4: Self-healing exact Month-To-Date High/Low fetch via 2mo/1d daily bars (at most once per day per viewed ticker)
  if (typeof MarketAPI !== 'undefined' && typeof MarketAPI.ensureCurrentMonthHighLow === 'function') {
    MarketAPI.ensureCurrentMonthHighLow(ticker, tabType);
  }

  const firstClose = closeData[0] || 0;
  const lastClose = closeData[closeData.length - 1] || 0;
  const periodChange = Fin.round(lastClose - firstClose, 2);
  const periodChangePct = firstClose > 0 ? Fin.round(((lastClose - firstClose) / firstClose) * 100, 2) : 0;
  const periodHigh = Math.max(...highData, ...closeData);
  const periodLow = Math.min(...lowData, ...closeData);

  const periodLabelMap = { 12: '1-Y', 24: '2-Y', 36: '3-Y', 60: '5-Y', 120: 'ALL' };
  const periodTag = periodLabelMap[rangeMonths] || `${sliced.length}M`;

  if (subEl) {
    subEl.textContent = `${pm?.regime || 'Trend Analysis'} • RSI: ${pm?.rsi14 ?? '-'} • 12M Reg R²: ${pm?.regR2 ?? '-'} • (${sliced.length} months shown • ${currency})`;
  }

  if (typeof populateInlineQuickPinBar === 'function') populateInlineQuickPinBar(tabType, ticker, pm);
  if (statsEl) {
    const chgColor = periodChange >= 0 ? 'text-emerald-500' : 'text-rose-500';
    const wlMatchForStats = !isHoldings ? (state?.watchlist || []).find(w => w.ticker === ticker) : null;
    const cBuy = !isHoldings ? (Number(wlMatchForStats?.customBuyPrice || pm?.customBuyPrice || 0) || null) : null;
    const cSell = pm?.customSellPrice || null;
    const cStop = pm?.customStopLoss || null;
    const rSell = pm?.recommendedSellPrice || null;
    const rStop = pm?.recommendedStopLoss || null;

    const fmtPair = (cVal, rVal, colorCls) => {
      if (cVal && rVal && Math.abs(cVal - rVal) >= 0.005) {
        return `<strong class="${colorCls}" title="Custom Pinned Target"><i class="fa-solid fa-thumbtack text-[9px] mr-0.5"></i>${Fin.currency(cVal, false, currency)}</strong> <span class="text-[10px] text-slate-400">(Rec ${Fin.currency(rVal, false, currency)})</span>`;
      }
      if (cVal) {
        return `<strong class="${colorCls}" title="Custom & Recommended Target"><i class="fa-solid fa-thumbtack text-[9px] mr-0.5"></i>${Fin.currency(cVal, false, currency)}</strong>`;
      }
      return `<strong class="${colorCls}">${rVal ? Fin.currency(rVal, false, currency) : '-'}</strong>`;
    };

    statsEl.className = 'mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 text-[11px] font-mono';
    mppSafeSetDom(statsEl, `
      <div class="col-span-2 sm:col-span-3 lg:col-span-2 flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80">
        <div class="flex items-center gap-1.5">${sigPill}</div>
        <div class="font-bold ${chgColor} whitespace-nowrap">${periodTag}: ${Fin.percent(periodChangePct, true)} (${Fin.currency(periodChange, true, currency)})</div>
      </div>
      <div class="col-span-2 sm:col-span-3 lg:col-span-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300">
        ${!isHoldings ? `<span class="whitespace-nowrap">Entry: ${cBuy ? `<strong class="text-sky-500" title="Manual Watchlist Entry Alert"><i class="fa-solid fa-bell text-[9px] mr-0.5"></i>${Fin.currency(cBuy, false, currency)}</strong>` : '<strong class="text-slate-400">-</strong>'}</span>` : ''}
        <span class="whitespace-nowrap">Sell: ${fmtPair(cSell, rSell, 'text-pink-500')}</span>
        <span class="whitespace-nowrap">Stop: ${fmtPair(cStop, rStop, 'text-rose-500')}</span>
        ${isHoldings && pm?.riskRewardRatio != null ? `<span class="whitespace-nowrap">R:R: <strong class="${pm.riskRewardRatio >= 2 ? 'text-emerald-500' : (pm.riskRewardRatio >= 1 ? 'text-amber-500' : 'text-rose-500')}">${pm.riskRewardRatio.toFixed(1)}x</strong></span>` : ''}
      </div>
      <div class="col-span-1 sm:col-span-1 lg:col-span-1 flex flex-col justify-center px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 text-[10px]">
        <div class="truncate"><span class="text-slate-400">${periodTag} H/L:</span> <strong>${Fin.currency(periodHigh, false, currency)}</strong> / <strong>${Fin.currency(periodLow, false, currency)}</strong></div>
        ${(pm && pm.low52w !== null && pm.high52w !== null) ? `<div class="truncate"><span class="text-slate-400">52W:</span> <strong>${Fin.currency(pm.low52w, false, currency)}</strong>&ndash;<strong>${Fin.currency(pm.high52w, false, currency)}</strong> (${pm.pos52wPct !== null ? `<strong class="text-brand-500">${pm.pos52wPct.toFixed(0)}%</strong>` : '-'})</div>` : ''}
      </div>
      <div class="col-span-1 sm:col-span-2 lg:col-span-1 flex flex-col justify-center px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 text-[10px]">
        <div class="flex items-center justify-between gap-1"><span>MoM: <strong class="${(pm?.momPct || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}">${pm?.momPct !== null && pm?.momPct !== undefined ? Fin.percent(pm.momPct, true) : '-'}</strong></span><span>QoQ: <strong class="${(pm?.qoqPct || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}">${pm?.qoqPct !== null && pm?.qoqPct !== undefined ? Fin.percent(pm.qoqPct, true) : '-'}</strong></span></div>
        <div>YoY: <strong class="${(pm?.yoyPct || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}">${pm?.yoyPct !== null && pm?.yoyPct !== undefined ? Fin.percent(pm.yoyPct, true) : '-'}</strong></div>
      </div>
    `);
  }

  const holding = (portfolio.allHoldings || portfolio.activeHoldings || []).find(h => h.ticker === ticker);
  const hideMoney = Fin.isPrivacyMode();
  const avgCostValue = (!hideMoney && isHoldings && holding && holding.isActive !== false && holding.avgCost > 0) ? holding.avgCost : null;
  const wlMatchForChart = !isHoldings ? (state?.watchlist || []).find(w => w.ticker === ticker) : null;
  const customBuyVal = !isHoldings ? (Number(wlMatchForChart?.customBuyPrice || pm?.customBuyPrice || 0) || null) : null;
  const customSellVal = pm?.customSellPrice || holding?.customSellPrice || null;
  const customStopVal = pm?.customStopLoss || holding?.customStopLoss || null;
  const recSellVal = pm?.recommendedSellPrice || holding?.recommendedSellPrice || null;
  const recStopVal = pm?.recommendedStopLoss || holding?.recommendedStopLoss || null;

  const tradeMarkerBoxEl = document.getElementById(isHoldings ? 'holdings-chart-trade-marker-box' : 'watchlist-chart-trade-marker-box');
  const existingChart = charts[chartKey];
  const isSameTickerMounted = Boolean(existingChart && existingChart._mountedTicker === ticker);
  if (tradeMarkerBoxEl && !isSameTickerMounted) {
    tradeMarkerBoxEl.classList.add('hidden');
    tradeMarkerBoxEl.textContent = '';
  }

  // Compute Monthly BUY (Blue X) and SELL (Red X) average price markers for this ticker
  const buyByMonth = {};
  const sellByMonth = {};
  (state.transactions || []).forEach(tx => {
    if (MarketAPI.normalizeTicker(tx.ticker) !== ticker || !tx.date) return;
    const ym = String(tx.date).slice(0, 7);
    const sh = Number(tx.shares || 0);
    const pr = Number(tx.price || 0);
    const fe = Number(tx.fees || 0);
    if (sh <= 0 || pr <= 0) return;

    if (tx.type === 'BUY') {
      if (!buyByMonth[ym]) buyByMonth[ym] = { shares: 0, gross: 0, amount: 0, fees: 0, trades: [] };
      buyByMonth[ym].shares = Fin.round(buyByMonth[ym].shares + sh, 4);
      buyByMonth[ym].gross = Fin.round(buyByMonth[ym].gross + sh * pr, 2);
      buyByMonth[ym].amount = Fin.round(buyByMonth[ym].amount + (sh * pr + fe), 2);
      buyByMonth[ym].fees = Fin.round(buyByMonth[ym].fees + fe, 2);
      buyByMonth[ym].trades.push(tx);
    } else if (tx.type === 'SELL') {
      if (!sellByMonth[ym]) sellByMonth[ym] = { shares: 0, gross: 0, amount: 0, fees: 0, trades: [] };
      sellByMonth[ym].shares = Fin.round(sellByMonth[ym].shares + sh, 4);
      sellByMonth[ym].gross = Fin.round(sellByMonth[ym].gross + sh * pr, 2);
      sellByMonth[ym].amount = Fin.round(sellByMonth[ym].amount + Math.max(0, sh * pr - fe), 2);
      sellByMonth[ym].fees = Fin.round(sellByMonth[ym].fees + fe, 2);
      sellByMonth[ym].trades.push(tx);
    }
  });

  const buyMarkerData = labels.map(ym => {
    const b = buyByMonth[ym];
    return (b && b.shares > 0) ? Fin.round(b.gross / b.shares, 4) : null;
  });
  const buyMetaByIndex = labels.map(ym => {
    const b = buyByMonth[ym];
    if (!b || b.shares <= 0) return null;
    return {
      month: ym,
      type: 'BUY',
      avgPrice: Fin.round(b.gross / b.shares, 4),
      shares: b.shares,
      amount: b.amount,
      gross: b.gross,
      fees: b.fees,
      trades: b.trades
    };
  });

  const sellMarkerData = labels.map(ym => {
    const s = sellByMonth[ym];
    return (s && s.shares > 0) ? Fin.round(s.gross / s.shares, 4) : null;
  });
  const sellMetaByIndex = labels.map(ym => {
    const s = sellByMonth[ym];
    if (!s || s.shares <= 0) return null;
    return {
      month: ym,
      type: 'SELL',
      avgPrice: Fin.round(s.gross / s.shares, 4),
      shares: s.shares,
      amount: s.amount,
      gross: s.gross,
      fees: s.fees,
      trades: s.trades
    };
  });

  const isDark = document.documentElement.classList.contains('dark');
  const isMobile = DeviceDetector.profile.effectiveMode === 'mobile';
  const mainColor = '#10b981';
  const bandFillColor = isDark ? 'rgba(16, 185, 129, 0.22)' : 'rgba(16, 185, 129, 0.18)';
  const bandBorderColor = isDark ? 'rgba(52, 211, 153, 0.45)' : 'rgba(16, 185, 129, 0.40)';

  const datasets = [
    {
      label: 'Monthly High–Low Band',
      data: highData,
      borderColor: bandBorderColor,
      backgroundColor: bandFillColor,
      borderWidth: 1,
      pointRadius: 0,
      pointHoverRadius: 2,
      tension: 0.3,
      fill: '+1',
      order: 4,
      _legendStyle: 'band',
      _pairedLowDatasetIndex: 1
    },
    {
      label: 'Monthly Low',
      data: lowData,
      borderColor: bandBorderColor,
      backgroundColor: 'transparent',
      borderWidth: 1,
      pointRadius: 0,
      pointHoverRadius: 2,
      tension: 0.3,
      fill: false,
      order: 4,
      _hideFromExternalLegend: true
    },
    {
      label: `Close (${currency})`,
      data: closeData,
      borderColor: mainColor,
      backgroundColor: mainColor,
      borderWidth: 1.8,
      fill: (isHoldings && avgCostValue > 0 && state?.settings?.chartShowCushion !== false)
        ? { target: { value: avgCostValue }, above: 'rgba(16, 185, 129, 0.14)', below: 'rgba(244, 63, 94, 0.14)' }
        : false,
      tension: 0.3,
      pointRadius: isMobile ? 1.5 : 2.0,
      pointHoverRadius: isMobile ? 3.5 : 4.5,
      pointBackgroundColor: mainColor,
      order: 1,
      _legendStyle: 'solid',
      _isCloseSeries: true
    }
  ];

  // Overlay 1: Rolling Moving Average (3M on monthly chart) when enabled in Settings
  if (state?.settings?.chartShowSma !== false && closeData.length >= 4) {
    const smaShortSeries = closeData.map((_, idx) => {
      const sub = closeData.slice(Math.max(0, idx - 2), idx + 1);
      return Fin.round(sub.reduce((a, b) => a + b, 0) / sub.length, 3);
    });
    datasets.push({
      label: '3M SMA',
      data: smaShortSeries,
      borderColor: '#38bdf8',
      borderWidth: 1.9,
      borderDash: [4, 3],
      pointRadius: 0,
      fill: false,
      tension: 0.3,
      order: 2,
      _legendStyle: 'dashed'
    });
  }

  // Overlay 2: High-Visibility Log-Linear Regression Trend Channel (+1σ / -1σ), recalculated for the active visible viewport
  const computeLogRegBounds = (closes, loIdx, hiIdx) => {
    const len = closes.length;
    const upper = new Array(len).fill(null);
    const lower = new Array(len).fill(null);
    const start = Math.max(0, Math.min(len - 1, loIdx));
    const end = Math.max(start, Math.min(len - 1, hiIdx));
    const m = end - start + 1;
    if (m < 3) return { upper, lower };
    let sumX = 0, sumY = 0;
    const ys = new Array(m);
    for (let k = 0; k < m; k++) {
      const y = Math.log(Math.max(0.0001, Number(closes[start + k] || 0)));
      ys[k] = y;
      sumX += k;
      sumY += y;
    }
    const xm = sumX / m;
    const ym = sumY / m;
    let cov = 0, vx = 0;
    for (let k = 0; k < m; k++) {
      cov += (k - xm) * (ys[k] - ym);
      vx += (k - xm) ** 2;
    }
    const slope = vx > 0 ? cov / vx : 0;
    const intercept = ym - slope * xm;
    let sumSqRes = 0;
    for (let k = 0; k < m; k++) {
      const r = ys[k] - (intercept + slope * k);
      sumSqRes += r * r;
    }
    const stdRes = Math.sqrt(sumSqRes / m);
    for (let k = 0; k < m; k++) {
      const fit = intercept + slope * k;
      upper[start + k] = Fin.round(Math.exp(fit + stdRes), 3);
      lower[start + k] = Fin.round(Math.exp(fit - stdRes), 3);
    }
    return { upper, lower };
  };

  let regUpperDsIdx = -1;
  let regLowerDsIdx = -1;
  if (state?.settings?.chartShowRegChannel !== false && closeData.length >= 3) {
    const initDefMin = Math.max(0, closeData.length - 12);
    const initDefMax = Math.max(0, closeData.length - 1);
    const { upper: regUpper, lower: regLower } = computeLogRegBounds(closeData, initDefMin, initDefMax);
    const regColor = isDark ? '#c084fc' : '#9333ea';

    regUpperDsIdx = datasets.length;
    datasets.push({
      label: 'Reg Upper (+1σ)',
      data: regUpper,
      borderColor: regColor,
      borderDash: [6, 4],
      borderWidth: 2.2,
      pointRadius: 0,
      fill: false,
      order: 3,
      _legendStyle: 'dashed'
    });
    regLowerDsIdx = datasets.length;
    datasets.push({
      label: 'Reg Lower (-1σ)',
      data: regLower,
      borderColor: regColor,
      borderDash: [6, 4],
      borderWidth: 2.2,
      pointRadius: 0,
      fill: false,
      order: 3,
      _legendStyle: 'dashed'
    });
  }

  if (avgCostValue && avgCostValue > 0) {
    datasets.push({
      label: `Avg Cost (${Fin.currency(avgCostValue, false, currency)})`,
      data: labels.map(() => avgCostValue),
      borderColor: '#f59e0b',
      borderDash: [6, 4],
      borderWidth: 2.0,
      pointRadius: 0,
      fill: false,
      order: 2,
      _legendStyle: 'dashed'
    });
  }

  // Option 2 Layout:
  // - Full-width horizontal dotted line for Custom level (or Recommended if no Custom level is set for that target)
  // - Short 2-month right-edge tick + endpoint pin marker at the right edge of the chart for Recommended levels!
  const buildRightEdgeTickSeries = (val) => {
    const nL = labels.length;
    return labels.map((_, idx) => (idx >= Math.max(0, nL - 2) ? val : null));
  };
  const buildRightEdgePointRadii = (r) => {
    const nL = labels.length;
    return labels.map((_, idx) => (idx === nL - 1 ? r : 0));
  };

  // 1. MANUAL ENTRY ALERT (Watchlist only, v3.10.0) — Light Blue (#38bdf8)
  if (!isHoldings && customBuyVal && customBuyVal > 0) {
    datasets.push({
      label: `Entry Alert (${Fin.currency(customBuyVal, false, currency)})`,
      data: labels.map(() => customBuyVal),
      borderColor: '#38bdf8',
      borderDash: [3, 3],
      borderWidth: 2.2,
      pointRadius: 0,
      fill: false,
      order: 2,
      _legendStyle: 'dashed'
    });
  }

  // 2. SELL LEVEL(S) — Pink (#f472b6)
  const fullSellLineVal = customSellVal || recSellVal;
  const fullSellIsCustom = Boolean(customSellVal);
  if (fullSellLineVal && fullSellLineVal > 0) {
    datasets.push({
      label: `${fullSellIsCustom ? 'Custom Sell Target' : 'Target Sell Price'} (${Fin.currency(fullSellLineVal, false, currency)})`,
      data: labels.map(() => fullSellLineVal),
      borderColor: '#f472b6',
      borderDash: [3, 3],
      borderWidth: 2.2,
      pointRadius: 0,
      fill: false,
      order: 2,
      _legendStyle: 'dashed'
    });
  }
  if (recSellVal && recSellVal > 0 && (fullSellIsCustom || labels.length >= 2)) {
    datasets.push({
      label: `Rec. Sell Pin (${Fin.currency(recSellVal, false, currency)})`,
      data: buildRightEdgeTickSeries(recSellVal),
      borderColor: '#db2777',
      backgroundColor: '#f472b6',
      borderDash: [2, 2],
      borderWidth: 2.4,
      pointStyle: 'rectRot',
      pointRadius: buildRightEdgePointRadii(isMobile ? 5.5 : 6.5),
      pointHoverRadius: isMobile ? 7 : 8,
      pointBackgroundColor: '#f472b6',
      pointBorderColor: '#db2777',
      pointBorderWidth: 1.8,
      spanGaps: false,
      fill: false,
      order: 1,
      _legendStyle: 'dashed',
      _hideFromExternalLegend: !fullSellIsCustom || Math.abs((customSellVal || 0) - (recSellVal || 0)) < 0.005
    });
  }

  // 3. STOP-LOSS LEVEL(S) — Dark Red (#b91c1c)
  const fullStopLineVal = customStopVal || recStopVal;
  const fullStopIsCustom = Boolean(customStopVal);
  if (fullStopLineVal && fullStopLineVal > 0) {
    datasets.push({
      label: `${fullStopIsCustom ? 'Custom Stop Loss' : 'Stop Loss'} (${Fin.currency(fullStopLineVal, false, currency)})`,
      data: labels.map(() => fullStopLineVal),
      borderColor: '#b91c1c',
      borderDash: [3, 3],
      borderWidth: 2.2,
      pointRadius: 0,
      fill: false,
      order: 2,
      _legendStyle: 'dashed'
    });
  }
  if (recStopVal && recStopVal > 0 && (fullStopIsCustom || labels.length >= 2)) {
    datasets.push({
      label: `Rec. Stop Pin (${Fin.currency(recStopVal, false, currency)})`,
      data: buildRightEdgeTickSeries(recStopVal),
      borderColor: '#991b1b',
      backgroundColor: '#b91c1c',
      borderDash: [2, 2],
      borderWidth: 2.4,
      pointStyle: 'circle',
      pointRadius: buildRightEdgePointRadii(isMobile ? 5 : 6),
      pointHoverRadius: isMobile ? 7 : 8,
      pointBackgroundColor: '#b91c1c',
      pointBorderColor: '#7f1d1d',
      pointBorderWidth: 1.8,
      spanGaps: false,
      fill: false,
      order: 1,
      _legendStyle: 'dashed',
      _hideFromExternalLegend: !fullStopIsCustom || Math.abs((customStopVal || 0) - (recStopVal || 0)) < 0.005
    });
  }

  // Add Monthly Buy Avg Price (Blue X) and Monthly Sell Avg Price (Red X) markers on the Holdings chart (visible in Privacy Mode; shares & amounts hidden in popup)
  if (isHoldings) {
    if (buyMarkerData.some(v => v !== null)) {
      datasets.push({
        label: 'Buy Avg Price (Blue X)',
        data: buyMarkerData,
        borderColor: '#2563eb',
        backgroundColor: '#3b82f6',
        pointBorderColor: '#2563eb',
        pointBackgroundColor: '#3b82f6',
        pointStyle: 'crossRot',
        pointBorderWidth: 3.2,
        pointRadius: isMobile ? 7.5 : 9,
        pointHoverRadius: isMobile ? 9.5 : 11.5,
        pointHitRadius: 16,
        showLine: false,
        fill: false,
        order: 0,
        _legendStyle: 'cross-blue',
        _tradeMeta: buyMetaByIndex
      });
    }
    if (sellMarkerData.some(v => v !== null)) {
      datasets.push({
        label: 'Sell Avg Price (Red X)',
        data: sellMarkerData,
        borderColor: '#ef4444',
        backgroundColor: '#ef4444',
        pointBorderColor: '#ef4444',
        pointBackgroundColor: '#ef4444',
        pointStyle: 'crossRot',
        pointBorderWidth: 3.2,
        pointRadius: isMobile ? 7.5 : 9,
        pointHoverRadius: isMobile ? 9.5 : 11.5,
        pointHitRadius: 16,
        showLine: false,
        fill: false,
        order: 0,
        _legendStyle: 'cross-red',
        _tradeMeta: sellMetaByIndex
      });
    }
  }

  // v3.6.1 Ex-Dividend & Dividend Payout Markers (D) on Inline Stock Chart
  if (state?.settings?.chartShowDivMarkers !== false && labels.length > 0) {
    const schedObj = state?.dividendSchedules?.[ticker]
      || (typeof buildDividendScheduleForTicker === 'function' ? buildDividendScheduleForTicker(ticker, null, livePx || lastClose || 0, currency) : null);
    const schedHist = Array.isArray(schedObj?.history) ? schedObj.history : [];
    const divByMonth = {};
    schedHist.forEach(d => {
      const dateStr = String(d.exDate || d.date || d.payDate || '');
      const m = dateStr.slice(0, 7);
      const amt = Number(d.amount ?? d.dividend ?? 0);
      if (m && amt > 0) {
        if (!divByMonth[m]) divByMonth[m] = { exDate: dateStr.slice(0, 10), amount: 0, count: 0, loggedTotal: 0 };
        divByMonth[m].amount = Fin.round(divByMonth[m].amount + amt, 4);
        divByMonth[m].count += 1;
      }
    });
    // Also merge logged cash payouts from state.dividends for this ticker
    (Array.isArray(state?.dividends) ? state.dividends : []).forEach(d => {
      if (MarketAPI.normalizeTicker(d.ticker) !== ticker) return;
      const dateStr = String(d.exDate || d.payDate || '');
      const m = dateStr.slice(0, 7);
      if (!m) return;
      const totalAmt = Number(d.totalAmount || 0);
      const perSh = Number(d.amountPerShare || d.divPerShare || 0);
      if (!divByMonth[m]) {
        divByMonth[m] = { exDate: dateStr.slice(0, 10), amount: perSh > 0 ? Fin.round(perSh, 4) : 0, count: 1, loggedTotal: Fin.round(totalAmt, 2) };
      } else {
        divByMonth[m].loggedTotal = Fin.round((divByMonth[m].loggedTotal || 0) + totalAmt, 2);
        if (divByMonth[m].amount <= 0 && perSh > 0) divByMonth[m].amount = Fin.round(perSh, 4);
      }
    });
    const divMarkerData = labels.map((m, idx) => (divByMonth[m] ? closeData[idx] : null));
    if (divMarkerData.some(v => v !== null)) {
      datasets.push({
        label: 'Ex-Dividend (D)',
        data: divMarkerData,
        borderColor: '#06b6d4',
        backgroundColor: '#22d3ee',
        pointBorderColor: '#0891b2',
        pointBackgroundColor: '#22d3ee',
        pointStyle: 'rectRot',
        pointBorderWidth: 2,
        pointRadius: isMobile ? 5.5 : 6.5,
        pointHoverRadius: isMobile ? 7.5 : 8.5,
        showLine: false,
        fill: false,
        order: 0,
        _legendStyle: 'solid',
        _divByMonth: divByMonth
      });
    }
  }

  // v3.10.1: Monthly Total Trade Volume Bars (bottom-pinned transparent green/red bars on hidden yVol axis)
  const volData = sliced.map(b => {
    const v = Number(b?.volume || 0);
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  const maxVol = volData.reduce((m, v) => (v > m ? v : m), 0);
  const showVol = Boolean(state?.settings?.chartShowVolume !== false) && maxVol > 0;
  if (showVol) {
    const fullStartIdx = Math.max(0, (series?.length || 0) - sliced.length);
    const prevBarBeforeSlice = fullStartIdx > 0 ? series[fullStartIdx - 1] : null;
    const volBgColors = sliced.map((b, i) => {
      const curC = Number(b?.close || 0);
      const prevC = i > 0
        ? Number(sliced[i - 1]?.close || 0)
        : Number(prevBarBeforeSlice?.close || b?.open || curC);
      const isUp = curC >= prevC;
      return isUp
        ? (isDark ? 'rgba(16, 185, 129, 0.24)' : 'rgba(16, 185, 129, 0.20)')
        : (isDark ? 'rgba(244, 63, 94, 0.24)' : 'rgba(244, 63, 94, 0.20)');
    });
    const volBorderColors = sliced.map((b, i) => {
      const curC = Number(b?.close || 0);
      const prevC = i > 0
        ? Number(sliced[i - 1]?.close || 0)
        : Number(prevBarBeforeSlice?.close || b?.open || curC);
      const isUp = curC >= prevC;
      return isUp
        ? (isDark ? 'rgba(52, 211, 153, 0.45)' : 'rgba(16, 185, 129, 0.40)')
        : (isDark ? 'rgba(251, 113, 133, 0.45)' : 'rgba(244, 63, 94, 0.40)');
    });
    datasets.push({
      type: 'bar',
      label: 'Monthly Volume',
      data: volData,
      yAxisID: 'yVol',
      backgroundColor: volBgColors,
      borderColor: volBorderColors,
      borderWidth: 1,
      borderRadius: 2,
      barPercentage: 0.72,
      categoryPercentage: 0.85,
      order: 20,
      _isVolume: true,
      _legendStyle: 'vol'
    });
  }

  const renderClickedTradeMarkerDetail = (metaList) => {
    if (!tradeMarkerBoxEl || !Array.isArray(metaList) || metaList.length === 0) return;
    const isPriv = Fin.isPrivacyMode();
    tradeMarkerBoxEl.classList.remove('hidden');
    mppSafeSetDom(tradeMarkerBoxEl, metaList.map(meta => {
      const isBuy = meta.type === 'BUY';
      const toneCls = isBuy
        ? 'bg-blue-500/10 border-blue-500/40 text-blue-600 dark:text-blue-400'
        : 'bg-rose-500/10 border-rose-500/40 text-rose-600 dark:text-rose-400';
      const badgeCls = isBuy
        ? 'bg-blue-600 text-white'
        : 'bg-rose-600 text-white';
      const orderPricesText = (meta.trades && meta.trades.length > 1)
        ? meta.trades.map(t => `${t.date}: ${Fin.currency(t.price, false, currency)}`).join(' · ')
        : '';
      return `
        <div class="p-2.5 sm:p-3 rounded-xl border ${toneCls} flex flex-wrap items-center justify-between gap-3 text-xs">
          <div class="flex flex-wrap items-center gap-2 sm:gap-4">
            <span class="px-2 py-0.5 rounded font-mono font-bold text-[11px] ${badgeCls}">
              ${isBuy ? '✕ BUY' : '✕ SELL'} (${meta.month})
            </span>
            <span>${meta.trades && meta.trades.length > 1 ? 'Avg Price' : 'Price'}: <strong class="num-font text-slate-900 dark:text-white">${Fin.currency(meta.avgPrice, false, currency)}</strong></span>
            ${isPriv ? '' : `<span>Shares: <strong class="num-font text-slate-900 dark:text-white">${Fin.shares(meta.shares)}</strong></span>`}
            ${isPriv ? '' : `<span>${isBuy ? 'Buy' : 'Sell'} Amount: <strong class="num-font text-slate-900 dark:text-white">${Fin.currency(meta.amount, false, currency)}</strong></span>`}
            ${meta.trades.length > 1 ? `<span class="text-[10px] text-slate-500">(${meta.trades.length} orders: ${orderPricesText})</span>` : ''}
          </div>
          <button type="button" onclick="this.closest('#holdings-chart-trade-marker-box, #watchlist-chart-trade-marker-box').classList.add('hidden')" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-1.5" title="Dismiss">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
      `;
    }).join(''));
  };

  const hoverDetailEl = document.getElementById(isHoldings ? 'holdings-chart-hover-detail' : 'watchlist-chart-hover-detail');
  const formatCompactVol = (v) => {
    const n = Number(v || 0);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
    return String(Math.round(n));
  };
  let lastInspectedIdx = -1;
  const renderHoveredMonthInspector = (idx) => {
    if (!hoverDetailEl || !labels.length) return;
    const safeIdx = Math.max(0, Math.min(labels.length - 1, Number(idx)));
    if (safeIdx === lastInspectedIdx && hoverDetailEl.childNodes.length) return;
    lastInspectedIdx = safeIdx;

    const mKey = labels[safeIdx];
    const cVal = Number(closeData[safeIdx] || 0);
    const hVal = Number(highData[safeIdx] || 0);
    const lVal = Number(lowData[safeIdx] || 0);
    const vVal = Number(volData[safeIdx] || 0);
    const fullStartIdx = Math.max(0, (series?.length || 0) - sliced.length);
    const prevC = safeIdx > 0
      ? Number(closeData[safeIdx - 1] || 0)
      : Number((fullStartIdx > 0 ? series[fullStartIdx - 1]?.close : 0) || 0);
    const momChgPct = (prevC > 0 && cVal > 0) ? ((cVal - prevC) / prevC) * 100 : null;
    const curYm = new Date().toISOString().slice(0, 7);
    const mtdTag = (safeIdx === labels.length - 1 && mKey === curYm) ? ' (MTD)' : '';

    const parts = [];
    parts.push(`<span class="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 text-slate-800 dark:text-white font-bold">${mKey}</span>`);
    parts.push(`<span>Close: <strong class="text-slate-900 dark:text-white">${Fin.currency(cVal, false, currency)}</strong>${momChgPct !== null ? ` <span class="${momChgPct >= 0 ? 'text-emerald-500' : 'text-rose-500'} font-semibold">(${Fin.percent(momChgPct, true)})</span>` : ''}</span>`);
    if (hVal > 0 && lVal > 0) {
      parts.push(`<span>H/L: <strong class="text-emerald-600 dark:text-emerald-400">${Fin.currency(hVal, false, currency)}</strong> / <strong class="text-rose-500">${Fin.currency(lVal, false, currency)}</strong></span>`);
    }
    const fmtV = formatCompactVol(vVal);
    if (fmtV) {
      parts.push(`<span>Vol${mtdTag}: <strong class="text-teal-600 dark:text-teal-400">${fmtV}</strong></span>`);
    }

    // Active overlays at this month index (3M SMA, 12M Reg Channel)
    const smaDs = datasets.find(d => d.label === '3M SMA');
    if (smaDs && Number.isFinite(Number(smaDs.data?.[safeIdx]))) {
      parts.push(`<span>3M SMA: <strong class="text-sky-500">${Fin.currency(smaDs.data[safeIdx], false, currency)}</strong></span>`);
    }
    const regUpDs = datasets.find(d => String(d.label || '').startsWith('12M Reg Upper'));
    const regLoDs = datasets.find(d => String(d.label || '').startsWith('12M Reg Lower'));
    if (regUpDs && regLoDs && regUpDs.data?.[safeIdx] != null && regLoDs.data?.[safeIdx] != null) {
      parts.push(`<span>12M Reg: <strong class="text-purple-500">${Fin.currency(regLoDs.data[safeIdx], false, currency)}&ndash;${Fin.currency(regUpDs.data[safeIdx], false, currency)}</strong></span>`);
    }
    if (isHoldings && avgCostValue > 0 && !Fin.isPrivacyMode()) {
      const cushionPct = ((cVal - avgCostValue) / avgCostValue) * 100;
      parts.push(`<span>Avg Cost: <strong class="text-amber-500">${Fin.currency(avgCostValue, false, currency)}</strong> <span class="${cushionPct >= 0 ? 'text-emerald-500' : 'text-rose-500'}">(${Fin.percent(cushionPct, true)})</span></span>`);
    }

    // Ex-Dividend marker for this month
    const divDs = datasets.find(d => d._divByMonth);
    const dm = divDs?._divByMonth?.[mKey];
    if (dm) {
      const perSh = dm.amount > 0 ? `${Fin.currency(dm.amount, false, currency)}/sh` : '';
      const payout = (!Fin.isPrivacyMode() && dm.loggedTotal > 0) ? ` · ${Fin.currency(dm.loggedTotal, false, currency)}` : '';
      parts.push(`<span class="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 font-semibold">Div: ${perSh}${payout}</span>`);
    }

    // Buy / Sell trade markers for this month
    const isPriv = Fin.isPrivacyMode();
    if (buyMetaByIndex[safeIdx]) {
      const bm = buyMetaByIndex[safeIdx];
      parts.push(`<span class="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 font-semibold">BUY @ ${Fin.currency(bm.avgPrice, false, currency)}${isPriv ? '' : ` · ${Fin.shares(bm.shares)} sh (${Fin.currency(bm.amount, false, currency)})`}</span>`);
    }
    if (sellMetaByIndex[safeIdx]) {
      const sm = sellMetaByIndex[safeIdx];
      parts.push(`<span class="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-semibold">SELL @ ${Fin.currency(sm.avgPrice, false, currency)}${isPriv ? '' : ` · ${Fin.shares(sm.shares)} sh (${Fin.currency(sm.amount, false, currency)})`}</span>`);
    }

    mppSafeSetDom(hoverDetailEl, parts.join(''));
  };

  const renderSig = JSON.stringify({
    ticker,
    rangeMonths,
    showSma: Boolean(state?.settings?.chartShowSma !== false),
    showReg: Boolean(state?.settings?.chartShowRegChannel !== false),
    showCushion: Boolean(state?.settings?.chartShowCushion !== false),
    showDiv: Boolean(state?.settings?.chartShowDivMarkers !== false),
    showVol,
    hideMoney,
    isDark,
    labelsLen: labels.length,
    dsCount: datasets.length,
    avgCostValue: avgCostValue || 0,
    entryAlertVal: (!isHoldings && customBuyVal) ? customBuyVal : 0,
    fullSellLineVal: fullSellLineVal || 0,
    fullStopLineVal: fullStopLineVal || 0
  });

  if (existingChart && existingChart._renderSig === renderSig && existingChart.data?.datasets?.length === datasets.length) {
    datasets.forEach((ds, idx) => {
      const targetDs = existingChart.data.datasets[idx];
      targetDs.label = ds.label;
      targetDs.fill = ds.fill;
      if (ds._tradeMeta) targetDs._tradeMeta = ds._tradeMeta;
      if (ds._divByMonth) targetDs._divByMonth = ds._divByMonth;
    });
    existingChart._closeData = closeData;
    existingChart._renderMonthInspector = renderHoveredMonthInspector;
    if (typeof existingChart._syncFullData === 'function') {
      existingChart._syncFullData(labels, datasets);
    } else {
      existingChart.data.labels = labels;
      datasets.forEach((ds, idx) => { existingChart.data.datasets[idx].data = ds.data; });
    }
    existingChart.update('none');
    const off = existingChart._viewOffset || 0;
    const visLen = existingChart.data.labels?.length || labels.length;
    const visSel = Number.isInteger(existingChart._selectedIndex) ? Math.min(existingChart._selectedIndex, visLen - 1) : (visLen - 1);
    renderHoveredMonthInspector(off + visSel);
    return;
  }

  if (existingChart) {
    existingChart.destroy();
    charts[chartKey] = null;
  }

  const chartInstance = new Chart(canvasEl, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (evt, activeElements, chart) => {
        if (activeElements && activeElements.length > 0) {
          const visIdx = activeElements[0].index;
          chart._selectedIndex = visIdx;
          const fn = chart._renderMonthInspector || renderHoveredMonthInspector;
          fn(visIdx + (chart._viewOffset || 0));
        }
      },
      scales: {
        x: {
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
          ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: isMobile ? 9 : 10 }, maxTicksLimit: isMobile ? 6 : 12 }
        },
        y: {
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: isMobile ? 9 : 10 },
            precision: 0,
            callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, currency, false, false, false)
          }
        },
        yVol: {
          type: 'linear',
          display: false,
          position: 'right',
          beginAtZero: true,
          min: 0,
          max: maxVol > 0 ? maxVol * 4.8 : 1,
          grid: { display: false }
        }
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          filter: (item) => Boolean(item?.dataset?._isCloseSeries),
          displayColors: false,
          padding: { x: 8, y: 4 },
          cornerRadius: 6,
          caretSize: 5,
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.90)' : 'rgba(15, 23, 42, 0.88)',
          titleFont: { size: 9, weight: '600' },
          bodyFont: { size: 11, weight: 'bold' },
          callbacks: {
            title: (items) => {
              if (items && items.length > 0) {
                const visIdx = items[0].dataIndex;
                const ch = items[0].chart;
                const fn = ch?._renderMonthInspector || renderHoveredMonthInspector;
                fn(visIdx + (ch?._viewOffset || 0));
                return items[0].label || '';
              }
              return '';
            },
            label: (c) => Fin.currency(c.raw, false, currency)
          }
        }
      }
    }
  });
  chartInstance._renderSig = renderSig;
  chartInstance._mountedTicker = ticker;
  chartInstance._closeData = closeData;
  chartInstance._renderMonthInspector = renderHoveredMonthInspector;
  charts[chartKey] = chartInstance;
  renderHoveredMonthInspector(labels.length - 1);
  attachTimeAxisZoomPan(chartInstance, {
    defaultMin: Math.max(0, labels.length - 12),
    defaultMax: Math.max(0, labels.length - 1),
    onViewportChange: (lo, hi, fullDs) => {
      if (regUpperDsIdx >= 0 && regLowerDsIdx >= 0 && fullDs?.[regUpperDsIdx] && fullDs?.[regLowerDsIdx]) {
        const activeCloses = chartInstance._closeData || closeData;
        const { upper, lower } = computeLogRegBounds(activeCloses, lo, hi);
        fullDs[regUpperDsIdx].data = upper;
        fullDs[regLowerDsIdx].data = lower;
      }
    }
  });

  // Render external HTML legend below the chart in a tidy multi-column grid
  if (legendEl) {
    legendEl.className = 'mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 text-[10.5px]';
    const buildExternalLegend = () => {
      legendEl.textContent = '';
      datasets.forEach((ds, idx) => {
        if (ds._hideFromExternalLegend) return;
        const isVisible = chartInstance.isDatasetVisible(idx);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `inline-flex items-center justify-start gap-1.5 px-2 py-1 rounded-md border text-[10.5px] font-medium transition truncate ${
          isVisible
            ? 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/80'
            : 'bg-slate-100/40 dark:bg-slate-900/40 border-slate-200/50 dark:border-slate-800 text-slate-400 dark:text-slate-500 line-through opacity-60'
        }`;

        let swatchHtml = '';
        if (ds._legendStyle === 'band') {
          swatchHtml = `<span class="inline-block w-3.5 h-2 rounded-sm border shrink-0" style="background: rgba(16, 185, 129, 0.28); border-color: rgba(52, 211, 153, 0.75);"></span>`;
        } else if (ds._legendStyle === 'vol') {
          swatchHtml = `<span class="inline-flex items-end gap-0.5 h-2.5 shrink-0"><span class="inline-block w-1.5 h-2.5 rounded-t-sm" style="background: rgba(16, 185, 129, 0.55);"></span><span class="inline-block w-1.5 h-1.5 rounded-t-sm" style="background: rgba(244, 63, 94, 0.55);"></span></span>`;
        } else if (ds._legendStyle === 'cross-blue') {
          swatchHtml = `<span class="inline-flex items-center justify-center font-extrabold text-xs leading-none shrink-0" style="color: #2563eb;">✕</span>`;
        } else if (ds._legendStyle === 'cross-red') {
          swatchHtml = `<span class="inline-flex items-center justify-center font-extrabold text-xs leading-none shrink-0" style="color: #ef4444;">✕</span>`;
        } else if (ds._legendStyle === 'dashed') {
          swatchHtml = `<span class="inline-block w-3.5 h-0 border-t-2 border-dashed shrink-0" style="border-color: ${ds.borderColor};"></span>`;
        } else {
          swatchHtml = `<span class="inline-block w-3.5 h-0.5 rounded-full shrink-0" style="background-color: ${ds.borderColor}; height: 2.5px;"></span>`;
        }

        mppSafeSetDom(btn, `${swatchHtml}<span class="truncate">${ds.label}</span>`);
        btn.addEventListener('click', () => {
          const nextVis = !chartInstance.isDatasetVisible(idx);
          chartInstance.setDatasetVisibility(idx, nextVis);
          if (typeof ds._pairedLowDatasetIndex === 'number') {
            chartInstance.setDatasetVisibility(ds._pairedLowDatasetIndex, nextVis);
          }
          chartInstance.update();
          buildExternalLegend();
        });
        legendEl.appendChild(btn);
      });
    };
    buildExternalLegend();
  }
}

function computeSquarifiedTreemap(items, x, y, w, h) {
  const positive = items.filter(it => it.value > 0);
  if (positive.length === 0 || w <= 0 || h <= 0) return [];
  const totalVal = positive.reduce((s, it) => s + it.value, 0);
  if (totalVal <= 0) return [];

  const totalArea = w * h;
  const scaled = positive.map(it => ({ ...it, _area: (it.value / totalVal) * totalArea }));
  const result = [];

  const worstRatio = (row, sideLen) => {
    if (!row.length || sideLen <= 0) return Infinity;
    const sum = row.reduce((s, r) => s + r._area, 0);
    const maxA = Math.max(...row.map(r => r._area));
    const minA = Math.min(...row.map(r => r._area));
    const s2 = sideLen * sideLen;
    return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * minA));
  };

  let curX = x, curY = y, curW = w, curH = h;
  let remaining = scaled.slice();

  while (remaining.length > 0) {
    const shortSide = Math.min(curW, curH);
    const row = [remaining.shift()];
    while (remaining.length > 0) {
      const next = remaining[0];
      if (worstRatio(row.concat([next]), shortSide) <= worstRatio(row, shortSide)) {
        row.push(remaining.shift());
      } else {
        break;
      }
    }

    const rowArea = row.reduce((s, r) => s + r._area, 0);
    if (curW >= curH) {
      // Lay out a vertical column on the left
      const colW = curH > 0 ? rowArea / curH : 0;
      let yCursor = curY;
      row.forEach(item => {
        const tileH = colW > 0 ? item._area / colW : 0;
        result.push({ ...item, x: curX, y: yCursor, w: colW, h: tileH });
        yCursor += tileH;
      });
      curX += colW;
      curW = Math.max(0, curW - colW);
    } else {
      // Lay out a horizontal row on the top
      const rowH = curW > 0 ? rowArea / curW : 0;
      let xCursor = curX;
      row.forEach(item => {
        const tileW = rowH > 0 ? item._area / rowH : 0;
        result.push({ ...item, x: xCursor, y: curY, w: tileW, h: rowH });
        xCursor += tileW;
      });
      curY += rowH;
      curH = Math.max(0, curH - rowH);
    }
  }
  return result;
}

function renderAllocationChart() {
  const box = document.getElementById('alloc-treemap-box');
  const detailEl = document.getElementById('alloc-treemap-detail');
  const emptyDiv = document.getElementById('chart-alloc-empty');
  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  const hideMoney = Fin.isPrivacyMode();
  if (!box) return;

  if (charts.allocation) {
    try { charts.allocation.destroy(); } catch (_) {}
    charts.allocation = null;
  }

  const active = (portfolio?.activeHoldings || []).filter(h => (h.marketValueBase || h.marketValue || 0) > 0);
  if (active.length === 0) {
    box.textContent = '';
    if (emptyDiv) emptyDiv.classList.remove('hidden');
    if (detailEl) mppSafeSetDom(detailEl, '<span class="text-slate-400">No active positions to display</span>');
    return;
  }
  if (emptyDiv) emptyDiv.classList.add('hidden');

  const palette = [
    '#10b981', '#6366f1', '#06b6d4', '#f59e0b', '#ec4899', '#8b5cf6',
    '#3b82f6', '#14b8a6', '#f97316', '#84cc16', '#ef4444', '#a855f7',
    '#0ea5e9', '#22c55e', '#eab308', '#d946ef'
  ];

  let items = [];
  if (allocationViewMode === 'ticker') {
    items = active.map(h => {
      const mv = Fin.round(h.marketValueBase || h.marketValue || 0, 2);
      const cost = Fin.round(h.costBasisBase || Fin.convertCurrency(h.totalCostBasis || 0, h.currency || baseCurr, baseCurr), 2);
      const pnlPct = cost > 0 ? Fin.round(((mv - cost) / cost) * 100, 1) : null;
      return {
        label: h.ticker,
        subLabel: h.companyName || h.sector || '',
        value: mv,
        pnlPct,
        count: 1,
        isTicker: true
      };
    });
  } else if (allocationViewMode === 'currency') {
    const currMap = {};
    active.forEach(h => {
      let c = String(h.currency || 'HKD').trim();
      if (c === 'GBp' || c === 'GBX') c = 'GBP';
      const mv = h.marketValueBase || h.marketValue || 0;
      const cost = h.costBasisBase || Fin.convertCurrency(h.totalCostBasis || 0, h.currency || baseCurr, baseCurr);
      if (!currMap[c]) currMap[c] = { value: 0, cost: 0, count: 0 };
      currMap[c].value += mv;
      currMap[c].cost += cost;
      currMap[c].count += 1;
    });
    items = Object.keys(currMap).map(c => ({
      label: c,
      subLabel: `${currMap[c].count} ${currMap[c].count === 1 ? 'position' : 'positions'}`,
      value: Fin.round(currMap[c].value, 2),
      pnlPct: currMap[c].cost > 0 ? Fin.round(((currMap[c].value - currMap[c].cost) / currMap[c].cost) * 100, 1) : null,
      count: currMap[c].count,
      isTicker: false
    }));
  } else {
    const sectorMap = {};
    active.forEach(h => {
      const s = (typeof getCanonicalHoldingsSector === 'function' ? getCanonicalHoldingsSector(h) : null) || h.sector || 'Equities';
      const mv = h.marketValueBase || h.marketValue || 0;
      const cost = h.costBasisBase || Fin.convertCurrency(h.totalCostBasis || 0, h.currency || baseCurr, baseCurr);
      if (!sectorMap[s]) sectorMap[s] = { value: 0, cost: 0, count: 0 };
      sectorMap[s].value += mv;
      sectorMap[s].cost += cost;
      sectorMap[s].count += 1;
    });
    items = Object.keys(sectorMap).map(s => ({
      label: s,
      subLabel: `${sectorMap[s].count} ${sectorMap[s].count === 1 ? 'position' : 'positions'}`,
      value: Fin.round(sectorMap[s].value, 2),
      pnlPct: sectorMap[s].cost > 0 ? Fin.round(((sectorMap[s].value - sectorMap[s].cost) / sectorMap[s].cost) * 100, 1) : null,
      count: sectorMap[s].count,
      isTicker: false
    }));
  }

  // Strictly sort by Market Value descending
  items.sort((a, b) => b.value - a.value);
  const totalValue = items.reduce((s, it) => s + it.value, 0);
  if (totalValue <= 0) {
    box.textContent = '';
    if (emptyDiv) emptyDiv.classList.remove('hidden');
    return;
  }

  const fmtCompactVal = (v) => {
    const abs = Math.abs(v);
    if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
    return v.toFixed(0);
  };

  // Compute normalized 100x100 squarified treemap layout
  const tiles = computeSquarifiedTreemap(items, 0, 0, 100, 100);
  const isDark = document.documentElement.classList.contains('dark');
  const borderCol = isDark ? '#0f172a' : '#ffffff';

  const updateDetailBar = (tile) => {
    if (!detailEl || !tile) return;
    const pct = ((tile.value / totalValue) * 100).toFixed(1);
    const valStr = hideMoney ? '••••••' : Fin.currency(tile.value, false, baseCurr);
    const pnlHtml = (tile.pnlPct !== null && tile.pnlPct !== undefined)
      ? `<span class="${tile.pnlPct >= 0 ? 'text-emerald-500' : 'text-rose-500'} font-bold">${Fin.percent(tile.pnlPct, true)}</span>`
      : '';
    mppSafeSetDom(detailEl, `
      <div class="flex items-center gap-2 min-w-0">
        <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${tile._color};"></span>
        <strong class="text-slate-900 dark:text-white truncate">${tile.label}</strong>
        ${tile.subLabel ? `<span class="text-slate-400 text-[10px] truncate hidden sm:inline">(${tile.subLabel})</span>` : ''}
      </div>
      <div class="flex items-center gap-2.5 shrink-0">
        <span class="font-bold text-slate-800 dark:text-slate-100">${valStr}</span>
        <span class="px-1.5 py-0.5 rounded bg-brand-500/15 text-brand-600 dark:text-brand-400 font-bold">${pct}%</span>
        ${pnlHtml}
      </div>
    `);
  };

  box.textContent = '';
  tiles.forEach((tile, idx) => {
    const color = palette[idx % palette.length];
    tile._color = color;
    const pct = (tile.value / totalValue) * 100;
    const pctStr = pct.toFixed(1) + '%';
    const areaPct = tile.w * tile.h; // out of 10000
    const showVal = !hideMoney && tile.w >= 16 && tile.h >= 18;
    const showLabel = tile.w >= 10 && tile.h >= 11;
    const showPct = tile.w >= 11 && tile.h >= 14;
    const titleSize = areaPct >= 1400 ? 'text-xs sm:text-sm' : (areaPct >= 500 ? 'text-[11px] sm:text-xs' : 'text-[9.5px]');

    const el = document.createElement('div');
    el.className = 'absolute flex flex-col items-center justify-center text-center overflow-hidden select-none cursor-pointer transition-all duration-150 hover:brightness-110 active:brightness-125 px-1';
    el.style.left = `${tile.x.toFixed(3)}%`;
    el.style.top = `${tile.y.toFixed(3)}%`;
    el.style.width = `${tile.w.toFixed(3)}%`;
    el.style.height = `${tile.h.toFixed(3)}%`;
    el.style.background = `linear-gradient(145deg, ${color}ee, ${color}bb)`;
    el.style.border = `1.5px solid ${borderCol}`;
    el.style.boxSizing = 'border-box';
    el.setAttribute('data-treemap-label', tile.label);
    el.title = hideMoney
      ? `${tile.label}: ${pctStr}`
      : `${tile.label}: ${Fin.currency(tile.value, false, baseCurr)} (${pctStr})`;

    let inner = '';
    if (showLabel) {
      inner += `<div class="font-extrabold text-white leading-tight truncate max-w-full drop-shadow-sm ${titleSize}">${tile.label}</div>`;
    }
    if (showPct) {
      inner += `<div class="font-mono font-bold text-white/95 text-[9.5px] sm:text-[10.5px] leading-tight drop-shadow-sm">${pctStr}</div>`;
    }
    if (showVal) {
      inner += `<div class="font-mono text-white/85 text-[9px] leading-tight truncate max-w-full drop-shadow-sm">${fmtCompactVal(tile.value)}</div>`;
    }
    mppSafeSetDom(el, inner);

    el.addEventListener('mouseenter', () => updateDetailBar(tile));
    el.addEventListener('click', () => updateDetailBar(tile));
    box.appendChild(el);
  });

  // Initialize detail bar with the largest holding/sector/currency tile
  if (tiles.length > 0) updateDetailBar(tiles[0]);
}

function renderDividendsChart() {
  const ctx = document.getElementById('chart-dividends');
  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  if (!ctx) return;

  const monthlyMap = {};
  state.dividends.forEach(d => {
    const m = (d.payDate || '').slice(0, 7) || 'Unknown';
    const dCurr = d.currency || state.prices[d.ticker]?.currency || MarketAPI.getStaticProfile(d.ticker).currency || baseCurr;
    const amtBase = Fin.convertCurrency(d.totalAmount || 0, dCurr, baseCurr);
    monthlyMap[m] = (monthlyMap[m] || 0) + amtBase;
  });

  const hideMoney = Fin.isPrivacyMode();
  const months = Object.keys(monthlyMap).sort();
  const totals = months.map(m => Fin.round(monthlyMap[m], 2));
  const avgYoc = portfolio.totalStockCostBasis > 0
    ? Fin.round((portfolio.totalDividendsEarned / portfolio.totalStockCostBasis) * 100, 2)
    : 0;
  const divBadge = document.getElementById('chart-div-total-badge');
  if (divBadge) {
    divBadge.textContent = hideMoney
      ? `YoC ${avgYoc.toFixed(2)}%`
      : `${Fin.currency(portfolio.totalDividendsEarned, false, baseCurr)} Total`;
  }

  const isDark = document.documentElement.classList.contains('dark');
  const chartLabels = months.length > 0 ? months : ['No Dividends Logged'];
  const chartData = totals.length > 0 ? totals : [0];
  const sig = JSON.stringify({ hideMoney, isDark, baseCurr, chartLabels });

  if (charts.dividends && charts.dividends._renderSig === sig) {
    charts.dividends.data.datasets[0].data = chartData;
    charts.dividends.update('none');
    return;
  }
  if (charts.dividends) charts.dividends.destroy();

  charts.dividends = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: chartLabels,
      datasets: [{
        label: hideMoney ? 'Monthly Dividend (Hidden)' : `Monthly Dividend (${baseCurr})`,
        data: chartData,
        backgroundColor: '#06b6d4',
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: {
        x: { grid: { display: false }, ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: 10 } } },
        y: {
          grid: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: 10 },
            precision: 0,
            callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, baseCurr, false, hideMoney)
          }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (c) => hideMoney
              ? ' Monthly Dividend: ••••••'
              : ` ${c.dataset.label}: ${Fin.currency(c.raw, false, baseCurr)}`
          }
        }
      }
    }
  });
  charts.dividends._renderSig = sig;
}

function renderPnlBreakdownChart() {
  const ctx = document.getElementById('chart-pnl-breakdown');
  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  if (!ctx) return;

  const hideMoney = Fin.isPrivacyMode();
  const tickers = Array.from(new Set([
    ...portfolio.activeHoldings.map(h => h.ticker),
    ...Object.keys(portfolio.allHoldingsMap).filter(t => (portfolio.allHoldingsMap[t].realizedGain || 0) !== 0)
  ]));

  const unrealizedSeries = tickers.map(t => {
    const active = portfolio.activeHoldings.find(h => h.ticker === t);
    if (!active) return 0;
    if (hideMoney) return Fin.round(active.unrealizedGainPct || 0, 2);
    return Fin.convertCurrency(active.unrealizedGain, active.currency, baseCurr);
  });
  const realizedSeries = tickers.map(t => {
    const pos = portfolio.allHoldingsMap[t];
    const rg = pos?.realizedGain || 0;
    if (hideMoney) {
      const refCost = (pos?.totalCostBasis > 0 ? pos.totalCostBasis : (pos?.historicalCostBasis || pos?.cumulativeBuyCostBasis || 0));
      return refCost > 0 ? Fin.round((rg / refCost) * 100, 2) : 0;
    }
    const tCurr = state.prices[t]?.currency || MarketAPI.getStaticProfile(t).currency || baseCurr;
    return Fin.convertCurrency(rg, tCurr, baseCurr);
  });

  const isDark = document.documentElement.classList.contains('dark');
  const chartLabels = tickers.length > 0 ? tickers : ['No Positions'];
  const unrData = unrealizedSeries.length > 0 ? unrealizedSeries : [0];
  const realData = realizedSeries.length > 0 ? realizedSeries : [0];
  const sig = JSON.stringify({ hideMoney, isDark, baseCurr, chartLabels });

  if (charts.pnlBreakdown && charts.pnlBreakdown._renderSig === sig && charts.pnlBreakdown.data?.datasets?.length === 2) {
    charts.pnlBreakdown.data.datasets[0].data = unrData;
    charts.pnlBreakdown.data.datasets[1].data = realData;
    charts.pnlBreakdown.update('none');
    return;
  }
  if (charts.pnlBreakdown) charts.pnlBreakdown.destroy();

  charts.pnlBreakdown = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: chartLabels,
      datasets: [
        { label: hideMoney ? 'Unrealized Return (%)' : `Unrealized P&L (${baseCurr})`, data: unrData, backgroundColor: '#10b981', borderRadius: 5 },
        { label: hideMoney ? 'Realized Return (%)' : `Realized P&L (${baseCurr})`, data: realData, backgroundColor: '#6366f1', borderRadius: 5 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: {
        x: { grid: { display: false }, ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: 10 } } },
        y: {
          grid: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: 10 },
            precision: 0,
            callback: (v, i, ticks) => hideMoney ? formatCompactYAxisPercent(v, true) : formatCompactYAxisCurrency(v, i, ticks, baseCurr, true, false)
          }
        }
      },
      plugins: {
        legend: { position: 'top', labels: { color: isDark ? '#94a3b8' : '#475569', font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label: (c) => hideMoney
              ? ` ${c.dataset.label}: ${Fin.percent(c.raw, true)}`
              : ` ${c.dataset.label}: ${Fin.currency(c.raw, true, baseCurr)}`
          }
        }
      }
    }
  });
  charts.pnlBreakdown._renderSig = sig;
}

window.renderCharts = renderCharts;
window.renderMonthlyHistoryChart = renderMonthlyHistoryChart;
window.renderInlineStockChart = renderInlineStockChart;
window.renderAllocationChart = renderAllocationChart;
window.renderDividendsChart = renderDividendsChart;
window.renderPnlBreakdownChart = renderPnlBreakdownChart;

/**
 * Renders the Historical Portfolio Balance & Cashflows Chart at the bottom of the Trades tab:
 * - Cash Inflows (Deposits, Dividends, Stock Sells): Stacked Bar Graph in Blue tone color theme (Left Y-Axis)
 * - Cash Outflows (Stock Buys, Withdrawals): Stacked Bar Graph in Red tone color theme (Left Y-Axis)
 * - Cash Balance (Translucent Orange) & Portfolio Monthly Market Value (Translucent Green):
 *   Stacked Area Chart behind the cashflows stacked bar chart (Right Y-Axis)
 * - Completely hidden when Privacy Mode is ON.
 */
function renderTradesBalanceCashflowChart() {
  const cardEl = document.getElementById('trades-balance-cashflow-chart-card');
  const ctx = document.getElementById('chart-trades-balance-cashflow');
  const emptyOverlay = document.getElementById('chart-trades-cashflow-empty');
  const summaryBadge = document.getElementById('trades-cashflow-summary-badge');

  if (!cardEl || !ctx) return;

  // Hide this entire chart card when Privacy Mode is ON
  if (Fin.isPrivacyMode()) {
    if (charts.tradesBalanceCashflow) {
      charts.tradesBalanceCashflow.destroy();
      charts.tradesBalanceCashflow = null;
    }
    cardEl.classList.add('hidden');
    return;
  }
  cardEl.classList.remove('hidden');

  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  const seriesData = computeMonthlyPortfolioSeries(180, true);

  if (!seriesData || seriesData.labels.length === 0 || (portfolio.activeHoldings.length === 0 && state.transactions.length === 0)) {
    if (charts.tradesBalanceCashflow) {
      charts.tradesBalanceCashflow.destroy();
      charts.tradesBalanceCashflow = null;
    }
    if (emptyOverlay) emptyOverlay.classList.remove('hidden');
    if (summaryBadge) summaryBadge.textContent = 'No Data';
    return;
  }
  if (emptyOverlay) emptyOverlay.classList.add('hidden');

  const {
    labels,
    balanceSeries,
    cashBalanceSeries,
    holdingsValueSeries,
    inflowDepositsSeries,
    inflowDividendsSeries,
    inflowSellsSeries,
    outflowBuysSeries,
    outflowWithdrawalsSeries
  } = seriesData;

  const latestBalance = balanceSeries[balanceSeries.length - 1] || 0;
  const latestCash = cashBalanceSeries[cashBalanceSeries.length - 1] || 0;
  const latestMv = holdingsValueSeries[holdingsValueSeries.length - 1] || 0;

  if (summaryBadge) {
    summaryBadge.textContent = `Total: ${Fin.currency(latestBalance, false, baseCurr)} (Stocks ${Fin.currency(latestMv, false, baseCurr)} · Cash ${Fin.currency(latestCash, false, baseCurr)})`;
  }

  const isDark = document.documentElement.classList.contains('dark');
  const isMobile = DeviceDetector.profile.effectiveMode === 'mobile';
  const sig = JSON.stringify({ rangeMonths: 180, isDark, baseCurr, labelsLen: labels.length });

  if (charts.tradesBalanceCashflow && charts.tradesBalanceCashflow._renderSig === sig && charts.tradesBalanceCashflow.data?.datasets?.length === 7) {
    const ch = charts.tradesBalanceCashflow;
    ch._seriesData = seriesData;
    if (typeof ch._syncFullData === 'function') {
      ch._syncFullData(labels, [
        { data: inflowDepositsSeries },
        { data: inflowDividendsSeries },
        { data: inflowSellsSeries },
        { data: outflowBuysSeries },
        { data: outflowWithdrawalsSeries },
        { data: cashBalanceSeries },
        { data: holdingsValueSeries }
      ]);
    } else {
      ch.data.labels = labels;
      ch.data.datasets[0].data = inflowDepositsSeries;
      ch.data.datasets[1].data = inflowDividendsSeries;
      ch.data.datasets[2].data = inflowSellsSeries;
      ch.data.datasets[3].data = outflowBuysSeries;
      ch.data.datasets[4].data = outflowWithdrawalsSeries;
      ch.data.datasets[5].data = cashBalanceSeries;
      ch.data.datasets[6].data = holdingsValueSeries;
    }
    ch.update('none');
    return;
  }
  if (charts.tradesBalanceCashflow) {
    charts.tradesBalanceCashflow.destroy();
    charts.tradesBalanceCashflow = null;
  }

  charts.tradesBalanceCashflow = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        // 1. Cash Inflows — Stacked Bar Graph in Blue Tone Color Theme (Left Y-Axis 'y', drawn in front: order 1)
        {
          type: 'bar',
          label: `Deposits (${baseCurr})`,
          data: inflowDepositsSeries,
          backgroundColor: isDark ? 'rgba(37, 99, 235, 0.88)' : 'rgba(37, 99, 235, 0.85)',
          borderColor: '#1d4ed8',
          borderWidth: 1,
          borderRadius: 2,
          stack: 'inflows',
          yAxisID: 'y',
          order: 1
        },
        {
          type: 'bar',
          label: `Dividends (${baseCurr})`,
          data: inflowDividendsSeries,
          backgroundColor: isDark ? 'rgba(14, 165, 233, 0.88)' : 'rgba(14, 165, 233, 0.85)',
          borderColor: '#0284c7',
          borderWidth: 1,
          borderRadius: 2,
          stack: 'inflows',
          yAxisID: 'y',
          order: 1
        },
        {
          type: 'bar',
          label: `Stock Sells (${baseCurr})`,
          data: inflowSellsSeries,
          backgroundColor: isDark ? 'rgba(56, 189, 248, 0.88)' : 'rgba(56, 189, 248, 0.85)',
          borderColor: '#0ea5e9',
          borderWidth: 1,
          borderRadius: 2,
          stack: 'inflows',
          yAxisID: 'y',
          order: 1
        },
        // 2. Cash Outflows — Stacked Bar Graph in Red Tone Color Theme (Left Y-Axis 'y', drawn in front: order 1)
        {
          type: 'bar',
          label: `Stock Buys (${baseCurr})`,
          data: outflowBuysSeries,
          backgroundColor: isDark ? 'rgba(225, 29, 72, 0.88)' : 'rgba(225, 29, 72, 0.85)',
          borderColor: '#be123c',
          borderWidth: 1,
          borderRadius: 2,
          stack: 'outflows',
          yAxisID: 'y',
          order: 1
        },
        {
          type: 'bar',
          label: `Withdrawals (${baseCurr})`,
          data: outflowWithdrawalsSeries,
          backgroundColor: isDark ? 'rgba(248, 113, 113, 0.88)' : 'rgba(239, 68, 68, 0.85)',
          borderColor: '#dc2626',
          borderWidth: 1,
          borderRadius: 2,
          stack: 'outflows',
          yAxisID: 'y',
          order: 1
        },
        // 3. Stacked Area Chart Behind the Cashflow Bars (Right Y-Axis 'yBalance', order 2)
        //    - Cash Balance in translucent orange
        //    - Portfolio Monthly Market Value in translucent green
        {
          type: 'line',
          label: `Cash Balance (${baseCurr})`,
          data: cashBalanceSeries,
          borderColor: 'rgba(249, 115, 22, 0.90)',
          backgroundColor: isDark ? 'rgba(249, 115, 22, 0.30)' : 'rgba(249, 115, 22, 0.24)',
          borderWidth: 1.8,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          fill: 'origin',
          stack: 'balance',
          yAxisID: 'yBalance',
          order: 2
        },
        {
          type: 'line',
          label: `Portfolio Market Value (${baseCurr})`,
          data: holdingsValueSeries,
          borderColor: 'rgba(16, 185, 129, 0.90)',
          backgroundColor: isDark ? 'rgba(16, 185, 129, 0.28)' : 'rgba(16, 185, 129, 0.22)',
          borderWidth: 1.8,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          fill: '-1',
          stack: 'balance',
          yAxisID: 'yBalance',
          order: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          stacked: true,
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: isMobile ? 9 : 10 },
            maxTicksLimit: isMobile ? 6 : 12
          }
        },
        y: {
          position: 'left',
          stacked: true,
          beginAtZero: true,
          title: {
            display: !isMobile,
            text: `Cashflows (${baseCurr})`,
            color: isDark ? '#60a5fa' : '#2563eb',
            font: { size: 10, weight: 'bold' }
          },
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
          ticks: {
            color: isDark ? '#93c5fd' : '#2563eb',
            font: { size: isMobile ? 9 : 10 },
            precision: 0,
            callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, baseCurr, false, false)
          }
        },
        yBalance: {
          position: 'right',
          stacked: true,
          beginAtZero: true,
          title: {
            display: !isMobile,
            text: `Portfolio & Cash Balance (${baseCurr})`,
            color: isDark ? '#34d399' : '#059669',
            font: { size: 10, weight: 'bold' }
          },
          grid: { drawOnChartArea: false },
          ticks: {
            color: isDark ? '#6ee7b7' : '#059669',
            font: { size: isMobile ? 9 : 10 },
            precision: 0,
            callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, baseCurr, false, false)
          }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 11,
            color: isDark ? '#cbd5e1' : '#334155',
            font: { size: isMobile ? 10 : 11 }
          }
        },
        tooltip: {
          enabled: false,
          external: (context) => {
            const items = context?.tooltip?.dataPoints;
            if (!items || !items.length) return;
            const idx = items[0].dataIndex;
            const ch = context.chart;
            ch._selectedIndex = idx;
            if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          }
        }
      },
      onClick: (evt, activeEls, ch) => {
        if (activeEls && activeEls.length > 0) {
          const idx = activeEls[0].index;
          ch._selectedIndex = idx;
          if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          ch.draw();
        }
      }
    }
  });
  const renderTradesCashflowDetail = (idx) => {
    const ch = charts.tradesBalanceCashflow;
    if (!ch) return;
    const curLabels = ch.data.labels || [];
    if (!curLabels.length) return;
    const i = Math.max(0, Math.min(curLabels.length - 1, idx));
    const hide = Fin.isPrivacyMode();
    const sd = ch._seriesData || seriesData;
    const rows = [];
    (ch.data.datasets || []).forEach(ds => {
      const val = Number(ds.data?.[i] || 0);
      if (ds.type === 'bar' && val <= 0) return;
      rows.push({
        label: ds.label,
        value: hide ? '••••••' : Fin.currency(val, false, baseCurr),
        color: ds.borderColor || ds.backgroundColor
      });
    });
    const totBal = sd.balanceSeries?.[i] || 0;
    const extra = `<span class="px-1.5 py-0.5 rounded bg-brand-500/15 text-brand-600 dark:text-brand-400 font-bold">Total: ${hide ? '••••••' : Fin.currency(totBal, false, baseCurr)}</span>`;
    renderDockedChartDetail('trades-cashflow-detail', curLabels[i], rows, extra);
  };
  charts.tradesBalanceCashflow._renderSig = sig;
  charts.tradesBalanceCashflow._seriesData = seriesData;
  charts.tradesBalanceCashflow._drawSelectionMarkers = true;
  charts.tradesBalanceCashflow._renderDetail = renderTradesCashflowDetail;
  charts.tradesBalanceCashflow._selectedIndex = labels.length - 1;
  renderTradesCashflowDetail(labels.length - 1);
  attachTimeAxisZoomPan(charts.tradesBalanceCashflow, {
    defaultMin: Math.max(0, labels.length - 12),
    defaultMax: Math.max(0, labels.length - 1)
  });
}

window.renderTradesBalanceCashflowChart = renderTradesBalanceCashflowChart;

// =========================================================================
// v3.12.0: 12M LOOKBACK (ACTUAL) & 12M PROJECTED DIVIDEND CASHFLOW (DIVIDENDS TAB)
// =========================================================================
function renderProjectedDividendCalendarChart() {
  const ctx = document.getElementById('chart-projected-div-calendar');
  const emptyDiv = document.getElementById('chart-proj-div-empty');
  const filterSelect = document.getElementById('div-calendar-ticker-filter');
  const actAnnualBadge = document.getElementById('actual-div-annual-badge');
  const actAvgBadge = document.getElementById('actual-div-avg-badge');
  const actPeakBadge = document.getElementById('actual-div-peak-badge');
  const projAnnualBadge = document.getElementById('proj-div-annual-badge');
  const projAvgBadge = document.getElementById('proj-div-avg-badge');
  const projPeakBadge = document.getElementById('proj-div-peak-badge');
  if (!ctx) return;

  const baseCurr = portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  const hideMoney = Fin.isPrivacyMode();
  const active = (portfolio?.activeHoldings || []).filter(h => h.shares > 0.0001);

  // Build full historical actual dividend timeline + next 12 projected months:
  //   0 .. splitIdx - 1       = All historical completed months (Actual Lookback, at least 12M)
  //   splitIdx .. totalM - 1  = Current month + next 11 months (Projected Forward 12M)
  const now = new Date();
  const curMonthDate = new Date(now.getFullYear(), now.getMonth(), 1);
  const defaultLookbackStart = new Date(now.getFullYear(), now.getMonth() - 12, 1);
  let earliestStart = defaultLookbackStart;

  (state?.dividends || []).forEach(div => {
    const amtNative = Number(div.totalAmount ?? div.amount ?? 0);
    if (!Number.isFinite(amtNative) || amtNative <= 0) return;
    const rawDate = String(div.payDate || div.exDate || div.date || '');
    const mMatch = rawDate.match(/^(\d{4})-(\d{2})/);
    if (!mMatch) return;
    const yr = parseInt(mMatch[1], 10);
    const mo = parseInt(mMatch[2], 10) - 1;
    if (yr < 2000 || mo < 0 || mo > 11) return;
    const dt = new Date(yr, mo, 1);
    if (dt < earliestStart) earliestStart = dt;
  });

  const endProjDate = new Date(now.getFullYear(), now.getMonth() + 11, 1);
  const ymList = [];
  const curMonthStr = `${curMonthDate.getFullYear()}-${String(curMonthDate.getMonth() + 1).padStart(2, '0')}`;
  for (let d = new Date(earliestStart.getFullYear(), earliestStart.getMonth(), 1); d <= endProjDate; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    ymList.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const totalMonths = ymList.length;
  const splitIdx = Math.max(12, ymList.indexOf(curMonthStr));
  const ymIndexMap = {};
  ymList.forEach((ym, i) => { ymIndexMap[ym] = i; });
  const compactLabels = ymList.map(ym => ym.slice(2)); // e.g. '23-06' .. '27-11'

  // 1. Aggregate ACTUAL logged dividend payouts across all historical months (indices 0 .. splitIdx - 1)
  const allTickerSeries = {};
  const ensureTickerArr = (sym) => {
    if (!allTickerSeries[sym]) allTickerSeries[sym] = new Array(totalMonths).fill(0);
    return allTickerSeries[sym];
  };

  (state?.dividends || []).forEach(div => {
    const sym = MarketAPI.normalizeTicker(div.ticker);
    if (!sym) return;
    const rawDate = String(div.payDate || div.exDate || div.date || '');
    const ym = rawDate.slice(0, 7);
    const idx = ymIndexMap[ym];
    if (idx === undefined || idx < 0 || idx >= splitIdx) return;
    const amtNative = Number(div.totalAmount ?? div.amount ?? 0);
    if (!Number.isFinite(amtNative) || amtNative <= 0) return;
    const curr = div.currency || state?.prices?.[sym]?.currency || state?.fundamentals?.[sym]?.currency || MarketAPI.getStaticProfile(sym).currency || baseCurr;
    const amtBase = Fin.convertCurrency(amtNative, curr, baseCurr);
    const arr = ensureTickerArr(sym);
    arr[idx] = Fin.round(arr[idx] + amtBase, 2);
  });

  // 2. Aggregate PROJECTED dividend payouts for Next 12M (indices 12..23)
  active.forEach(h => {
    const hCurr = h.currency || 'HKD';
    const whtRate = Number(h.divInfo?.whtRate ?? 0);
    const schedObj = state?.dividendSchedules?.[h.ticker]
      || (typeof buildDividendScheduleForTicker === 'function' ? buildDividendScheduleForTicker(h.ticker, null, h.currentPrice || 0, hCurr) : null);
    const hist = Array.isArray(schedObj?.history) ? schedObj.history : [];
    const cutoff = new Date(now.getFullYear(), now.getMonth() - 12, now.getDate());
    const recent12m = hist.filter(d => {
      const dt = new Date(d.exDate || d.date);
      return !isNaN(dt.getTime()) && dt >= cutoff && Number(d.amount || 0) > 0;
    });

    const calMonthProj = new Array(12).fill(0); // keyed by calendar month 0..11 (Jan..Dec)
    if (recent12m.length > 0) {
      // Deduplicate by calendar month across years: if a 12M window catches both YYYY-1 and YYYY
      // for the same calendar month (e.g. 2025-12-02 and 2026-12-02), keep only the latest year's
      // payout(s) for that calendar month so it is never double-counted.
      const byCalMonth = {}; // mIdx -> { latestYear, totalBase }
      recent12m.forEach(d => {
        const dt = new Date(d.payDate || d.exDate || d.date);
        if (!isNaN(dt.getTime())) {
          const mIdx = dt.getMonth();
          const yr = dt.getFullYear();
          const netAmtNative = Number(d.amount || 0) * h.shares * (1 - whtRate);
          const netAmtBase = Fin.convertCurrency(netAmtNative, hCurr, baseCurr);
          if (!byCalMonth[mIdx] || yr > byCalMonth[mIdx].latestYear) {
            byCalMonth[mIdx] = { latestYear: yr, totalBase: netAmtBase };
          } else if (yr === byCalMonth[mIdx].latestYear) {
            byCalMonth[mIdx].totalBase += netAmtBase;
          }
        }
      });
      Object.keys(byCalMonth).forEach(mIdx => {
        calMonthProj[Number(mIdx)] = byCalMonth[mIdx].totalBase;
      });
    } else if (Number(h.annualForwardDivBase || 0) > 0) {
      const ann = Number(h.annualForwardDivBase);
      const nextDt = h.divInfo?.nextExDate ? new Date(h.divInfo.nextExDate) : null;
      const startM = (nextDt && !isNaN(nextDt.getTime())) ? nextDt.getMonth() : 2;
      const cad = String(h.divInfo?.cadence || 'Quarterly').toLowerCase();
      if (cad.includes('month')) {
        for (let i = 0; i < 12; i++) calMonthProj[i] += ann / 12;
      } else if (cad.includes('semi')) {
        calMonthProj[startM % 12] += ann / 2;
        calMonthProj[(startM + 6) % 12] += ann / 2;
      } else if (cad.includes('annual')) {
        calMonthProj[startM % 12] += ann;
      } else {
        for (let k = 0; k < 4; k++) calMonthProj[(startM + k * 3) % 12] += ann / 4;
      }
    }

    const totalProjForTicker = calMonthProj.reduce((a, b) => a + b, 0);
    if (totalProjForTicker > 0.01) {
      const arr = ensureTickerArr(h.ticker);
      for (let i = splitIdx; i < totalMonths; i++) {
        const calM = Number(ymList[i].slice(5, 7)) - 1;
        arr[i] = Fin.round(arr[i] + calMonthProj[calM], 2);
      }
    }
  });

  // Populate Ticker Filter Dropdown (preserving current selection)
  const allAvailableTickers = Object.keys(allTickerSeries)
    .filter(sym => allTickerSeries[sym].some(v => v > 0.01))
    .sort((a, b) => a.localeCompare(b));

  if (projectedDivTickerFilter && !allAvailableTickers.includes(projectedDivTickerFilter)) {
    projectedDivTickerFilter = '';
  }

  if (filterSelect) {
    const prevVal = projectedDivTickerFilter;
    mppSafeSetDom(filterSelect, `<option value="">All Tickers (${allAvailableTickers.length})</option>`
      + allAvailableTickers.map(sym => `<option value="${sym}" ${sym === prevVal ? 'selected' : ''}>${sym}</option>`).join(''));
    filterSelect.value = prevVal;
  }

  // Apply Ticker Filter
  const visibleTickers = (projectedDivTickerFilter ? [projectedDivTickerFilter] : allAvailableTickers).sort((a, b) => {
    const sumA = (allTickerSeries[a] || []).reduce((x, y) => x + y, 0);
    const sumB = (allTickerSeries[b] || []).reduce((x, y) => x + y, 0);
    return sumB - sumA;
  });

  const monthlyTotals = new Array(totalMonths).fill(0);
  visibleTickers.forEach(sym => {
    const arr = allTickerSeries[sym] || [];
    for (let i = 0; i < totalMonths; i++) {
      monthlyTotals[i] = Fin.round(monthlyTotals[i] + (arr[i] || 0), 2);
    }
  });

  // Separate Aggregated KPI Stats: Past 12M Actual (splitIdx-12 .. splitIdx-1) vs Next 12M Projected (splitIdx .. totalMonths-1)
  const actStartIdx = Math.max(0, splitIdx - 12);
  let actualTotal = 0, actualPeakIdx = actStartIdx;
  for (let i = actStartIdx; i < splitIdx; i++) {
    actualTotal = Fin.round(actualTotal + monthlyTotals[i], 2);
    if (monthlyTotals[i] > monthlyTotals[actualPeakIdx]) actualPeakIdx = i;
  }
  const actualAvg = Fin.round(actualTotal / Math.max(1, splitIdx - actStartIdx), 2);

  let projTotal = 0, projPeakIdx = splitIdx;
  for (let i = splitIdx; i < totalMonths; i++) {
    projTotal = Fin.round(projTotal + monthlyTotals[i], 2);
    if (monthlyTotals[i] > monthlyTotals[projPeakIdx]) projPeakIdx = i;
  }
  const projAvg = Fin.round(projTotal / Math.max(1, totalMonths - splitIdx), 2);
  const hasAnyActual = monthlyTotals.slice(0, splitIdx).some(v => v > 0);

  if (actAnnualBadge) actAnnualBadge.textContent = hideMoney ? 'Total: ••••' : `Total: ${Fin.currency(actualTotal, false, baseCurr)}`;
  if (actAvgBadge) actAvgBadge.textContent = hideMoney ? 'Avg/mo: ••••' : `Avg/mo: ${Fin.currency(actualAvg, false, baseCurr)}`;
  if (actPeakBadge) actPeakBadge.textContent = actualTotal > 0
    ? `Peak: ${compactLabels[actualPeakIdx]}${hideMoney ? '' : ' (' + Fin.currency(monthlyTotals[actualPeakIdx], false, baseCurr) + ')'}`
    : 'Peak: —';

  if (projAnnualBadge) projAnnualBadge.textContent = hideMoney ? 'Total: ••••' : `Total: ${Fin.currency(projTotal, false, baseCurr)}`;
  if (projAvgBadge) projAvgBadge.textContent = hideMoney ? 'Avg/mo: ••••' : `Avg/mo: ${Fin.currency(projAvg, false, baseCurr)}`;
  if (projPeakBadge) projPeakBadge.textContent = projTotal > 0
    ? `Peak: ${compactLabels[projPeakIdx]}${hideMoney ? '' : ' (' + Fin.currency(monthlyTotals[projPeakIdx], false, baseCurr) + ')'}`
    : 'Peak: —';

  if (!hasAnyActual && projTotal <= 0) {
    if (charts.projectedDivCalendar) {
      charts.projectedDivCalendar.destroy();
      charts.projectedDivCalendar = null;
    }
    if (emptyDiv) emptyDiv.classList.remove('hidden');
    return;
  }
  if (emptyDiv) emptyDiv.classList.add('hidden');

  const isDark = document.documentElement.classList.contains('dark');
  const hexToRgba = (hex, alpha) => {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };
  const palette = ['#10b981', '#06b6d4', '#6366f1', '#f59e0b', '#ec4899', '#8b5cf6', '#3b82f6', '#14b8a6', '#f97316', '#84cc16', '#ef4444', '#a855f7'];

  const datasets = (projectedDivMode === 'total')
    ? [
        {
          label: hideMoney ? 'Actual (Historical)' : `Actual Historical (${baseCurr})`,
          data: monthlyTotals.map((v, i) => (i < splitIdx ? v : null)),
          backgroundColor: '#10b981',
          borderRadius: 5
        },
        {
          label: hideMoney ? 'Projected (Next 12M)' : `Projected Next 12M (${baseCurr})`,
          data: monthlyTotals.map((v, i) => (i >= splitIdx ? v : null)),
          backgroundColor: 'rgba(6, 182, 212, 0.48)',
          borderColor: '#06b6d4',
          borderWidth: 1.5,
          borderRadius: 5
        }
      ]
    : visibleTickers.map((sym, idx) => {
        const baseHex = palette[idx % palette.length];
        const arr = allTickerSeries[sym];
        return {
          label: sym,
          data: arr,
          backgroundColor: arr.map((_, i) => (i < splitIdx ? hexToRgba(baseHex, 0.90) : hexToRgba(baseHex, 0.42))),
          borderColor: arr.map((_, i) => (i < splitIdx ? baseHex : hexToRgba(baseHex, 0.85))),
          borderWidth: arr.map((_, i) => (i < splitIdx ? 0 : 1.2)),
          borderRadius: 3
        };
      });

  // Inline vertical divider plugin separating Past 12M Actual (0..11) from Next 12M Projected (12..23)
  const divSplitPlugin = {
    id: 'divActualProjectedDivider',
    afterDatasetsDraw(chart) {
      const xScale = chart.scales?.x;
      const yScale = chart.scales?.y;
      if (!xScale || !yScale) return;
      const off = chart._viewOffset || 0;
      const vPrev = (splitIdx - 1) - off;
      const vNext = splitIdx - off;
      const visLen = chart.data?.labels?.length || 0;
      if (vPrev < 0 || vNext >= visLen) return;
      const xPrev = xScale.getPixelForValue(vPrev);
      const xNext = xScale.getPixelForValue(vNext);
      if (!Number.isFinite(xPrev) || !Number.isFinite(xNext)) return;
      const midX = (xPrev + xNext) / 2;
      const c = chart.ctx;
      c.save();
      c.beginPath();
      c.setLineDash([4, 4]);
      c.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.45)';
      c.lineWidth = 1.2;
      c.moveTo(midX, yScale.top);
      c.lineTo(midX, yScale.bottom);
      c.stroke();
      c.setLineDash([]);
      c.font = 'bold 9.5px ui-monospace, SFMono-Regular, monospace';
      c.fillStyle = isDark ? '#34d399' : '#059669';
      c.textAlign = 'right';
      c.fillText('ACTUAL', midX - 6, yScale.top + 11);
      c.fillStyle = isDark ? '#22d3ee' : '#0891b2';
      c.textAlign = 'left';
      c.fillText('PROJECTED 12M', midX + 6, yScale.top + 11);
      c.restore();
    }
  };

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const tickerColorMap = {};
  visibleTickers.forEach((sym, idx) => {
    tickerColorMap[sym] = palette[idx % palette.length];
  });

  const renderDivMonthDetail = (idx) => {
    const detailEl = document.getElementById('div-calendar-detail');
    if (!detailEl) return;
    const i = Math.max(0, Math.min(totalMonths - 1, Number(idx)));
    const isActual = i < splitIdx;
    const monthStr = ymList[i];
    const totalAmt = monthlyTotals[i] || 0;
    const tagCls = isActual
      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
      : 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30';

    const payingTickers = visibleTickers
      .map(sym => ({ sym, amt: Number(allTickerSeries[sym]?.[i] || 0), color: tickerColorMap[sym] || '#06b6d4' }))
      .filter(t => t.amt > 0.005)
      .sort((a, b) => b.amt - a.amt);

    const headerHtml = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 text-slate-900 dark:text-white font-bold">${monthStr}</span>
          <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${tagCls}">${isActual ? 'Actual' : 'Projected'}</span>
          <span class="text-[10px] text-slate-400">${payingTickers.length} ${payingTickers.length === 1 ? 'ticker' : 'tickers'}</span>
        </div>
        <div class="font-bold ${isActual ? 'text-emerald-600 dark:text-emerald-400' : 'text-cyan-600 dark:text-cyan-400'}">
          Month Total: ${hideMoney ? '••••••' : Fin.currency(totalAmt, false, baseCurr)}
        </div>
      </div>`;

    const chipsHtml = payingTickers.length > 0
      ? `<div class="flex flex-wrap gap-1.5 pt-0.5">${payingTickers.map(t => `
          <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white dark:bg-dark-card border border-slate-200/80 dark:border-slate-700/80 text-[10.5px]">
            <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${t.color};"></span>
            <span class="font-bold text-slate-800 dark:text-slate-100">${t.sym}</span>
            <span class="text-slate-600 dark:text-slate-300">${hideMoney ? '••••' : Fin.currency(t.amt, false, baseCurr)}</span>
          </span>`).join('')}</div>`
      : `<div class="text-[10.5px] text-slate-400">No dividend payouts in ${monthStr}</div>`;

    mppSafeSetDom(detailEl, headerHtml + chipsHtml);
  };

  if (charts.projectedDivCalendar) charts.projectedDivCalendar.destroy();
  charts.projectedDivCalendar = new Chart(ctx, {
    type: 'bar',
    data: { labels: compactLabels, datasets },
    plugins: [divSplitPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (evt, activeEls, ch) => {
        if (activeEls && activeEls.length > 0) {
          const idx = activeEls[0].index;
          ch._selectedIndex = idx;
          renderDivMonthDetail(idx + (ch._viewOffset || 0));
          ch.draw();
        }
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: isMobile ? 9 : 10 },
            maxRotation: 35,
            autoSkip: true,
            maxTicksLimit: isMobile ? 7 : 12
          }
        },
        y: {
          stacked: true,
          grid: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: 10 },
            precision: 0,
            callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, baseCurr, false, hideMoney)
          }
        }
      },
      plugins: {
        legend: {
          display: (projectedDivMode === 'total') || (visibleTickers.length <= 12),
          position: 'bottom',
          labels: { boxWidth: 10, color: isDark ? '#94a3b8' : '#475569', font: { size: 10 } }
        },
        tooltip: {
          enabled: false,
          external: (context) => {
            const items = context?.tooltip?.dataPoints;
            if (!items || !items.length) return;
            const idx = items[0].dataIndex;
            context.chart._selectedIndex = idx;
            renderDivMonthDetail(idx + (context.chart._viewOffset || 0));
          }
        }
      }
    }
  });
  const divDefMin = Math.max(0, splitIdx - 12);
  const divDefMax = Math.max(0, totalMonths - 1);
  const initDivIdx = projTotal > 0 ? projPeakIdx : actualPeakIdx;
  charts.projectedDivCalendar._selectedIndex = initDivIdx;
  renderDivMonthDetail(initDivIdx);
  attachTimeAxisZoomPan(charts.projectedDivCalendar, {
    defaultMin: divDefMin,
    defaultMax: divDefMax,
    resetLabel: 'Reset 24M'
  });
}
window.renderProjectedDividendCalendarChart = renderProjectedDividendCalendarChart;

// =========================================================================
// v3.14.0: STACKED PERIODIC UNREALIZED P&L, REALIZED P&L & DIVIDENDS CHART
// =========================================================================
function renderScorecardStackedChart(scorecardData) {
  const ctx = document.getElementById('chart-scorecard-stacked');
  const emptyDiv = document.getElementById('chart-scorecard-empty');
  if (!ctx) return;

  const dataObj = scorecardData || (typeof computePeriodicTradeScorecard === 'function'
    ? computePeriodicTradeScorecard(typeof scorecardGranularity !== 'undefined' ? scorecardGranularity : 'yearly')
    : null);
  if (!dataObj || !Array.isArray(dataObj.rows) || dataObj.rows.length === 0) {
    if (charts.scorecardStacked) {
      charts.scorecardStacked.destroy();
      charts.scorecardStacked = null;
    }
    if (emptyDiv) emptyDiv.classList.remove('hidden');
    return;
  }
  if (emptyDiv) emptyDiv.classList.add('hidden');

  const baseCurr = dataObj.baseCurr || portfolio?.baseCurrency || state?.settings?.currency || 'HKD';
  const hideMoney = Fin.isPrivacyMode();
  const isDark = document.documentElement.classList.contains('dark');

  // Chronological order (oldest -> newest left to right), respecting active 1-Y / 2-Y / 3-Y / ALL range
  let chronoRows = dataObj.rows.slice().reverse();
  if (!scorecardData && typeof scorecardRangeYears !== 'undefined' && scorecardRangeYears > 0) {
    const maxP = dataObj.mode === 'monthly' ? scorecardRangeYears * 12 : (dataObj.mode === 'quarterly' ? scorecardRangeYears * 4 : scorecardRangeYears);
    chronoRows = chronoRows.slice(-maxP);
  }

  const labels = chronoRows.map(r => (dataObj.mode === 'monthly' ? r.period.slice(2) : r.period));
  const fullPeriods = chronoRows.map(r => r.period);
  const unrealizedData = chronoRows.map(r => Fin.round(Number(r.unrealizedPnlBase || 0), 2));
  const realizedData = chronoRows.map(r => Fin.round(Number(r.realizedPnlBase || 0), 2));
  const dividendsData = chronoRows.map(r => Fin.round(Number(r.dividendsBase || 0), 2));
  const netTotalData = chronoRows.map((r, i) => Fin.round(unrealizedData[i] + realizedData[i] + dividendsData[i], 2));

  const sig = JSON.stringify({ mode: dataObj.mode, isDark, hideMoney, baseCurr, fullPeriods });
  if (charts.scorecardStacked && charts.scorecardStacked._renderSig === sig) {
    const ch = charts.scorecardStacked;
    ch._fullPeriods = fullPeriods;
    if (typeof ch._syncFullData === 'function') {
      ch._syncFullData(labels, [
        { data: unrealizedData },
        { data: realizedData },
        { data: dividendsData },
        { data: netTotalData }
      ]);
    } else {
      ch.data.datasets[0].data = unrealizedData;
      ch.data.datasets[1].data = realizedData;
      ch.data.datasets[2].data = dividendsData;
      ch.data.datasets[3].data = netTotalData;
    }
    ch.update('none');
    if (typeof ch._renderDetail === 'function') {
      const visLast = Math.max(0, (ch.data.labels?.length || 1) - 1);
      ch._selectedIndex = Math.min(ch._selectedIndex ?? visLast, visLast);
      ch._renderDetail(ch._selectedIndex);
    }
    return;
  }
  if (charts.scorecardStacked) charts.scorecardStacked.destroy();

  charts.scorecardStacked = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          type: 'bar',
          label: 'Unrealized P&L',
          data: unrealizedData,
          backgroundColor: 'rgba(139, 92, 246, 0.80)',
          borderColor: '#8b5cf6',
          borderWidth: 1,
          borderRadius: 3,
          stack: 'pnlStack',
          order: 2
        },
        {
          type: 'bar',
          label: 'Realized P&L',
          data: realizedData,
          backgroundColor: 'rgba(16, 185, 129, 0.82)',
          borderColor: '#10b981',
          borderWidth: 1,
          borderRadius: 3,
          stack: 'pnlStack',
          order: 2
        },
        {
          type: 'bar',
          label: 'Dividends',
          data: dividendsData,
          backgroundColor: 'rgba(6, 182, 212, 0.85)',
          borderColor: '#06b6d4',
          borderWidth: 1,
          borderRadius: 3,
          stack: 'pnlStack',
          order: 2
        },
        {
          type: 'line',
          label: 'Net Total',
          data: netTotalData,
          borderColor: '#f59e0b',
          backgroundColor: '#f59e0b',
          borderWidth: 1.4,
          borderDash: [4, 3],
          pointRadius: 1.5,
          pointHoverRadius: 3.5,
          tension: 0.25,
          fill: false,
          order: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: 10 },
            maxRotation: 45
          }
        },
        y: {
          stacked: true,
          grid: {
            color: (c) => (c.tick && c.tick.value === 0)
              ? (isDark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.22)')
              : (isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)')
          },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: 10 },
            precision: 0,
            callback: (v, i, ticks) => formatCompactYAxisCurrency(v, i, ticks, baseCurr, false, hideMoney)
          }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 11, color: isDark ? '#94a3b8' : '#475569', font: { size: 10.5 } }
        },
        tooltip: {
          enabled: false,
          external: (context) => {
            const items = context?.tooltip?.dataPoints;
            if (!items || !items.length) return;
            const idx = items[0].dataIndex;
            const ch = context.chart;
            ch._selectedIndex = idx;
            if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          }
        }
      },
      onClick: (evt, activeEls, ch) => {
        if (activeEls && activeEls.length > 0) {
          const idx = activeEls[0].index;
          ch._selectedIndex = idx;
          if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          ch.draw();
        }
      }
    }
  });
  const renderScorecardDetail = (idx) => {
    const ch = charts.scorecardStacked;
    if (!ch) return;
    const fp = ch._fullPeriods || fullPeriods;
    const visLen = ch.data.labels?.length || fp.length;
    if (!visLen) return;
    const i = Math.max(0, Math.min(visLen - 1, idx));
    const fpIdx = Math.max(0, Math.min(fp.length - 1, i + (ch._viewOffset || 0)));
    const hide = Fin.isPrivacyMode();
    const uVal = Number(ch.data.datasets[0]?.data?.[i] || 0);
    const rVal = Number(ch.data.datasets[1]?.data?.[i] || 0);
    const dVal = Number(ch.data.datasets[2]?.data?.[i] || 0);
    const nVal = Number(ch.data.datasets[3]?.data?.[i] || 0);
    const rows = [
      { label: 'Net Total', value: hide ? '••••••' : Fin.currency(nVal, true, baseCurr), color: '#f59e0b', valueClass: nVal >= 0 ? 'text-emerald-500' : 'text-rose-500' },
      { label: 'Unrealized', value: hide ? '••••••' : Fin.currency(uVal, true, baseCurr), color: '#8b5cf6', valueClass: uVal >= 0 ? 'text-emerald-500' : 'text-rose-500' },
      { label: 'Realized', value: hide ? '••••••' : Fin.currency(rVal, true, baseCurr), color: '#10b981', valueClass: rVal >= 0 ? 'text-emerald-500' : 'text-rose-500' },
      { label: 'Dividends', value: hide ? '••••••' : '+' + Fin.currency(dVal, false, baseCurr), color: '#06b6d4', valueClass: 'text-cyan-500' }
    ];
    renderDockedChartDetail('scorecard-chart-detail', fp[fpIdx], rows);
  };
  charts.scorecardStacked._renderSig = sig;
  charts.scorecardStacked._fullPeriods = fullPeriods;
  charts.scorecardStacked._drawSelectionMarkers = true;
  charts.scorecardStacked._renderDetail = renderScorecardDetail;
  charts.scorecardStacked._selectedIndex = fullPeriods.length - 1;
  renderScorecardDetail(fullPeriods.length - 1);
  const scDefSpan = dataObj.mode === 'monthly' ? 12 : (dataObj.mode === 'quarterly' ? 4 : fullPeriods.length);
  attachTimeAxisZoomPan(charts.scorecardStacked, {
    stateKey: `chart-scorecard-stacked:${dataObj.mode}`,
    defaultMin: Math.max(0, fullPeriods.length - scDefSpan),
    defaultMax: Math.max(0, fullPeriods.length - 1)
  });
}
window.renderScorecardStackedChart = renderScorecardStackedChart;


// =========================================================================
// v3.8.0: HOLDINGS CORRELATION HEATMAP (DASHBOARD)
// =========================================================================
var corrHeatmapMonths = 36;
window.setCorrHeatmapMonths = function(m) {
  corrHeatmapMonths = Number(m) || 36;
  document.querySelectorAll('.corr-range-btn').forEach(b => {
    const act = Number(b.getAttribute('data-corr-range')) === corrHeatmapMonths;
    b.className = act
      ? 'corr-range-btn px-2 py-0.5 rounded-md font-semibold bg-white dark:bg-dark-card shadow text-slate-900 dark:text-white transition'
      : 'corr-range-btn px-2 py-0.5 rounded-md font-semibold text-slate-500 dark:text-slate-400 transition';
  });
  renderHoldingsCorrelationHeatmap();
};

function renderHoldingsCorrelationHeatmap() {
  const box = document.getElementById('dashboard-corr-heatmap-box');
  const insightsEl = document.getElementById('corr-heatmap-insights');
  if (!box) return;

  const active = (portfolio?.activeHoldings || [])
    .filter(h => h.shares > 0.0001 && Array.isArray(state?.historicalPrices?.[h.ticker]) && state.historicalPrices[h.ticker].length >= 5)
    .slice()
    .sort((a, b) => (b.marketValueBase || 0) - (a.marketValueBase || 0))
    .slice(0, 12);

  if (active.length < 2) {
    mppSafeSetDom(box, '<div class="py-8 text-center text-xs text-slate-400">Need at least 2 active holdings with monthly history to compute pairwise correlations.</div>');
    if (insightsEl) insightsEl.textContent = '';
    return;
  }

  // Build monthly return map per ticker over corrHeatmapMonths window
  const retMaps = {};
  active.forEach(h => {
    const bars = (state.historicalPrices[h.ticker] || []).slice(-(corrHeatmapMonths + 1));
    const map = {};
    for (let i = 1; i < bars.length; i++) {
      const p0 = Number(bars[i - 1].rawClose ?? bars[i - 1].close ?? 0);
      const p1 = Number(bars[i].rawClose ?? bars[i].close ?? 0);
      const m = String(bars[i].month || bars[i].date || '').slice(0, 7);
      if (p0 > 0 && p1 > 0 && m) {
        map[m] = (p1 - p0) / p0;
      }
    }
    retMaps[h.ticker] = map;
  });

  const pearson = (mA, mB) => {
    const xs = [], ys = [];
    Object.keys(mA).forEach(k => {
      if (mB[k] !== undefined) { xs.push(mA[k]); ys.push(mB[k]); }
    });
    const n = xs.length;
    if (n < 4) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < n; i++) {
      const ax = xs[i] - mx, ay = ys[i] - my;
      num += ax * ay; dx += ax * ax; dy += ay * ay;
    }
    const den = Math.sqrt(dx * dy);
    return den > 1e-12 ? Fin.round(num / den, 2) : 0;
  };

  let maxPair = null;
  let minPair = null;
  const tickers = active.map(h => h.ticker);
  const matrix = tickers.map((tA, i) => tickers.map((tB, j) => {
    if (i === j) return 1.0;
    const r = pearson(retMaps[tA], retMaps[tB]);
    if (j > i && r !== null) {
      if (!maxPair || r > maxPair.r) maxPair = { a: tA, b: tB, r };
      if (!minPair || r < minPair.r) minPair = { a: tA, b: tB, r };
    }
    return r;
  }));

  if (insightsEl) {
    const chips = [];
    if (maxPair) {
      chips.push(`<span class="px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-mono text-[10.5px]">Highest Overlap: <strong>${maxPair.a} / ${maxPair.b}</strong> (${maxPair.r.toFixed(2)})</span>`);
    }
    if (minPair) {
      chips.push(`<span class="px-2 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-400 border border-teal-500/30 font-mono text-[10.5px]">Best Diversifier: <strong>${minPair.a} / ${minPair.b}</strong> (${minPair.r.toFixed(2)})</span>`);
    }
    mppSafeSetDom(insightsEl, chips.join(' '));
  }

  const cellColor = (r, isDiag) => {
    if (isDiag) return 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-500 dark:text-slate-300';
    if (r === null) return 'bg-slate-100/50 dark:bg-slate-800/40 text-slate-400';
    if (r >= 0.75) return 'bg-rose-500/35 text-rose-700 dark:text-rose-200 font-bold';
    if (r >= 0.45) return 'bg-amber-500/25 text-amber-700 dark:text-amber-200';
    if (r >= 0.15) return 'bg-slate-500/15 text-slate-700 dark:text-slate-300';
    if (r >= -0.15) return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    return 'bg-teal-500/30 text-teal-700 dark:text-teal-200 font-bold';
  };

  const shortLbl = (t) => t.replace(/\.HK$|\.L$/i, '');
  let tbl = '<table class="w-full text-[10.5px] font-mono border-collapse whitespace-nowrap"><thead><tr><th class="p-1.5 text-left text-slate-400 sticky left-0 bg-white dark:bg-dark-card z-10">Ticker</th>';
  tickers.forEach(t => {
    tbl += `<th class="p-1.5 text-center text-slate-500 dark:text-slate-400" title="${t}">${shortLbl(t)}</th>`;
  });
  tbl += '</tr></thead><tbody>';
  tickers.forEach((tA, i) => {
    tbl += `<tr><td class="p-1.5 font-bold text-slate-700 dark:text-slate-200 sticky left-0 bg-white dark:bg-dark-card z-10 border-r border-slate-100 dark:border-slate-800" title="${tA}">${shortLbl(tA)}</td>`;
    tickers.forEach((tB, j) => {
      const r = matrix[i][j];
      const cls = cellColor(r, i === j);
      const txt = r === null ? '—' : r.toFixed(2);
      tbl += `<td class="p-1 text-center"><div class="rounded px-1.5 py-1 ${cls}" title="${tA} vs ${tB}: r = ${txt}">${txt}</div></td>`;
    });
    tbl += '</tr>';
  });
  tbl += '</tbody></table>';
  mppSafeSetDom(box, tbl);
}
window.renderHoldingsCorrelationHeatmap = renderHoldingsCorrelationHeatmap;

// =========================================================================
// v3.8.0: MULTI-TICKER RELATIVE PERFORMANCE OVERLAY (DASHBOARD)
// =========================================================================
var multiCompareMonths = 24;
window.setMultiCompareMonths = function(m) {
  multiCompareMonths = Number(m) || 24;
  document.querySelectorAll('.compare-range-btn').forEach(b => {
    const act = Number(b.getAttribute('data-compare-range')) === multiCompareMonths;
    b.className = act
      ? 'compare-range-btn px-2 py-0.5 rounded-md font-semibold bg-white dark:bg-dark-card shadow text-slate-900 dark:text-white transition'
      : 'compare-range-btn px-2 py-0.5 rounded-md font-semibold text-slate-500 dark:text-slate-400 transition';
  });
  renderMultiTickerCompareChart();
};

window.addMultiCompareTicker = function(rawTicker) {
  const sym = MarketAPI.normalizeTicker(rawTicker);
  if (!sym) return;
  if (!state.settings) state.settings = {};
  if (!Array.isArray(state.settings.compareTickers)) state.settings.compareTickers = [];
  if (state.settings.compareTickers.includes(sym)) return;
  if (state.settings.compareTickers.length >= 6) {
    if (typeof showToast === 'function') showToast('Compare up to 6 tickers at a time.', 'info');
    return;
  }
  state.settings.compareTickers.push(sym);
  saveState();
  renderMultiTickerCompareChart();
};

window.removeMultiCompareTicker = function(sym) {
  if (!Array.isArray(state?.settings?.compareTickers)) return;
  state.settings.compareTickers = state.settings.compareTickers.filter(t => t !== sym);
  saveState();
  renderMultiTickerCompareChart();
};

function renderMultiTickerCompareChart() {
  const ctx = document.getElementById('chart-multi-compare');
  const chipsEl = document.getElementById('multi-compare-chips');
  const dl = document.getElementById('multi-compare-datalist');
  const summaryEl = document.getElementById('multi-compare-summary');
  const emptyEl = document.getElementById('chart-multi-compare-empty');
  if (!ctx) return;

  // Populate autocomplete datalist
  if (dl) {
    const known = new Set(['2800.HK', 'VOO', 'VWRA.L']);
    (portfolio?.allHoldings || []).forEach(h => known.add(h.ticker));
    (state?.watchlist || []).forEach(w => known.add(w.ticker));
    mppSafeSetDom(dl, Array.from(known).sort().map(t => `<option value="${t}"></option>`).join(''));
  }

  if (!state.settings) state.settings = {};
  if (!Array.isArray(state.settings.compareTickers) || state.settings.compareTickers.length === 0) {
    const defaults = (portfolio?.activeHoldings || [])
      .slice()
      .sort((a, b) => (b.marketValueBase || 0) - (a.marketValueBase || 0))
      .slice(0, 4)
      .map(h => h.ticker);
    if (defaults.length > 0) state.settings.compareTickers = defaults;
  }
  const syms = Array.isArray(state.settings.compareTickers) ? state.settings.compareTickers : [];
  const palette = ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'];

  if (chipsEl) {
    mppSafeSetDom(chipsEl, syms.map((sym, idx) => `
      <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
        <span class="w-2 h-2 rounded-full" style="background:${palette[idx % palette.length]}"></span>
        <span>${sym}</span>
        <button type="button" onclick="removeMultiCompareTicker('${sym}')" class="text-slate-400 hover:text-rose-500 ml-0.5" title="Remove ${sym}">&times;</button>
      </span>
    `).join(''));
  }

  // Gather union of months across selected tickers
  const monthSet = new Set();
  const priceMaps = {};
  syms.forEach(sym => {
    const hist = state?.historicalPrices?.[sym] || [];
    const map = {};
    hist.forEach(b => {
      const m = String(b.month || b.date || '').slice(0, 7);
      const p = Number(b.rawClose ?? b.close ?? 0);
      if (m && p > 0) { map[m] = p; monthSet.add(m); }
    });
    priceMaps[sym] = map;
  });

  const allMonths = Array.from(monthSet).sort();
  const labels = allMonths.slice();
  const mcDefMin = Math.max(0, labels.length - 12);
  const mcDefMax = Math.max(0, labels.length - 1);
  if (syms.length === 0 || labels.length < 2) {
    if (charts.multiCompare) { charts.multiCompare.destroy(); charts.multiCompare = null; }
    if (emptyEl) emptyEl.classList.remove('hidden');
    if (summaryEl) summaryEl.textContent = '';
    return;
  }
  if (emptyEl) emptyEl.classList.add('hidden');

  const perfSummary = [];
  const datasets = syms.map((sym, idx) => {
    const map = priceMaps[sym] || {};
    const liveP = Number(state?.prices?.[sym]?.price || 0);
    if (liveP > 0) map[labels[labels.length - 1]] = liveP;

    let lastKnown = null;
    const sortedM = Object.keys(map).sort();
    for (let i = 0; i < sortedM.length; i++) {
      if (sortedM[i] <= labels[0]) lastKnown = map[sortedM[i]];
      else break;
    }
    const rawSeries = labels.map(m => {
      if (map[m] > 0) lastKnown = map[m];
      return lastKnown > 0 ? lastKnown : null;
    });
    const rebaseAt = (startIdx) => {
      let bP = null;
      for (let k = Math.max(0, startIdx); k < rawSeries.length; k++) {
        if (rawSeries[k] > 0) { bP = rawSeries[k]; break; }
      }
      if (!bP) return rawSeries.map(() => null);
      return rawSeries.map(v => (v > 0 ? Fin.round(((v - bP) / bP) * 100, 2) : null));
    };
    const series = rebaseAt(mcDefMin);
    const endVal = series.slice().reverse().find(v => v !== null);
    if (endVal !== undefined) perfSummary.push({ sym, pct: endVal });

    return {
      label: sym,
      data: series,
      _rebaseAt: rebaseAt,
      borderColor: palette[idx % palette.length],
      borderWidth: 1.75,
      fill: false,
      tension: 0.28,
      pointRadius: 0,
      pointHoverRadius: 4
    };
  });

  if (summaryEl) {
    perfSummary.sort((a, b) => b.pct - a.pct);
    if (perfSummary.length >= 2) {
      const lead = perfSummary[0];
      const lag = perfSummary[perfSummary.length - 1];
      mppSafeSetDom(summaryEl, `
        <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-mono text-[10.5px]">Leader: <strong>${lead.sym}</strong> (${Fin.percent(lead.pct, true)})</span>
        <span class="px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-mono text-[10.5px]">Laggard: <strong>${lag.sym}</strong> (${Fin.percent(lag.pct, true)})</span>
      `);
    } else {
      summaryEl.textContent = '';
    }
  }

  const isDark = document.documentElement.classList.contains('dark');
  if (charts.multiCompare) charts.multiCompare.destroy();
  charts.multiCompare = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' },
          ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: 10 }, maxTicksLimit: 10 }
        },
        y: {
          grid: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
          ticks: {
            color: isDark ? '#94a3b8' : '#64748b',
            font: { size: 10 },
            precision: 0,
            callback: (v) => formatCompactYAxisPercent(v, true)
          }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 10, color: isDark ? '#cbd5e1' : '#334155', font: { size: 11 } }
        },
        tooltip: {
          enabled: false,
          external: (context) => {
            const items = context?.tooltip?.dataPoints;
            if (!items || !items.length) return;
            const idx = items[0].dataIndex;
            const ch = context.chart;
            ch._selectedIndex = idx;
            if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          }
        }
      },
      onClick: (evt, activeEls, ch) => {
        if (activeEls && activeEls.length > 0) {
          const idx = activeEls[0].index;
          ch._selectedIndex = idx;
          if (typeof ch._renderDetail === 'function') ch._renderDetail(idx);
          ch.draw();
        }
      }
    }
  });
  const renderMultiCompareDetail = (idx) => {
    const ch = charts.multiCompare;
    if (!ch) return;
    const curLabels = ch.data.labels || [];
    if (!curLabels.length) return;
    const i = Math.max(0, Math.min(curLabels.length - 1, idx));
    const rows = (ch.data.datasets || []).map(ds => {
      const v = ds.data?.[i];
      if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
      return {
        label: ds.label,
        value: Fin.percent(v, true),
        color: ds.borderColor,
        valueClass: Number(v) >= 0 ? 'text-emerald-500' : 'text-rose-500'
      };
    }).filter(Boolean).sort((a, b) => parseFloat(b.value) - parseFloat(a.value));
    renderDockedChartDetail('multi-compare-detail', curLabels[i], rows);
  };
  charts.multiCompare._drawSelectionMarkers = true;
  charts.multiCompare._renderDetail = renderMultiCompareDetail;
  charts.multiCompare._selectedIndex = labels.length - 1;
  renderMultiCompareDetail(labels.length - 1);
  attachTimeAxisZoomPan(charts.multiCompare, {
    defaultMin: mcDefMin,
    defaultMax: mcDefMax,
    onViewportChange: (lo, hi, fullDs) => {
      (charts.multiCompare?.data?.datasets || []).forEach((ds, idx) => {
        if (typeof ds._rebaseAt === 'function' && fullDs?.[idx]) {
          fullDs[idx].data = ds._rebaseAt(lo);
        }
      });
    }
  });
}
window.renderMultiTickerCompareChart = renderMultiTickerCompareChart;
