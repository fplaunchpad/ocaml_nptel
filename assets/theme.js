/* Run before styles paint; storage may be unavailable in offline browsers. */
(function () {
  'use strict';
  var key = 'nptel-theme';
  var system = window.matchMedia('(prefers-color-scheme: dark)');
  var preference = 'system';
  var button;
  function valid(value) { return value === 'light' || value === 'dark' ? value : 'system'; }
  try { preference = valid(localStorage.getItem(key)); } catch (_) {}
  function apply() {
    document.documentElement.dataset.theme = preference === 'system'
      ? (system.matches ? 'dark' : 'light') : preference;
    if (button) {
      var action = document.documentElement.dataset.theme === 'dark'
        ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', action);
      button.title = action;
    }
  }
  apply();
  system.addEventListener('change', apply);
  window.addEventListener('storage', function (event) {
    if (event.key === key || event.key === null) { preference = valid(event.newValue); apply(); }
  });
  document.addEventListener('DOMContentLoaded', function () {
    var host = document.querySelector('.page-header');
    if (!host) {
      host = document.createElement('div');
      host.className = 'theme-toolbar';
      document.body.prepend(host);
    }
    button = document.createElement('button');
    button.className = 'theme-toggle';
    button.type = 'button';
    button.innerHTML =
      '<svg class="theme-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/>' +
      '<path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>' +
      '<svg class="theme-moon" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z"/></svg>';
    button.addEventListener('click', function () {
      preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, preference); } catch (_) {}
      apply();
    });
    host.append(button);
    apply();
  });
}());
