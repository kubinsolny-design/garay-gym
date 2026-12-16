import { remaining, showCalendar } from './kalendar.mjs';

const trainers = {
  jan: { name: 'Jan Garay', phone: '+420608975786' },
  adam: { name: 'Adam Míček', phone: '+420604191135' },
  maser: { name: 'Masáže', phone: '+420608975786' },
};
const fullDate = new Intl.DateTimeFormat('cs-CZ', {
  dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Prague',
});
const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const cancellationToken = new URLSearchParams(location.hash.slice(1)).get('zrusit');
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

function confirmBooking(title, starts, token) {
  $('summary').textContent = title + ' · ' + fullDate.format(Number(starts));
  const link = new URL(location.pathname, location.origin);
  link.hash = 'zrusit=' + token;
  $('cancellation-link').value = link.href;
  $('open-cancellation').href = link.href;
  $('program-panel').hidden = $('trainer-choices').hidden = true;
  $('confirmation').hidden = false;
  $('confirmed-title').focus();
}

function initCalendar() {
  const requestedTrainer = query.get('trener');
  const massage = query.get('sluzba') === 'masaze';
  const group = !massage && !query.has('trener');
  const choices = $('trainer-choices');
  let provider = massage ? 'maser' : requestedTrainer === 'adam' ? 'adam' : 'jan';
  const dialog = $('class-dialog');
  const form = $('reserve-slot');
  const submit = form.querySelector('button[type="submit"]');
  const close = $('close-class');
  let selected;

  $(group ? 'tab-program' : massage ? 'tab-masaze' : 'tab-treneri').setAttribute('aria-current', 'page');
  $('program-panel').hidden = false;
  choices.hidden = group || massage;
  $('booking-contact').textContent = group
    ? 'Kontakt uvidí obsluha, která spravuje skupinové lekce.'
    : 'Kontakt použijeme v souvislosti s rezervací.';
  submit.textContent = group ? 'Rezervovat místo' : 'Rezervovat termín';

  function setIndividualDetails() {
    $('calendar-subtitle').textContent = (massage ? 'Masáže a regenerace' : 'Osobní trénink · ' + trainers[provider].name)
      + ' · místní čas Havířova';
    $('calendar-help').textContent = massage
      ? 'Typ a délku masáže si domluvte na recepci na '
      : 'Jiný termín si můžete domluvit s trenérem na ';
    const phone = $('calendar-phone');
    phone.href = 'tel:' + trainers[provider].phone;
    phone.textContent = trainers[provider].phone.slice(4).replace(/(\d{3})(?=\d)/g, '$1 ');
  }
  if (!group) setIndividualDetails();

  async function load(from, to) {
    if (group) return (await api('?program')).events;
    const selectedProvider = provider;
    const params = new URLSearchParams({ trener: selectedProvider, od: from, do: to });
    const { slots } = await api('?' + params);
    return slots.map(slot => ({
      ...slot, kind: 'individual', provider: selectedProvider, title: massage ? 'Masáž' : trainers[selectedProvider].name,
    }));
  }
  const refresh = showCalendar({
    group, load,
    choose(event) {
      selected = event;
      form.reset();
      $('class-title').textContent = event.title;
      $('class-time').textContent = fullDate.format(Number(event.starts));
      message('', false, 'class-message');
      dialog.showModal();
    },
  });
  if (!choices.hidden) {
    choices.querySelectorAll('input[name="trainer"]').forEach(input => { input.checked = input.value === provider; });
    choices.addEventListener('change', event => {
      provider = event.target.value;
      setIndividualDetails();
      refresh();
    });
  }
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {
    if (submit.disabled) event.preventDefault();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!selected) return;
    submit.disabled = close.disabled = true;
    message('', false, 'class-message');
    const slot = selected;
    const details = group ? { action: 'class-reserve' } : { action: 'reserve', trainer: slot.provider };
    api('', { ...fields(form), ...details, id: slot.id })
      .then(result => {
        dialog.close();
        confirmBooking(slot.title, slot.starts, result.token);
      })
      .catch(error => {
        message(error.message, true, 'class-message');
        refresh();
      })
      .finally(() => { submit.disabled = close.disabled = false; });
  });
}

function renderClasses(events, attendees) {
  const list = $('staff-classes');
  list.replaceChildren();
  if (!events.length) list.append(textElement('p', 'Zatím nejsou vypsané žádné budoucí lekce.', 'hint'));
  for (const event of events) {
    const row = document.createElement('article');
    row.className = 'manage-class';
    const status = remaining(event) === null ? 'Rezervace uzavřená' : 'Rezervováno ' + event.booked + ' z ' + event.capacity;
    row.append(textElement('h3', event.title), textElement('p', fullDate.format(Number(event.starts)) + ' · ' + status));
    const form = document.createElement('form');
    form.className = 'capacity-form';
    const label = textElement('label', 'Počet míst');
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = '500';
    input.value = event.capacity ?? '';
    label.append(input);
    const save = textElement('button', 'Uložit kapacitu');
    save.type = 'submit';
    form.append(label, save);
    form.addEventListener('submit', action => {
      action.preventDefault();
      busy(save, async () => {
        await api('', { action: 'class-capacity', id: event.id, capacity: input.value });
        await schedule();
        message('Kapacita lekce byla uložena.');
      });
    });
    row.append(form);
    for (const attendee of attendees.filter(item => item.class_id === event.id)) {
      const wrapper = textElement('div', '', 'class-attendee');
      const email = textElement('a', attendee.email);
      email.href = 'mailto:' + encodeURIComponent(attendee.email).replace('%40', '@');
      const remove = textElement('button', 'Zrušit místo');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Zrušit místo · ' + attendee.guest);
      remove.addEventListener('click', () => {
        if (!confirm('Zrušit rezervované místo? O změně informujte návštěvníka e-mailem.')) return;
        busy(remove, async () => {
          await api('', { action: 'class-clear', id: attendee.id });
          await schedule();
          message('Místo bylo uvolněno.');
        });
      });
      wrapper.append(textElement('span', attendee.guest), email, remove);
      row.append(wrapper);
    }
    list.append(row);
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
  const { trainer, slots, events, attendees } = await api('?sprava');
  $('login').hidden = Boolean(trainer);
  $('schedule').hidden = !trainer;
  if (!trainer) {
    staffSlots = [];
    $('slots').replaceChildren();
    $('staff-classes').replaceChildren();
    return;
  }
  $('class-schedule').hidden = trainer !== 'program';
  $('individual-schedule').hidden = trainer === 'program';
  if (trainer === 'program') {
    $('trainer-name').textContent = 'Skupinové lekce';
    $('schedule-summary').textContent = 'Nadcházející lekce: ' + events.length;
    renderClasses(events, attendees);
    return;
  }
  $('slot-length').textContent = trainer === 'maser' ? 'Místní čas Havířova · mezi začátky termínů je hodinový blok' : '60 minut · místní čas Havířova';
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
  for (const action of ['login', 'add', 'class-add']) {
    $(action).addEventListener('submit', event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = fields(form);
      busy(form.querySelector('button'), async () => {
        await api('', { ...data, action });
        form.reset();
        if (action === 'add' && filter === 'booked') buttons[0].click();
        await schedule();
        if (action !== 'login') message('Termín je zveřejněný.');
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
  $('copy').addEventListener('click', () => busy($('copy'), async () => {
    await navigator.clipboard.writeText($('cancellation-link').value);
    message('Odkaz zkopírován.');
  }));
  $('open-cancellation').addEventListener('click', event => {
    event.preventDefault();
    history.replaceState(null, '', $('open-cancellation').href);
    location.reload();
  });
  initCalendar();
}
