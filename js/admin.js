(function () {
  const Store = window.AtelierStore;
  let state = Store.loadState();
  let activeView = 'bookings';
  let bookingFilter = 'all';

  const STATUS_META = {
    new: { label: 'Новая', cls: 'status-new' },
    confirmed: { label: 'Подтверждена', cls: 'status-confirmed' },
    in_box: { label: 'В боксе', cls: 'status-in_box' },
    done: { label: 'Завершена', cls: 'status-done' },
    cancelled: { label: 'Отменена', cls: 'status-cancelled' },
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, ok = true) {
    const stack = document.getElementById('toastStack');
    const el = document.createElement('div');
    el.className = `toast ${ok ? 'ok' : ''}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function formatTimeAgo(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  // =========================================================================
  // AUTH GATE
  // =========================================================================
  function showApp(authed) {
    document.getElementById('authScreen').hidden = authed;
    document.getElementById('dashboardShell').hidden = !authed;
    if (authed) renderAll();
  }

  function initAuth() {
    document.getElementById('authStudioName').textContent = `${state.studio.brand} · Управление записями, слотами и прайсом`;

    const form = document.getElementById('loginForm');
    const err = document.getElementById('authError');

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      err.hidden = true;
      const u = document.getElementById('loginUser').value.trim().toLowerCase();
      const p = document.getElementById('loginPass').value.trim();
      if (u === 'admin' && p === '2026') {
        Store.setOwnerAuthed(true);
        showApp(true);
        toast('Вы вошли в Кабинет владельца');
      } else {
        err.textContent = 'Неверный логин или пароль. Для демо используйте admin / 2026.';
        err.hidden = false;
      }
    });

    document.getElementById('quickDemoLoginBtn').addEventListener('click', () => {
      document.getElementById('loginUser').value = 'admin';
      document.getElementById('loginPass').value = '2026';
      Store.setOwnerAuthed(true);
      showApp(true);
      toast('Демо-вход выполнен');
    });

    document.getElementById('logoutBtn').addEventListener('click', () => {
      Store.setOwnerAuthed(false);
      document.getElementById('loginPass').value = '';
      showApp(false);
    });

    showApp(Store.isOwnerAuthed());
  }

  // =========================================================================
  // NAVIGATION
  // =========================================================================
  function switchView(view) {
    activeView = view;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === view);
    });
    ['bookings', 'schedule', 'cms', 'telegram'].forEach((v) => {
      document.getElementById(`view-${v}`).hidden = v !== view;
    });
    renderAll();
  }

  // =========================================================================
  // RENDER VIEW 1: BOOKINGS
  // =========================================================================
  function renderBookings() {
    const activeList = state.bookings.filter((b) => b.status !== 'cancelled');
    const newCount = state.bookings.filter((b) => b.status === 'new').length;
    const revSum = activeList.reduce((acc, b) => acc + (Number(b.price) || 0), 0);
    const today = Store.isoDateOffset(0);
    const todayFree = state.slotTimes.filter((t) => Store.getSlotState(state, today, t).status === 'free').length;

    document.getElementById('navNewBadge').textContent = String(newCount);
    document.getElementById('sidebarBrand').textContent = state.studio.brand;
    document.title = `Кабинет владельца — ${state.studio.brand}`;
    const initial = (String(state.studio.brand || 'A').match(/[A-Za-zА-Яа-яЁё0-9]/) || ['A'])[0].toUpperCase();
    document.querySelectorAll('.brand-mark').forEach((el) => {
      el.innerHTML = `<span style="font-family:var(--font-display);font-size:14px;font-weight:500;color:var(--accent);line-height:1;">${esc(initial)}</span>`;
    });

    document.getElementById('kpiGrid').innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Активных записей</span>
        <span class="kpi-value num">${activeList.length}</span>
        <span class="kpi-meta">За ближайшие 7 дней</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Новые заявки</span>
        <span class="kpi-value num ${newCount > 0 ? 'is-accent' : ''}">${newCount}</span>
        <span class="kpi-meta">Ожидают подтверждения</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Ожидаемая выручка</span>
        <span class="kpi-value num">${Store.formatPrice(revSum)}</span>
        <span class="kpi-meta">По подтверждённым и новым</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Свободно сегодня</span>
        <span class="kpi-value num">${todayFree} / ${state.slotTimes.length}</span>
        <span class="kpi-meta">Окон в расписании боксов</span>
      </div>
    `;

    let filtered = state.bookings;
    if (bookingFilter === 'new') filtered = state.bookings.filter((b) => b.status === 'new');
    else if (bookingFilter === 'confirmed') filtered = state.bookings.filter((b) => b.status === 'confirmed');
    else if (bookingFilter === 'in_box') filtered = state.bookings.filter((b) => b.status === 'in_box');
    else if (bookingFilter === 'closed') filtered = state.bookings.filter((b) => ['done', 'cancelled'].includes(b.status));

    const listEl = document.getElementById('bookingsList');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="padding: 32px 20px; color: var(--ink-3); text-align: center;">В этой вкладке записей пока нет.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((b) => {
        const sm = STATUS_META[b.status] || STATUS_META.new;
        return `
          <div class="booking-row">
            <div>
              <div class="mono" style="font-size: 13px; font-weight: 600;">${esc(Store.formatDateHuman(b.date))}</div>
              <div class="mono" style="font-size: 13px; color: var(--accent);">${esc(b.time)} · #${esc(b.id)}</div>
              <div style="margin-top: 6px;"><span class="status-badge ${sm.cls}">${sm.label}</span></div>
            </div>

            <div>
              <div style="font-size: 15px; font-weight: 600;">${esc(b.carModel)}</div>
              <div style="font-size: 13px; color: var(--ink-2);">${esc(b.serviceName)}</div>
              <div style="font-size: 12px; color: var(--ink-3); margin-top: 2px;">
                ${esc(b.carClassLabel)} · ${b.finish === 'satin' ? 'Сатин Stealth' : 'Глянец PPF'}${b.comment ? ` · ${esc(b.comment)}` : ''}
              </div>
            </div>

            <div>
              <div style="font-weight: 500;">${esc(b.clientName)}</div>
              <div class="mono" style="font-size: 12.5px; color: var(--ink-2);">${esc(b.contact)}</div>
              <div style="font-size: 11.5px; color: var(--ink-3); margin-top: 2px;">${esc(b.source || 'Онлайн-сайт')}</div>
            </div>

            <div class="mono" style="font-size: 15px; font-weight: 600;">${Store.formatPrice(b.price)}</div>

            <div class="row-actions">
              ${b.status === 'new' ? `<button type="button" class="btn btn-ok btn-sm" data-set-status="${b.id}:confirmed">Подтвердить</button>` : ''}
              ${b.status === 'confirmed' ? `<button type="button" class="btn btn-ok btn-sm" data-set-status="${b.id}:in_box">В бокс</button>` : ''}
              ${b.status === 'in_box' ? `<button type="button" class="btn btn-ghost btn-sm" data-set-status="${b.id}:done">Готово</button>` : ''}
              ${b.status !== 'cancelled' && b.status !== 'done' ? `<button type="button" class="btn btn-danger btn-sm" data-set-status="${b.id}:cancelled">Отменить</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-set-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [id, nextStatus] = btn.dataset.setStatus.split(':');
        state = Store.updateState((s) => {
          const item = s.bookings.find((b) => b.id === id);
          if (item) item.status = nextStatus;
          return s;
        });
        toast(
          nextStatus === 'cancelled'
            ? 'Запись отменена — окно снова свободно на клиентском сайте'
            : `Статус обновлён: ${STATUS_META[nextStatus]?.label || nextStatus}`
        );
        renderAll();
      });
    });
  }

  // =========================================================================
  // RENDER VIEW 2: SCHEDULE & SLOTS
  // =========================================================================
  function renderSchedule() {
    const timesBar = document.getElementById('slotTimesBar');
    timesBar.innerHTML = state.slotTimes
      .map(
        (t) => `
        <span style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:7px;background:var(--surface-2);border:1px solid var(--line-strong);font-size:12.5px;" class="mono">
          ${esc(t)}
          ${state.slotTimes.length > 1 ? `<button type="button" data-del-time="${esc(t)}" style="background:none;border:none;color:var(--ink-3);cursor:pointer;padding:0 2px;font-size:14px;" title="Удалить время">×</button>` : ''}
        </span>
      `
      )
      .join('');

    timesBar.querySelectorAll('[data-del-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tm = btn.dataset.delTime;
        state = Store.updateState((s) => {
          s.slotTimes = s.slotTimes.filter((x) => x !== tm);
          return s;
        });
        toast(`Окно ${tm} удалено из сетки сайта`);
        renderAll();
      });
    });

    const days = Store.getUpcomingDays(7);
    const grid = document.getElementById('scheduleGrid');

    grid.innerHTML = days
      .map((d) => {
        const isClosed = state.closedDays.includes(d.iso);
        return `
          <div class="day-card">
            <div class="day-card-head">
              <div>
                <div style="font-weight: 600;">${esc(Store.formatDateHuman(d.iso))}</div>
                <div style="font-size: 12px; color: ${isClosed ? '#f3a19e' : 'var(--ink-3)'};">${isClosed ? 'День закрыт (выходной)' : 'Приёмка открыта'}</div>
              </div>
              <button type="button" class="btn btn-sm ${isClosed ? 'btn-ok' : 'btn-ghost'}" data-toggle-day="${d.iso}">
                ${isClosed ? 'Открыть' : 'Выходной'}
              </button>
            </div>

            <div class="day-card-slots">
              ${state.slotTimes
                .map((tm) => {
                  const info = Store.getSlotState(state, d.iso, tm);
                  if (info.status === 'booked') {
                    return `
                      <button type="button" class="admin-slot-btn is-booked" data-jump-booking="1">
                        <span class="mono" style="font-weight: 600;">${tm}</span>
                        <span style="font-size: 12px; color: var(--accent); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${esc(info.booking.carModel)}</span>
                      </button>
                    `;
                  }
                  if (info.status === 'closed_day') {
                    return `
                      <div class="admin-slot-btn is-blocked" style="opacity: 0.55; cursor: default;">
                        <span class="mono">${tm}</span>
                        <span style="font-size: 12px;">Выходной</span>
                      </div>
                    `;
                  }
                  const blocked = info.status === 'blocked';
                  return `
                    <button type="button" class="admin-slot-btn ${blocked ? 'is-blocked' : 'is-free'}" data-toggle-slot="${d.iso}|${tm}">
                      <span class="mono" style="font-weight: 600;">${tm}</span>
                      <span style="font-size: 12px;">${blocked ? 'Закрыто · открыть' : 'Свободно · закрыть'}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-toggle-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dayIso = btn.dataset.toggleDay;
        state = Store.updateState((s) => {
          if (s.closedDays.includes(dayIso)) {
            s.closedDays = s.closedDays.filter((x) => x !== dayIso);
          } else {
            s.closedDays.push(dayIso);
          }
          return s;
        });
        toast('Расписание обновлено на клиентском сайте');
        renderAll();
      });
    });

    grid.querySelectorAll('[data-toggle-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggleSlot;
        state = Store.updateState((s) => {
          if (s.blockedSlots.includes(key)) {
            s.blockedSlots = s.blockedSlots.filter((x) => x !== key);
          } else {
            s.blockedSlots.push(key);
          }
          return s;
        });
        toast('Слот обновлён — изменения сразу видны на сайте');
        renderAll();
      });
    });

    grid.querySelectorAll('[data-jump-booking]').forEach((btn) => {
      btn.addEventListener('click', () => switchView('bookings'));
    });
  }

  // =========================================================================
  // RENDER VIEW 3: CMS (STUDIO + SERVICES)
  // =========================================================================
  function renderCms() {
    const st = state.studio;
    document.getElementById('cmsBrand').value = st.brand || '';
    document.getElementById('cmsSubtitle').value = st.subtitle || '';
    document.getElementById('cmsCity').value = st.city || '';
    document.getElementById('cmsAddress').value = st.address || '';
    document.getElementById('cmsPhone').value = st.phone || '';
    document.getElementById('cmsTelegram').value = st.telegram || '';
    document.getElementById('cmsSchedule').value = st.schedule || '';
    document.getElementById('cmsWarranty').value = st.warrantyYears || 7;

    const list = document.getElementById('cmsServicesList');
    list.innerHTML = state.services
      .map(
        (srv, idx) => `
        <div class="service-edit-row" data-srv-idx="${idx}">
          <div style="display:flex;align-items:center;height:40px;">
            <input type="checkbox" class="srv-enabled" ${srv.enabled !== false ? 'checked' : ''} title="Показывать на сайте" style="width:18px;height:18px;accent-color:var(--accent);" />
          </div>
          <div class="field">
            <label>Услуга #${idx + 1}</label>
            <input type="text" class="srv-name" value="${esc(srv.name)}" />
          </div>
          <div class="field">
            <label>Цена от (₽)</label>
            <input type="number" class="srv-price mono" value="${Number(srv.price) || 0}" step="500" />
          </div>
          <div class="field">
            <label>Срок работы</label>
            <input type="text" class="srv-dur" value="${esc(srv.duration)}" />
          </div>
        </div>
      `
      )
      .join('');
  }

  function initCmsSave() {
    document.getElementById('saveCmsBtn').addEventListener('click', () => {
      const rows = document.querySelectorAll('#cmsServicesList .service-edit-row');
      state = Store.updateState((s) => {
        s.studio.brand = document.getElementById('cmsBrand').value.trim() || 'ATELIER PPF';
        s.studio.subtitle = document.getElementById('cmsSubtitle').value.trim();
        s.studio.city = document.getElementById('cmsCity').value.trim();
        s.studio.address = document.getElementById('cmsAddress').value.trim();
        s.studio.phone = document.getElementById('cmsPhone').value.trim();
        s.studio.telegram = document.getElementById('cmsTelegram').value.trim();
        s.studio.schedule = document.getElementById('cmsSchedule').value.trim();
        s.studio.warrantyYears = Math.max(1, Number(document.getElementById('cmsWarranty').value) || 7);

        rows.forEach((row) => {
          const idx = Number(row.dataset.srvIdx);
          if (!s.services[idx]) return;
          s.services[idx].enabled = row.querySelector('.srv-enabled').checked;
          const nextName = row.querySelector('.srv-name').value.trim();
          if (nextName && nextName !== s.services[idx].name) {
            s.services[idx].name = nextName;
            const words = nextName.split(/\s+/);
            let compact = '';
            for (const w of words) {
              if ((compact + ' ' + w).trim().length > 24) break;
              compact = (compact + ' ' + w).trim();
            }
            s.services[idx].short = compact || nextName.slice(0, 24);
          }
          s.services[idx].price = Math.max(0, Number(row.querySelector('.srv-price').value) || 0);
          s.services[idx].duration = row.querySelector('.srv-dur').value.trim() || s.services[idx].duration;
        });
        return s;
      });
      toast('Сохранено — откройте клиентский сайт, там уже новые данные!');
      renderAll();
    });
  }

  // =========================================================================
  // RENDER VIEW 4: TELEGRAM NOTIFICATIONS
  // =========================================================================
  function renderTelegram() {
    const feed = document.getElementById('tgFeedList');
    const items = state.tgNotifications || [];
    if (items.length === 0) {
      feed.innerHTML = `<div style="color: var(--ink-3);">Уведомлений пока нет. Оформите тестовую запись на сайте клиента.</div>`;
      return;
    }
    feed.innerHTML = items
      .map(
        (n) => `
        <div class="tg-msg">
          <div>
            <div style="font-size: 12px; color: var(--accent); margin-bottom: 4px;" class="mono">@atelier_booking_bot → Владельцу студии</div>
            <div style="font-size: 13.5px; color: var(--ink);">${esc(n.text)}</div>
          </div>
          <span class="mono" style="font-size: 11.5px; color: var(--ink-3); white-space: nowrap;">${formatTimeAgo(n.at)}</span>
        </div>
      `
      )
      .join('');
  }

  // =========================================================================
  // MANUAL BOOKING MODAL
  // =========================================================================
  function populateManualModal() {
    const days = Store.getUpcomingDays(7);
    const dateSel = document.getElementById('manDate');
    dateSel.innerHTML = days.map((d) => `<option value="${d.iso}">${esc(Store.formatDateHuman(d.iso))}</option>`).join('');

    const srvSel = document.getElementById('manService');
    srvSel.innerHTML = state.services.map((s) => `<option value="${esc(s.id)}">${esc(s.short || s.name)}</option>`).join('');

    const clsSel = document.getElementById('manClass');
    clsSel.innerHTML = Store.CAR_CLASSES.map((c) => `<option value="${c.id}">${esc(c.label)}</option>`).join('');

    const refreshTimes = () => {
      const d = dateSel.value;
      const free = state.slotTimes.filter((t) => Store.getSlotState(state, d, t).status === 'free');
      const timeSel = document.getElementById('manTime');
      if (free.length === 0) {
        timeSel.innerHTML = `<option value="">Нет свободных окон</option>`;
      } else {
        timeSel.innerHTML = free.map((t) => `<option value="${t}">${t}</option>`).join('');
      }
    };
    dateSel.onchange = refreshTimes;
    refreshTimes();
  }

  function initManualModal() {
    const modal = document.getElementById('manualModal');
    const err = document.getElementById('manualError');

    document.getElementById('openManualModalBtn').addEventListener('click', () => {
      err.hidden = true;
      populateManualModal();
      modal.hidden = false;
    });

    const close = () => {
      modal.hidden = true;
    };
    document.getElementById('closeManualModalBtn').addEventListener('click', close);
    document.getElementById('cancelManualBtn').addEventListener('click', close);

    document.getElementById('manualBookingForm').addEventListener('submit', (e) => {
      e.preventDefault();
      err.hidden = true;
      const date = document.getElementById('manDate').value;
      const time = document.getElementById('manTime').value;
      if (!time) {
        err.textContent = 'На выбранную дату нет свободных окон.';
        err.hidden = false;
        return;
      }
      try {
        const res = Store.createBooking({
          date,
          time,
          serviceId: document.getElementById('manService').value,
          carClass: document.getElementById('manClass').value,
          carModel: document.getElementById('manCar').value,
          clientName: document.getElementById('manClient').value,
          contact: document.getElementById('manContact').value,
          status: 'confirmed',
          source: 'Внесено мастером',
        });
        state = res.state;
        document.getElementById('manCar').value = '';
        document.getElementById('manClient').value = '';
        document.getElementById('manContact').value = '';
        close();
        toast('Запись добавлена — слот закрыт на сайте');
        renderAll();
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
      }
    });
  }

  function renderAll() {
    renderBookings();
    if (activeView === 'schedule') renderSchedule();
    if (activeView === 'cms') renderCms();
    if (activeView === 'telegram') renderTelegram();
  }

  // Global bindings
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.querySelectorAll('[data-bfilter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      bookingFilter = btn.dataset.bfilter;
      document.querySelectorAll('[data-bfilter]').forEach((b) => b.classList.toggle('is-active', b.dataset.bfilter === bookingFilter));
      renderBookings();
    });
  });

  document.getElementById('addSlotTimeBtn').addEventListener('click', () => {
    const val = document.getElementById('newSlotTimeInput').value.trim();
    if (!val) return;
    if (state.slotTimes.includes(val)) {
      toast('Такое время уже есть в расписании', false);
      return;
    }
    state = Store.updateState((s) => {
      s.slotTimes = [...s.slotTimes, val].sort();
      return s;
    });
    toast(`Добавлено окно ${val} — уже доступно на клиентском сайте`);
    renderAll();
  });

  document.getElementById('resetDemoBtn').addEventListener('click', () => {
    state = Store.resetDemoState();
    toast('Демо-данные сброшены к исходным');
    renderAll();
  });

  Store.subscribe((next) => {
    state = next;
    if (Store.isOwnerAuthed()) renderAll();
  });

  initCmsSave();
  initManualModal();
  initAuth();
})();
