/* Let keyboard users scroll wide tables, code and charts.
 * Chrome and Firefox focus a scrolling box by themselves; Safari needs a tabindex.
 * Only boxes that overflow now, and hold nothing focusable, are changed. */
(function() {
    'use strict';

    var FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';

    function update() {
        document.querySelectorAll('main div, main pre, main table, main p').forEach(function(box) {
            var wide = box.scrollWidth > box.clientWidth + 1 && box.clientWidth > 0;
            if (box.hasAttribute('data-scroll-focus')) {
                if (!wide) {
                    box.removeAttribute('tabindex');
                    box.removeAttribute('data-scroll-focus');
                }
                return;
            }
            if (!wide || box.hasAttribute('tabindex') || box.querySelector(FOCUSABLE)) return;
            if (!/auto|scroll/.test(getComputedStyle(box).overflowX)) return;
            box.setAttribute('tabindex', '0');
            box.setAttribute('data-scroll-focus', '');
        });
    }

    var timer;
    window.addEventListener('load', update);
    window.addEventListener('resize', function() {
        clearTimeout(timer);
        timer = setTimeout(update, 200);
    });
})();
