(function () {
  // Tema claro e escuro: segue o aparelho até a pessoa escolher
  var raiz = document.documentElement; var tema = document.getElementById('tema');
  var escuro = function () { return raiz.dataset.tema !== 'claro'; };
  var rotulo = function () { tema.setAttribute('aria-label', escuro() ? 'Usar tema claro' : 'Usar tema escuro'); };
  rotulo();
  tema.addEventListener('click', function () { raiz.dataset.tema = escuro() ? 'claro' : 'escuro'; try { localStorage.setItem('tema', raiz.dataset.tema); } catch (e) { /* sem armazenamento: vale só nesta página */ } rotulo(); });

  // Call: clicar em alguém muda a fala
  var fala = document.getElementById('fala');
  document.querySelectorAll('.gente button').forEach(function (b, k, todos) {
    b.addEventListener('click', function () { todos.forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); fala.textContent = b.dataset.fala; });
  });

  var id = (window.GUARDIAO || {}).id;
  if (/^\d{17,20}$/.test(id)) document.querySelectorAll('[data-convite]').forEach(function (a) { a.href = 'https://discord.com/oauth2/authorize?client_id=' + id + '&permissions=1136191473970935&integration_type=0&scope=bot+applications.commands'; });

  // Copiar comandos
  document.querySelectorAll('pre').forEach(function (p) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'copiar'; b.textContent = 'Copiar'; p.parentNode.classList.contains('bloco') && p.parentNode.appendChild(b);
    b.addEventListener('click', function () {
      var ok = function () { b.textContent = 'Copiado'; setTimeout(function () { b.textContent = 'Copiar'; }, 1600); };
      var manual = function () { var r = document.createRange(); r.selectNodeContents(p); var s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selecionado: use Ctrl+C'; };
      if (navigator.clipboard) navigator.clipboard.writeText(p.textContent).then(ok, manual); else manual();
    });
  });

  // Busca de comandos
  var campo = document.getElementById('busca');
  if (campo) {
    var quem = document.getElementById('quem'); var conta = document.getElementById('conta'); var limpo = function (t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
    var linhas = [].map.call(document.querySelectorAll('tbody tr'), function (tr) { return { tr: tr, t: limpo(tr.textContent + ' ' + tr.closest('.grupo').querySelector('h2').textContent + ' ' + tr.closest('.grupo').querySelector('p').textContent), q: tr.dataset.quem }; });
    var filtrar = function () {
      var p = limpo(campo.value).split(/\s+/).filter(Boolean); var n = 0;
      linhas.forEach(function (l) { var v = p.every(function (x) { return l.t.indexOf(x) >= 0; }) && (!quem.value || l.q === quem.value); l.tr.hidden = !v; if (v) n++; });
      document.querySelectorAll('.grupo').forEach(function (g) { g.hidden = !g.querySelector('tbody tr:not([hidden])'); });
      conta.textContent = n ? n + (n === 1 ? ' comando' : ' comandos') : 'Nada com esse nome. Tente uma palavra do que você quer fazer, como "limpar" ou "horas".';
    };
    campo.addEventListener('input', filtrar); quem.addEventListener('change', filtrar); filtrar();
  }

  // Índice dos tutoriais: marca a parte que está na tela
  var links = document.querySelectorAll('.indice a');
  if (links.length && 'IntersectionObserver' in window) {
    var ob = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) links.forEach(function (a) { if (a.hash === '#' + e.target.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); }); }, { rootMargin: '-15% 0px -75% 0px' });
    document.querySelectorAll('.tutorial').forEach(function (s) { ob.observe(s); });
  }
})();
