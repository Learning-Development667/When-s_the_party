/* Runs before the app loads: theme (no flash) and the loading screen confetti. */
(function () {
  window.__gtStart = Date.now();
  try {
    var t = localStorage.getItem('gt.theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {}
  // Confetti burst: 18 pieces in brand colours, fanned out around the icon.
  document.addEventListener('DOMContentLoaded', function () {
    var box = document.querySelector('.gt-splash .confetti');
    if (!box) return;
    var cols = ['#FF3D8B', '#FFC531', '#22E1A5', '#36B5FF', '#9B5CFF', '#FFFFFF'];
    for (var i = 0; i < 18; i++) {
      var p = document.createElement('i');
      var a = (i / 18) * Math.PI * 2 + (Math.random() - .5) * .4;
      var dist = 120 + Math.random() * 90;
      p.style.setProperty('--x', Math.cos(a) * dist + 'px');
      p.style.setProperty('--y', Math.sin(a) * dist * .8 - 30 + 'px');
      p.style.setProperty('--r', (Math.random() * 540 - 270) + 'deg');
      p.style.setProperty('--d', (Math.random() * .12) + 's');
      p.style.background = cols[i % cols.length];
      if (i % 3 === 0) p.className = 'dot';
      box.appendChild(p);
    }
  });
})();
