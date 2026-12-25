/* Vanilla JS navbar toggle - replaces jQuery + Bootstrap JS (68KB savings) */
(function() {
    'use strict';

    var COLLAPSE_TRANSITION_MS = 350; // matches .collapsing transition-duration: 0.35s

    document.addEventListener('DOMContentLoaded', function() {
        var toggleBtn = document.querySelector('[data-toggle="collapse"]');
        if (!toggleBtn) return;

        var targetId = toggleBtn.getAttribute('data-target');
        var target = document.querySelector(targetId);
        if (!target) return;

        // Without this script the links stay visible and the native disclosure
        // groups still work. Only expose the mobile button once it can operate.
        target.classList.add('collapse');
        toggleBtn.hidden = false;

        function closeOutsideGroup(event) {
            target.querySelectorAll('details[open]').forEach(function(group) {
                if (!group.contains(event.target)) group.open = false;
            });
        }
        document.addEventListener('click', closeOutsideGroup);
        document.addEventListener('focusin', closeOutsideGroup);
        target.addEventListener('keydown', function(event) {
            if (event.key !== 'Escape') return;
            var group = event.target.closest('details[open]');
            if (group) {
                group.open = false;
                group.querySelector('summary').focus();
            } else if (target.classList.contains('in')) {
                toggleBtn.focus();
                toggleBtn.click();
            }
        });

        toggleBtn.addEventListener('click', function() {
            if (target.classList.contains('collapsing')) return;
            var isOpen = target.classList.contains('in');
            toggleBtn.setAttribute('aria-expanded', String(!isOpen));

            if (isOpen) {
                // Collapse: animate height to 0
                target.style.height = target.scrollHeight + 'px';
                target.offsetHeight; // force reflow
                target.style.height = '0px';
                target.classList.add('collapsing');
                target.classList.remove('collapse', 'in');

                setTimeout(function() {
                    target.classList.remove('collapsing');
                    target.classList.add('collapse');
                    target.style.height = '';
                }, COLLAPSE_TRANSITION_MS);
            } else {
                // Expand: animate height from 0 to scrollHeight
                target.classList.remove('collapse');
                target.classList.add('collapsing');
                target.style.height = '0px';
                target.offsetHeight; // force reflow
                target.style.height = target.scrollHeight + 'px';

                setTimeout(function() {
                    target.classList.remove('collapsing');
                    target.classList.add('collapse', 'in');
                    target.style.height = '';
                }, COLLAPSE_TRANSITION_MS);
            }
        });
    });
})();
