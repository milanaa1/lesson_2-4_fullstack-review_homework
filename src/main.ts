import './style.css';
import logoUrl from './workshop.svg';
import type { Booking, BookingInput } from '../shared/booking.ts';
import { SLOT_CAPACITY, MAX_SEATS_PER_BOOKING } from '../shared/slots.ts';
import { getFreeSeats } from '../shared/availability.ts';
import { getBookings, createBooking, cancelBooking, ApiError } from './api.ts';
import { BookingCard } from './components/booking-card.ts';

function find<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Проверьте index.html: не найден ${selector}`);
  return element;
}

const logo = find<HTMLImageElement>('#logo');
const form = find<HTMLFormElement>('#form');
const submit = find<HTMLButtonElement>('#submit');
const refresh = find<HTMLButtonElement>('#refresh');
const message = find<HTMLParagraphElement>('#message');
const list = find<HTMLDivElement>('#list');
const freeMorning = find<HTMLSpanElement>('#free-morning');
const freeEvening = find<HTMLSpanElement>('#free-evening');
logo.src = logoUrl;
find<HTMLSpanElement>('#capacity-morning').textContent = String(SLOT_CAPACITY.morning);
find<HTMLSpanElement>('#capacity-evening').textContent = String(SLOT_CAPACITY.evening);

// Последние полученные данные сервера. При отказе они остаются на странице.
let bookings: Booking[] = [];
let busy = false;

function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'Неизвестная ошибка.';
}

function show(text: string, isError = false): void {
  message.textContent = text;
  message.classList.toggle('error', isError);
}

function render(): void {
  list.replaceChildren();
  for (const booking of bookings) {
    const card = new BookingCard();
    card.booking = booking;
    list.append(card);
  }
  // HW-Б1: покажите свободные места обоих сеансов через shared/availability.ts.
  freeMorning.textContent = String(getFreeSeats(bookings, 'morning'));
  freeEvening.textContent = String(getFreeSeats(bookings, 'evening'));
}

function setBusy(value: boolean): void {
  busy = value;
  refresh.disabled = value;
  submit.disabled = value;
}

async function loadBookings(): Promise<void> {
  if (busy) return;
  setBusy(true);
  show('Загружаем заявки…');
  try {
    bookings = await getBookings();
    render();
    show(`Заявок: ${bookings.length}.`);
  } catch (error) {
    show(`Не удалось обновить список. ${reason(error)} Показаны последние полученные данные.`, true);
  } finally {
    setBusy(false);
  }
}

// HW-Б4: прочитать форму, отправить POST, обновить список и форму.
async function submitBooking(): Promise<void> {
  if (busy) return;

  const data = new FormData(form);
  const name = data.get('name');
  const seats = Number(data.get('seats'));
  const slot = data.get('slot');

  if (typeof name !== 'string' || name.trim().length === 0
    || !Number.isInteger(seats)
    || seats < 1 || seats > MAX_SEATS_PER_BOOKING
    || (slot !== 'morning' && slot !== 'evening')) {
    show('Проверьте данные заявки.', true);
    return;
  }

  const input: BookingInput = {
    name: name.trim(),
    seats,
    slot,
  };

  if (seats > getFreeSeats(bookings, slot)) {
    show('Недостаточно свободных мест.', true);
    return;
  }

  setBusy(true);
  show('Создаём заявку…');

  try {
    const booking = await createBooking(input);
    bookings.push(booking);
    render();
    form.reset();
    show('Заявка создана.');
  } catch (error) {
    if (error instanceof ApiError && error.status === 409
      && error.code === 'NOT_ENOUGH_SEATS') {
      try {
        bookings = await getBookings();
        render();
        show(reason(error), true);
      } catch (loadError) {
        show(`${reason(error)} ${reason(loadError)}`, true);
      }
    } else {
      show(reason(error), true);
    }
  } finally {
    setBusy(false);
  }
}

// HW-Б4: отправить PATCH по событию booking-cancel и обновить карточку.
async function cancel(id: string): Promise<void> {
  if (busy) return;
  setBusy(true);
  show('Отменяем заявку…');

  try {
    const updated = await cancelBooking(id);
    bookings = bookings.map(booking => {
      if (booking.id === updated.id) {
        return updated;
      }
      return booking;
    });
    render();
    show('Заявка отменена.');
  } catch (error) {
    show(reason(error), true);
  } finally {
    setBusy(false);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!busy) void submitBooking();
});
list.addEventListener('booking-refresh', () => { void loadBookings(); });
list.addEventListener('booking-cancel', (event) => {
  if (event instanceof CustomEvent) {
    const detail: unknown = event.detail;
    if (typeof detail === 'object' && detail !== null
      && 'id' in detail && typeof detail.id === 'string') {
      void cancel(detail.id);
    }
  }
});
refresh.addEventListener('click', () => { void loadBookings(); });
void loadBookings();
