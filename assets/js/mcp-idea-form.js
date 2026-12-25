/* "Ask for a tool" form on /mcp/. The browser posts the form to the form service;
   this file refuses blank text and shows a fixed notice on return. It never puts
   submitted text or query text on the page. */
(function () {
  'use strict';
  var form = document.getElementById('idea-form');
  if (!form) return;

  // The required attribute accepts spaces, so check the trimmed text as well.
  Array.prototype.forEach.call(form.querySelectorAll('textarea[required]'), function (field) {
    function check() {
      var blank = field.value !== '' && field.value.trim() === '';
      field.setCustomValidity(blank ? 'Enter some text in this field.' : '');
    }
    field.addEventListener('input', check);
    check();
  });

  if (new URLSearchParams(window.location.search).get('idea') !== 'sent') return;
  var status = document.getElementById('idea-status');
  status.className = 'callout';
  status.textContent = 'Your idea was sent. You will get a reply by email within 24 hours.';
  status.focus();
  if (typeof window.gtag === 'function') window.gtag('event', 'tool_idea_sent', { event_category: 'mcp' });
}());
