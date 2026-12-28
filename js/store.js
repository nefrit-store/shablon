(function () {
  const STORAGE_KEY = 'atelier_ppf_studio_state_v1';
  const AUTH_KEY = 'atelier_ppf_owner_auth_v1';
  const CHANNEL_NAME = 'atelier_ppf_live_sync_v1';

  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function isoDateOffset(days) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function formatDateHuman(iso) {
    if (!iso) return '';
    const today = isoDateOffset(0);
    const tomorrow = isoDateOffset(1);
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    if (iso === today) return `Сегодня, ${d} ${months[m - 1]}`;
    if (iso === tomorrow) return `Завтра, ${d} ${months[m - 1]}`;
    return `${days[dt.getDay()]}, ${d} ${months[m - 1]}`;
  }

  function formatDayShort(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    return {
      iso,
      weekday: iso === isoDateOffset(0) ? 'Сегодня' : iso === isoDateOffset(1) ? 'Завтра' : days[dt.getDay()],
      dayNum: d,
      month: months[m - 1],
    };
  }

  function formatPrice(num) {
    const n = Math.round(Number(num) || 0);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
  }

  const CAR_CLASSES = [
    { id: 'sedan', label: 'Седан / Купе', note: 'BMW 3, Audi A5, Porsche 911', mult: 1.0 },
    { id: 'crossover', label: 'Кроссовер', note: 'Geely Monjaro, BMW X3, Macan', mult: 1.12 },
    { id: 'suv', label: 'Внедорожник', note: 'BMW X5, Cayenne, LiXiang L9', mult: 1.24 },
    { id: 'premium', label: 'Бизнес / Спорт', note: 'S-Class, GT3, Taycan, Range Rover', mult: 1.32 },
  ];

  function createDefaultState() {
    const d0 = isoDateOffset(0);
    const d1 = isoDateOffset(1);
    const d2 = isoDateOffset(2);

    return {
      version: 1,
      studio: {
        brand: 'ATELIER PPF',
        subtitle: 'Студия антигравийной защиты и детейлинга',
        city: 'Ваш город',
        address: 'ул. Автозаводская, 24 · Боксы №1–2',
        phone: '+7 (999) 240-18-90',
        telegram: '@atelier_ppf_studio',
        schedule: 'Ежедневно 09:00–21:00',
        warrantyYears: 7,
        boxesCount: 2,
      },
      slotTimes: ['09:00', '11:30', '14:00', '17:00'],
      blockedSlots: [`${d0}|17:00`],
      closedDays: [],
      services: [
        {
          id: 'ppf_front',
          name: 'Зона риска полиуретаном (PPF 190 мкм)',
          short: 'Зона риска PPF',
          desc: 'Капот, передний бампер, крылья, фары, стойки лобового, зеркала и зоны под ручками. Плёнка с термо-самовосстановлением.',
          price: 48000,
          duration: '1–2 дня',
          tag: 'Популярный',
          enabled: true,
        },
        {
          id: 'ppf_full',
          name: 'Полная оклейка кузова полиуретаном',
          short: 'Полная оклейка PPF',
          desc: 'Защита 100% ЛКП с подворотом краёв без стыков и следов ножа. Оптический глянец 190 мкм с гидрофобным верхним слоем.',
          price: 165000,
          duration: '4–5 дней',
          tag: 'Максимум',
          enabled: true,
        },
        {
          id: 'ppf_satin',
          name: 'Матовый сатин Stealth PPF (190 мкм)',
          short: 'Сатин Stealth PPF',
          desc: 'Перевод заводского глянца в бархатный сатиновый мат с полноценной антигравийной защитой от сколов и реагентов.',
          price: 175000,
          duration: '4–5 дней',
          tag: 'Стиль',
          enabled: true,
        },
        {
          id: 'antichrome',
          name: 'Антихром и бронирование оптики',
          short: 'Антихром + оптика',
          desc: 'Оклейка молдингов, решётки радиатора и шильдиков в глубокий чёрный глянец/сатин + защита фар полиуретаном.',
          price: 16000,
          duration: '4–5 часов',
          tag: 'Детали',
          enabled: true,
        },
        {
          id: 'ceramic',
          name: 'Восстановительная полировка + Керамика 9H',
          short: 'Полировка + Керамика',
          desc: 'Удаление паутинки и голограмм под инспекционным светом и фиксация 3 слоями керамического состава.',
          price: 32000,
          duration: '2 дня',
          tag: 'Блеск',
          enabled: true,
        },
      ],
      bookings: [
        {
          id: 'AP-4088',
          date: d0,
          time: '09:00',
          serviceId: 'ppf_full',
          serviceName: 'Полная оклейка кузова полиуретаном',
          carClass: 'suv',
          carClassLabel: 'Внедорожник',
          carModel: 'Porsche Cayenne Coupe',
          finish: 'gloss',
          clientName: 'Алексей Морозов',
          contact: '+7 (916) 442-18-90',
          comment: 'Новый авто из салона, пробег 140 км',
          price: 204600,
          status: 'in_box',
          source: 'Онлайн-сайт',
          createdAt: new Date(Date.now() - 1000 * 60 * 190).toISOString(),
        },
        {
          id: 'AP-4089',
          date: d0,
          time: '11:30',
          serviceId: 'ppf_front',
          serviceName: 'Зона риска полиуретаном (PPF 190 мкм)',
          carClass: 'suv',
          carClassLabel: 'Внедорожник',
          carModel: 'LiXiang L9',
          finish: 'gloss',
          clientName: 'Дмитрий Соколов',
          contact: '@dsokolov_auto',
          comment: 'Плюс защита чёрных глянцевых стоек',
          price: 59500,
          status: 'confirmed',
          source: 'Онлайн-сайт',
          createdAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
        },
        {
          id: 'AP-4090',
          date: d1,
          time: '09:00',
          serviceId: 'ppf_satin',
          serviceName: 'Матовый сатин Stealth PPF (190 мкм)',
          carClass: 'suv',
          carClassLabel: 'Внедорожник',
          carModel: 'BMW X5 M-Sport G05',
          finish: 'satin',
          clientName: 'Игорь Волков',
          contact: '+7 (925) 810-33-41',
          comment: 'Хочу посмотреть образец сатина на месте',
          price: 217000,
          status: 'new',
          source: 'Онлайн-сайт',
          createdAt: new Date(Date.now() - 1000 * 60 * 32).toISOString(),
        },
        {
          id: 'AP-4091',
          date: d1,
          time: '14:00',
          serviceId: 'antichrome',
          serviceName: 'Антихром и бронирование оптики',
          carClass: 'crossover',
          carClassLabel: 'Кроссовер',
          carModel: 'Geely Monjaro',
          finish: 'gloss',
          clientName: 'Сергей Кузнецов',
          contact: '+7 (903) 519-04-22',
          comment: 'Антихром молдингов вокруг окон',
          price: 17900,
          status: 'confirmed',
          source: 'Онлайн-сайт',
          createdAt: new Date(Date.now() - 1000 * 60 * 14).toISOString(),
        },
        {
          id: 'AP-4092',
          date: d2,
          time: '11:30',
          serviceId: 'ceramic',
          serviceName: 'Восстановительная полировка + Керамика 9H',
          carClass: 'suv',
          carClassLabel: 'Внедорожник',
          carModel: 'Mercedes-AMG GLE 53',
          finish: 'gloss',
          clientName: 'Елена Новикова',
          contact: '@elena_novikova',
          comment: 'Убрать паутинку после зимних моек',
          price: 39700,
          status: 'new',
          source: 'Онлайн-сайт',
          createdAt: new Date(Date.now() - 1000 * 60 * 6).toISOString(),
        },
      ],
      tgNotifications: [
        {
          id: 'tg_1',
          at: new Date(Date.now() - 1000 * 60 * 6).toISOString(),
          bookingId: 'AP-4092',
          text: 'Новая запись #AP-4092 · Mercedes-AMG GLE 53 · Полировка + Керамика · ' + formatDateHuman(d2) + ' в 11:30 · @elena_novikova',
        },
        {
          id: 'tg_2',
          at: new Date(Date.now() - 1000 * 60 * 32).toISOString(),
          bookingId: 'AP-4090',
          text: 'Новая запись #AP-4090 · BMW X5 M-Sport G05 · Матовый сатин Stealth PPF · ' + formatDateHuman(d1) + ' в 09:00 · +7 (925) 810-33-41',
        },
      ],
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createDefaultState();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
        return fresh;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.studio || !Array.isArray(parsed.services)) {
        const fresh = createDefaultState();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
        return fresh;
      }
      return parsed;
    } catch {
      return createDefaultState();
    }
  }

  const listeners = new Set();

  function emitChange(state) {
    listeners.forEach((fn) => {
      try {
        fn(state);
      } catch {}
    });
  }

  function saveState(next) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
    if (channel) {
      try {
        channel.postMessage({ type: 'state_updated', ts: Date.now() });
      } catch {}
    }
    emitChange(next);
    return next;
  }

  function updateState(mutator) {
    const cur = loadState();
    const next = mutator(structuredClone(cur)) || cur;
    return saveState(next);
  }

  function resetDemoState() {
    const fresh = createDefaultState();
    return saveState(fresh);
  }

  function getUpcomingDays(count = 7) {
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(formatDayShort(isoDateOffset(i)));
    }
    return out;
  }

  function getSlotKey(date, time) {
    return `${date}|${time}`;
  }

  function getSlotState(state, date, time) {
    if (state.closedDays.includes(date)) {
      return { status: 'closed_day', label: 'Выходной' };
    }
    const key = getSlotKey(date, time);
    if (state.blockedSlots.includes(key)) {
      return { status: 'blocked', label: 'Закрыто мастером' };
    }
    const booking = state.bookings.find(
      (b) => b.date === date && b.time === time && b.status !== 'cancelled'
    );
    if (booking) {
      return { status: 'booked', label: 'Занято', booking };
    }
    return { status: 'free', label: 'Свободно' };
  }

  function calcServicePrice(service, classId) {
    const cls = CAR_CLASSES.find((c) => c.id === classId) || CAR_CLASSES[0];
    const base = Number(service?.price) || 0;
    return Math.round((base * cls.mult) / 100) * 100;
  }

  function createBooking(payload) {
    const cur = loadState();
    const slotInfo = getSlotState(cur, payload.date, payload.time);
    if (slotInfo.status !== 'free') {
      throw new Error('Это окно уже занято или закрыто. Выберите другое свободное время.');
    }
    const service = cur.services.find((s) => s.id === payload.serviceId) || cur.services[0];
    const cls = CAR_CLASSES.find((c) => c.id === payload.carClass) || CAR_CLASSES[0];
    const price = payload.price !== undefined ? Number(payload.price) : calcServicePrice(service, cls.id);
    const nextNum = 4093 + cur.bookings.length;
    const booking = {
      id: `AP-${nextNum}`,
      date: payload.date,
      time: payload.time,
      serviceId: service.id,
      serviceName: service.name,
      carClass: cls.id,
      carClassLabel: cls.label,
      carModel: String(payload.carModel || '').trim(),
      finish: payload.finish || 'gloss',
      clientName: String(payload.clientName || '').trim(),
      contact: String(payload.contact || '').trim(),
      comment: String(payload.comment || '').trim(),
      price,
      status: payload.status || 'new',
      source: payload.source || 'Онлайн-сайт',
      createdAt: new Date().toISOString(),
    };

    const next = updateState((s) => {
      s.bookings.unshift(booking);
      s.tgNotifications.unshift({
        id: `tg_${Date.now()}`,
        at: booking.createdAt,
        bookingId: booking.id,
        text: `Новая запись #${booking.id} · ${booking.carModel} · ${service.short} · ${formatDateHuman(booking.date)} в ${booking.time} · ${booking.clientName} (${booking.contact})`,
      });
      if (s.tgNotifications.length > 20) s.tgNotifications = s.tgNotifications.slice(0, 20);
      return s;
    });

    return { booking, state: next };
  }

  function isOwnerAuthed() {
    try {
      return sessionStorage.getItem(AUTH_KEY) === '1' || localStorage.getItem(AUTH_KEY) === '1';
    } catch {
      return false;
    }
  }

  function setOwnerAuthed(val) {
    try {
      if (val) {
        sessionStorage.setItem(AUTH_KEY, '1');
        localStorage.setItem(AUTH_KEY, '1');
      } else {
        sessionStorage.removeItem(AUTH_KEY);
        localStorage.removeItem(AUTH_KEY);
      }
    } catch {}
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) emitChange(loadState());
  });
  if (channel) {
    channel.onmessage = () => emitChange(loadState());
  }

  window.AtelierStore = {
    CAR_CLASSES,
    loadState,
    saveState,
    updateState,
    resetDemoState,
    getUpcomingDays,
    getSlotKey,
    getSlotState,
    calcServicePrice,
    createBooking,
    formatDateHuman,
    formatPrice,
    isoDateOffset,
    isOwnerAuthed,
    setOwnerAuthed,
    subscribe,
  };
})();
