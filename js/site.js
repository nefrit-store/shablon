(function () {
  'use strict';

  const S = window.TplStore;
  const U = S.util;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (v) =>
    String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  // Crisp 16px stroke-1.5 Lucide-style icons
  const ICON = {
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    calendar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>',
    arrowRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
    arrowUpRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>',
    star: (filled) =>
      `<svg width="14" height="14" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="${filled ? '' : 'star-off'}" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  };

  // URL overrides stored prefs so shared links open exact niche/style
  const qp = new URLSearchParams(location.search);
  const urlPrefs = {};
  if (qp.get('niche') && S.NICHES[qp.get('niche')]) urlPrefs.niche = qp.get('niche');
  if (qp.get('theme') && S.THEMES.some((t) => t.id === qp.get('theme'))) urlPrefs.theme = qp.get('theme');
  if (urlPrefs.niche || urlPrefs.theme) S.setPrefs(urlPrefs, { silent: true });

  let prefs = S.getPrefs();
  let st = S.load();
  const ui = {
    serviceId: null,
    date: null,
    time: null,
    heroDate: null,
    lastBooking: null,
  };

  // ------------------------------------------------------------------
  // HELPERS
  // ------------------------------------------------------------------
  function applyPrefs() {
    document.body.setAttribute('data-theme', prefs.theme);
    document.body.setAttribute('data-niche', prefs.niche);
  }

  function enabledServices() {
    const list = st.services.filter((s) => s.enabled !== false);
    return list.length ? list : st.services;
  }

  function currentService() {
    return enabledServices().find((s) => s.id === ui.serviceId) || enabledServices()[0];
  }

  function resourceText(n) {
    const nd = S.NICHES[prefs.niche];
    return `${n} ${U.ruPlural(n, nd.resource)}`;
  }

  function resourceAvailText(left, cap) {
    const nd = S.NICHES[prefs.niche];
    if (cap <= 1) {
      const freeWord = nd.id === 'paintball' ? 'свободно' : 'свободен';
      const busyWord = nd.id === 'paintball' ? 'занято' : 'занят';
      return left > 0 ? `${nd.resource[0]} ${freeWord}` : `${nd.resource[0]} ${busyWord}`;
    }
    return `свободно ${left} из ${cap} ${nd.resource[2]}`;
  }

  function slotCountLabel(dur) {
    const n = Math.max(1, Math.ceil(dur / (st.step || 30)));
    return `${n} ${U.ruPlural(n, ['окно', 'окна', 'окон'])}`;
  }

  function pickHeroDayOptions(svc) {
    const maxDays = Math.max(1, st.windowDays || 14);
    const preferred = [];
    const fallback = [];
    for (let i = 0; i < maxDays; i += 1) {
      const date = U.isoOffset(i);
      const sum = S.daySummary(st, date, svc);
      if (sum.open && sum.freeForService > 0) {
        preferred.push(date);
        if (preferred.length >= 2) break;
      } else if (sum.open && sum.slots.length > 0 && fallback.length < 2) {
        fallback.push(date);
      }
    }
    const out = preferred.length ? preferred : fallback;
    if (!out.length) out.push(U.isoOffset(0));
    return out;
  }

  function ensureSelection() {
    const svc = currentService();
    ui.serviceId = svc.id;
    const maxDays = Math.max(1, st.windowDays || 14);
    const validDates = Array.from({ length: maxDays }, (_, i) => U.isoOffset(i));
    const dateOk = ui.date && validDates.indexOf(ui.date) >= 0;
    const free = (d) => S.daySlots(st, d, svc).slots.filter((s) => s.status === 'free');

    if (!dateOk || free(ui.date).length === 0) {
      let found = null;
      for (let i = 0; i < maxDays; i += 1) {
        const d = U.isoOffset(i);
        if (free(d).length) { found = d; break; }
      }
      ui.date = found || U.isoOffset(0);
    }

    const slots = free(ui.date);
    if (!slots.some((s) => s.time === ui.time)) {
      ui.time = slots.length ? slots[0].time : '';
    }

    const heroOpts = pickHeroDayOptions(svc);
    if (!ui.heroDate || !heroOpts.includes(ui.heroDate)) {
      ui.heroDate = heroOpts[0];
    }
  }

  // ------------------------------------------------------------------
  // TEMPLATE SWITCHER BAR & BRAND
  // ------------------------------------------------------------------
  function renderTplBar() {
    $('#nichePills').innerHTML = S.NICHE_LIST.map(
      (n) => `<button type="button" class="tpl-pill ${n.id === prefs.niche ? 'is-active' : ''}" data-niche="${n.id}">${esc(n.label)}</button>`
    ).join('');
    $('#themePills').innerHTML = S.THEMES.map(
      (t) => `<button type="button" class="tpl-pill ${t.id === prefs.theme ? 'is-active' : ''}" data-theme-pick="${t.id}">${esc(t.label)}</button>`
    ).join('');
  }

  function renderBrand() {
    const nd = S.NICHES[prefs.niche];
    const initial = (String(st.studio.name || 'A').match(/[A-Za-zА-Яа-яЁё0-9]/) || ['A'])[0].toUpperCase();
    $('#brandMark').textContent = initial;
    $('#brandName').textContent = st.studio.name;
    $('#brandTag').textContent = st.studio.tagline || nd.label;
    document.title = `${st.studio.name} — онлайн-запись · Шаблон сайта`;
  }

  // ------------------------------------------------------------------
  // HERO + LIVE INTERACTIVE 30-MIN DAY TIMELINE WIDGET
  // ------------------------------------------------------------------
  function renderHero() {
    const nd = S.NICHES[prefs.niche];
    const svc = currentService();
    const today = U.isoOffset(0);
    const todaySum = S.daySummary(st, today, svc);

    let statusText;
    if (todaySum.open && todaySum.freeForService > 0) {
      statusText = `Сегодня свободно ${todaySum.freeForService} ${U.ruPlural(todaySum.freeForService, ['окно', 'окна', 'окон'])} · шаг ${st.step} мин`;
    } else {
      const nf = S.nextFree(st, svc, st.windowDays);
      statusText = nf
        ? `Ближайшее окно: ${U.humanDate(nf.date).toLowerCase()} в ${nf.time} · шаг ${st.step} мин`
        : `Расписание · шаг ${st.step} мин`;
    }
    $('#heroStatus').textContent = statusText;
    $('#heroEyebrow').textContent = nd.eyebrow;
    $('#heroTitle').textContent = nd.hero.title;
    $('#heroLead').textContent = nd.hero.lead;

    const todayHours = todaySum.open ? `${todaySum.info.from}–${todaySum.info.to}` : 'выходной';
    const minPrice = Math.min(...enabledServices().map((s) => s.price));
    $('#heroFacts').innerHTML = `
      <div class="metric-item"><span class="metric-val">${esc(todayHours)}</span><span class="metric-label">График сегодня</span></div>
      <div class="metric-item"><span class="metric-val">${st.step} мин</span><span class="metric-label">Шаг слота</span></div>
      <div class="metric-item"><span class="metric-val">${esc(resourceText(st.capacity))}</span><span class="metric-label">Одновременно</span></div>
      <div class="metric-item"><span class="metric-val">от ${U.formatPrice(minPrice)}</span><span class="metric-label">Услуги</span></div>`;

    renderHeroWidget();
  }

  function renderHeroWidget() {
    const svc = currentService();
    const dayOpts = pickHeroDayOptions(svc);
    if (!dayOpts.includes(ui.heroDate)) ui.heroDate = dayOpts[0];
    const sum = S.daySummary(st, ui.heroDate, svc);
    const freeSlots = sum.slots.filter((s) => s.status === 'free');
    const activeTime = ui.date === ui.heroDate && freeSlots.some((s) => s.time === ui.time)
      ? ui.time
      : (freeSlots[0] ? freeSlots[0].time : '');
    const activeSpan = activeTime ? S.slotSpan(st, ui.heroDate, activeTime, svc) : null;
    const activeMins = new Set(activeSpan ? activeSpan.mins : []);

    const tabsHtml = enabledServices()
      .slice(0, 4)
      .map(
        (s) => `<button type="button" class="hw-tab ${s.id === svc.id ? 'is-active' : ''}" data-act="hero-service" data-id="${esc(s.id)}">
          <span>${esc(s.name)}</span>
          <span class="hw-tab-dur">${s.duration} мин</span>
        </button>`
      )
      .join('');

    const daySwitchHtml = dayOpts
      .map((d) => {
        const lbl = d === U.isoOffset(0) ? 'Сегодня' : d === U.isoOffset(1) ? 'Завтра' : U.humanDate(d);
        return `<button type="button" class="hw-day-btn ${d === ui.heroDate ? 'is-active' : ''}" data-act="hero-day" data-date="${d}">${esc(lbl)}</button>`;
      })
      .join('');

    const capDots = (left) => {
      const dots = Math.min(4, Math.max(1, st.capacity));
      let html = '<span class="hw-slot-dots" aria-hidden="true">';
      for (let i = 0; i < dots; i += 1) {
        html += `<span class="hw-slot-dot ${i < left ? 'is-avail' : ''}"></span>`;
      }
      html += '</span>';
      return html;
    };

    const slotsHtml = sum.slots.length
      ? sum.slots
          .map((s) => {
            const isFree = s.status === 'free';
            const isStart = activeSpan && s.min === activeSpan.startMin;
            const isInSpan = !isStart && activeMins.has(s.min);
            const cls = [
              'hw-slot',
              isStart || isInSpan ? '' : (isFree ? 'is-free' : `is-${s.status}`),
              isFree && (isStart || isInSpan) ? 'is-free' : '',
              isStart ? 'is-selected' : '',
              isInSpan ? 'is-span' : '',
            ].filter(Boolean).join(' ');
            const sub = isStart && activeSpan && activeSpan.count > 1
              ? `до ${activeSpan.endTime}`
              : isInSpan
                ? 'в интервале'
                : isFree
                  ? (st.capacity > 1 ? `${s.spanLeft} из ${st.capacity}` : 'свободно')
                  : s.status === 'busy'
                    ? 'занято'
                    : s.status === 'short'
                      ? 'мало времени'
                      : 'закрыто';
            return `<button type="button" class="${cls}" data-act="hero-slot" data-date="${ui.heroDate}" data-time="${s.time}" data-min="${s.min}" data-status="${s.status}" ${isFree ? '' : 'disabled'}>
              <span class="hw-slot-top"><span class="hw-slot-time">${s.time}</span>${capDots(s.left)}</span>
              <span class="hw-slot-sub">${sub}</span>
            </button>`;
          })
          .join('')
      : '<div class="hw-empty">На этот день свободных окон не осталось</div>';

    const footMain = activeSpan
      ? `${activeSpan.startTime}–${activeSpan.endTime} · ${svc.duration} мин`
      : 'Нет свободного окна на этот день';
    const footSub = activeSpan
      ? `${U.humanDate(ui.heroDate)} · ${resourceAvailText(activeSpan.minLeft, st.capacity)}`
      : 'Выберите другую дату в расписании ниже';

    $('#heroVisual').innerHTML = `
      <div class="hero-widget" id="heroWidget">
        <div class="hw-head">
          <div class="hw-head-left">
            <h2 class="hw-title">Расписание на день</h2>
            <span class="hw-live-count">${sum.freeForService} свободно</span>
          </div>
          <div class="hw-day-switch">${daySwitchHtml}</div>
        </div>

        <div class="hw-tabs" role="tablist" aria-label="Быстрый выбор услуги">${tabsHtml}</div>

        <div class="hw-load">
          <div class="hw-load-row">
            <span class="hw-load-label">Загрузка дня · ${sum.open ? `${sum.info.from}–${sum.info.to}` : 'выходной'}</span>
            <span class="hw-load-meta">${sum.loadPct}% · ${esc(resourceText(st.capacity))}</span>
          </div>
          <div class="hw-load-track" aria-hidden="true">
            <div class="hw-load-fill" style="transform:scaleX(${Math.max(0.04, sum.loadPct / 100)})"></div>
          </div>
        </div>

        <div class="hw-timeline" id="hwTimeline">${slotsHtml}</div>

        <div class="hw-foot">
          <div class="hw-range" id="hwRange">
            <span class="hw-range-main">${esc(footMain)}</span>
            <span class="hw-range-sub">${esc(footSub)}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-act="hero-confirm" data-date="${ui.heroDate}" data-time="${activeTime}" ${activeTime ? '' : 'disabled'}>
            <span>Записаться</span>
            ${ICON.arrowRight}
          </button>
        </div>
      </div>`;
  }

  function updateHeroHoverPreview(startTime) {
    const timeline = $('#hwTimeline');
    if (!timeline) return;
    const svc = currentService();
    const btns = $$('.hw-slot', timeline);
    btns.forEach((b) => {
      b.classList.remove('is-preview', 'is-preview-start');
      if (b.dataset.status && b.dataset.status !== 'free' && !b.classList.contains('is-span') && !b.classList.contains('is-selected')) {
        b.classList.add(`is-${b.dataset.status}`);
      }
    });

    const rangeEl = $('#hwRange');
    if (!startTime) {
      // Restore default footer
      const sum = S.daySummary(st, ui.heroDate, svc);
      const freeSlots = sum.slots.filter((s) => s.status === 'free');
      const activeTime = ui.date === ui.heroDate && freeSlots.some((s) => s.time === ui.time)
        ? ui.time
        : (freeSlots[0] ? freeSlots[0].time : '');
      const span = activeTime ? S.slotSpan(st, ui.heroDate, activeTime, svc) : null;
      if (rangeEl && span) {
        rangeEl.innerHTML = `<span class="hw-range-main">${esc(`${span.startTime}–${span.endTime} · ${svc.duration} мин`)}</span><span class="hw-range-sub">${esc(`${U.humanDate(ui.heroDate)} · ${resourceAvailText(span.minLeft, st.capacity)}`)}</span>`;
      }
      return;
    }

    const span = S.slotSpan(st, ui.heroDate, startTime, svc);
    if (!span.fits) return;
    const minSet = new Set(span.mins);
    btns.forEach((b) => {
      const m = Number(b.dataset.min);
      if (m === span.startMin) {
        b.classList.add('is-preview', 'is-preview-start');
      } else if (minSet.has(m)) {
        b.classList.remove('is-short');
        b.classList.add('is-preview');
      }
    });
    if (rangeEl) {
      rangeEl.innerHTML = `<span class="hw-range-main">${esc(`${span.startTime}–${span.endTime} · ${svc.duration} мин`)}</span><span class="hw-range-sub">${esc(`${U.humanDate(ui.heroDate)} · ${resourceAvailText(span.minLeft, st.capacity)}`)}</span>`;
    }
  }

  // ------------------------------------------------------------------
  // SERVICES LIST
  // ------------------------------------------------------------------
  function renderServices() {
    $('#svcList').innerHTML = enabledServices()
      .map(
        (s, i) => `
      <div class="svc-row">
        <span class="svc-num">${String(i + 1).padStart(2, '0')}</span>
        <div class="svc-body">
          <h3 class="svc-name">${esc(s.name)}</h3>
          <p class="svc-desc">${esc(s.desc)}</p>
        </div>
        <div class="svc-dur">${s.duration} мин · ${slotCountLabel(s.duration)}</div>
        <div class="svc-price">${U.formatPrice(s.price)}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-act="pick-service" data-id="${esc(s.id)}">Выбрать</button>
      </div>`
      )
      .join('');
  }

  // ------------------------------------------------------------------
  // FULL BOOKING STUDIO (#booking)
  // ------------------------------------------------------------------
  function renderSlotToolbar(span, isPreview) {
    const toolbar = $('#bkSlotToolbar');
    if (!toolbar) return;
    const svc = currentService();
    if (!span || !span.fits) {
      toolbar.innerHTML = `
        <div class="slot-toolbar-range">
          <span class="slot-range-val">Время не выбрано</span>
          <span class="slot-range-dur">Выберите свободное окно в сетке ниже</span>
        </div>`;
      return;
    }
    const prefix = isPreview ? 'Интервал при выборе: ' : 'Выбранный интервал: ';
    toolbar.innerHTML = `
      <div class="slot-toolbar-range">
        <span class="slot-range-val">${esc(`${span.startTime}–${span.endTime}`)}</span>
        <span class="slot-range-dur">${esc(prefix)}${svc.duration} мин (${slotCountLabel(svc.duration)})</span>
      </div>
      <div class="slot-toolbar-cap">
        <span class="slot-cap-dot" aria-hidden="true"></span>
        <span>${esc(resourceAvailText(span.minLeft, st.capacity))}</span>
      </div>`;
  }

  function renderBooking() {
    ensureSelection();
    const nd = S.NICHES[prefs.niche];
    const svc = currentService();
    const maxDays = Math.max(1, st.windowDays || 14);

    $('#bkLead').textContent = `Окна с шагом ${st.step} минут. Наведите на свободное время, чтобы увидеть полный интервал услуги.`;
    $('#bkSvcMeta').textContent = `${svc.duration} мин · ${slotCountLabel(svc.duration)}`;
    $('#bkDayMeta').textContent = `${maxDays} ${U.ruPlural(maxDays, ['день', 'дня', 'дней'])} вперёд`;
    $('#bkStepLabel').textContent = `шаг ${st.step} мин · ${slotCountLabel(svc.duration)}`;

    // Step 1: Services
    $('#bkServices').innerHTML = enabledServices()
      .map(
        (s) => `<button type="button" class="svc-chip ${s.id === svc.id ? 'is-selected' : ''}" data-act="pick-service" data-id="${esc(s.id)}" data-stay="1">
          <span class="svc-chip-title">${esc(s.name)}</span>
          <span class="svc-chip-meta"><span>${s.duration} мин · ${slotCountLabel(s.duration)}</span><span class="svc-chip-price">${U.formatPrice(s.price)}</span></span>
        </button>`
      )
      .join('');

    // Step 2: 14-day interactive strip with visual mini load bars + special-date badges
    let daysHtml = '';
    for (let i = 0; i < maxDays; i += 1) {
      const date = U.isoOffset(i);
      const d = U.parseIso(date);
      const sum = S.daySummary(st, date, svc);
      const closed = !sum.open;
      const full = sum.open && sum.freeForService === 0;
      const label = closed
        ? (sum.specialClosed ? 'закрыто' : 'выходной')
        : full
          ? 'мест нет'
          : `${sum.freeForService} ${U.ruPlural(sum.freeForService, ['окно', 'окна', 'окон'])}`;
      const cls = [
        'day-card',
        date === ui.date ? 'is-selected' : '',
        closed ? 'is-closed' : '',
        full ? 'is-full' : '',
        sum.special ? 'is-special' : '',
      ].filter(Boolean).join(' ');
      const wdLabel = i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : U.WD_SHORT[d.getDay()];
      const badgeTitle = sum.special ? (sum.info.note || sum.info.reason || 'Особая дата') : '';
      const barPct = closed ? 0 : Math.min(100, Math.max(full ? 100 : 6, sum.loadPct));

      daysHtml += `<button type="button" class="${cls}" data-act="pick-day" data-date="${date}" ${closed || full ? 'disabled' : ''} ${badgeTitle ? `title="${esc(badgeTitle)}"` : ''}>
        ${sum.special ? '<span class="day-badge" aria-hidden="true"></span>' : ''}
        <span class="day-w">${wdLabel}</span>
        <span class="day-n">${d.getDate()}</span>
        <span class="day-m">${U.MONTHS[d.getMonth()]}</span>
        <span class="day-status">${label}</span>
        <span class="day-load-bar" aria-hidden="true"><span class="day-load-fill" style="width:${barPct}%"></span></span>
      </button>`;
    }
    $('#bkDays').innerHTML = daysHtml;

    const daySum = S.daySummary(st, ui.date, svc);
    const dayObj = U.parseIso(ui.date);
    if (daySum.open) {
      $('#bkDayNote').innerHTML = `
        <span>${U.WD_LONG[dayObj.getDay()]}, ${dayObj.getDate()} ${U.MONTHS[dayObj.getMonth()]} · работаем <span class="mono">${daySum.info.from}–${daySum.info.to}</span> · загрузка <span class="mono">${daySum.loadPct}%</span></span>
        ${daySum.special && daySum.info.note ? `<span class="bk-special-pill">${esc(daySum.info.note)}</span>` : ''}`;
    } else {
      $('#bkDayNote').textContent = `${U.humanDate(ui.date)}: ${daySum.info.reason || 'выходной'}`;
    }

    // Step 3: Slots with continuous duration span highlighting
    const selectedSpan = ui.time ? S.slotSpan(st, ui.date, ui.time, svc) : null;
    renderSlotToolbar(selectedSpan, false);

    $('#bkSlots').innerHTML = daySum.slots.length
      ? daySum.slots
          .map((s) => {
            const isFree = s.status === 'free';
            const spanIdx = selectedSpan ? selectedSpan.mins.indexOf(s.min) : -1;
            let spanCls = '';
            if (spanIdx >= 0 && selectedSpan) {
              if (selectedSpan.count === 1) spanCls = 'is-selected is-span-single';
              else if (spanIdx === 0) spanCls = 'is-selected is-span-start';
              else if (spanIdx === selectedSpan.count - 1) spanCls = 'is-span-end';
              else spanCls = 'is-span-mid';
            }
            const stateCls = isFree
              ? 'is-free'
              : spanIdx >= 0
                ? ''
                : s.status === 'busy'
                  ? 'is-busy'
                  : 'is-off';
            let sub;
            if (spanIdx === 0 && selectedSpan && selectedSpan.count > 1) {
              sub = `до ${selectedSpan.endTime}`;
            } else if (spanIdx > 0 && selectedSpan) {
              sub = spanIdx === selectedSpan.count - 1 ? `конец ${selectedSpan.endTime}` : 'в интервале';
            } else if (isFree) {
              sub = st.capacity > 1 ? `${s.spanLeft} из ${st.capacity}` : 'свободно';
            } else if (s.status === 'busy') {
              sub = 'занято';
            } else if (s.status === 'short') {
              sub = 'мало времени';
            } else {
              sub = 'закрыто';
            }
            return `<button type="button" class="slot-btn ${stateCls} ${spanCls}" data-act="pick-time" data-time="${s.time}" data-min="${s.min}" data-status="${s.status}" ${isFree ? '' : 'disabled'}>
              <span class="slot-time">${s.time}</span>
              <span class="slot-sub">${sub}</span>
            </button>`;
          })
          .join('')
      : '<p class="slots-empty">В этот день записи нет. Выберите другую дату в календаре выше.</p>';

    // Step 4: Niche extra input label
    const extra = nd.extra;
    $('#fExtraLabel').textContent = extra.label + (extra.required ? '' : ' (необязательно)');
    $('#fExtra').placeholder = extra.placeholder;

    // Summary Sticky Card
    const spanValid = selectedSpan && selectedSpan.fits;
    $('#bkSummary').innerHTML = `
      <div class="sum-head">
        <h3 class="sum-title">Ваша запись</h3>
        <span class="sum-step-tag">шаг ${st.step} мин</span>
      </div>
      <div class="sum-span-box">
        <span class="sum-span-date">${esc(U.humanDate(ui.date))}</span>
        <span class="sum-span-time">${spanValid ? `${selectedSpan.startTime}–${selectedSpan.endTime}` : 'Выберите время'}</span>
        ${spanValid ? `<span class="sum-span-cap">${esc(resourceAvailText(selectedSpan.minLeft, st.capacity))}</span>` : ''}
      </div>
      <dl class="sum-rows">
        <div><dt>Услуга</dt><dd>${esc(svc.name)}</dd></div>
        <div><dt>Длительность</dt><dd class="mono">${svc.duration} мин · ${slotCountLabel(svc.duration)}</dd></div>
        <div><dt>Место</dt><dd>${esc(st.studio.name)}</dd></div>
      </dl>
      <div class="sum-total">
        <span>К оплате на месте</span>
        <b>${U.formatPrice(svc.price)}</b>
      </div>
      <button type="button" class="btn btn-primary btn-lg sum-btn" id="bkSubmit" ${spanValid ? '' : 'disabled'}>Подтвердить запись</button>
      <p class="sum-note">Без предоплаты. Запись сразу появится в кабинете владельца и закроет выбранный интервал.</p>`;
  }

  // Fast live continuous duration hover preview (zero DOM rebuild, crisp 60fps)
  function updateSlotHoverPreview(startTime) {
    const grid = $('#bkSlots');
    if (!grid) return;
    const svc = currentService();
    const btns = $$('.slot-btn', grid);
    btns.forEach((b) => {
      b.classList.remove('is-preview-single', 'is-preview-start', 'is-preview-mid', 'is-preview-end');
      const inSelectedSpan = b.classList.contains('is-span-start') || b.classList.contains('is-span-mid') || b.classList.contains('is-span-end') || b.classList.contains('is-span-single');
      if (!inSelectedSpan && b.dataset.status === 'short') {
        b.classList.add('is-off');
      }
    });

    if (!startTime) {
      const selectedSpan = ui.time ? S.slotSpan(st, ui.date, ui.time, svc) : null;
      renderSlotToolbar(selectedSpan, false);
      return;
    }

    const span = S.slotSpan(st, ui.date, startTime, svc);
    if (!span.fits) return;
    renderSlotToolbar(span, true);

    btns.forEach((b) => {
      const idx = span.mins.indexOf(Number(b.dataset.min));
      if (idx < 0) return;
      b.classList.remove('is-off');
      if (span.count === 1) b.classList.add('is-preview-single');
      else if (idx === 0) b.classList.add('is-preview-start');
      else if (idx === span.count - 1) b.classList.add('is-preview-end');
      else b.classList.add('is-preview-mid');
    });
  }

  // ------------------------------------------------------------------
  // SUBMIT & APPOINTMENT PASS CONFIRMATION TICKET + .ICS DOWNLOAD
  // ------------------------------------------------------------------
  function submitBooking() {
    const err = $('#bkError');
    err.hidden = true;
    const nd = S.NICHES[prefs.niche];
    const name = $('#fName').value.trim();
    const contact = $('#fContact').value.trim();
    const extra = $('#fExtra').value.trim();
    const fail = (msg, el) => {
      err.textContent = msg;
      err.hidden = false;
      if (el) el.focus();
    };
    if (!ui.time) return fail('Выберите свободное время в расписании');
    if (!name) return fail('Укажите имя', $('#fName'));
    if (!contact) return fail('Укажите телефон или Telegram для связи', $('#fContact'));
    if (nd.extra.required && !extra) return fail(`Заполните поле «${nd.extra.label}»`, $('#fExtra'));

    try {
      const b = S.createBooking({
        date: ui.date,
        time: ui.time,
        serviceId: ui.serviceId,
        name,
        contact,
        extra,
      });
      st = S.load();
      ui.lastBooking = b;
      showDone(b);
      renderAll(true);
    } catch (e) {
      st = S.load();
      renderBooking();
      fail(e.message || 'Не удалось оформить запись');
    }
  }

  function showDone(b) {
    const end = U.fmtMin(U.toMin(b.time) + b.duration);
    const addr = [st.studio.city, st.studio.address].filter(Boolean).join(', ');
    $('#bkDone').innerHTML = `
      <div class="ticket-top">
        <div class="ticket-head">
          <span class="ticket-status">${ICON.check}<span>Запись подтверждена</span></span>
          <span class="ticket-id">${esc(b.id)}</span>
        </div>
        <h3 class="done-title">Ждём вас ${esc(U.humanDate(b.date).toLowerCase())} в ${esc(b.time)}</h3>
      </div>

      <div class="ticket-perforation" aria-hidden="true"></div>

      <div class="ticket-body">
        <div class="ticket-grid">
          <div class="ticket-cell">
            <span class="ticket-label">Услуга</span>
            <span class="ticket-val">${esc(b.serviceName)}</span>
          </div>
          <div class="ticket-cell">
            <span class="ticket-label">Дата и интервал</span>
            <span class="ticket-val mono">${esc(U.humanDate(b.date))} · ${esc(b.time)}–${esc(end)}</span>
          </div>
          <div class="ticket-cell">
            <span class="ticket-label">Стоимость</span>
            <span class="ticket-val mono">${U.formatPrice(b.price)} · ${b.duration} мин</span>
          </div>
          <div class="ticket-cell">
            <span class="ticket-label">Клиент</span>
            <span class="ticket-val">${esc(b.name)}</span>
          </div>
          <div class="ticket-cell">
            <span class="ticket-label">Контакт</span>
            <span class="ticket-val mono">${esc(b.contact)}</span>
          </div>
          <div class="ticket-cell">
            <span class="ticket-label">Адрес</span>
            <span class="ticket-val">${esc(st.studio.name)}${addr ? ` · ${esc(addr)}` : ''}</span>
          </div>
        </div>

        <div class="ticket-actions">
          <a href="./admin.html" class="btn btn-primary btn-lg">
            <span>Посмотреть эту запись в Кабинете владельца</span>
            ${ICON.arrowRight}
          </a>
          <button type="button" class="btn btn-secondary btn-lg" data-act="download-ics">
            ${ICON.calendar}
            <span>Добавить в календарь (.ics)</span>
          </button>
          <button type="button" class="btn btn-ghost btn-lg" data-act="again">Новая запись</button>
        </div>
      </div>

      <div class="ticket-owner-bar">
        <span><strong>Демо-синхронизация:</strong> запись ${esc(b.id)} уже добавлена в кабинет, а интервал ${esc(b.time)}–${esc(end)} обновлён в расписании.</span>
        <span class="mono">admin / 2026</span>
      </div>`;
    $('#bkWrap').classList.add('is-done');
    $('#bkDone').hidden = false;
    $('#bkDone').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function downloadICS(booking) {
    if (!booking) return;
    const ics = S.buildICS(booking, st.studio);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `booking-${booking.id}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ------------------------------------------------------------------
  // HOURS, REVIEWS, FOOTER
  // ------------------------------------------------------------------
  function renderHours() {
    const order = [1, 2, 3, 4, 5, 6, 0];
    const todayWd = new Date().getDay();
    $('#hoursLead').textContent = `Запись открыта на ${st.windowDays} ${U.ruPlural(st.windowDays, ['день', 'дня', 'дней'])} вперёд с шагом ${st.step} минут.`;

    $('#hoursTable').innerHTML = `
      <h3 class="card-title">По дням недели</h3>
      <table class="hrs-table">${order
        .map((d) => {
          const h = st.hours[d];
          const isToday = d === todayWd;
          return `<tr class="${isToday ? 'is-today' : ''}">
            <td>${isToday ? '<span class="today-dot" aria-hidden="true"></span>' : ''}${U.WD_LONG[d]}</td>
            <td>${h && h.open ? `${h.from}–${h.to}` : '<span class="hrs-off">выходной</span>'}</td>
          </tr>`;
        })
        .join('')}</table>`;

    const ex = Object.keys(st.exceptions).filter((d) => d >= U.isoOffset(0)).sort();
    $('#hoursSpecial').innerHTML = `
      <h3 class="card-title">Особые даты</h3>
      ${ex.length
        ? `<table class="hrs-table">${ex
            .map((d) => {
              const e = st.exceptions[d];
              return `<tr>
                <td>${esc(U.humanDate(d))}${e.note ? `<span class="hrs-note">${esc(e.note)}</span>` : ''}</td>
                <td>${e.closed ? '<span class="hrs-off">закрыто</span>' : `${e.from}–${e.to}`}</td>
              </tr>`;
            })
            .join('')}</table>`
        : '<p class="muted">Особых дат нет. Работаем по стандартному расписанию.</p>'}`;
  }

  function renderStars(n) {
    const r = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
    let html = '';
    for (let i = 1; i <= 5; i += 1) html += ICON.star(i <= r);
    return html;
  }

  function renderReviews() {
    const rv = st.reviews;
    const hasUrl = rv.url && /^https?:\/\//i.test(rv.url);
    $('#reviewsBox').innerHTML = `
      <div class="rv-summary card">
        <div class="rv-score">
          <span class="rv-score-val">${String(rv.rating).replace('.', ',')}</span>
          <span class="rv-stars" aria-label="Рейтинг ${rv.rating} из 5">${renderStars(rv.rating)}</span>
        </div>
        <div>
          <div class="rv-src-title"><span class="rv-pin" aria-hidden="true"></span>Яндекс Карты</div>
          <div class="rv-src-sub">${rv.count} ${U.ruPlural(rv.count, ['оценка', 'оценки', 'оценок'])}</div>
        </div>
        <div class="rv-summary-right">
          ${hasUrl
            ? `<a class="btn btn-secondary btn-sm" href="${esc(rv.url)}" target="_blank" rel="noopener"><span>Все отзывы</span>${ICON.arrowUpRight}</a>`
            : '<div class="rv-demo">Демо-отзывы. Ссылка и тексты редактируются в кабинете владельца</div>'}
        </div>
      </div>
      <div class="rv-grid">
        ${rv.items
          .map(
            (r) => `<article class="rv-card card">
              <div class="rv-top">
                <span class="rv-ava" aria-hidden="true">${esc((r.author || '?')[0].toUpperCase())}</span>
                <div>
                  <div class="rv-author">${esc(r.author)}</div>
                  <div class="rv-date">${esc(r.date || '')}</div>
                </div>
              </div>
              <div class="rv-stars" aria-label="Оценка ${r.rating || 5} из 5">${renderStars(r.rating || 5)}</div>
              <p class="rv-text">${esc(r.text)}</p>
            </article>`
          )
          .join('')}
      </div>`;
  }

  function renderFooter() {
    const s = st.studio;
    $('#ftName').textContent = s.name;
    $('#ftAddress').textContent = [s.city, s.address].filter(Boolean).join(', ');
    const info = S.dayInfo(st, U.isoOffset(0));
    $('#ftContacts').innerHTML = `
      <span class="mono">${esc(s.phone)}</span>
      <span class="mono">${esc(s.telegram)}</span>
      <span>Сегодня: ${info.open ? `${info.from}–${info.to}` : 'выходной'}</span>`;
  }

  // ------------------------------------------------------------------
  // COMPARE SLIDER (Auto niche PPF)
  // ------------------------------------------------------------------
  function initCompare() {
    const stage = $('#cmpStage');
    if (!stage) return;
    let drag = false;
    let split = 52;
    const setPct = (pct) => {
      split = Math.max(4, Math.min(96, pct));
      stage.style.setProperty('--split', `${split}%`);
      stage.setAttribute('aria-valuenow', String(Math.round(split)));
    };
    const setFromX = (clientX) => {
      const r = stage.getBoundingClientRect();
      if (!r.width) return;
      setPct(((clientX - r.left) / r.width) * 100);
    };
    stage.addEventListener('pointerdown', (e) => {
      drag = true;
      stage.setPointerCapture(e.pointerId);
      setFromX(e.clientX);
    });
    stage.addEventListener('pointermove', (e) => {
      if (drag) setFromX(e.clientX);
    });
    ['pointerup', 'pointercancel'].forEach((ev) => stage.addEventListener(ev, () => { drag = false; }));
    stage.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); setPct(split - 5); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setPct(split + 5); }
    });

    $$('#finishSeg [data-finish]').forEach((b) =>
      b.addEventListener('click', () => {
        const satin = b.dataset.finish === 'satin';
        $$('#finishSeg .seg-btn').forEach((x) => x.classList.toggle('is-active', x === b));
        $('#cmpAfter').src = satin ? './assets/panel-satin.jpg' : './assets/panel-gloss.jpg';
        $('#cmpTagR').textContent = satin ? 'Под плёнкой · сатин' : 'Под плёнкой · глянец';
      })
    );
  }

  // ------------------------------------------------------------------
  // RENDER ORCHESTRATION & EVENT DELEGATION
  // ------------------------------------------------------------------
  function renderAll(keepDone) {
    applyPrefs();
    renderTplBar();
    ensureSelection();
    renderBrand();
    renderHero();
    renderServices();
    renderBooking();
    renderHours();
    renderReviews();
    renderFooter();
    $('#compare').hidden = prefs.niche !== 'auto';
    if (!keepDone) {
      $('#bkWrap').classList.remove('is-done');
      $('#bkDone').hidden = true;
    }
  }

  function jumpToConfirm(focusForm) {
    const slotsEl = $('#bkSlots');
    const sec = $('#booking');
    if (focusForm && slotsEl) {
      const stepEl = slotsEl.closest('.bk-step') || sec;
      stepEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const nameInput = $('#fName');
      if (nameInput) {
        setTimeout(() => {
          try { nameInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }, 420);
      }
    } else if (sec) {
      sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-niche],[data-theme-pick],[data-act],#bkSubmit');
    if (!t) return;

    if (t.dataset.niche) {
      prefs = S.setPrefs({ niche: t.dataset.niche }, { silent: true });
      st = S.load();
      ui.serviceId = ui.date = ui.time = ui.heroDate = null;
      renderAll();
      return;
    }
    if (t.dataset.themePick) {
      prefs = S.setPrefs({ theme: t.dataset.themePick }, { silent: true });
      renderAll($('#bkWrap').classList.contains('is-done'));
      return;
    }
    if (t.id === 'bkSubmit') {
      submitBooking();
      return;
    }

    const act = t.dataset.act;
    if (act === 'pick-service') {
      ui.serviceId = t.dataset.id;
      ui.time = null;
      renderHero();
      renderBooking();
      if (!t.dataset.stay) jumpToConfirm(false);
    } else if (act === 'pick-day') {
      ui.date = t.dataset.date;
      ui.time = null;
      renderBooking();
    } else if (act === 'pick-time') {
      ui.time = t.dataset.time;
      renderBooking();
    } else if (act === 'hero-service') {
      ui.serviceId = t.dataset.id;
      ui.time = null;
      renderHero();
      renderBooking();
    } else if (act === 'hero-day') {
      ui.heroDate = t.dataset.date;
      renderHeroWidget();
    } else if (act === 'hero-slot' || act === 'hero-confirm') {
      if (!t.dataset.time) return;
      ui.date = t.dataset.date;
      ui.time = t.dataset.time;
      $('#bkWrap').classList.remove('is-done');
      $('#bkDone').hidden = true;
      renderHeroWidget();
      renderBooking();
      jumpToConfirm(true);
    } else if (act === 'download-ics') {
      downloadICS(ui.lastBooking);
    } else if (act === 'again') {
      $('#fName').value = '';
      $('#fContact').value = '';
      $('#fExtra').value = '';
      $('#bkError').hidden = true;
      $('#bkWrap').classList.remove('is-done');
      $('#bkDone').hidden = true;
      renderBooking();
    }
  });

  // Live hover & focus continuous duration highlighting for both Hero widget and Full Booking Studio
  document.addEventListener('pointerover', (e) => {
    const slotBtn = e.target.closest('#bkSlots .slot-btn.is-free');
    if (slotBtn) {
      updateSlotHoverPreview(slotBtn.dataset.time);
      return;
    }
    const hwSlot = e.target.closest('#hwTimeline .hw-slot.is-free');
    if (hwSlot) {
      updateHeroHoverPreview(hwSlot.dataset.time);
    }
  });

  document.addEventListener('pointerout', (e) => {
    const fromBk = e.target.closest('#bkSlots .slot-btn.is-free');
    if (fromBk && (!e.relatedTarget || !e.relatedTarget.closest('#bkSlots .slot-btn.is-free'))) {
      updateSlotHoverPreview(null);
    }
    const fromHw = e.target.closest('#hwTimeline .hw-slot.is-free');
    if (fromHw && (!e.relatedTarget || !e.relatedTarget.closest('#hwTimeline .hw-slot.is-free'))) {
      updateHeroHoverPreview(null);
    }
  });

  document.addEventListener('focusin', (e) => {
    const slotBtn = e.target.closest('#bkSlots .slot-btn.is-free');
    if (slotBtn) updateSlotHoverPreview(slotBtn.dataset.time);
    const hwSlot = e.target.closest('#hwTimeline .hw-slot.is-free');
    if (hwSlot) updateHeroHoverPreview(hwSlot.dataset.time);
  });

  document.addEventListener('focusout', (e) => {
    if (e.target.closest('#bkSlots') && (!e.relatedTarget || !e.relatedTarget.closest('#bkSlots'))) {
      updateSlotHoverPreview(null);
    }
    if (e.target.closest('#hwTimeline') && (!e.relatedTarget || !e.relatedTarget.closest('#hwTimeline'))) {
      updateHeroHoverPreview(null);
    }
  });

  // Live sync with Owner Cabinet (localStorage + BroadcastChannel)
  S.subscribe(() => {
    prefs = S.getPrefs();
    st = S.load();
    const isDone = $('#bkWrap').classList.contains('is-done');
    renderAll(isDone);
  });

  initCompare();
  renderAll();
})();
