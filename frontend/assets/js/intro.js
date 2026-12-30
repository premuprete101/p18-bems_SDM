// Entry animation: shutter khulte hain. Har session me ek baar; click se skip.
(function () {
  try { if (sessionStorage.getItem('p18_intro')) return; sessionStorage.setItem('p18_intro', '1'); } catch (e) {}
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var el = document.createElement('div');
  el.className = 'intro';
  el.setAttribute('aria-hidden', 'true');
  var bars = '';
  for (var i = 0; i < 6; i++) bars += '<i style="--n:' + i + '"></i>';
  el.innerHTML = bars + '<div class="intro-mark"><b>P18</b><span>Aapka business, ek jagah</span><u></u></div>';
  document.documentElement.appendChild(el);
  var done = function () { el.remove(); };
  el.addEventListener('click', done);
  setTimeout(done, 2600);
})();
