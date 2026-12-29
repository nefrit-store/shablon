(function () {
  'use strict';

  const S = window.TplStore;
  const U = S.util;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (v) =>
    String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  // Sync niche & theme from URL params when opened from index.html
  const qp = new URLSearchParams(location.search);
  const urlPrefs = {};
  if (qp.get('niche') && S.NICHES[qp.get('niche')]) urlPrefs.niche = qp.get('niche');
  if (qp.get('theme') && S.THEMES.some((t) => t.id === qp.get('theme'))) urlPrefs.theme = qp.get('theme');
  if (urlPrefs.niche || urlPrefs.theme) S.setPrefs(urlPrefs, { silent: true });

  let st = S.load();
  let view = 'bookings';
  let bFilter = 'active';
  let timelineDate = U.isoOffset(0);
  let scopeToSelectedDay = false;
  let highlightedBookingId = null;

  const STATUS = {
    new: { label: 'Новая', cls: 'status-new', dot: 'dot-accent' },
    confirmed: { label: 'Подтверждена', cls: 'status-confirmed', dot: 'dot-info' },
    in_box: { label: 'В работе', cls: 'status-in_box', dot: 'dot-pos' },
    done: { label: 'Выполнена', cls: 'status-done', dot: 'dot-muted' },
    cancelled: { label: 'Отменена', cls: 'status-cancelled', dot: 'dot-neg' },
  };

  const ICO_TRASH = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
  const ICO_PLUS = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';

  const niche = () => S.NICHES[S.getPrefs().niche] || S.NICHES.auto;

  function clientUrl() {
    const p = S.getPrefs();
    return `./index.html?niche=${encodeURIComponent(p.niche)}&theme=${encodeURIComponent(p.theme)}`;
  }

  function toast(msg, ok = true) {
    const stack = $('#toastStack');
    while (stack.children.length >= 2) stack.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = `toast ${ok ? '' : 'is-err'}`;
    el.innerHTML = `<span class="toast-dot" aria-hidden="true"></span><span>${esc(msg)}</span>`;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // ---------------- DRAWER (MOBILE) ----------------
  function setDrawer(open) {
    $('#sidebar').classList.toggle('is-open', open);
    $('#drawerBackdrop').hidden = !open;
  }

  // ---------------- AUTH ----------------
  function updateAuthBrand() {
    const m = (String(st.studio.name || 'G').match(/[A-Za-zА-Яа-яЁё0-9]/) || ['G'])[0].toUpperCase();
    $('#authMark').textContent = m;
    $('#authBackLink').setAttribute('href', clientUrl());
  }

  function showApp(ok) {
    $('#authScreen').hidden = ok;
    $('#dashboardShell').hidden = !ok;
    if (ok) renderAll();
    else updateAuthBrand();
  }

  function initAuth() {
    $('#loginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const u = $('#loginUser').value.trim().toLowerCase();
      const p = $('#loginPass').value.trim();
      if (u === 'admin' && p === '2026') {
        $('#authError').hidden = true;
        S.setOwnerAuthed(true);
        showApp(true);
      } else {
        $('#authError').textContent = 'Неверный логин или пароль. Для демо используйте admin / 2026';
        $('#authError').hidden = false;
      }
    });

    $('#quickDemoLoginBtn').addEventListener('click', () => {
      $('#authError').hidden = true;
      S.setOwnerAuthed(true);
      showApp(true);
    });

    $('#logoutBtn').addEventListener('click', () => {
      setDrawer(false);
      S.setOwnerAuthed(false);
      $('#loginPass').value = '';
      showApp(false);
    });

    showApp(S.isOwnerAuthed());
  }

  // ---------------- NAVIGATION ----------------
  function switchView(nextView) {
    view = nextView;
    setDrawer(false);
    $$('[data-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === view);
    });
    ['bookings', 'schedule', 'services', 'site'].forEach((id) => {
      $(`#view-${id}`).hidden = id !== view;
    });
    renderAll();
  }

  // ---------------- UTILIZATION METRICS ----------------
  function calcDayLoad(date) {
    const res = S.adminDay(st, date);
    if (!res.info.open || !res.slots.length) {
      return { open: res.info.open, info: res.info, slots: res.slots, total: 0, free: 0, busy: 0, blocked: 0, bookingsCount: 0, pct: 0 };
    }
    const cap = Math.max(1, st.capacity || 1);
    const totalUnits = res.slots.length * cap;
    let usedUnits = 0;
    let freeSlots = 0;
    let blockedSlots = 0;
    let busySlots = 0;

    res.slots.forEach((s) => {
      if (s.status === 'blocked') {
        blockedSlots += 1;
        usedUnits += cap;
      } else if (s.status === 'free') {
        freeSlots += 1;
      } else {
        busySlots += 1;
        usedUnits += Math.min(cap, s.bookings.length);
      }
    });

    const bookingsCount = st.bookings.filter((b) => b.date === date && b.status !== 'cancelled').length;
    const pct = totalUnits > 0 ? Math.round((usedUnits / totalUnits) * 100) : 0;

    return {
      open: true,
      info: res.info,
      slots: res.slots,
      total: res.slots.length,
      free: freeSlots,
      busy: busySlots,
      blocked: blockedSlots,
      bookingsCount,
      pct,
    };
  }

  // ---------------- VIEW 1: BOOKINGS + LIVE DAY TIMELINE ----------------
  function renderBookings() {
    const today = U.isoOffset(0);
    const todayInfo = S.dayInfo(st, today);
    const live = st.bookings.filter((b) => b.status !== 'cancelled');
    const todayCount = live.filter((b) => b.date === today).length;
    const newCount = st.bookings.filter((b) => b.status === 'new').length;
    const activeRevenue = live
      .filter((b) => b.date >= today && b.status !== 'done')
      .reduce((acc, b) => acc + (Number(b.price) || 0), 0);

    const selLoad = calcDayLoad(timelineDate);

    // Nav badges
    const navBadge = $('#navNewBadge');
    navBadge.textContent = String(newCount);
    navBadge.classList.toggle('has-new', newCount > 0);
    const mobBadge = $('#mobileNewBadge');
    mobBadge.textContent = String(newCount);
    mobBadge.hidden = newCount === 0;

    // Header subtitle
    $('#bookingsSub').textContent = `${st.studio.name} · ${
      todayInfo.open ? `Сегодня ${todayInfo.from}–${todayInfo.to}` : 'Сегодня выходной'
    } · шаг ${st.step} мин`;

    // Top 4 uniform KPI cards
    const dayLabelShort = timelineDate === today ? 'Сегодня' : U.humanDate(timelineDate);
    const loadMeta = selLoad.open
      ? `${dayLabelShort} · свободно ${selLoad.free} из ${selLoad.total}`
      : `${dayLabelShort} · выходной`;

    $('#kpiGrid').innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Записей сегодня</span>
        <span class="kpi-value num">${todayCount}</span>
        <span class="kpi-meta">${todayInfo.open ? `Работаем ${todayInfo.from}–${todayInfo.to}` : 'Сегодня выходной'}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Новые заявки</span>
        <span class="kpi-value num ${newCount ? 'is-accent' : ''}">${newCount}</span>
        <span class="kpi-meta">${newCount ? 'Ждут подтверждения' : 'Все заявки обработаны'}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Выручка в работе</span>
        <span class="kpi-value num">${U.formatPrice(activeRevenue)}</span>
        <span class="kpi-meta">По предстоящим записям</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Загрузка дня</span>
        <span class="kpi-value num">${selLoad.pct}%</span>
        <span class="kpi-meta">${esc(loadMeta)}</span>
      </div>`;

    renderTimeline(selLoad);
    renderQueue();
  }

  function renderTimeline(selLoad) {
    const today = U.isoOffset(0);
    const nd = niche();

    // Header metadata
    const info = selLoad.info;
    $('#timelineDateMeta').textContent = info.open
      ? `${U.humanDate(timelineDate)} · ${info.from}–${info.to}${info.note ? ` · ${info.note}` : ''}`
      : `${U.humanDate(timelineDate)} · ${info.reason || 'выходной'}`;
    $('#timelineTodayBtn').hidden = timelineDate === today;

    // 14-day interactive mini strip
    const daysHtml = Array.from({ length: 14 }, (_, i) => {
      const date = U.isoOffset(i);
      const d = U.parseIso(date);
      const load = calcDayLoad(date);
      const isSelected = date === timelineDate;
      const meta = !load.open
        ? 'вых.'
        : load.bookingsCount > 0
          ? `${load.bookingsCount} зап.`
          : 'своб.';
      const fillCls = load.pct >= 90 ? 'is-full' : load.pct >= 55 ? 'is-high' : '';
      return `<button type="button" role="tab" aria-selected="${isSelected}" class="day-tile ${isSelected ? 'is-selected' : ''} ${load.open ? '' : 'is-closed'}" data-tlday="${date}">
        <span class="day-tile-wd">${i === 0 ? 'Сегодня' : U.WD_SHORT[d.getDay()]}</span>
        <span class="day-tile-num mono">${d.getDate()}</span>
        <span class="day-tile-meta">${meta}</span>
        <span class="day-tile-bar"><span class="day-tile-fill ${fillCls}" style="width:${load.open ? load.pct : 0}%"></span></span>
      </button>`;
    }).join('');
    $('#timelineDays').innerHTML = daysHtml;

    // Day summary bar
    if (selLoad.open) {
      $('#timelineSummary').innerHTML = `
        <span><i class="dot dot-pos"></i>Свободно <b class="mono">${selLoad.free}</b></span>
        <span><i class="dot dot-info"></i>С записями <b class="mono">${selLoad.busy}</b></span>
        <span><i class="dot dot-neg"></i>Закрыто <b class="mono">${selLoad.blocked}</b></span>
        <span>Ресурсы: <b class="mono">${st.capacity}</b> ${esc(U.ruPlural(st.capacity, nd.resource))}</span>`;
    } else {
      $('#timelineSummary').innerHTML = `<span><i class="dot dot-muted"></i>${esc(info.reason || 'Выходной день')}</span>`;
    }

    // Body: closed state or 2-column 30-min architectural timeline
    if (!selLoad.open || !selLoad.slots.length) {
      $('#timelineGrid').innerHTML = `
        <div class="tl-closed-state">
          <div class="tl-closed-title">${esc(U.humanDate(timelineDate))} — ${esc(info.reason || 'выходной день')}</div>
          <div class="tl-closed-sub">Клиенты видят этот день закрытым. Вы можете открыть его в разделе «График и даты».</div>
          <button type="button" class="btn btn-secondary btn-sm" data-view="schedule">Настроить график</button>
        </div>`;
      return;
    }

    const slots = selLoad.slots;
    // Choose a clean split point near midpoint that avoids splitting a multi-slot booking
    let split = Math.ceil(slots.length / 2);
    if (slots.length > 6) {
      const hasSharedBooking = (idx) => {
        if (idx <= 0 || idx >= slots.length) return false;
        const prevIds = new Set(slots[idx - 1].bookings.map((b) => b.id));
        return slots[idx].bookings.some((b) => prevIds.has(b.id));
      };
      if (hasSharedBooking(split)) {
        for (let delta = 1; delta <= 4; delta += 1) {
          if (split + delta < slots.length && !hasSharedBooking(split + delta)) { split += delta; break; }
          if (split - delta > 1 && !hasSharedBooking(split - delta)) { split -= delta; break; }
        }
      }
    }

    const renderSlotRow = (s, idxInCol, colSlots) => {
      const isHour = s.min % 60 === 0;
      const cap = Math.max(1, st.capacity || 1);
      const prevSlot = idxInCol > 0 ? colSlots[idxInCol - 1] : null;
      const prevIds = new Set(prevSlot ? prevSlot.bookings.map((b) => b.id) : []);
      const isPureCont =
        s.bookings.length > 0 &&
        s.status !== 'blocked' &&
        s.bookings.every((b) => prevIds.has(b.id));

      // Case 1: Manually blocked slot (with or without existing bookings)
      if (s.status === 'blocked') {
        const bkNames = s.bookings.length
          ? ` · ${s.bookings.map((b) => b.name).join(', ')}`
          : '';
        return `
          <div class="tl-row ${isHour ? 'is-hour' : ''}">
            <div class="tl-time mono">${s.time}</div>
            <div class="tl-slot-wrap">
              <button type="button" class="tl-toggle-block is-blocked" data-slot="${timelineDate}|${s.time}" title="Нажмите, чтобы открыть окно">
                <span class="tl-slot-status">Закрыто вручную${esc(bkNames)}</span>
                <span class="tl-action-label">Открыть окно</span>
              </button>
            </div>
          </div>`;
      }

      // Case 2: Completely free slot — 1 tap blocks it, discreet + button opens manual booking
      if (s.status === 'free') {
        const capHint = cap > 1 ? `<span class="tl-cap-hint mono">${cap} ${esc(U.ruPlural(cap, nd.resource))}</span>` : '';
        return `
          <div class="tl-row ${isHour ? 'is-hour' : ''}">
            <div class="tl-time mono">${s.time}</div>
            <div class="tl-slot-wrap">
              <button type="button" class="tl-toggle-block is-free" data-slot="${timelineDate}|${s.time}" title="Нажмите, чтобы закрыть окно">
                <span class="tl-slot-status"><span>Свободно</span>${capHint}</span>
                <span class="tl-action-label">Закрыть окно</span>
              </button>
              <button type="button" class="tl-quick-btn" data-quick-book="${timelineDate}|${s.time}" title="Добавить запись на ${s.time}" aria-label="Добавить запись на ${s.time}">
                ${ICO_PLUS}
              </button>
            </div>
          </div>`;
      }

      // Case 3: Booked slot (busy or partial capacity)
      const cardsHtml = s.bookings
        .map((b) => {
          const bStart = U.toMin(b.time);
          const bEnd = U.fmtMin(bStart + b.duration);
          const isStart = s.min === bStart;
          const stInfo = STATUS[b.status] || STATUS.new;
          if (isStart) {
            return `
              <button type="button" class="tl-booking-card st-${esc(b.status)}" data-jump-booking="${esc(b.id)}">
                <div class="tl-bk-top">
                  <span class="tl-bk-client"><i class="dot ${stInfo.dot}"></i>${esc(b.name)}</span>
                  <span class="tl-bk-span mono">${esc(b.time)}–${esc(bEnd)}</span>
                </div>
                <div class="tl-bk-service">${esc(b.serviceName)}${b.extra ? ` · ${esc(b.extra)}` : ''}</div>
              </button>`;
          }
          return `
            <button type="button" class="tl-booking-card is-cont st-${esc(b.status)}" data-jump-booking="${esc(b.id)}">
              <div class="tl-bk-top">
                <span class="tl-bk-client">${esc(b.name)} · ${esc(b.serviceName)}</span>
                <span class="tl-bk-span mono">${esc(b.time)}–${esc(bEnd)}</span>
              </div>
            </button>`;
        })
        .join('');

      const left = Math.max(0, cap - s.bookings.length);
      const partBar =
        s.status === 'part' && left > 0
          ? `<div class="tl-part-bar">
               <span class="mono">Свободно ${left} из ${cap}</span>
               <span class="tl-part-actions">
                 <button type="button" class="tl-inline-link" data-quick-book="${timelineDate}|${s.time}">Записать</button>
                 <button type="button" class="tl-inline-link is-neg" data-slot="${timelineDate}|${s.time}">Закрыть окно</button>
               </span>
             </div>`
          : '';

      return `
        <div class="tl-row ${isHour ? 'is-hour' : ''} ${isPureCont ? 'is-continuation' : ''}">
          <div class="tl-time mono">${s.time}</div>
          <div class="tl-slot-wrap">
            <div class="tl-booked-stack">
              ${cardsHtml}
              ${partBar}
            </div>
          </div>
        </div>`;
    };

    const leftSlots = slots.slice(0, split);
    const rightSlots = slots.slice(split);

    $('#timelineGrid').innerHTML = `
      <div class="tl-columns">
        <div class="tl-col">${leftSlots.map((s, i) => renderSlotRow(s, i, leftSlots)).join('')}</div>
        ${rightSlots.length ? `<div class="tl-col">${rightSlots.map((s, i) => renderSlotRow(s, i, rightSlots)).join('')}</div>` : ''}
      </div>`;
  }

  function renderQueue() {
    const today = U.isoOffset(0);
    const nd = niche();
    const isPast = (b) => b.date < today || b.status === 'done';

    const scopeBtn = $('#dayScopeToggle');
    scopeBtn.classList.toggle('is-active', scopeToSelectedDay);
    scopeBtn.setAttribute('aria-pressed', String(scopeToSelectedDay));
    scopeBtn.textContent = scopeToSelectedDay
      ? `Только ${U.humanDate(timelineDate)}`
      : 'Только выбранный день';

    let list = st.bookings.slice();
    if (scopeToSelectedDay) list = list.filter((b) => b.date === timelineDate);

    if (bFilter === 'active') list = list.filter((b) => b.status !== 'cancelled' && !isPast(b));
    else if (bFilter === 'new') list = list.filter((b) => b.status === 'new');
    else if (bFilter === 'past') list = list.filter((b) => b.status !== 'cancelled' && isPast(b));
    else if (bFilter === 'cancelled') list = list.filter((b) => b.status === 'cancelled');

    list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

    $('#queueTotal').textContent = String(list.length);

    if (!list.length) {
      $('#bookingsList').innerHTML = '<div class="empty-state">Записей по выбранному фильтру нет</div>';
      return;
    }

    $('#bookingsList').innerHTML = list
      .map((b) => {
        const stInfo = STATUS[b.status] || STATUS.new;
        const end = U.fmtMin(U.toMin(b.time) + b.duration);
        const hi = highlightedBookingId === b.id ? 'is-highlighted' : '';

        let actions = '';
        if (b.status === 'new') {
          actions = `
            <button type="button" class="btn btn-pos btn-sm" data-st="${esc(b.id)}:confirmed">Подтвердить</button>
            <button type="button" class="btn btn-ghost btn-sm" data-st="${esc(b.id)}:in_box">В работе</button>
            <button type="button" class="btn btn-neg btn-sm" data-st="${esc(b.id)}:cancelled">Отменить</button>`;
        } else if (b.status === 'confirmed') {
          actions = `
            <button type="button" class="btn btn-pos btn-sm" data-st="${esc(b.id)}:in_box">В работе</button>
            <button type="button" class="btn btn-ghost btn-sm" data-st="${esc(b.id)}:done">Выполнена</button>
            <button type="button" class="btn btn-neg btn-sm" data-st="${esc(b.id)}:cancelled">Отменить</button>`;
        } else if (b.status === 'in_box') {
          actions = `
            <button type="button" class="btn btn-pos btn-sm" data-st="${esc(b.id)}:done">Выполнена</button>
            <button type="button" class="btn btn-neg btn-sm" data-st="${esc(b.id)}:cancelled">Отменить</button>`;
        } else if (b.status === 'cancelled') {
          actions = `<button type="button" class="btn btn-ghost btn-sm" data-st="${esc(b.id)}:new">Восстановить</button>`;
        }

        return `
          <div class="booking-row ${hi}" id="bk-row-${esc(b.id)}">
            <div class="b-col">
              <div class="b-date">${esc(U.humanDate(b.date))}</div>
              <div class="b-time mono">${esc(b.time)}–${esc(end)}</div>
              <span class="status-tag ${stInfo.cls}"><i class="dot ${stInfo.dot}"></i>${stInfo.label}</span>
            </div>
            <div class="b-col">
              <div class="b-client">${esc(b.name)}</div>
              <div class="b-service">${esc(b.serviceName)}</div>
              ${b.extra ? `<div class="b-extra">${esc(nd.extra.label)}: ${esc(b.extra)}</div>` : ''}
            </div>
            <div class="b-col">
              <div class="b-contact mono">${esc(b.contact)}</div>
              <div class="b-meta">${esc(b.source)} · <span class="mono">${esc(b.id)}</span></div>
            </div>
            <div class="b-col b-price mono">${U.formatPrice(b.price)}</div>
            <div class="row-actions">${actions}</div>
          </div>`;
      })
      .join('');
  }

  // ---------------- VIEW 2: SCHEDULE & DATES ----------------
  function timeOptions(sel) {
    let out = '';
    for (let m = 0; m < 24 * 60; m += 30) {
      const t = U.fmtMin(m);
      out += `<option value="${t}" ${t === sel ? 'selected' : ''}>${t}</option>`;
    }
    return out;
  }

  function renderSchedule() {
    const order = [1, 2, 3, 4, 5, 6, 0];
    $('#weekEditor').innerHTML = order
      .map((d) => {
        const h = st.hours[d] || { open: false, from: '10:00', to: '18:00' };
        return `
          <div class="week-row ${h.open ? '' : 'is-off'}" data-wd="${d}">
            <label class="toggle">
              <input type="checkbox" class="wk-open" ${h.open ? 'checked' : ''} />
              <span class="toggle-track" aria-hidden="true"></span>
              <span>${U.WD_LONG[d]}</span>
            </label>
            <select class="wk-from" aria-label="${U.WD_LONG[d]} открытие" ${h.open ? '' : 'disabled'}>${timeOptions(h.from)}</select>
            <span class="week-dash">—</span>
            <select class="wk-to" aria-label="${U.WD_LONG[d]} закрытие" ${h.open ? '' : 'disabled'}>${timeOptions(h.to)}</select>
          </div>`;
      })
      .join('');

    $$('#weekEditor .wk-open').forEach((chk) => {
      chk.addEventListener('change', () => {
        const row = chk.closest('.week-row');
        row.classList.toggle('is-off', !chk.checked);
        $$('select', row).forEach((sel) => { sel.disabled = !chk.checked; });
      });
    });

    // Rules
    $$('#stepSeg .seg-btn').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.step) === Number(st.step));
    });
    $$('#windowSeg .seg-btn').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.window) === Number(st.windowDays));
    });

    const nd = niche();
    $('#setCapacity').value = st.capacity;
    $('#capLabel').textContent = 'Параллельная загрузка';
    $('#capUnitText').textContent = `${U.ruPlural(st.capacity, nd.resource)} одновременно`;
    $('#setLead').value = String(st.leadMinutes || 0);

    // Exceptions list
    const exDates = Object.keys(st.exceptions).sort();
    $('#excList').innerHTML = exDates.length
      ? exDates
          .map((d) => {
            const e = st.exceptions[d];
            return `
              <div class="exc-item">
                <div>
                  <span class="exc-item-title">${esc(U.humanDate(d))}</span>
                  ${e.note ? `<span class="exc-item-note">· ${esc(e.note)}</span>` : ''}
                </div>
                <span class="exc-badge mono ${e.closed ? 'is-closed' : ''}">${e.closed ? 'Закрыто весь день' : `${e.from}–${e.to}`}</span>
                <button type="button" class="icon-btn" data-excdel="${esc(d)}" title="Удалить дату" aria-label="Удалить особую дату">${ICO_TRASH}</button>
              </div>`;
          })
          .join('')
      : '<div class="empty-state">Особых дат нет. Добавьте праздники или сокращённые дни выше</div>';
  }

  function applySchedulePreset(presetId) {
    const hours = {};
    if (presetId === 'daily') {
      for (let d = 0; d <= 6; d += 1) hours[d] = { open: true, from: '09:00', to: '21:00' };
    } else if (presetId === 'standard') {
      for (let d = 1; d <= 5; d += 1) hours[d] = { open: true, from: '09:00', to: '20:00' };
      hours[6] = { open: true, from: '10:00', to: '18:00' };
      hours[0] = { open: false, from: '10:00', to: '18:00' };
    }
    st = S.update((s) => {
      s.hours = hours;
      return s;
    });
    const label = presetId === 'daily' ? 'Ежедневно 09–21' : 'Пн–Пт 09–20, Сб 10–18';
    toast(`Применён график: ${label}`);
    renderAll();
  }

  function saveSchedule() {
    const hours = {};
    let badDay = null;
    $$('#weekEditor .week-row').forEach((row) => {
      const d = Number(row.dataset.wd);
      const open = $('.wk-open', row).checked;
      const from = $('.wk-from', row).value;
      const to = $('.wk-to', row).value;
      if (open && U.toMin(to) <= U.toMin(from)) badDay = U.WD_LONG[d];
      hours[d] = { open, from, to };
    });
    if (badDay) {
      toast(`${badDay}: время закрытия должно быть позже открытия`, false);
      return;
    }
    const activeStepBtn = $('#stepSeg .seg-btn.is-active');
    const activeWinBtn = $('#windowSeg .seg-btn.is-active');
    st = S.update((s) => {
      s.hours = hours;
      s.step = activeStepBtn ? Number(activeStepBtn.dataset.step) : s.step;
      s.capacity = Math.max(1, Math.min(20, Number($('#setCapacity').value) || 1));
      s.windowDays = activeWinBtn ? Number(activeWinBtn.dataset.window) : s.windowDays;
      s.leadMinutes = Number($('#setLead').value) || 0;
      return s;
    });
    toast('График сохранён и синхронизирован с сайтом');
    renderAll();
  }

  // ---------------- VIEW 3: SERVICES & PRICES ----------------
  function durOptions(sel) {
    let out = '';
    const step = st.step || 30;
    for (let m = 15; m <= 480; m += m < 120 ? 15 : 30) {
      const slotsCount = Math.max(1, Math.ceil(m / step));
      const slotsTxt = `${slotsCount} ${U.ruPlural(slotsCount, ['окно', 'окна', 'окон'])}`;
      out += `<option value="${m}" ${m === sel ? 'selected' : ''}>${m} мин · ${slotsTxt}</option>`;
    }
    if (!/selected/.test(out)) out += `<option value="${sel}" selected>${sel} мин</option>`;
    return out;
  }

  function renderServices() {
    $('#servicesSub').textContent = `Шаг расписания сейчас ${st.step} мин — длительность определяет число занимаемых окон`;
    $('#servicesEditor').innerHTML = st.services
      .map(
        (s, i) => `
      <div class="srv-row ${s.enabled === false ? 'is-disabled' : ''}" data-i="${i}">
        <div class="srv-toggle-cell">
          <label class="toggle" title="Показывать на сайте">
            <input type="checkbox" class="sv-on" ${s.enabled !== false ? 'checked' : ''} />
            <span class="toggle-track" aria-hidden="true"></span>
          </label>
        </div>
        <div class="field srv-name-field">
          <label>Название услуги</label>
          <input type="text" class="sv-name" value="${esc(s.name)}" />
        </div>
        <div class="field srv-price-field">
          <label>Цена, ₽</label>
          <input type="number" class="sv-price mono" value="${Number(s.price) || 0}" min="0" step="100" />
        </div>
        <div class="field srv-dur-field">
          <label>Длительность</label>
          <select class="sv-dur">${durOptions(s.duration)}</select>
        </div>
        <button type="button" class="icon-btn srv-del-btn" data-svdel="${i}" title="Удалить услугу" aria-label="Удалить услугу" ${st.services.length <= 1 ? 'disabled' : ''}>${ICO_TRASH}</button>
        <div class="field srv-desc">
          <label>Описание</label>
          <input type="text" class="sv-desc" value="${esc(s.desc)}" placeholder="Короткое описание для клиентов" />
        </div>
      </div>`
      )
      .join('');

    $$('#servicesEditor .sv-on').forEach((chk) => {
      chk.addEventListener('change', () => {
        chk.closest('.srv-row').classList.toggle('is-disabled', !chk.checked);
      });
    });
  }

  function collectServices() {
    return $$('#servicesEditor .srv-row').map((row) => {
      const i = Number(row.dataset.i);
      const base = st.services[i] || { id: 'svc' + Date.now() + i };
      return {
        id: base.id,
        name: $('.sv-name', row).value.trim() || 'Новая услуга',
        desc: $('.sv-desc', row).value.trim(),
        price: Math.max(0, Number($('.sv-price', row).value) || 0),
        duration: Number($('.sv-dur', row).value) || 60,
        enabled: $('.sv-on', row).checked,
      };
    });
  }

  function saveServices() {
    const items = collectServices();
    if (!items.some((x) => x.enabled)) {
      toast('Включите хотя бы одну услугу для отображения на сайте', false);
      return;
    }
    st = S.update((s) => {
      s.services = items;
      return s;
    });
    toast('Услуги и цены обновлены на сайте');
    renderAll();
  }

  // ---------------- VIEW 4: SITE & REVIEWS ----------------
  function renderSite() {
    const fields = [
      ['sName', 'Название бизнеса', st.studio.name],
      ['sTag', 'Специализация / подзаголовок', st.studio.tagline],
      ['sCity', 'Город', st.studio.city],
      ['sAddr', 'Адрес', st.studio.address],
      ['sPhone', 'Телефон', st.studio.phone],
      ['sTg', 'Telegram', st.studio.telegram],
    ];
    $('#siteForm').innerHTML = fields
      .map(
        ([id, label, val]) => `
      <div class="field">
        <label for="${id}">${label}</label>
        <input id="${id}" type="text" value="${esc(val)}" />
      </div>`
      )
      .join('');

    $('#rvUrl').value = st.reviews.url || st.studio.yandexUrl || '';
    $('#rvRating').value = st.reviews.rating;
    $('#rvCount').value = st.reviews.count;

    $('#reviewsEditor').innerHTML = st.reviews.items.length
      ? st.reviews.items
          .map(
            (r, i) => `
          <div class="rv-row" data-i="${i}">
            <div class="field">
              <label>Автор</label>
              <input type="text" class="rv-a" value="${esc(r.author)}" />
            </div>
            <div class="field">
              <label>Оценка</label>
              <select class="rv-s">${[5, 4, 3, 2, 1]
                .map((n) => `<option value="${n}" ${n === Number(r.rating) ? 'selected' : ''}>${n}</option>`)
                .join('')}</select>
            </div>
            <div class="field rv-date-field">
              <label>Когда написан</label>
              <input type="text" class="rv-d" value="${esc(r.date)}" />
            </div>
            <button type="button" class="icon-btn" data-rvdel="${i}" title="Удалить отзыв" aria-label="Удалить отзыв">${ICO_TRASH}</button>
            <div class="field rv-text">
              <label>Текст отзыва</label>
              <input type="text" class="rv-x" value="${esc(r.text)}" />
            </div>
          </div>`
          )
          .join('')
      : '<div class="empty-state">Отзывов пока нет. Нажмите «Добавить отзыв», чтобы заполнить блок</div>';
  }

  function collectReviews() {
    return $$('#reviewsEditor .rv-row')
      .map((row) => ({
        author: $('.rv-a', row).value.trim() || 'Клиент',
        rating: Number($('.rv-s', row).value) || 5,
        date: $('.rv-d', row).value.trim(),
        text: $('.rv-x', row).value.trim(),
      }))
      .filter((r) => r.text);
  }

  function saveSite() {
    const yUrl = $('#rvUrl').value.trim();
    st = S.update((s) => {
      s.studio.name = $('#sName').value.trim() || s.studio.name;
      s.studio.tagline = $('#sTag').value.trim();
      s.studio.city = $('#sCity').value.trim();
      s.studio.address = $('#sAddr').value.trim();
      s.studio.phone = $('#sPhone').value.trim();
      s.studio.telegram = $('#sTg').value.trim();
      s.studio.yandexUrl = yUrl;
      s.reviews.url = yUrl;
      s.reviews.rating = Math.min(5, Math.max(1, Number($('#rvRating').value) || 5));
      s.reviews.count = Math.max(0, Number($('#rvCount').value) || 0);
      s.reviews.items = collectReviews();
      return s;
    });
    toast('Данные сайта и отзывы сохранены');
    renderAll();
  }

  // ---------------- MANUAL BOOKING MODAL ----------------
  function openManualModal(prefillDate, prefillTime) {
    $('#manualError').hidden = true;
    const enabled = st.services.filter((s) => s.enabled !== false);
    const list = enabled.length ? enabled : st.services;
    $('#manService').innerHTML = list
      .map((s) => `<option value="${esc(s.id)}">${esc(s.name)} · ${s.duration} мин · ${U.formatPrice(s.price)}</option>`)
      .join('');

    const daysCount = Math.max(14, st.windowDays || 14);
    let targetDate = prefillDate || timelineDate;
    let targetTime = prefillTime;
    const defaultSvc = list[0];
    if (!prefillTime && defaultSvc) {
      const hasOnTarget = S.daySlots(st, targetDate, defaultSvc).slots.some((s) => s.status === 'free');
      if (!hasOnTarget) {
        const nf = S.nextFree(st, defaultSvc, daysCount);
        if (nf) {
          targetDate = nf.date;
          targetTime = nf.time;
        }
      }
    }

    $('#manDate').innerHTML = Array.from({ length: daysCount }, (_, i) => {
      const iso = U.isoOffset(i);
      return `<option value="${iso}" ${iso === targetDate ? 'selected' : ''}>${esc(U.humanDate(iso))}</option>`;
    }).join('');

    const nd = niche();
    $('#manExtraLabel').textContent = nd.extra.label + (nd.extra.required ? '' : ' (необязательно)');
    $('#manExtra').placeholder = nd.extra.placeholder || '';

    refreshManualTimes(targetTime);
    $('#manualModal').hidden = false;
    setTimeout(() => $('#manName').focus(), 40);
  }

  function refreshManualTimes(preferredTime) {
    const svc = st.services.find((s) => s.id === $('#manService').value) || st.services[0];
    const free = S.daySlots(st, $('#manDate').value, svc).slots.filter((s) => s.status === 'free');
    if (!free.length) {
      $('#manTime').innerHTML = '<option value="">Нет свободных окон</option>';
      return;
    }
    $('#manTime').innerHTML = free
      .map((s) => `<option value="${s.time}" ${s.time === preferredTime ? 'selected' : ''}>${s.time}</option>`)
      .join('');
  }

  function closeManualModal() {
    $('#manualModal').hidden = true;
  }

  // ---------------- HEADER / NICHE SYNC ----------------
  function renderChrome() {
    const p = S.getPrefs();
    const options = S.NICHE_LIST.map(
      (n) => `<option value="${n.id}" ${n.id === p.niche ? 'selected' : ''}>${esc(n.label)}</option>`
    ).join('');
    $('#nicheSwitch').innerHTML = options;
    $('#mobileNicheSwitch').innerHTML = options;

    $('#sidebarBrand').textContent = st.studio.name;
    $('#mobileBrand').textContent = st.studio.name;
    const mark = (String(st.studio.name || 'G').match(/[A-Za-zА-Яа-яЁё0-9]/) || ['G'])[0].toUpperCase();
    $('#sideMark').textContent = mark;

    const url = clientUrl();
    $('#openClientBtn').setAttribute('href', url);
    $('#mobileClientBtn').setAttribute('href', url);
    $('#authBackLink').setAttribute('href', url);
    document.title = `${st.studio.name} — Кабинет владельца`;
  }

  function renderAll() {
    if ($('#dashboardShell').hidden) return;
    st = S.load();
    renderChrome();
    renderBookings();
    if (view === 'schedule') renderSchedule();
    if (view === 'services') renderServices();
    if (view === 'site') renderSite();
  }

  // ---------------- DELEGATED EVENTS ----------------
  document.addEventListener('click', (e) => {
    const el = e.target.closest(
      '[data-view],[data-bfilter],[data-st],[data-tlday],[data-slot],[data-quick-book],[data-jump-booking],[data-preset],[data-step],[data-window],[data-excdel],[data-svdel],[data-rvdel]'
    );
    if (!el) return;

    if (el.dataset.view) {
      switchView(el.dataset.view);
      return;
    }

    if (el.dataset.bfilter) {
      bFilter = el.dataset.bfilter;
      $$('[data-bfilter]').forEach((b) => b.classList.toggle('is-active', b.dataset.bfilter === bFilter));
      renderQueue();
      return;
    }

    if (el.dataset.tlday) {
      timelineDate = el.dataset.tlday;
      renderBookings();
      return;
    }

    if (el.dataset.quickBook) {
      const [d, t] = el.dataset.quickBook.split('|');
      openManualModal(d, t);
      return;
    }

    if (el.dataset.slot) {
      const key = el.dataset.slot;
      const [, time] = key.split('|');
      const wasBlocked = st.blocked.includes(key);
      st = S.update((s) => {
        s.blocked = wasBlocked ? s.blocked.filter((k) => k !== key) : [...s.blocked, key];
        return s;
      });
      toast(wasBlocked ? `Окно ${time} открыто · сайт обновлён` : `Окно ${time} закрыто · сайт обновлён`);
      renderBookings();
      return;
    }

    if (el.dataset.jumpBooking) {
      const id = el.dataset.jumpBooking;
      const target = st.bookings.find((b) => b.id === id);
      if (!target) return;
      const today = U.isoOffset(0);
      if (target.status === 'cancelled') bFilter = 'cancelled';
      else if (target.date < today || target.status === 'done') bFilter = 'past';
      else bFilter = 'active';
      $$('[data-bfilter]').forEach((b) => b.classList.toggle('is-active', b.dataset.bfilter === bFilter));
      highlightedBookingId = id;
      renderQueue();
      const row = $(`#bk-row-${CSS.escape(id)}`);
      if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => {
        if (highlightedBookingId === id) {
          highlightedBookingId = null;
          const r = $(`#bk-row-${CSS.escape(id)}`);
          if (r) r.classList.remove('is-highlighted');
        }
      }, 1800);
      return;
    }

    if (el.dataset.st) {
      const [id, next] = el.dataset.st.split(':');
      const prev = st.bookings.find((x) => x.id === id);
      st = S.update((s) => {
        const b = s.bookings.find((x) => x.id === id);
        if (b) b.status = next;
        return s;
      });
      if (next === 'cancelled') {
        toast(`Запись отменена · окно ${prev ? prev.time : ''} снова свободно на сайте`);
      } else {
        toast(`Статус обновлён: ${(STATUS[next] || STATUS.new).label}`);
      }
      renderAll();
      return;
    }

    if (el.dataset.preset) {
      applySchedulePreset(el.dataset.preset);
      return;
    }

    if (el.dataset.step) {
      const nextStep = Number(el.dataset.step);
      st = S.update((s) => { s.step = nextStep; return s; });
      toast(`Шаг сетки: ${nextStep} мин`);
      renderAll();
      return;
    }

    if (el.dataset.window) {
      const nextWin = Number(el.dataset.window);
      st = S.update((s) => { s.windowDays = nextWin; return s; });
      toast(`Запись открыта на ${nextWin} дней вперёд`);
      renderAll();
      return;
    }

    if (el.dataset.excdel) {
      const dateKey = el.dataset.excdel;
      st = S.update((s) => {
        delete s.exceptions[dateKey];
        return s;
      });
      toast('Особая дата удалена');
      renderAll();
      return;
    }

    if (el.dataset.svdel) {
      const items = collectServices();
      if (items.length <= 1) return;
      items.splice(Number(el.dataset.svdel), 1);
      if (!items.some((x) => x.enabled)) items[0].enabled = true;
      st = S.update((s) => { s.services = items; return s; });
      toast('Услуга удалена');
      renderServices();
      return;
    }

    if (el.dataset.rvdel) {
      const items = collectReviews();
      items.splice(Number(el.dataset.rvdel), 1);
      st = S.update((s) => { s.reviews.items = items; return s; });
      toast('Отзыв удалён');
      renderSite();
    }
  });

  // Direct listeners
  $('#mobileMenuBtn').addEventListener('click', () => setDrawer(true));
  $('#drawerCloseBtn').addEventListener('click', () => setDrawer(false));
  $('#drawerBackdrop').addEventListener('click', () => setDrawer(false));

  $('#timelineTodayBtn').addEventListener('click', () => {
    timelineDate = U.isoOffset(0);
    renderBookings();
  });

  $('#dayScopeToggle').addEventListener('click', () => {
    scopeToSelectedDay = !scopeToSelectedDay;
    renderQueue();
  });

  const handleNicheChange = (nextNiche) => {
    S.setPrefs({ niche: nextNiche });
    timelineDate = U.isoOffset(0);
    scopeToSelectedDay = false;
    setDrawer(false);
    renderAll();
    toast(`Ниша: ${S.NICHES[nextNiche].label}`);
  };
  $('#nicheSwitch').addEventListener('change', (e) => handleNicheChange(e.target.value));
  $('#mobileNicheSwitch').addEventListener('change', (e) => handleNicheChange(e.target.value));

  $('#resetDemoBtn').addEventListener('click', () => {
    S.reset();
    timelineDate = U.isoOffset(0);
    scopeToSelectedDay = false;
    setDrawer(false);
    toast('Демо-данные сброшены');
    renderAll();
  });

  // Schedule rules
  const updateCapacity = (val) => {
    const clamped = Math.max(1, Math.min(20, Number(val) || 1));
    st = S.update((s) => { s.capacity = clamped; return s; });
    renderAll();
  };
  $('#capDecBtn').addEventListener('click', () => updateCapacity((Number($('#setCapacity').value) || 1) - 1));
  $('#capIncBtn').addEventListener('click', () => updateCapacity((Number($('#setCapacity').value) || 1) + 1));
  $('#setCapacity').addEventListener('change', (e) => updateCapacity(e.target.value));
  $('#setLead').addEventListener('change', (e) => {
    st = S.update((s) => { s.leadMinutes = Number(e.target.value) || 0; return s; });
    toast('Запас до визита обновлён');
    renderAll();
  });

  $('#saveScheduleBtn').addEventListener('click', saveSchedule);
  $('#saveServicesBtn').addEventListener('click', saveServices);
  $('#saveSiteBtn').addEventListener('click', saveSite);

  $('#addServiceBtn').addEventListener('click', () => {
    const items = collectServices();
    items.push({ id: 'svc' + Date.now(), name: 'Новая услуга', desc: '', price: 1500, duration: 60, enabled: true });
    st = S.update((s) => { s.services = items; return s; });
    renderServices();
    const inputs = $$('#servicesEditor .sv-name');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });

  $('#addReviewBtn').addEventListener('click', () => {
    const items = collectReviews();
    items.push({ author: 'Новый клиент', rating: 5, date: 'сегодня', text: 'Отличный сервис и удобная запись онлайн.' });
    st = S.update((s) => { s.reviews.items = items; return s; });
    renderSite();
    const inputs = $$('#reviewsEditor .rv-a');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });

  $('#excType').addEventListener('change', () => {
    const isHours = $('#excType').value === 'hours';
    $$('.exc-hours').forEach((el) => { el.hidden = !isHours; });
  });

  $('#excAddBtn').addEventListener('click', () => {
    const date = $('#excDate').value;
    if (!date) return toast('Выберите дату для исключения', false);
    const closed = $('#excType').value === 'closed';
    const from = $('#excFrom').value;
    const to = $('#excTo').value;
    if (!closed && U.toMin(to) <= U.toMin(from)) {
      return toast('Время окончания должно быть позже начала', false);
    }
    const note = $('#excNote').value.trim();
    st = S.update((s) => {
      s.exceptions[date] = closed ? { closed: true, note } : { from, to, note };
      return s;
    });
    $('#excNote').value = '';
    toast('Особая дата добавлена и видна клиентам');
    renderAll();
  });

  // Manual booking modal
  $('#openManualBtn').addEventListener('click', () => openManualModal(timelineDate));
  $('#manualClose').addEventListener('click', closeManualModal);
  $('#manualCancel').addEventListener('click', closeManualModal);
  $('#manualModal').addEventListener('click', (e) => {
    if (e.target === $('#manualModal')) closeManualModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#manualModal').hidden) closeManualModal();
      else setDrawer(false);
    }
  });
  $('#manService').addEventListener('change', () => refreshManualTimes());
  $('#manDate').addEventListener('change', () => refreshManualTimes());
  $('#manualForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const time = $('#manTime').value;
    if (!time) {
      $('#manualError').textContent = 'На выбранную дату нет свободных окон';
      $('#manualError').hidden = false;
      return;
    }
    try {
      const booking = S.createBooking({
        date: $('#manDate').value,
        time,
        serviceId: $('#manService').value,
        name: $('#manName').value,
        contact: $('#manContact').value,
        extra: $('#manExtra').value,
        status: 'confirmed',
        source: 'Внесено вручную',
      });
      timelineDate = booking.date;
      $('#manName').value = '';
      $('#manContact').value = '';
      $('#manExtra').value = '';
      closeManualModal();
      toast(`Запись ${booking.time} добавлена · слот закрыт на сайте`);
      renderAll();
    } catch (err) {
      $('#manualError').textContent = err.message || 'Не удалось создать запись';
      $('#manualError').hidden = false;
    }
  });

  // Live cross-tab sync with index.html
  S.subscribe(() => {
    if (!$('#manualModal').hidden) return;
    renderAll();
  });

  initAuth();
})();
