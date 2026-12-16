const trainers = {
  jan: { name: 'Jan Garay', phone: '+420608975786' },
  adam: { name: 'Adam Míček', phone: '+420604191135' },
};
const fullDate = new Intl.DateTimeFormat('cs-CZ', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Prague',
});
const dayFormat = new Intl.DateTimeFormat('cs-CZ', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Europe/Prague',
});
const hourFormat = new Intl.DateTimeFormat('cs-CZ', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague',
});
const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const reservation = $('reserve');
const bookButton = reservation.querySelector('button');
const cancellationToken = new URLSearchParams(location.hash.slice(1)).get('zrusit');
let availabilityRequest = 0;
let slotTimes = new Map();
let staffSlots = [];
let filter = 'all';

function message(text, error = false, target = 'message') {
  const box = $(target);
  box.textContent = text;
  box.dataset.error = error;
}
async function api(query = '', data) {
  const response = await fetch('/api/booking' + query, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : undefined);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error ?? 'Požadavek se nepodařilo dokončit.');
  return json;
}
async function busy(button, action) {
  button.disabled = true;
  message('');
  try { await action(); }
  catch (error) { message(error.message, true); }
  finally { button.disabled = false; }
}
function fields(form) {
  return Object.fromEntries(new FormData(form));
}
function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function renderTimes(slots) {
  const container = $('slot-options');
  const groups = new Map();
  for (const slot of slots) {
    const starts = Number(slot.starts);
    slotTimes.set(slot.id, starts);
    const day = dayFormat.format(starts);
    if (!groups.has(day)) {
      const row = document.createElement('section');
      row.className = 'day-row';
      const times = document.createElement('div');
      times.className = 'day-times';
      row.append(textElement('h3', day), times);
      container.append(row);
      groups.set(day, times);
    }
    const label = document.createElement('label');
    label.className = 'slot-option';
    const input = document.createElement('input');
    const hour = hourFormat.format(starts);
    input.type = 'radio';
    input.name = 'id';
    input.value = slot.id;
    input.required = true;
    input.setAttribute('aria-label', day + ', ' + hour);
    label.append(input, textElement('span', hour));
    groups.get(day).append(label);
  }
}

async function availability() {
  const request = ++availabilityRequest;
  const trainer = reservation.elements.trainer.value;
  $('selected-trainer').textContent = trainers[trainer].name;
  $('selected-time').textContent = 'Vyberte čas';
  $('trainer-phone').href = 'tel:' + trainers[trainer].phone;
  $('no-slots').hidden = true;
  $('slot-options').replaceChildren();
  slotTimes = new Map();
  bookButton.disabled = true;
  $('availability').textContent = 'Načítám volné termíny…';
  try {
    const { slots } = await api('?trener=' + trainer);
    if (request !== availabilityRequest) return;
    if (!slots.length) {
      $('availability').textContent = 'Trenér zatím nemá vypsaný volný termín.';
      $('no-slots').hidden = false;
      return;
    }
    renderTimes(slots);
    $('availability').textContent = '';
  } catch (error) {
    if (request !== availabilityRequest) return;
    $('availability').textContent = error.message;
    $('no-slots').hidden = false;
  }
}

function renderSchedule() {
  const list = $('slots');
  list.replaceChildren();
  const shown = staffSlots.filter(slot => filter === 'all' || Boolean(slot.guest) === (filter === 'booked'));
  if (!shown.length) {
    list.append(textElement('p', filter === 'all' ? 'Zatím nemáte vypsané žádné termíny.' : 'V tomto přehledu nejsou žádné termíny.', 'hint'));
    return;
  }
  for (const slot of shown) {
    const row = document.createElement('article');
    row.className = 'slot';
    const details = document.createElement('div');
    details.append(
      textElement('div', slot.guest ? 'Rezervováno' : 'Volný termín', slot.guest ? 'status booked' : 'status'),
      textElement('div', fullDate.format(Number(slot.starts)), 'slot-time'),
    );
    if (slot.guest) {
      const contact = textElement('p', slot.guest + ' · ');
      const email = textElement('a', slot.email);
      email.href = 'mailto:' + encodeURIComponent(slot.email).replace('%40', '@');
      contact.append(email);
      details.append(contact);
    }
    const button = textElement('button', slot.guest ? 'Zrušit rezervaci' : 'Odebrat termín');
    button.type = 'button';
    button.setAttribute('aria-label', button.textContent + ' · ' + fullDate.format(Number(slot.starts)));
    button.addEventListener('click', () => {
      const question = slot.guest
        ? 'Zrušit rezervaci a znovu nabídnout termín? Zákazníka informujte e-mailem.'
        : 'Odebrat tento volný termín?';
      if (!confirm(question)) return;
      busy(button, async () => {
        await api('', { action: slot.guest ? 'clear' : 'remove', id: slot.id });
        await schedule();
        message(slot.guest ? 'Rezervace byla zrušena. Termín je opět volný.' : 'Termín byl odebrán.');
      });
    });
    row.append(details, button);
    list.append(row);
  }
}

async function schedule() {
  const { trainer, slots } = await api('?sprava');
  $('login').hidden = Boolean(trainer);
  $('schedule').hidden = !trainer;
  if (!trainer) {
    staffSlots = [];
    $('slots').replaceChildren();
    return;
  }
  $('trainer-name').textContent = trainers[trainer].name;
  staffSlots = slots;
  const booked = slots.filter(slot => Boolean(slot.guest)).length;
  $('schedule-summary').textContent = 'Rezervované: ' + booked + ' · Volné: ' + (slots.length - booked);
  renderSchedule();
}

if (['localhost', '127.0.0.1'].includes(location.hostname)) $('demo').hidden = false;

if (cancellationToken) {
  $('cancel').hidden = false;
  $('cancel-visit').addEventListener('click', () => busy($('cancel-visit'), async () => {
    await api('', { action: 'cancel', token: cancellationToken });
    $('cancel-visit').hidden = true;
    $('cancel-return').hidden = false;
    history.replaceState(null, '', location.pathname);
    message('Rezervace byla zrušena.');
  }));
} else if (query.has('sprava')) {
  $('staff').hidden = $('public-link').hidden = false;
  $('staff-link').hidden = true;
  schedule().catch(error => message(error.message, true));
  const buttons = [...document.querySelectorAll('[data-filter]')];
  for (const button of buttons) {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
      renderSchedule();
    });
  }
  for (const action of ['login', 'add']) {
    $(action).addEventListener('submit', event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = fields(form);
      busy(form.querySelector('button'), async () => {
        await api('', { ...data, action });
        form.reset();
        if (action === 'add' && filter === 'booked') buttons[0].click();
        await schedule();
        if (action === 'add') message('Termín je zveřejněný.');
      });
    });
  }
  $('logout').addEventListener('click', () => busy($('logout'), async () => {
    await api('', { action: 'logout' });
    buttons[0].click();
    await schedule();
  }));
} else {
  $('public').hidden = false;
  const requestedTrainer = query.get('trener');
  if (Object.hasOwn(trainers, requestedTrainer)) reservation.elements.trainer.value = requestedTrainer;
  reservation.addEventListener('change', event => {
    if (event.target.name === 'trainer') {
      message('', false, 'reserve-message');
      availability();
    }
    if (event.target.name === 'id') {
      $('selected-time').textContent = fullDate.format(slotTimes.get(event.target.value));
      bookButton.disabled = false;
    }
  });
  availability();
  reservation.addEventListener('submit', async event => {
    event.preventDefault();
    const data = fields(reservation);
    if (!slotTimes.has(data.id)) return;
    const fieldsets = [...reservation.querySelectorAll('fieldset')];
    for (const fieldset of fieldsets) fieldset.disabled = true;
    bookButton.disabled = true;
    bookButton.textContent = 'Potvrzuji…';
    message('', false, 'reserve-message');
    try {
      const result = await api('', { ...data, action: 'reserve' });
      $('summary').textContent = trainers[data.trainer].name + ' · ' + fullDate.format(Number(result.starts));
      const link = new URL(location.pathname, location.origin);
      link.hash = 'zrusit=' + result.token;
      $('cancellation-link').value = link.href;
      $('open-cancellation').href = link.href;
      reservation.hidden = true;
      $('confirmation').hidden = false;
      $('confirmed-title').focus();
    } catch (error) {
      message(error.message, true, 'reserve-message');
      await availability();
    } finally {
      for (const fieldset of fieldsets) fieldset.disabled = false;
      bookButton.textContent = 'Potvrdit rezervaci';
    }
  });
  $('copy').addEventListener('click', () => busy($('copy'), async () => {
    await navigator.clipboard.writeText($('cancellation-link').value);
    message('Odkaz zkopírován.');
  }));
  $('open-cancellation').addEventListener('click', event => {
    event.preventDefault();
    history.replaceState(null, '', $('open-cancellation').href);
    location.reload();
  });
}
