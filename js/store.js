(function () {
  'use strict';

  const PREF_KEY = 'tpl2_prefs';
  const STATE_PREFIX = 'tpl2_state_';
  const AUTH_KEY = 'tpl2_owner_auth';
  const hasWindow = typeof window !== 'undefined';
  const channel = hasWindow && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('tpl2_sync') : null;

  // Safe storage fallback for non-browser unit testing (Node.js)
  const memStore = new Map();
  const safeLocal = {
    getItem(k) {
      try { return hasWindow && typeof localStorage !== 'undefined' ? localStorage.getItem(k) : (memStore.has(k) ? memStore.get(k) : null); }
      catch (e) { return memStore.has(k) ? memStore.get(k) : null; }
    },
    setItem(k, v) {
      try { if (hasWindow && typeof localStorage !== 'undefined') localStorage.setItem(k, v); else memStore.set(k, String(v)); }
      catch (e) { memStore.set(k, String(v)); }
    },
    removeItem(k) {
      try { if (hasWindow && typeof localStorage !== 'undefined') localStorage.removeItem(k); else memStore.delete(k); }
      catch (e) { memStore.delete(k); }
    },
  };
  const safeSession = {
    getItem(k) {
      try { return hasWindow && typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(k) : null; }
      catch (e) { return null; }
    },
    setItem(k, v) {
      try { if (hasWindow && typeof sessionStorage !== 'undefined') sessionStorage.setItem(k, v); }
      catch (e) { /* ignore */ }
    },
    removeItem(k) {
      try { if (hasWindow && typeof sessionStorage !== 'undefined') sessionStorage.removeItem(k); }
      catch (e) { /* ignore */ }
    },
  };

  const THEMES = [
    { id: 'premium', label: 'Премиум' },
    { id: 'neon', label: 'Неон' },
    { id: 'classic', label: 'Классика' },
    { id: 'afisha', label: 'Афиша' },
  ];

  const pad = (n) => String(n).padStart(2, '0');
  const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isoOffset = (n) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + n);
    return toIso(d);
  };
  const parseIso = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  };
  const toMin = (t) => {
    const [h, m] = String(t).split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const fmtMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

  const WD_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const WD_LONG = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

  function ruPlural(n, forms) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  }

  function humanDate(iso) {
    const d = parseIso(iso);
    const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
    if (iso === isoOffset(0)) return `Сегодня, ${base}`;
    if (iso === isoOffset(1)) return `Завтра, ${base}`;
    return `${WD_SHORT[d.getDay()]}, ${base}`;
  }

  function formatPrice(n) {
    return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₽';
  }

  function mkHours(wk, sat, sun) {
    const off = { open: false, from: '10:00', to: '18:00' };
    const on = (r) => ({ open: true, from: r[0], to: r[1] });
    const h = {};
    for (let d = 1; d <= 5; d++) h[d] = wk ? on(wk) : { ...off };
    h[6] = sat ? on(sat) : { ...off };
    h[0] = sun ? on(sun) : { ...off };
    return h;
  }

  // ===================================================================
  // NICHE PRESETS
  // ===================================================================
  const NICHES = {
    auto: {
      id: 'auto',
      label: 'Автосервис',
      glyph: 'car',
      resource: ['бокс', 'бокса', 'боксов'],
      capacity: 2,
      extra: { label: 'Марка и модель авто', placeholder: 'Например: BMW X5', required: true },
      eyebrow: 'Автосервис и детейлинг',
      hero: {
        title: 'Запись в бокс онлайн без звонков и ожидания',
        hl: '',
        lead: 'Выберите услугу и свободное окно по 30 минут — бокс закрепляется за вами сразу. График и загрузка видны в реальном времени.',
      },
      studio: { name: 'Garage 47', tagline: 'Автосервис и детейлинг', city: 'Ваш город', address: 'ул. Заводская, 24', phone: '+7 (999) 240-18-90', telegram: '@garage47_demo' },
      hours: mkHours(['09:00', '20:00'], ['10:00', '18:00'], null),
      services: [
        { id: 'diag', name: 'Компьютерная диагностика', desc: 'Считывание ошибок, проверка подвески и тормозной системы.', price: 1500, duration: 60, enabled: true },
        { id: 'oil', name: 'Замена масла и фильтров', desc: 'Масло по допуску производителя, сброс межсервисного интервала.', price: 2800, duration: 60, enabled: true },
        { id: 'tire', name: 'Шиномонтаж R17–R20', desc: 'Снятие, монтаж и балансировка четырёх колёс.', price: 3600, duration: 90, enabled: true },
        { id: 'polish', name: 'Полировка кузова', desc: 'Удаление паутинки и голограмм, восстановительная полировка.', price: 12000, duration: 240, enabled: true },
        { id: 'ppf', name: 'Приёмка на оклейку PPF', desc: 'Осмотр и замеры перед защитой кузова. Оклейка занимает 1–2 дня.', price: 48000, duration: 60, enabled: true },
      ],
      reviews: {
        rating: 4.9,
        count: 126,
        items: [
          { author: 'Андрей М.', rating: 5, text: 'Делал диагностику и замену масла. Назвали цену до начала работ, лишнего не навязывали. Записался онлайн на вечер — ждать не пришлось.', date: '2 недели назад' },
          { author: 'Светлана К.', rating: 5, text: 'Шиномонтаж занял полтора часа, как и было указано при записи. Удобно, что заранее видно свободные окна.', date: 'месяц назад' },
          { author: 'Роман Т.', rating: 4, text: 'Аккуратная полировка, паутинки на капоте не осталось. Хотелось бы побольше вечерних окон по будням.', date: '2 месяца назад' },
        ],
      },
    },

    barber: {
      id: 'barber',
      label: 'Барбершоп',
      glyph: 'scissors',
      resource: ['мастер', 'мастера', 'мастеров'],
      capacity: 3,
      extra: { label: 'Пожелания к стрижке', placeholder: 'Необязательно', required: false },
      eyebrow: 'Парикмахерская и барбершоп',
      hero: {
        title: 'Стрижка в удобное для вас время',
        hl: '',
        lead: 'Выберите услугу и свободное окно у мастера. Система сама учтёт длительность и закрепит время без переписки.',
      },
      studio: { name: 'Blackline', tagline: 'Барбершоп', city: 'Ваш город', address: 'пр. Мира, 12', phone: '+7 (999) 310-22-05', telegram: '@blackline_demo' },
      hours: mkHours(['10:00', '21:00'], ['10:00', '20:00'], ['11:00', '18:00']),
      services: [
        { id: 'cut', name: 'Мужская стрижка', desc: 'Консультация, мытьё головы, стрижка и укладка.', price: 1800, duration: 60, enabled: true },
        { id: 'cutbeard', name: 'Стрижка и борода', desc: 'Полный образ: стрижка, моделирование бороды, горячее полотенце.', price: 2800, duration: 90, enabled: true },
        { id: 'beard', name: 'Оформление бороды', desc: 'Форма, контур и уход маслом.', price: 1000, duration: 30, enabled: true },
        { id: 'color', name: 'Окрашивание', desc: 'Тонирование или полное окрашивание с подбором оттенка.', price: 4500, duration: 120, enabled: true },
        { id: 'style', name: 'Укладка', desc: 'Укладка на вечер или событие.', price: 900, duration: 30, enabled: true },
      ],
      reviews: {
        rating: 4.8,
        count: 214,
        items: [
          { author: 'Никита', rating: 5, text: 'Хожу к одному мастеру второй год. Запись удобная: вижу свободные окна и выбираю время сам.', date: 'неделю назад' },
          { author: 'Артём', rating: 5, text: 'Стрижка с бородой — аккуратно и без очередей. Пришёл ровно в своё время.', date: '3 недели назад' },
          { author: 'Максим', rating: 4, text: 'Спокойный сервис и понятное расписание. По субботам окна разбирают за пару дней.', date: 'месяц назад' },
        ],
      },
    },

    cinema: {
      id: 'cinema',
      label: 'Кинозал',
      glyph: 'film',
      resource: ['зал', 'зала', 'залов'],
      capacity: 1,
      extra: { label: 'Количество гостей', placeholder: 'Например: 6', required: true },
      eyebrow: 'Частный кинозал',
      hero: {
        title: 'Целый кинозал только для вашей компании',
        hl: '',
        lead: 'Забронируйте сеанс на удобное время: свой фильм, объёмный звук и закрытый зал. Свободные даты видны сразу.',
      },
      studio: { name: 'Lumière Hall', tagline: 'Частный кинозал', city: 'Ваш город', address: 'ул. Центральная, 5', phone: '+7 (999) 470-90-11', telegram: '@lumiere_demo' },
      hours: mkHours(['12:00', '23:00'], ['10:00', '23:30'], ['10:00', '23:00']),
      services: [
        { id: 's2', name: 'Сеанс на 2 часа', desc: 'Зал до 6 гостей, фильм на выбор из каталога.', price: 3500, duration: 120, enabled: true },
        { id: 's3', name: 'Сеанс на 3 часа', desc: 'Для длинных фильмов и перерыва с закусками.', price: 5000, duration: 180, enabled: true },
        { id: 'eve', name: 'Вечер в зале', desc: 'Четыре часа: сериал, игры на большом экране или спортивная трансляция.', price: 8500, duration: 240, enabled: true },
        { id: 'kids', name: 'Детский праздник', desc: 'Мультфильмы, украшение зала, 2,5 часа.', price: 6900, duration: 150, enabled: true },
      ],
      reviews: {
        rating: 4.9,
        count: 88,
        items: [
          { author: 'Ольга', rating: 5, text: 'Отмечали день рождения мужа: зал уютный, звук отличный. Забронировала на субботу за пару минут.', date: '10 дней назад' },
          { author: 'Денис', rating: 5, text: 'Смотрели финал всей компанией. Экран большой, диваны удобные, никто не мешает.', date: 'месяц назад' },
          { author: 'Ирина', rating: 4, text: 'Очень понравилось. Хорошо бы добавить в каталог ещё больше новинок.', date: '2 месяца назад' },
        ],
      },
    },

    paintball: {
      id: 'paintball',
      label: 'Пейнтбол',
      glyph: 'target',
      resource: ['поле', 'поля', 'полей'],
      capacity: 2,
      extra: { label: 'Количество игроков', placeholder: 'Например: 10', required: true },
      eyebrow: 'Пейнтбол и страйкбол',
      hero: {
        title: 'Забронируйте игру на поле в удобное время',
        hl: '',
        lead: 'Выберите формат и свободное окно на площадке. Экипировка, инструктор и маркеры включены в стоимость.',
      },
      studio: { name: 'Frontline', tagline: 'Пейнтбольный клуб', city: 'Ваш город', address: 'Загородное шоссе, 3 км', phone: '+7 (999) 650-14-40', telegram: '@frontline_demo' },
      hours: mkHours(['12:00', '20:00'], ['10:00', '20:00'], ['10:00', '19:00']),
      services: [
        { id: 'g2', name: 'Игра 2 часа', desc: 'До 10 игроков, экипировка и 300 шаров на человека.', price: 6000, duration: 120, enabled: true },
        { id: 'g3', name: 'Игра 3 часа', desc: 'Несколько сценариев и больше времени на тактику.', price: 8500, duration: 180, enabled: true },
        { id: 'corp', name: 'Корпоратив', desc: 'До 24 игроков, беседка и мангальная зона.', price: 14000, duration: 240, enabled: true },
        { id: 'kids', name: 'Детская игра', desc: 'Для детей от 10 лет, облегчённые маркеры.', price: 4500, duration: 90, enabled: true },
      ],
      reviews: {
        rating: 4.8,
        count: 163,
        items: [
          { author: 'Павел', rating: 5, text: 'Корпоратив на 12 человек: инструктаж, экипировка, сценарии — всё чётко. Бронировали онлайн.', date: '2 недели назад' },
          { author: 'Евгений', rating: 5, text: 'Играли с друзьями на день рождения. Поле большое, инструкторы следят за безопасностью.', date: 'месяц назад' },
          { author: 'Алина', rating: 4, text: 'Хорошая организация, но в выходные лучше записываться заранее — удобные окна разбирают.', date: '2 месяца назад' },
        ],
      },
    },

    cardriving: {
      id: 'cardriving',
      label: 'Кардрайвинг',
      glyph: 'wheel',
      resource: ['автомобиль', 'автомобиля', 'автомобилей'],
      capacity: 2,
      extra: { label: 'Стаж вождения', placeholder: 'Например: 3 года', required: true },
      eyebrow: 'Кардрайвинг и вождение',
      hero: {
        title: 'Тренировка на трассе с инструктором',
        hl: '',
        lead: 'Контраварийная подготовка и заезды на спорткарах. Выберите программу и свободный слот на площадке.',
      },
      studio: { name: 'Drive Lab', tagline: 'Школа кардрайвинга', city: 'Ваш город', address: 'Автодром, въезд 2', phone: '+7 (999) 880-33-72', telegram: '@drivelab_demo' },
      hours: mkHours(['10:00', '19:00'], ['09:00', '19:00'], ['09:00', '17:00']),
      services: [
        { id: 'intro', name: 'Вводное занятие', desc: 'Посадка, торможение, работа с рулём. Подходит новичкам.', price: 3500, duration: 60, enabled: true },
        { id: 'skid', name: 'Контраварийное вождение', desc: 'Управляемый занос, торможение на скользком покрытии.', price: 9000, duration: 120, enabled: true },
        { id: 'sport', name: 'Прокат спорткара', desc: 'Три часа на трассе с инструктором на пассажирском месте.', price: 18000, duration: 180, enabled: true },
        { id: 'track', name: 'Трек-день', desc: 'Свободные заезды на автодроме, 4 часа.', price: 24000, duration: 240, enabled: true },
      ],
      reviews: {
        rating: 4.9,
        count: 97,
        items: [
          { author: 'Кирилл', rating: 5, text: 'Ходил на контраварийное вождение. Инструктор подробно разобрал поведение машины в заносе, после занятия чувствую себя увереннее.', date: '3 недели назад' },
          { author: 'Марина', rating: 5, text: 'Подарила мужу прокат спорткара. Записались онлайн на субботу, всё прошло без накладок.', date: 'месяц назад' },
          { author: 'Сергей', rating: 4, text: 'Продуманные программы. В сезон окна на выходные заканчиваются быстро.', date: '2 месяца назад' },
        ],
      },
    },
  };

  const NICHE_LIST = Object.values(NICHES);

  // ===================================================================
  // PERSISTENCE
  // ===================================================================
  const listeners = new Set();
  function emit() {
    listeners.forEach((fn) => {
      try { fn(); } catch (e) { /* ignore */ }
    });
  }

  function getPrefs() {
    let p = {};
    try { p = JSON.parse(safeLocal.getItem(PREF_KEY) || '{}'); } catch (e) { p = {}; }
    const niche = NICHES[p.niche] ? p.niche : 'auto';
    const theme = THEMES.some((t) => t.id === p.theme) ? p.theme : 'premium';
    return { niche, theme };
  }

  function setPrefs(next, opts) {
    const cur = getPrefs();
    const merged = { niche: next.niche || cur.niche, theme: next.theme || cur.theme };
    safeLocal.setItem(PREF_KEY, JSON.stringify(merged));
    if (!(opts && opts.silent)) {
      if (channel) channel.postMessage({ t: 'prefs' });
      emit();
    }
    return merged;
  }

  function seedBookings(st) {
    const out = [];
    const names = [
      ['Алексей', '+7 (916) 204-18-90'],
      ['Мария', '@maria_k'],
      ['Игорь', '+7 (925) 810-33-41'],
      ['Дмитрий', '@dsokolov'],
      ['Елена', '+7 (903) 519-04-22'],
      ['Сергей', '+7 (915) 442-19-08'],
    ];
    let n = 1001;
    let idx = 0;
    [0, 1, 2, 3].forEach((off) => {
      const date = isoOffset(off);
      const h = st.hours[parseIso(date).getDay()];
      if (!h || !h.open) return;
      const a = toMin(h.from);
      const e = toMin(h.to);
      const svc = st.services[off % st.services.length];
      const times = [a + 60, a + 210, a + 360].filter((t) => t + svc.duration <= e);
      const count = off === 0 ? 2 : off === 1 ? 3 : 2;
      times.slice(0, count).forEach((t, k) => {
        const who = names[idx % names.length];
        idx += 1;
        out.push({
          id: `B-${n}`,
          date,
          time: fmtMin(t),
          duration: svc.duration,
          serviceId: svc.id,
          serviceName: svc.name,
          price: svc.price,
          name: who[0],
          contact: who[1],
          extra: '',
          status: k === 0 ? 'confirmed' : 'new',
          source: 'Онлайн-сайт',
          createdAt: new Date(Date.now() - (idx + 1) * 3600000).toISOString(),
        });
        n += 1;
      });
    });
    st.nextNum = n;
    return out;
  }

  function seed(nicheId) {
    const nd = NICHES[nicheId] || NICHES.auto;
    const st = {
      version: 2,
      niche: nd.id,
      studio: { ...nd.studio, yandexUrl: '' },
      step: 30,
      capacity: nd.capacity,
      windowDays: 14,
      leadMinutes: 60,
      hours: JSON.parse(JSON.stringify(nd.hours)),
      exceptions: {},
      blocked: [],
      services: JSON.parse(JSON.stringify(nd.services)),
      bookings: [],
      nextNum: 1001,
      reviews: { url: '', rating: nd.reviews.rating, count: nd.reviews.count, items: JSON.parse(JSON.stringify(nd.reviews.items)) },
    };
    // Demo special dates so both closed & modified-hour exceptions are visible
    st.exceptions[isoOffset(6)] = { closed: true, note: 'Санитарный день' };
    const spDay = isoOffset(9);
    const spBase = st.hours[parseIso(spDay).getDay()];
    if (spBase && spBase.open) {
      st.exceptions[spDay] = { from: '11:00', to: '17:00', note: 'Сокращённый день' };
    }
    st.bookings = seedBookings(st);
    return st;
  }

  function persist(nicheId, st) {
    safeLocal.setItem(STATE_PREFIX + nicheId, JSON.stringify(st));
  }

  function load(nicheId) {
    const id = nicheId || getPrefs().niche;
    try {
      const raw = safeLocal.getItem(STATE_PREFIX + id);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && p.version === 2 && p.hours && Array.isArray(p.services)) return p;
      }
    } catch (e) { /* fallthrough */ }
    const fresh = seed(id);
    persist(id, fresh);
    return fresh;
  }

  function update(mutator, nicheId) {
    const id = nicheId || getPrefs().niche;
    const cur = load(id);
    const next = mutator(JSON.parse(JSON.stringify(cur))) || cur;
    persist(id, next);
    if (channel) channel.postMessage({ t: 'state', id });
    emit();
    return next;
  }

  function reset(nicheId) {
    const id = nicheId || getPrefs().niche;
    const fresh = seed(id);
    persist(id, fresh);
    if (channel) channel.postMessage({ t: 'state', id });
    emit();
    return fresh;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  if (hasWindow && window.addEventListener) {
    window.addEventListener('storage', (e) => {
      if (e.key && (e.key === PREF_KEY || e.key.startsWith(STATE_PREFIX))) emit();
    });
  }
  if (channel) channel.onmessage = () => emit();

  // ===================================================================
  // BOOKING ENGINE (slot step, hours, dates, capacity)
  // ===================================================================
  function dayInfo(st, date) {
    const ex = st.exceptions[date];
    if (ex) {
      if (ex.closed) return { open: false, reason: ex.note || 'Выходной', special: true };
      return { open: true, from: ex.from, to: ex.to, special: true, note: ex.note || '' };
    }
    const h = st.hours[parseIso(date).getDay()];
    if (!h || !h.open) return { open: false, reason: 'Выходной' };
    return { open: true, from: h.from, to: h.to };
  }

  function occupancy(st, date) {
    const occ = {};
    st.bookings.forEach((b) => {
      if (b.date !== date || b.status === 'cancelled') return;
      const n = Math.max(1, Math.ceil(b.duration / st.step));
      const s = toMin(b.time);
      for (let k = 0; k < n; k += 1) {
        const t = s + k * st.step;
        occ[t] = (occ[t] || 0) + 1;
      }
    });
    return occ;
  }

  function blockedSet(st, date) {
    const set = new Set();
    st.blocked.forEach((k) => {
      const [d, t] = k.split('|');
      if (d === date) set.add(toMin(t));
    });
    return set;
  }

  // Slots visible to a client for a chosen service
  function daySlots(st, date, svc) {
    const info = dayInfo(st, date);
    if (!info.open) return { info, slots: [] };
    const step = st.step;
    const start = toMin(info.from);
    const end = toMin(info.to);
    const occ = occupancy(st, date);
    const blocked = blockedSet(st, date);
    const dur = svc ? svc.duration : step;
    const need = Math.max(1, Math.ceil(dur / step));
    const now = new Date();
    const isToday = date === toIso(now);
    const nowMin = now.getHours() * 60 + now.getMinutes() + (st.leadMinutes || 0);
    const baseFree = (t) => !blocked.has(t) && (occ[t] || 0) < st.capacity;
    const slots = [];
    for (let t = start; t + step <= end; t += step) {
      if (isToday && t < nowMin) continue;
      let status;
      let spanLeft = 0;
      if (blocked.has(t)) status = 'blocked';
      else if ((occ[t] || 0) >= st.capacity) status = 'busy';
      else {
        let ok = t + need * step <= end;
        let minAvail = st.capacity;
        if (ok) {
          for (let k = 0; k < need; k += 1) {
            const ct = t + k * step;
            if (!baseFree(ct)) { ok = false; break; }
            const rem = Math.max(0, st.capacity - (occ[ct] || 0));
            if (rem < minAvail) minAvail = rem;
          }
        }
        status = ok ? 'free' : 'short';
        spanLeft = ok ? minAvail : 0;
      }
      slots.push({
        time: fmtMin(t),
        min: t,
        status,
        left: Math.max(0, st.capacity - (occ[t] || 0)),
        spanLeft,
        spanCount: need,
        endTime: fmtMin(t + dur),
      });
    }
    return { info, slots };
  }

  // Compute continuous slot span metadata for hover / selection highlighting
  function slotSpan(st, date, startTime, svc) {
    const step = st.step || 30;
    const dur = svc ? svc.duration : step;
    const need = Math.max(1, Math.ceil(dur / step));
    const startMin = toMin(startTime);
    const endMin = startMin + dur;
    const occ = occupancy(st, date);
    const blocked = blockedSet(st, date);
    const info = dayInfo(st, date);
    const dayEnd = info.open ? toMin(info.to) : 0;
    const times = [];
    const mins = [];
    let minLeft = st.capacity;
    let fits = info.open && startMin + need * step <= dayEnd;
    for (let k = 0; k < need; k += 1) {
      const m = startMin + k * step;
      mins.push(m);
      times.push(fmtMin(m));
      const left = blocked.has(m) ? 0 : Math.max(0, st.capacity - (occ[m] || 0));
      if (left <= 0) fits = false;
      if (left < minLeft) minLeft = left;
    }
    return {
      startMin,
      endMin,
      startTime: fmtMin(startMin),
      endTime: fmtMin(endMin),
      duration: dur,
      count: need,
      times,
      mins,
      minLeft: fits ? minLeft : 0,
      capacity: st.capacity,
      fits,
    };
  }

  // Rich day summary for calendar load bars and Hero live timeline widget
  function daySummary(st, date, svc) {
    const res = daySlots(st, date, svc);
    const info = res.info;
    const step = st.step || 30;
    const special = Boolean(info.special);
    if (!info.open) {
      return {
        date,
        info,
        open: false,
        special,
        specialClosed: special,
        specialHours: false,
        totalSlots: 0,
        remainingSlots: 0,
        freeForService: 0,
        busyUnits: 0,
        totalUnits: 0,
        loadPct: 0,
        slots: [],
      };
    }
    const start = toMin(info.from);
    const end = toMin(info.to);
    const occ = occupancy(st, date);
    const blocked = blockedSet(st, date);
    let totalSlots = 0;
    let busyUnits = 0;
    for (let t = start; t + step <= end; t += step) {
      totalSlots += 1;
      if (blocked.has(t)) busyUnits += st.capacity;
      else busyUnits += Math.min(st.capacity, occ[t] || 0);
    }
    const totalUnits = Math.max(1, totalSlots * st.capacity);
    const loadPct = Math.round((busyUnits / totalUnits) * 100);
    const freeForService = res.slots.filter((s) => s.status === 'free').length;
    return {
      date,
      info,
      open: true,
      special,
      specialClosed: false,
      specialHours: special,
      totalSlots,
      remainingSlots: res.slots.length,
      freeForService,
      busyUnits,
      totalUnits,
      loadPct,
      slots: res.slots,
    };
  }

  // Full day grid for the owner (includes past, shows bookings)
  function adminDay(st, date) {
    const info = dayInfo(st, date);
    if (!info.open) return { info, slots: [] };
    const step = st.step;
    const start = toMin(info.from);
    const end = toMin(info.to);
    const blocked = blockedSet(st, date);
    const covering = (t) =>
      st.bookings.filter((b) => {
        if (b.date !== date || b.status === 'cancelled') return false;
        const s = toMin(b.time);
        const n = Math.max(1, Math.ceil(b.duration / step));
        return t >= s && t < s + n * step;
      });
    const slots = [];
    for (let t = start; t + step <= end; t += step) {
      const bks = covering(t);
      let status = 'free';
      if (blocked.has(t)) status = 'blocked';
      else if (bks.length >= st.capacity) status = 'busy';
      else if (bks.length > 0) status = 'part';
      slots.push({ time: fmtMin(t), min: t, status, bookings: bks });
    }
    return { info, slots };
  }

  function nextFree(st, svc, days) {
    const limit = days || st.windowDays || 14;
    for (let i = 0; i < limit; i += 1) {
      const date = isoOffset(i);
      const res = daySlots(st, date, svc);
      const f = res.slots.find((s) => s.status === 'free');
      if (f) return { date, time: f.time };
    }
    return null;
  }

  function createBooking(p) {
    const st = load();
    const svc = st.services.find((s) => s.id === p.serviceId);
    if (!svc) throw new Error('Выберите услугу');
    const res = daySlots(st, p.date, svc);
    const slot = res.slots.find((s) => s.time === p.time);
    if (!slot || slot.status !== 'free') throw new Error('Это время уже занято. Выберите другое окно');
    const booking = {
      id: `B-${st.nextNum}`,
      date: p.date,
      time: p.time,
      duration: svc.duration,
      serviceId: svc.id,
      serviceName: svc.name,
      price: svc.price,
      name: String(p.name || '').trim(),
      contact: String(p.contact || '').trim(),
      extra: String(p.extra || '').trim(),
      status: p.status || 'new',
      source: p.source || 'Онлайн-сайт',
      createdAt: new Date().toISOString(),
    };
    update((s) => {
      s.bookings.unshift(booking);
      s.nextNum += 1;
      return s;
    });
    return booking;
  }

  // RFC 5545 .ics appointment export
  function buildICS(booking, studio) {
    const escIcs = (v) =>
      String(v == null ? '' : v)
        .replace(/\\/g, '\\\\')
        .replace(/\r?\n/g, '\\n')
        .replace(/,/g, '\\,')
        .replace(/;/g, '\\;');
    const dParts = String(booking.date).split('-');
    const ymd = dParts.join('');
    const startMin = toMin(booking.time);
    const endMin = startMin + (Number(booking.duration) || 30);
    const dtStart = `${ymd}T${pad(Math.floor(startMin / 60))}${pad(startMin % 60)}00`;
    const endDate = parseIso(booking.date);
    const extraDays = Math.floor(endMin / 1440);
    if (extraDays > 0) endDate.setDate(endDate.getDate() + extraDays);
    const remMin = endMin % 1440;
    const endYmd = toIso(endDate).replace(/-/g, '');
    const dtEnd = `${endYmd}T${pad(Math.floor(remMin / 60))}${pad(remMin % 60)}00`;
    const now = new Date();
    const dtStamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
    const studioName = (studio && studio.name) || 'Онлайн-запись';
    const location = studio ? [studio.city, studio.address].filter(Boolean).join(', ') : '';
    const descLines = [
      `Запись ${booking.id}`,
      `Услуга: ${booking.serviceName} (${booking.duration} мин)`,
      `Стоимость: ${formatPrice(booking.price)}`,
      booking.extra ? `Комментарий: ${booking.extra}` : '',
      studio && studio.phone ? `Телефон: ${studio.phone}` : '',
      studio && studio.telegram ? `Telegram: ${studio.telegram}` : '',
    ].filter(Boolean);

    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Nezavisim_used//Booking Studio//RU',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${booking.id}-${ymd}-${startMin}@shablon-booking`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escIcs(`${booking.serviceName} — ${studioName}`)}`,
      `DESCRIPTION:${escIcs(descLines.join('\n'))}`,
      location ? `LOCATION:${escIcs(location)}` : '',
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].filter((line, i, arr) => line !== '' || i === arr.length - 1).join('\r\n');
  }

  function isOwnerAuthed() {
    return safeSession.getItem(AUTH_KEY) === '1' || safeLocal.getItem(AUTH_KEY) === '1';
  }
  function setOwnerAuthed(v) {
    if (v) {
      safeSession.setItem(AUTH_KEY, '1');
      safeLocal.setItem(AUTH_KEY, '1');
    } else {
      safeSession.removeItem(AUTH_KEY);
      safeLocal.removeItem(AUTH_KEY);
    }
  }

  const api = {
    NICHES, NICHE_LIST, THEMES,
    getPrefs, setPrefs, load, update, reset, subscribe,
    dayInfo, daySlots, daySummary, slotSpan, adminDay, nextFree, createBooking, buildICS,
    isOwnerAuthed, setOwnerAuthed,
    util: { pad, toIso, isoOffset, parseIso, toMin, fmtMin, WD_SHORT, WD_LONG, MONTHS, ruPlural, humanDate, formatPrice },
  };

  if (hasWindow) window.TplStore = api;
  if (typeof globalThis !== 'undefined') globalThis.TplStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
