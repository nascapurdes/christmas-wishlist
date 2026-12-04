for (let i = 0; i < 24; i++) {
  const flake = document.createElement('span');
  flake.className = 'flake';
  flake.textContent = '❄';
  flake.setAttribute('aria-hidden', 'true');
  flake.style.cssText = `left:${Math.random() * 100}%;animation-duration:${8 + Math.random() * 15}s;animation-delay:-${Math.random() * 20}s;font-size:${8 + Math.random() * 12}px`;
  document.body.append(flake);
}

const mode = new URLSearchParams(location.search).get('mode');
if (mode === 'adults' || mode === 'admin') {
  const adminMode = mode === 'admin';
  const listAction = adminMode ? 'admin_list' : 'list';
  const cfg = window.WISH_CONFIG;
  const sessionKey = adminMode ? 'christmas-wishlist-admin-v1' : 'christmas-wishlist-invite-v1';
  const fragment = new URLSearchParams(location.hash.slice(1));
  const hasInvite = fragment.has('invite');
  let invite = fragment.get('invite');
  window.addEventListener('hashchange', () => {
    if (new URLSearchParams(location.hash.slice(1)).has('invite')) location.reload();
  });
  try {
    if (hasInvite) sessionStorage.removeItem(sessionKey);
    else invite = sessionStorage.getItem(sessionKey);
  } catch {
    // Continue in memory when the browser blocks session storage.
  }
  const notice = document.querySelector('#notice');
  const grid = document.querySelector('main');
  const cards = [...grid.querySelectorAll('article[data-gift-id]')];
  let code = '';
  let owner = '';
  let records = [];
  let busy = false;

  async function rpc(action, details = {}) {
    const response = await fetch(cfg.url + '/rest/v1/rpc/christmas_wishlist_booking', {
      method: 'POST',
      headers: { apikey: cfg.key, 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ p_code: code, p_owner: owner, p_action: action, ...details })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const message = {
        invalid_code: 'Эта ссылка-приглашение недействительна.',
        booking_changed: 'Бронирование изменилось. Проверьте карточку и попробуйте снова.',
        already_reserved: 'Этот подарок уже забронировали.',
        not_owner: 'Отменить может только тот, кто забронировал подарок.',
        invalid_booking: 'Введите имя длиной от 1 до 60 символов.'
      }[error.message] || 'Сервис бронирования временно недоступен.';
      throw Object.assign(new Error(message), { reason: error.message });
    }
    return response.json();
  }

  function render() {
    adminLabel.hidden = !code;
    catalogTools.hidden = !code;
    const bookings = new Map(records.map(booking => [booking.gift, booking]));
    let visibleCount = 0;
    controls.forEach(({ card, gift, button, cancel, priceLabel }) => {
      const booking = bookings.get(gift);
      card.hidden = Boolean(code) && (
        (filter.value === 'free' && Boolean(booking)) ||
        (filter.value === 'mine' && !booking?.mine)
      );
      if (!card.hidden) visibleCount++;
      priceLabel.hidden = !code;
      card.querySelector('.helper').hidden = !code;
      card.querySelector('.stamp').hidden = !code || !booking;
      card.querySelector('.owner').textContent = booking ? 'Помощник: ' + booking.person : '';
      cancel.hidden = !code || !booking?.can_cancel;
      cancel.setAttribute('aria-disabled', String(busy));
      button.hidden = Boolean(booking?.can_cancel);
      button.disabled = busy || Boolean(booking);
      button.textContent = booking ? 'Уже подготовлен' : 'Подготовить подарок';
    });
    empty.hidden = visibleCount > 0;
    if (!empty.hidden) empty.textContent = filter.value === 'mine'
      ? 'У вас пока нет забронированных подарков.'
      : 'Свободных подарков пока нет.';
  }

  async function refresh() {
    if (!code || busy || dialog.open) return;
    busy = true;
    try {
      records = await rpc(listAction);
      notice.textContent = '';
    } catch (error) {
      if (error.reason === 'invalid_code') {
        code = '';
        records = [];
        try {
          sessionStorage.removeItem(sessionKey);
        } catch {
          // The in-memory session has already been cleared.
        }
      }
      notice.textContent = error.message;
    } finally {
      busy = false;
      render();
    }
  }

  function browserOwner() {
    const storageKey = 'christmas-wishlist-owner-v1';
    const existing = localStorage.getItem(storageKey);
    if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(storageKey, token);
    return token;
  }

  async function signIn() {
    if (!invite) {
      notice.textContent = 'Откройте секретную ссылку-приглашение для помощников.';
      return;
    }
    busy = true;
    notice.textContent = 'Проверяем приглашение…';
    try {
      owner = browserOwner();
      code = invite;
      records = await rpc(listAction);
      try {
        sessionStorage.setItem(sessionKey, code);
      } catch {
        // This tab can continue with the in-memory token.
      }
      notice.textContent = '';
    } catch (error) {
      code = '';
      if (error.reason === 'invalid_code') {
        try {
          sessionStorage.removeItem(sessionKey);
        } catch {
          // The in-memory session has already been cleared.
        }
      }
      notice.textContent = error.message;
    } finally {
      invite = '';
      busy = false;
      render();
    }
  }

  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'width:min(360px,calc(100% - 32px));border:0;border-radius:12px;padding:20px;background:#fff2db;color:#39241e';
  dialog.setAttribute('aria-labelledby', 'booking-prompt');
  dialog.innerHTML = `
    <form method="dialog">
      <label id="booking-prompt" for="helper-name"></label>
      <input id="helper-name" maxlength="60" style="width:100%;margin:12px 0;padding:10px;font-size:16px">
      <button value="submit" style="margin-top:12px">Подтвердить</button>
      <button value="dismiss" formnovalidate style="margin-top:8px;background:#785447">Назад</button>
    </form>`;
  document.body.append(dialog);
  const nameInput = dialog.querySelector('input');

  function confirmBooking(cancel) {
    dialog.querySelector('label').textContent = cancel
      ? 'Отменить бронирование этого подарка?'
      : 'Как зовут помощника Деда Мороза?';
    nameInput.hidden = cancel;
    nameInput.required = !cancel;
    nameInput.value = '';
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'submit' ? nameInput.value.trim() : null);
    }, { once: true }));
  }

  const adminLabel = document.createElement('p');
  adminLabel.textContent = 'Режим администратора';
  adminLabel.hidden = true;
  adminLabel.style.cssText = 'text-align:center';
  if (adminMode) notice.before(adminLabel);

  const catalogTools = document.createElement('div');
  catalogTools.id = 'wish-tools';
  catalogTools.hidden = true;
  catalogTools.innerHTML = `
    <label>Подарки
      <select id="wish-filter">
        <option value="all">Все подарки</option>
        <option value="free">Свободные</option>
        <option value="mine">Мои подарки</option>
      </select>
    </label>
    <label>Сортировка
      <select id="wish-sort">
        <option value="default">Исходный порядок</option>
        <option value="asc">Сначала дешевле</option>
        <option value="desc">Сначала дороже</option>
      </select>
    </label>`;
  grid.before(catalogTools);
  const filter = catalogTools.querySelector('#wish-filter');
  const sort = catalogTools.querySelector('#wish-sort');
  const empty = document.createElement('p');
  empty.id = 'wish-empty';
  empty.hidden = true;
  empty.setAttribute('role', 'status');
  grid.before(empty);
  const rubles = new Intl.NumberFormat('ru-RU', {
    style: 'currency', currency: 'RUB', minimumFractionDigits: 0
  });

  const controls = cards.map(card => {
    const gift = Number(card.dataset.giftId);
    const price = card.dataset.price ? Number(card.dataset.price) : null;
    const priceLabel = document.createElement('span');
    priceLabel.className = 'wish-price';
    priceLabel.hidden = true;
    priceLabel.textContent = price === null ? 'Цена не указана' : rubles.format(price);
    card.querySelector('h2').after(priceLabel);
    const button = card.querySelector('button');
    const cancel = document.createElement('a');
    cancel.href = '#cancel-booking';
    cancel.textContent = 'Отменить бронирование';
    cancel.style.cssText = 'display:inline-block;text-decoration:underline;padding:4px 0';
    cancel.hidden = true;
    card.querySelector('.owner').after(cancel);
    button.addEventListener('click', () => changeBooking(gift, false));
    cancel.addEventListener('click', event => {
      event.preventDefault();
      changeBooking(gift, true);
    });
    return { card, gift, price, priceLabel, button, cancel };
  });

  filter.addEventListener('change', render);
  sort.addEventListener('change', () => {
    const ordered = [...controls];
    if (sort.value !== 'default') {
      const direction = sort.value === 'asc' ? 1 : -1;
      ordered.sort((a, b) => {
        if (a.price === null || b.price === null) {
          return Number(a.price === null) - Number(b.price === null);
        }
        return direction * (a.price - b.price);
      });
    }
    grid.append(...ordered.map(item => item.card));
  });

  async function changeBooking(gift, cancel) {
    if (!code || busy || dialog.open) return;
    const booking = records.find(item => item.gift === gift);
    if (cancel ? !booking?.can_cancel : Boolean(booking)) return;
    const person = await confirmBooking(cancel);
    if (person === null || (!cancel && !person)) return;

    busy = true;
    render();
    let message = '';
    try {
      if (cancel) {
        await rpc('cancel', { p_gift: gift, p_person: booking.reservation_id });
        records = records.filter(record => record.gift !== gift);
      } else {
        await rpc('claim', { p_gift: gift, p_person: person });
      }
    } catch (error) {
      message = error.message;
    }
    try {
      records = await rpc(listAction);
    } catch (error) {
      message ||= error.message;
    } finally {
      busy = false;
      notice.textContent = message;
      render();
    }
  }

  signIn();
  setInterval(refresh, 4000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
}
