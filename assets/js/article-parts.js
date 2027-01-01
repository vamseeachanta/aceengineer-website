// The labels, window switch and fragment links work before this script runs.
(() => {
  'use strict';

  // Share one scale, markup and validation between the build and live calculators.
  function range({ rows, unit }, text) {
    const round = n => Number(n.toFixed(2));
    const lo = Math.min(...rows.map(r => r.low));
    const hi = Math.max(...rows.map(r => r.high));
    const position = n => hi === lo ? 50 : round(100 * (n - lo) / (hi - lo));
    return `<div class="ap-axis"><span>${lo} ${text(unit)}</span><b>Median</b><span>${hi} ${text(unit)}</span></div>
      <ul>${rows.map(r => {
        if (!([r.low, r.median, r.high].every(Number.isFinite) && r.low <= r.median &&
          r.median <= r.high && Number.isInteger(r.year))) {
          throw new Error('Article part requires low ≤ median ≤ high and a source year');
        }
        return `<li tabindex="0" data-ap-tip><span><strong>${text(r.label)}</strong> · ${r.low}–${r.high} ${text(unit)}${r.openEnd ? ' or longer' : ''} · Median ${r.median} ${text(unit)}</span>
          <span class="ap-source"> ${text(r.source)}, ${r.year}</span>
          <div class="ap-track" aria-hidden="true"><i style="left:${position(r.low)}%;right:${round(100 - position(r.high))}%"></i><b style="left:${position(r.median)}%"></b></div></li>`;
      }).join('')}</ul>`;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { range };
    return;
  }

  const tip = document.createElement('div');
  tip.className = 'ap-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);

  let active;
  function hide() {
    tip.hidden = true;
    active = null;
  }

  function show(mark) {
    const label = document.getElementById(mark.getAttribute('aria-labelledby')) || mark;
    tip.textContent = label.textContent.trim().replace(/\s+/g, ' ');
    tip.hidden = false;
    active = mark;
    const box = mark.getBoundingClientRect();
    const x = (box.left + box.right - tip.offsetWidth) / 2;
    tip.style.left = Math.max(8, Math.min(x, document.documentElement.clientWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = (box.top > tip.offsetHeight + 8 ? box.top - tip.offsetHeight : box.bottom) + 'px';
  }

  function bindTip(mark) {
    mark.addEventListener('focus', () => show(mark));
    mark.addEventListener('pointerenter', () => show(mark));
    mark.addEventListener('click', () => show(mark));
    mark.addEventListener('blur', () => { if (active === mark) hide(); });
    mark.addEventListener('pointerleave', e => {
      if (active === mark && e.relatedTarget !== tip && e.pointerType !== 'touch') hide();
    });
  }
  document.querySelectorAll('.ap [data-ap-tip]').forEach(bindTip);

  window.ArticleParts = {
    updateRange(figure, data) {
      const label = document.createElement('span');
      const escapeText = value => {
        label.textContent = value;
        return label.innerHTML;
      };
      if (figure.contains(active)) hide();
      figure.innerHTML = `<figcaption>${escapeText(data.title)}</figcaption>${range(data, escapeText)}`;
      figure.querySelectorAll('[data-ap-tip]').forEach(bindTip);
    },
  };
  tip.addEventListener('pointerleave', hide);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  document.addEventListener('pointerdown', e => {
    if (!active?.contains(e.target) && e.target !== tip) hide();
  });
  // A scroll event can arrive just after a mark receives focus or hover.
  window.addEventListener('scroll', () => {
    if (active && active.matches(':focus-visible, :hover')) show(active);
    else hide();
  }, true);
  window.addEventListener('resize', hide);

  // Restore the reader's original folds after print preview.
  let closed = [];
  window.addEventListener('beforeprint', () => {
    closed = [...document.querySelectorAll('.ap-appendix:not([open])')];
    closed.forEach(fold => { fold.open = true; });
  });
  window.addEventListener('afterprint', () => closed.forEach(fold => { fold.open = false; }));
})();
