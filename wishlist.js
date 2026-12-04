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
  if (hasInvite) {
    history.replaceState(null, '', location.pathname + location.search);
  }
  try {
    if (hasInvite) sessionStorage.removeItem(sessionKey);
    else invite = sessionStorage.getItem(sessionKey);
  } catch {
    // Continue in memory when the browser blocks session storage.
  }
  const notice = document.querySelector('#notice');
  const cards = [...document.querySelectorAll('article')];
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
    controls.forEach(({ card, button, cancel }, index) => {
      const booking = records.find(item => item.gift === index);
      card.querySelector('.helper').hidden = !code;
      card.querySelector('.stamp').hidden = !code || !booking;
      card.querySelector('.owner').textContent = booking ? 'Помощник: ' + booking.person : '';
      cancel.hidden = !code || !booking?.can_cancel;
      cancel.setAttribute('aria-disabled', String(busy));
      button.hidden = Boolean(booking?.can_cancel);
      button.disabled = busy || Boolean(booking);
      button.textContent = booking ? 'Уже подготовлен' : 'Подготовить подарок';
    });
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

  const controls = cards.map((card, gift) => {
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
    return { card, button, cancel };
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
