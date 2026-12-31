/**
 * The small script every standalone screen file carries: fits the 1600x900 stage to the window, opens
 * neighbouring screens and switches acts. The Studio ignores it and uses its own frame bridge.
 */
export const SCREEN_RUNTIME_JS = `(function () {
  // Sounds play only on the parts page so far; a screen may hold a call copied from the script of the parts
  window.gdtPlaySound = function () {};
  var script = document.currentScript;
  var available = (script.getAttribute('data-screens') || '').split(',').filter(Boolean);
  var split = function (value) { return (value || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean); };

  function fit() {
    var scale = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    document.body.style.transform = 'translate(' + (window.innerWidth - 1600 * scale) / 2 + 'px,' +
      (window.innerHeight - 900 * scale) / 2 + 'px) scale(' + scale + ')';
  }

  function showAct(id) {
    document.getElementById('gdt-stage-root').setAttribute('data-active-act', id);
    document.querySelectorAll('[data-act-only]').forEach(function (el) {
      var acts = split(el.getAttribute('data-act-only'));
      el.classList.toggle('gdt-is-hidden-panel', acts.length > 0 && acts.indexOf(id) < 0);
    });
    document.querySelectorAll('[data-act-hide]').forEach(function (el) {
      el.classList.toggle('gdt-is-hidden-panel', split(el.getAttribute('data-act-hide')).indexOf(id) >= 0);
    });
    window.dispatchEvent(new CustomEvent('gdt:act-change', { detail: { actId: id } }));
  }

  document.addEventListener('click', function (event) {
    var act = event.target.closest('[data-act-trigger]');
    if (act) showAct(act.getAttribute('data-act-trigger'));
    var nav = event.target.closest('[data-nav-target]');
    var target = nav && nav.getAttribute('data-nav-target');
    if (target && available.indexOf(target) >= 0) location.href = './' + target + '.html';
    else if (target) console.info('[GDT] 아직 열 수 없는 화면입니다: ' + target);
  }, true);
  window.addEventListener('resize', fit);
  document.addEventListener('DOMContentLoaded', function () {
    fit();
    showAct(document.getElementById('gdt-stage-root').getAttribute('data-active-act') || 'default');
  });
})();`;
