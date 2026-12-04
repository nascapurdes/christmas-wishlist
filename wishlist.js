for (let i = 0; i < 24; i++) {
  const flake = document.createElement('span');
  flake.className = 'flake';
  flake.textContent = '❄';
  flake.setAttribute('aria-hidden', 'true');
  flake.style.cssText = `left:${Math.random() * 100}%;animation-duration:${8 + Math.random() * 15}s;animation-delay:-${Math.random() * 20}s;font-size:${8 + Math.random() * 12}px`;
  document.body.append(flake);
}

if (new URLSearchParams(location.search).get('mode') === 'adults') {
  const cfg = window.WISH_CONFIG;
  const form = document.querySelector('#access');
  const input = form.elements.code;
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
      throw new Error({
        invalid_code: 'Неверный семейный код.',
        already_reserved: 'Этот подарок уже забронировали.',
        not_owner: 'Отменить может только тот, кто забронировал подарок.',
        invalid_booking: 'Введите имя длиной от 1 до 60 символов.'
      }[error.message] || 'Сервис бронирования временно недоступен.');
    }
    return response.json();
  }

  function render() {
    cards.forEach((card, index) => {
      const booking = records.find(item => item.gift === index);
      card.querySelector('.helper').hidden = !code;
      card.querySelector('.stamp').hidden = !code || !booking;
      card.querySelector('.owner').textContent = booking ? 'Помощник: ' + booking.person : '';
      const button = card.querySelector('button');
      button.disabled = busy || Boolean(booking && !booking.mine);
      button.textContent = booking
        ? (booking.mine ? 'Отменить бронирование' : 'Уже подготовлен')
        : 'Подготовить подарок';
    });
  }

  async function refresh() {
    if (!code || busy) return;
    busy = true;
    try {
      records = await rpc('list');
      notice.textContent = '';
    } catch (error) {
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

  form.hidden = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    form.querySelector('button').disabled = true;
    try {
      owner = browserOwner();
      code = input.value.trim().toLowerCase();
      records = await rpc('list');
      input.value = '';
      form.hidden = true;
      notice.textContent = '';
    } catch (error) {
      code = '';
      notice.textContent = error.message;
    } finally {
      busy = false;
      form.querySelector('button').disabled = false;
      render();
    }
  });

  cards.forEach((card, gift) => {
    card.querySelector('button').addEventListener('click', async () => {
      if (!code || busy) return;
      const booking = records.find(item => item.gift === gift);
      if (booking && (!booking.mine || !confirm('Отменить своё бронирование?'))) return;
      const person = booking ? '' : (prompt('Как зовут помощника Деда Мороза?') || '').trim();
      if (!booking && !person) return;
      if (person.length > 60) {
        notice.textContent = 'Введите имя длиной от 1 до 60 символов.';
        return;
      }
      busy = true;
      render();
      let message = '';
      try {
        await rpc(booking ? 'cancel' : 'claim', { p_gift: gift, p_person: person });
      } catch (error) {
        message = error.message;
      }
      try {
        records = await rpc('list');
      } catch (error) {
        message ||= error.message;
      } finally {
        busy = false;
        notice.textContent = message;
        render();
      }
    });
  });

  setInterval(refresh, 4000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
}
