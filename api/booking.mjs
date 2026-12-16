import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { init } from '../lib/store.mjs';
import { listAttendees, listClasses } from '../lib/classes.mjs';
import { posterEvents } from '../public/program.mjs';

const passwords = {
  jan: 'BOOKING_JAN_PASSWORD', adam: 'BOOKING_ADAM_PASSWORD',
  maser: 'BOOKING_MASER_PASSWORD', program: 'BOOKING_PROGRAM_PASSWORD',
};
const HOUR = 60 * 60 * 1000;
const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Prague', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
});
let database;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function providerId(value, staff = false) {
  if (!Object.hasOwn(passwords, value) || (!staff && value === 'program')) {
    throw new RequestError(400, 'Vyberte službu nebo pracovníka.');
  }
  return value;
}

function field(value, limit, required = true) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    throw new RequestError(400, 'Zkontrolujte vyplněné údaje.');
  }
  return value.trim();
}

function startTime(value, now) {
  const local = field(value, 16);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) {
    throw new RequestError(400, 'Vyberte datum a čas.');
  }
  const utc = Date.parse(local + ':00Z');
  const matches = [utc - HOUR, utc - 2 * HOUR].filter(value =>
    Number.isFinite(value) && localTime.format(value).replace(' ', 'T') === local);
  if (matches.length !== 1 || matches[0] <= now) {
    throw new RequestError(400, 'Vyberte jednoznačný budoucí čas v místním čase Havířova.');
  }
  return matches[0];
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function equal(first, second) {
  return timingSafeEqual(Buffer.from(digest(first)), Buffer.from(digest(second)));
}

function signature(payload, trainer) {
  const secret = process.env.BOOKING_SESSION_SECRET;
  const password = process.env[passwords[trainer]];
  if (!secret || secret.length < 32 || !password || password.length < 16) return null;
  return createHmac('sha256', secret).update(payload).update('\0').update(password).digest('base64url');
}

function sessionTrainer(request, now) {
  const entry = request.headers.get('cookie')?.split('; ').find(item => item.startsWith('garay_session='));
  const [trainer, expiry, token] = (entry?.slice('garay_session='.length) ?? '').split('.');
  if (!Object.hasOwn(passwords, trainer) || !token || !Number.isFinite(Number(expiry)) || Number(expiry) <= now) return null;
  const expected = signature(trainer + '.' + expiry, trainer);
  return expected && equal(token, expected) ? trainer : null;
}

function response(value, status = 200, cookie) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (cookie) headers['Set-Cookie'] = cookie;
  return Response.json(value, { status, headers });
}

function cookie(value, seconds, request) {
  const secure = new URL(request.url).protocol === 'https:' || process.env.VERCEL;
  return `garay_session=${value}; HttpOnly; SameSite=Strict; Path=/api/booking; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
}

async function bodyOf(request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    throw new RequestError(403, 'Otevřete formulář přímo na webu posilovny.');
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new RequestError(415, 'Formulář odešlete z rezervační stránky.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'Chybí údaje formuláře.');
  let bytes = 0;
  let input = '';
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 4096) {
      await reader.cancel();
      throw new RequestError(413, 'Formulář je příliš dlouhý.');
    }
    input += decoder.decode(value, { stream: true });
  }
  try {
    const body = JSON.parse(input + decoder.decode());
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new RequestError(400, 'Formulář se nepodařilo přečíst.');
  }
}

function cannotChange() {
  return new RequestError(409, 'Termín už není dostupný nebo se mezitím změnil.');
}

function emailOf(value) {
  const email = field(value, 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError(400, 'Zadejte platný e-mail.');
  return email;
}

function capacityOf(value) {
  if (value === '') return null;
  const capacity = Number(value);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
    throw new RequestError(400, 'Zadejte kapacitu jako celé číslo od 1 do 500 nebo ji nechte prázdnou.');
  }
  return capacity;
}

async function manageClass(body, query, now) {
  if (body.action === 'class-add') {
    const id = randomUUID();
    await query('INSERT INTO classes VALUES (?, ?, ?, ?)', id, startTime(body.starts, now),
      field(body.title, 90), capacityOf(body.capacity));
    return response({ id }, 201);
  }
  const id = field(body.id, 36);
  if (body.action === 'class-capacity') {
    const capacity = capacityOf(body.capacity);
    const [changed] = await query(`UPDATE classes SET capacity=?
      WHERE id=? AND starts>? AND (SELECT count(*) FROM class_bookings WHERE class_id=?)<=coalesce(?, 0)
      RETURNING id`, capacity, id, now, id, capacity);
    if (!changed) throw new RequestError(409, 'Kapacitu nelze snížit pod počet rezervovaných míst nebo upravit po začátku lekce.');
    return response({ changed: true });
  }
  if (body.action === 'class-clear') {
    const [changed] = await query(`DELETE FROM class_bookings
      WHERE id=? AND class_id IN (SELECT id FROM classes WHERE starts>?) RETURNING id`, id, now);
    if (!changed) throw cannotChange();
    return response({ cancelled: true });
  }
  throw new RequestError(400, 'Neznámá akce programu.');
}

async function handle(request, query) {
  const now = Date.now();
  const url = new URL(request.url);
  const trainer = sessionTrainer(request, now);
  if (request.method === 'GET') {
    if (url.searchParams.has('program')) return response({ events: await listClasses(query) });
    if (url.searchParams.has('sprava')) {
      if (!trainer) return response({ trainer: null });
      if (trainer === 'program') {
        const events = (await listClasses(query)).filter(event => Number(event.starts) > now);
        return response({ trainer, events, attendees: await listAttendees(query, now) });
      }
      const slots = await query('SELECT id, starts, guest, email FROM slots WHERE trainer=? AND starts>? ORDER BY starts', trainer, now);
      return response({ trainer, slots });
    }
    const selected = providerId(url.searchParams.get('trener'));
    if (url.searchParams.has('od') || url.searchParams.has('do')) {
      const start = startTime(url.searchParams.get('od') + 'T00:00', -Infinity);
      const end = startTime(url.searchParams.get('do') + 'T00:00', -Infinity);
      if (end - start < 7 * 24 * HOUR - HOUR || end - start > 7 * 24 * HOUR + HOUR) {
        throw new RequestError(400, 'Vyberte jeden týden.');
      }
      const slots = await query(`SELECT id, starts FROM slots
        WHERE trainer=? AND guest IS NULL AND starts>? AND starts>=? AND starts<? ORDER BY starts`,
        selected, now, start, end);
      return response({ slots });
    }
    const slots = await query('SELECT id, starts FROM slots WHERE trainer=? AND starts>? AND guest IS NULL ORDER BY starts LIMIT 90', selected, now);
    return response({ slots });
  }
  if (request.method !== 'POST') return response({ error: 'Nepodporovaný požadavek.' }, 405);
  const body = await bodyOf(request);
  if (body.action === 'login') {
    const selected = providerId(body.trainer, true);
    if (!signature('configured', selected)) throw new RequestError(503, 'Přístup ke správě zatím není nastavený.');
    const password = field(body.password, 256);
    const window = Math.floor(now / (15 * 60 * 1000));
    const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local';
    const bucket = digest(`${selected}:${ip}:${window}`);
    await query('DELETE FROM login_attempts WHERE expires<=?', now);
    const [attempt] = await query(`INSERT INTO login_attempts VALUES (?, ?, 1)
      ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts`, bucket, (window + 1) * 15 * 60 * 1000);
    if (Number(attempt.attempts) > 10) throw new RequestError(429, 'Příliš mnoho pokusů. Počkejte a zkuste to znovu.');
    if (!equal(password, process.env[passwords[selected]])) throw new RequestError(401, 'Heslo nesouhlasí.');
    await query('DELETE FROM login_attempts WHERE bucket=?', bucket);
    const payload = selected + '.' + (now + 12 * HOUR);
    return response({ trainer: selected }, 200, cookie(payload + '.' + signature(payload, selected), 43200, request));
  }
  if (body.action === 'logout') {
    return response({ trainer: null }, 200, cookie('', 0, request));
  }
  if (body.action === 'reserve') {
    const selected = providerId(body.trainer);
    const id = field(body.id, 36);
    const name = field(body.name, 90);
    const email = emailOf(body.email);
    const token = randomBytes(32).toString('base64url');
    const [slot] = await query(`UPDATE slots SET guest=?, email=?, cancel_hash=?
      WHERE id=? AND trainer=? AND guest IS NULL AND starts>? RETURNING starts`,
      name, email, digest(token), id, selected, now);
    if (!slot) throw cannotChange();
    return response({ starts: slot.starts, token }, 201);
  }
  if (body.action === 'class-reserve') {
    const token = randomBytes(32).toString('base64url');
    const id = field(body.id, 36);
    const [seat] = await query(`INSERT OR IGNORE INTO class_bookings (id, class_id, guest, email, cancel_hash)
      SELECT ?, c.id, ?, ?, ? FROM classes c
      WHERE c.id=? AND c.starts>? AND
        (SELECT count(*) FROM class_bookings r WHERE r.class_id=c.id) < c.capacity
      RETURNING class_id`, randomUUID(), field(body.name, 90), emailOf(body.email), digest(token), id, now);
    if (!seat) throw new RequestError(409, 'Místo už není dostupné nebo na tento e-mail rezervace existuje.');
    return response({ token }, 201);
  }
  if (body.action === 'cancel') {
    const token = field(body.token, 43);
    const [slot] = await query(`UPDATE slots SET guest=NULL, email=NULL, cancel_hash=NULL
      WHERE cancel_hash=? AND starts>? RETURNING id`, digest(token), now);
    if (!slot) {
      const [seat] = await query(`DELETE FROM class_bookings WHERE cancel_hash=?
        AND class_id IN (SELECT id FROM classes WHERE starts>?) RETURNING id`, digest(token), now);
      if (!seat) throw cannotChange();
    }
    return response({ cancelled: true });
  }
  if (!trainer) throw new RequestError(401, 'Přihlaste se jako trenér.');
  if (trainer === 'program') return manageClass(body, query, now);
  if (body.action === 'add') {
    const starts = startTime(body.starts, now);
    const id = randomUUID();
    const [slot] = await query(`INSERT INTO slots (id, trainer, starts)
      SELECT ?, ?, ? WHERE NOT EXISTS (
        SELECT 1 FROM slots WHERE trainer=? AND starts>? AND starts<?
      ) RETURNING id`, id, trainer, starts, trainer, starts - HOUR, starts + HOUR);
    if (!slot) throw new RequestError(409, 'Čas se překrývá s již vypsaným termínem.');
    return response({ id }, 201);
  }
  const id = field(body.id, 36);
  if (body.action === 'remove') {
    const [slot] = await query(`DELETE FROM slots WHERE id=? AND trainer=? AND guest IS NULL AND starts>? RETURNING id`, id, trainer, now);
    if (!slot) throw cannotChange();
    return response({ removed: true });
  }
  if (body.action === 'clear') {
    const [slot] = await query(`UPDATE slots SET guest=NULL, email=NULL, cancel_hash=NULL
      WHERE id=? AND trainer=? AND guest IS NOT NULL AND starts>? RETURNING id`, id, trainer, now);
    if (!slot) throw cannotChange();
    return response({ cancelled: true });
  }
  throw new RequestError(400, 'Neznámá akce.');
}

export default {
  async fetch(request) {
    try {
      if (process.env.VERCEL && (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)) {
        if (request.method === 'GET' && new URL(request.url).searchParams.has('program')) {
          return response({ events: posterEvents });
        }
        return response({ error: 'Online rezervace jsou v přípravě. Termín si můžete domluvit na uvedeném telefonu.' }, 503);
      }
      database ??= init().catch(error => {
        database = undefined;
        throw error;
      });
      return await handle(request, await database);
    } catch (error) {
      if (error instanceof RequestError) return response({ error: error.message }, error.status);
      console.error('Booking request failed', error.code ?? error.name);
      return response({ error: 'Rezervace jsou dočasně nedostupné. Zkuste to později.' }, 503);
    }
  },
};
