import { posterEvents, posterWeek } from './program.mjs';

const dayMs = 86_400_000;
const dayKey = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Europe/Prague' });
const weekday = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const yearLabel = new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'medium', timeZone: 'UTC' });
const hour = new Intl.DateTimeFormat('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' });
const $ = id => document.getElementById(id);
const element = (tag, value, css) => {
  const node = document.createElement(tag);
  node.textContent = value;
  if (css) node.className = css;
  return node;
};

function monday(reference = Date.now()) {
  const calendarDay = Date.parse(dayKey.format(reference) + 'T00:00:00Z');
  return calendarDay - (new Date(calendarDay).getUTCDay() + 6) % 7 * dayMs;
}

function dateKey(day) {
  return new Date(day).toISOString().slice(0, 10);
}

export function remaining(event) {
  return event.capacity === null ? null : Math.max(0, Number(event.capacity) - Number(event.booked));
}

function calendarEvent(event, current, choose) {
  const card = element('article', '', 'calendar-event');
  const time = element('time', hour.format(Number(event.starts)));
  time.dateTime = new Date(Number(event.starts)).toISOString();
  card.append(time, element('h4', event.title));
  if (event.kind === 'individual') {
    card.append(element('p', 'Volný termín', 'event-note'));
  } else {
    const count = remaining(event);
    const status = Number(event.starts) <= Date.now() ? 'Proběhlo'
      : count === null ? 'Ověřte na recepci' : count === 0 ? 'Obsazeno' : '';
    if (status) {
      card.append(element('p', status, 'event-note'));
      return card;
    }
    card.append(element('p', 'Volná místa: ' + count, 'event-note'));
  }
  const button = element('button', 'Rezervovat');
  button.type = 'button';
  button.setAttribute('aria-label', 'Rezervovat · ' + event.title + ' · ' + weekday.format(current) + ', ' + hour.format(Number(event.starts)));
  button.addEventListener('click', () => choose(event));
  card.append(button);
  return card;
}

export function showCalendar({ load, choose, group = false }) {
  let mondayDate = group ? Date.parse(posterWeek + 'T00:00:00Z') : monday();
  let events = group ? posterEvents : [];
  let generation = 0;
  let changedWeek = false;
  const grid = $('week-grid');
  const status = $('calendar-status');

  function render() {
    const sunday = mondayDate + dayMs * 6;
    $('week-title').textContent = dayLabel.format(mondayDate) + ' – ' + yearLabel.format(sunday);
    grid.replaceChildren();
    for (let day = 0; day < 7; day += 1) {
      const current = mondayDate + dayMs * day;
      const key = dateKey(current);
      const column = element('section', '', 'calendar-day');
      if (key === dayKey.format(Date.now())) column.classList.add('calendar-today');
      const heading = element('h3', '');
      heading.append(element('span', weekday.format(current)), element('time', dayLabel.format(current)));
      heading.lastChild.dateTime = key;
      column.append(heading);
      const matching = events.filter(event => dayKey.format(Number(event.starts)) === key);
      if (!matching.length) {
        column.classList.add('calendar-empty');
        column.append(element('p', group ? 'Bez lekcí' : 'Bez volných termínů', 'hint'));
      }
      for (const event of matching) column.append(calendarEvent(event, current, choose));
      grid.append(column);
    }
  }

  async function refresh() {
    const request = ++generation;
    if (!group) events = [];
    status.textContent = 'Načítám rozpis…';
    grid.setAttribute('aria-busy', 'true');
    render();
    try {
      const fresh = await load(dateKey(mondayDate), dateKey(mondayDate + 7 * dayMs));
      if (request !== generation) return;
      events = fresh;
      const current = monday();
      if (group && !changedWeek && events.some(event => {
        const day = dayKey.format(Number(event.starts));
        return day >= dateKey(current) && day < dateKey(current + 7 * dayMs);
      })) mondayDate = current;
      status.textContent = '';
    } catch (error) {
      if (request !== generation) return;
      if (group) events = posterEvents;
      status.textContent = group
        ? 'Zobrazen je rozpis z plakátu. Aktuální termíny ověřte na recepci.'
        : error.message;
    } finally {
      if (request === generation) {
        grid.removeAttribute('aria-busy');
        render();
      }
    }
  }

  function goTo(date) {
    changedWeek = true;
    mondayDate = date;
    refresh();
  }
  $('prev-week').onclick = () => goTo(mondayDate - 7 * dayMs);
  $('next-week').onclick = () => goTo(mondayDate + 7 * dayMs);
  $('today-week').onclick = () => goTo(monday());
  refresh();
  return refresh;
}
