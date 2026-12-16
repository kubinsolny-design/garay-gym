import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { init } from './lib/store.mjs';
import booking from './api/booking.mjs';

const port = Number(process.env.BOOKING_DEMO_PORT ?? 4177);
const origin = 'http://127.0.0.1:' + port;
process.env.BOOKING_DB_FILE ??= fileURLToPath(new URL('./demo.db', import.meta.url));
process.env.BOOKING_SESSION_SECRET = randomBytes(32).toString('hex');
process.env.BOOKING_JAN_PASSWORD = 'Garay-demo-Jan-2026';
process.env.BOOKING_ADAM_PASSWORD = 'Garay-demo-Adam-2026';
process.env.BOOKING_MASER_PASSWORD = 'Garay-demo-Maser-2026';
process.env.BOOKING_PROGRAM_PASSWORD = 'Garay-demo-Program-2026';

const query = await init();
const day = 86_400_000;
const tomorrow = Math.floor(Date.now() / day) * day + day;
for (const [trainer, hour] of [['jan', 14], ['adam', 16], ['maser', 12]]) {
  for (const offset of [0, 1, 3]) {
    const starts = tomorrow + offset * day + hour * 3_600_000;
    await query('INSERT OR IGNORE INTO slots (id, trainer, starts) VALUES (?, ?, ?)', randomUUID(), trainer, starts);
  }
}

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/vybaveni.html', ['vybaveni.html', 'text/html; charset=utf-8']],
  ['/treneri.html', ['treneri.html', 'text/html; charset=utf-8']],
  ['/cenik.html', ['cenik.html', 'text/html; charset=utf-8']],
  ['/klub.html', ['klub.html', 'text/html; charset=utf-8']],
  ['/navsteva.html', ['navsteva.html', 'text/html; charset=utf-8']],
  ['/rezervace.html', ['rezervace.html', 'text/html; charset=utf-8']],
  ['/garay.css', ['garay.css', 'text/css; charset=utf-8']],
  ['/hlavicka.css', ['hlavicka.css', 'text/css; charset=utf-8']],
  ['/rezervace.css', ['rezervace.css', 'text/css; charset=utf-8']],
  ['/rezervace.js', ['rezervace.js', 'text/javascript; charset=utf-8']],
  ['/kalendar.mjs', ['kalendar.mjs', 'text/javascript; charset=utf-8']],
  ['/program.mjs', ['program.mjs', 'text/javascript; charset=utf-8']],
  ['/garay-logo.png', ['garay-logo.png', 'image/png']],
  ['/jan-garay.jpg', ['jan-garay.jpg', 'image/jpeg']],
  ['/adam-micek.jpg', ['adam-micek.jpg', 'image/jpeg']],
  ['/garay-posilovna.jpg', ['garay-posilovna.jpg', 'image/jpeg']],
  ['/garay-stroje.jpg', ['garay-stroje.jpg', 'image/jpeg']],
  ['/adam-canberra.jpg', ['adam-canberra.jpg', 'image/jpeg']],
  ['/garay-recepce.jpg', ['garay-recepce.jpg', 'image/jpeg']],
  ['/garay-zazemi.jpg', ['garay-zazemi.jpg', 'image/jpeg']],
  ['/fonts/BarlowCondensed-Bold.ttf', ['fonts/BarlowCondensed-Bold.ttf', 'font/ttf']],
  ['/fonts/Inter.ttf', ['fonts/Inter.ttf', 'font/ttf']],
]);

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (url.pathname === '/api/booking') {
      const headers = { ...req.headers };
      delete headers.host;
      const request = new Request(url, {
        method: req.method,
        headers,
        ...(req.method === 'POST' && { body: Readable.toWeb(req), duplex: 'half' }),
      });
      const result = await booking.fetch(request);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    const asset = assets.get(url.pathname);
    if (!asset || req.method !== 'GET') {
      res.writeHead(404).end();
      return;
    }
    const [file, type] = asset;
    const contents = await readFile(new URL('./public/' + file, import.meta.url));
    res.writeHead(200, {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    }).end(contents);
  } catch (error) {
    console.error('Demo request failed', error.code ?? error.name);
    res.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Web: ' + origin + '/');
  console.log('Rezervace: ' + origin + '/rezervace.html');
  console.log('Správa: ' + origin + '/rezervace.html?sprava');
});
