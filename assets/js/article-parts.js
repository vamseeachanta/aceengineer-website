// The labels, window switch and fragment links work before this script runs.
(() => {
  'use strict';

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

  document.querySelectorAll('.ap [data-ap-tip]').forEach(mark => {
    mark.addEventListener('focus', () => show(mark));
    mark.addEventListener('pointerenter', () => show(mark));
    mark.addEventListener('click', () => show(mark));
    mark.addEventListener('blur', () => { if (active === mark) hide(); });
    mark.addEventListener('pointerleave', e => {
      if (active === mark && e.relatedTarget !== tip && e.pointerType !== 'touch') hide();
    });
  });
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
