/* Theme, menu, year, and the publications tools. */
(function () {
  var root = document.documentElement, $ = function (s) { return document.querySelector(s); };
  var yr = $('#yr'); if (yr) yr.textContent = new Date().getFullYear();

  $('#theme').addEventListener('click', function () {
    var dark = root.dataset.theme !== 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
    document.dispatchEvent(new Event('themechange'));
  });

  var burger = $('#burger'), nav = $('#nav');
  burger.addEventListener('click', function () {
    burger.setAttribute('aria-expanded', nav.classList.toggle('is-open'));
  });

  var search = $('#pubsearch');
  if (!search) return;
  $('.pubtools').hidden = false;
  var pubs = [].slice.call(document.querySelectorAll('.entry--pub')), year = '', theme = '';
  pubs.forEach(function (p) { p._t = p.querySelector('.pubtext').textContent.toLowerCase(); });
  function pick(sel, btn) {
    document.querySelectorAll(sel).forEach(function (b) { b.setAttribute('aria-pressed', b === btn); });
  }
  function apply() {
    var words = search.value.toLowerCase().split(/\s+/).filter(Boolean), n = 0;
    pubs.forEach(function (p) {
      var on = (!year || p.dataset.year === year) &&
        (!theme || p.dataset.themes.split(' ').indexOf(theme) > -1) &&
        words.every(function (w) { return p._t.indexOf(w) > -1; });
      p.hidden = !on; if (on) n++;
    });
    document.querySelectorAll('.yearblock').forEach(function (b) { b.hidden = !b.querySelector('.entry--pub:not([hidden])'); });
    $('.pubcount').textContent = n === pubs.length ? 'All ' + n + ' publications' : n ? n + ' of ' + pubs.length + ' publications' : 'No publications match. Clear the search or choose another year.';
  }
  search.addEventListener('input', apply);
  document.querySelectorAll('.years button').forEach(function (b) {
    b.addEventListener('click', function () { year = year === b.dataset.y ? '' : b.dataset.y; pick('.years button', year ? b : null); apply(); });
  });
  document.querySelectorAll('.chip').forEach(function (b) {
    b.addEventListener('click', function () { theme = b.dataset.t; pick('.chip', b); apply(); });
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.cite'); if (!b) return;
    var pre = b.closest('.entry').querySelector('.bib');
    pre.hidden = !pre.hidden; b.setAttribute('aria-expanded', !pre.hidden);
    b.textContent = pre.hidden ? 'Cite' : 'Hide citation';
    if (!pre.hidden && navigator.clipboard) navigator.clipboard.writeText(pre.textContent).then(function () { b.textContent = 'Hide citation (copied)'; }, function () {});
  });
  apply();
})();
