import { readFile, writeFile } from 'node:fs/promises';

const pages = [
  { path: '/', file: 'index', nav: 'Úvod', title: 'Posilovna v Havířově', description: 'Garay Gym Slávie Havířov. Posilovna, ceník a rezervace osobních tréninků.' },
  { path: '/vybaveni.html', file: 'vybaveni', nav: 'Vybavení', title: 'Vybavení posilovny', description: 'Volné váhy, posilovací stroje a kardio v Garay Gymu v Havířově.' },
  { path: '/treneri.html', file: 'treneri', nav: 'Trenéři', title: 'Osobní trenéři', description: 'Jan Garay a Adam Míček. Vyberte si trenéra a rezervujte osobní trénink.' },
  { path: '/cenik.html', file: 'cenik', nav: 'Ceník', title: 'Ceník', description: 'Jednodenní vstupy a permanentky Garay Gymu pro dospělé i studenty.' },
  { path: '/klub.html', file: 'klub', title: 'Oddíl kulturistiky a práce s mládeží', description: 'Garay Gym Slávie Havířov, práce s mládeží, soutěžní výsledky a partneři.' },
  { path: '/navsteva.html', file: 'navsteva', title: 'Návštěva posilovny', description: 'Adresa, otevírací doba, trasa a průběh první návštěvy.' },
  { path: '/rezervace.html', file: 'rezervace', title: 'Program a rezervace', description: 'Týdenní program skupinových lekcí, termíny masáží a osobních tréninků.' },
];

function current(page, item) {
  return page.path === item.path ? ' aria-current="page"' : '';
}

function header(page) {
  const links = pages.filter(item => item.nav)
    .map(item => `<a href="${item.path}"${current(page, item)}>${item.nav}</a>`).join('\n      ');
  return `<header class="main-header">
  <div class="wrap header-inner">
    <a class="header-brand" href="/" aria-label="Garay Gym Slávie Havířov, úvod">
      <img src="/garay-logo.png" alt="" width="68" height="48">
      <span aria-hidden="true"><strong>Garay Gym</strong><small>Slávie Havířov</small></span>
    </a>
    <nav class="site-nav" aria-label="Hlavní navigace">
      ${links}
    </nav>
    <a class="header-booking" href="/rezervace.html"${current(page, pages.at(-1))}>Rezervovat trénink</a>
  </div>
</header>`;
}

function footer(page) {
  const footerLinks = [
    ['vybaveni', 'Vybavení'], ['treneri', 'Trenéři'], ['cenik', 'Ceník'], ['klub', 'O klubu'],
  ].map(([file, label]) => {
    const item = pages.find(candidate => candidate.file === file);
    return `<li><a href="${item.path}"${current(page, item)}>${label}</a></li>`;
  }).join('\n        ');
  const visit = pages.find(item => item.file === 'navsteva');
  return `<footer class="main-footer">
  <div class="wrap footer-grid">
    <div class="footer-contact">
      <a class="footer-brand" href="/" aria-label="Garay Gym Slávie Havířov, úvod">
        <img src="/garay-logo.png" alt="" width="68" height="48">
        <span>Garay Gym <small>Slávie Havířov</small></span>
      </a>
      <address>Astronautů 859/2<br>736 01 Havířov-Město</address>
      <a href="tel:+420608975786">+420 608 975 786</a>
      <a href="mailto:info@garaygym.cz">info@garaygym.cz</a>
    </div>
    <section aria-labelledby="footer-hours">
      <h2 id="footer-hours">Otevírací doba</h2>
      <dl class="footer-hours">
        <div><dt>Pondělí–pátek</dt><dd>7:30–21:00</dd></div>
        <div><dt>Sobota–neděle</dt><dd>9:00–19:00</dd></div>
      </dl>
      <a href="${visit.path}"${current(page, visit)}>Návštěva a trasa →</a>
    </section>
    <nav aria-labelledby="footer-nav">
      <h2 id="footer-nav">Garay Gym</h2>
      <ul>
        ${footerLinks}
      </ul>
    </nav>
  </div>
  <div class="wrap footer-bottom">
    <p>Fitcentrum Garay Gym Slávie Havířov, z. s. · IČ 05177278</p>
    <nav aria-label="Správa rezervací">
      <a href="/rezervace.html?sprava" id="staff-link">Přístup pro personál</a>
      ${page.file === 'rezervace' ? '<a href="/rezervace.html" id="public-link" hidden>Veřejná rezervace</a>' : ''}
    </nav>
  </div>
</footer>`;
}

for (const page of pages) {
  const file = new URL('./site/' + page.file + '.html', import.meta.url);
  const content = (await readFile(file, 'utf8')).trim();
  const booking = page.file === 'rezervace';
  const html = `<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${page.description}">
  <title>${page.title} · Garay Gym Slávie</title>
  <link rel="icon" href="/garay-logo.png">
  <link rel="stylesheet" href="${booking ? '/rezervace.css' : '/garay.css'}">
  <link rel="stylesheet" href="/hlavicka.css">
  ${booking ? '<meta name="referrer" content="no-referrer">\n  <meta name="robots" content="noindex">\n  <script src="/rezervace.js" type="module"></script>' : ''}
</head>
<body${booking ? ' class="booking-page"' : ' class="a"'}>
<a class="skip" href="#hlavni">Přeskočit na obsah</a>
${header(page)}
<main id="hlavni"${booking ? ' class="wrap"' : ''}>
${content}
</main>
${footer(page)}
</body>
</html>
`;
  await writeFile(new URL('./public/' + page.file + '.html', import.meta.url), html.replace(/[ \t]+$/gm, ''));
}
