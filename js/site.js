(function () {
  const Store = window.AtelierStore;
  let state = Store.loadState();

  const ui = {
    finishMode: 'gloss', // 'gloss' | 'satin'
    loupeOn: false,
    splitPct: 52,
    selectedClass: 'suv',
    selectedServiceId: state.services.find((s) => s.enabled)?.id || 'ppf_front',
    selectedDate: Store.isoDateOffset(0),
    selectedTime: '',
    bookingFinish: 'gloss',
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pluralWindows(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return `${n} окно`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} окна`;
    return `${n} окон`;
  }

  function getEnabledServices() {
    const list = state.services.filter((s) => s.enabled !== false);
    return list.length ? list : state.services;
  }

  function ensureValidSelection() {
    const enabled = getEnabledServices();
    if (!enabled.some((s) => s.id === ui.selectedServiceId)) {
      ui.selectedServiceId = enabled[0].id;
    }

    const days = Store.getUpcomingDays(7);
    if (!days.some((d) => d.iso === ui.selectedDate)) {
      ui.selectedDate = days[0].iso;
    }

    const freeOnCurrent = state.slotTimes.filter((t) => Store.getSlotState(state, ui.selectedDate, t).status === 'free');
    if (freeOnCurrent.length === 0) {
      for (const d of days) {
        const free = state.slotTimes.filter((t) => Store.getSlotState(state, d.iso, t).status === 'free');
        if (free.length > 0) {
          ui.selectedDate = d.iso;
          ui.selectedTime = free[0];
          return;
        }
      }
      ui.selectedTime = '';
      return;
    }

    if (!freeOnCurrent.includes(ui.selectedTime)) {
      ui.selectedTime = freeOnCurrent[0];
    }
  }

  // =========================================================================
  // BIND STUDIO BRAND & LIVE HEADER / HERO AVAILABILITY
  // =========================================================================
  function renderStudioMeta() {
    const st = state.studio;
    document.title = `${st.brand} — Антигравийная защита и онлайн-запись`;

    const initial = (String(st.brand || 'A').match(/[A-Za-zА-Яа-яЁё0-9]/) || ['A'])[0].toUpperCase();
    document.querySelectorAll('.brand-mark').forEach((el) => {
      el.innerHTML = `<span style="font-family:var(--font-display);font-size:14px;font-weight:500;line-height:1;letter-spacing:-0.02em;">${esc(initial)}</span>`;
    });

    document.querySelectorAll('[data-bind="brand"]').forEach((el) => (el.textContent = st.brand));
    document.querySelectorAll('[data-bind="subtitle"]').forEach((el) => (el.textContent = st.subtitle));
    document.querySelectorAll('[data-bind="address"]').forEach((el) => (el.textContent = `${st.city ? st.city + ', ' : ''}${st.address}`));
    document.querySelectorAll('[data-bind="phone"]').forEach((el) => (el.textContent = st.phone));
    document.querySelectorAll('[data-bind="telegram"]').forEach((el) => (el.textContent = st.telegram));
    document.querySelectorAll('[data-bind="schedule"]').forEach((el) => (el.textContent = st.schedule));
    document.querySelectorAll('[data-bind="warranty"]').forEach((el) => (el.textContent = `${st.warrantyYears} лет`));
    document.querySelectorAll('[data-bind="warrantyBig"]').forEach((el) => (el.textContent = `${st.warrantyYears} лет`));
    document.querySelectorAll('[data-bind="boxesBig"]').forEach((el) => (el.textContent = `${st.boxesCount} бокса`));

    const activeNew = state.bookings.filter((b) => b.status === 'new').length;
    const badge = document.getElementById('headerNewCount');
    if (badge) {
      badge.textContent = activeNew > 0 ? String(activeNew) : String(state.bookings.filter((b) => b.status !== 'cancelled').length);
    }

    const today = Store.isoDateOffset(0);
    const todayFree = state.slotTimes.filter((t) => Store.getSlotState(state, today, t).status === 'free').length;
    const availEl = document.getElementById('heroAvailabilityText');
    if (availEl) {
      if (todayFree > 0) {
        availEl.textContent = `Сегодня свободно ${pluralWindows(todayFree)} · Онлайн-запись открыта`;
      } else {
        const tmr = Store.isoDateOffset(1);
        const tmrFree = state.slotTimes.filter((t) => Store.getSlotState(state, tmr, t).status === 'free').length;
        availEl.textContent =
          tmrFree > 0
            ? `Сегодня боксы заняты · На завтра свободно ${pluralWindows(tmrFree)}`
            : `Онлайн-запись открыта на ближайшие дни`;
      }
    }
  }

  // =========================================================================
  // INTERACTIVE MACRO BEFORE / AFTER PPF STAGE + 2.2x LOUPE
  // =========================================================================
  function initComparisonStage() {
    const stage = document.getElementById('compareStage');
    const imgBefore = document.getElementById('imgBefore');
    const imgAfter = document.getElementById('imgAfter');
    const afterTitle = document.getElementById('afterBadgeTitle');
    const afterSub = document.getElementById('afterBadgeSub');
    const loupeBtn = document.getElementById('loupeToggleBtn');
    const loupe = document.getElementById('macroLoupe');
    const loupeBefore = document.getElementById('loupeBefore');
    const loupeAfter = document.getElementById('loupeAfter');
    const loupeSplit = document.getElementById('loupeSplit');

    let dragging = false;

    function setSplit(pct) {
      ui.splitPct = Math.max(4, Math.min(96, pct));
      stage.style.setProperty('--split', `${ui.splitPct}%`);
    }

    function updateSplitFromClientX(clientX) {
      const rect = stage.getBoundingClientRect();
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setSplit(pct);
    }

    function syncLoupeImages() {
      const beforeSrc = imgBefore.getAttribute('src');
      const afterSrc = imgAfter.getAttribute('src');
      loupeBefore.style.backgroundImage = `url("${beforeSrc}")`;
      loupeAfter.style.backgroundImage = `url("${afterSrc}")`;
    }

    function updateLoupe(clientX, clientY) {
      if (!ui.loupeOn) return;
      const rect = stage.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
        loupe.classList.remove('is-visible');
        return;
      }

      const zoom = 2.2;
      const loupeW = 196;
      const loupeH = 196;
      const bgW = rect.width * zoom;
      const bgH = rect.height * zoom;
      const bgX = -(x * zoom - loupeW / 2);
      const bgY = -(y * zoom - loupeH / 2);

      loupe.style.left = `${x}px`;
      loupe.style.top = `${y}px`;
      loupe.classList.add('is-visible');

      loupeBefore.style.backgroundSize = `${bgW}px ${bgH}px`;
      loupeBefore.style.backgroundPosition = `${bgX}px ${bgY}px`;
      loupeAfter.style.backgroundSize = `${bgW}px ${bgH}px`;
      loupeAfter.style.backgroundPosition = `${bgX}px ${bgY}px`;

      // Compute exact divider line inside zoomed loupe
      const splitPx = (ui.splitPct / 100) * rect.width;
      const dividerInLoupe = (splitPx - x) * zoom + loupeW / 2;
      const clampedClip = Math.max(0, Math.min(loupeW, dividerInLoupe));
      loupeAfter.style.clipPath = `inset(0 0 0 ${clampedClip}px)`;

      if (dividerInLoupe > 2 && dividerInLoupe < loupeW - 2) {
        loupeSplit.style.display = 'block';
        loupeSplit.style.left = `${dividerInLoupe}px`;
      } else {
        loupeSplit.style.display = 'none';
      }
    }

    stage.addEventListener('pointerdown', (e) => {
      dragging = true;
      stage.setPointerCapture(e.pointerId);
      updateSplitFromClientX(e.clientX);
      updateLoupe(e.clientX, e.clientY);
    });

    stage.addEventListener('pointermove', (e) => {
      if (dragging) updateSplitFromClientX(e.clientX);
      if (ui.loupeOn) updateLoupe(e.clientX, e.clientY);
    });

    const stopDrag = () => {
      dragging = false;
    };
    stage.addEventListener('pointerup', stopDrag);
    stage.addEventListener('pointercancel', stopDrag);
    stage.addEventListener('pointerleave', () => {
      loupe.classList.remove('is-visible');
    });

    document.querySelectorAll('[data-finish-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.finishMode;
        ui.finishMode = mode;
        document.querySelectorAll('[data-finish-mode]').forEach((b) => {
          const active = b.dataset.finishMode === mode;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        if (mode === 'satin') {
          imgAfter.setAttribute('src', './assets/panel-satin.jpg');
          afterTitle.textContent = 'Под сатином · Stealth PPF 190 мкм';
          afterSub.textContent = 'Бархатный заводской мат и защита';
        } else {
          imgAfter.setAttribute('src', './assets/panel-gloss.jpg');
          afterTitle.textContent = 'Под глянцем · PPF 190 мкм';
          afterSub.textContent = 'Оптическая глубина и гидрофоб';
        }
        syncLoupeImages();
      });
    });

    loupeBtn.addEventListener('click', () => {
      ui.loupeOn = !ui.loupeOn;
      loupeBtn.classList.toggle('is-active', ui.loupeOn);
      loupeBtn.setAttribute('aria-pressed', String(ui.loupeOn));
      if (!ui.loupeOn) loupe.classList.remove('is-visible');
    });

    document.querySelectorAll('[data-split-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setSplit(Number(btn.dataset.splitPreset));
      });
    });

    syncLoupeImages();
  }

  // =========================================================================
  // LAYERS INTERACTION
  // =========================================================================
  function initLayerStack() {
    const items = document.querySelectorAll('#layerStack .layer-item');
    items.forEach((btn) => {
      btn.addEventListener('click', () => {
        items.forEach((el) => el.classList.remove('is-active'));
        btn.classList.add('is-active');
      });
    });
  }

  // =========================================================================
  // SERVICES & PRICING SECTION
  // =========================================================================
  function renderServicesSection() {
    const tabsEl = document.getElementById('priceClassTabs');
    tabsEl.innerHTML = Store.CAR_CLASSES.map(
      (c) =>
        `<button type="button" class="class-tab ${ui.selectedClass === c.id ? 'is-active' : ''}" data-price-class="${c.id}" role="tab" aria-selected="${ui.selectedClass === c.id}">${esc(c.label)}</button>`
    ).join('');

    tabsEl.querySelectorAll('[data-price-class]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedClass = btn.dataset.priceClass;
        renderServicesSection();
        renderBookingSection();
      });
    });

    const listEl = document.getElementById('servicesList');
    const services = getEnabledServices();
    listEl.innerHTML = services
      .map((s, idx) => {
        const price = Store.calcServicePrice(s, ui.selectedClass);
        return `
          <div class="service-row">
            <span class="service-num">0${idx + 1}</span>
            <div>
              <div class="service-title-line">
                <span class="service-name">${esc(s.name)}</span>
                ${s.tag ? `<span class="service-tag">${esc(s.tag)}</span>` : ''}
              </div>
              <div class="service-desc">${esc(s.desc)}</div>
            </div>
            <div class="service-dur">${esc(s.duration)}</div>
            <div class="service-price num">от ${Store.formatPrice(price)}</div>
            <div class="service-action">
              <button type="button" class="btn btn-dark btn-sm" data-pick-service="${esc(s.id)}" style="width: 100%;">Выбрать окно</button>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-pick-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedServiceId = btn.dataset.pickService;
        if (ui.selectedServiceId === 'ppf_satin') ui.bookingFinish = 'satin';
        renderBookingSection();
        document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  // =========================================================================
  // LIVE BOOKING CONFIGURATOR
  // =========================================================================
  function renderBookingSection() {
    ensureValidSelection();

    // Car classes
    const clsGrid = document.getElementById('bookClassGrid');
    clsGrid.innerHTML = Store.CAR_CLASSES.map(
      (c) => `
        <button type="button" class="choice-card ${ui.selectedClass === c.id ? 'is-selected' : ''}" data-book-class="${c.id}">
          <span class="choice-title">${esc(c.label)}</span>
          <span class="choice-sub">${esc(c.note)}</span>
        </button>
      `
    ).join('');
    clsGrid.querySelectorAll('[data-book-class]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedClass = btn.dataset.bookClass;
        renderServicesSection();
        renderBookingSection();
      });
    });

    // Services
    const srvGrid = document.getElementById('bookServiceGrid');
    const services = getEnabledServices();
    srvGrid.innerHTML = services
      .map((s) => {
        const price = Store.calcServicePrice(s, ui.selectedClass);
        return `
          <button type="button" class="choice-card ${ui.selectedServiceId === s.id ? 'is-selected' : ''}" data-book-service="${esc(s.id)}">
            <span class="choice-title">${esc(s.short || s.name)}</span>
            <span class="choice-sub">${esc(s.duration)}</span>
            <span class="choice-price">от ${Store.formatPrice(price)}</span>
          </button>
        `;
      })
      .join('');
    srvGrid.querySelectorAll('[data-book-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedServiceId = btn.dataset.bookService;
        if (ui.selectedServiceId === 'ppf_satin') ui.bookingFinish = 'satin';
        renderBookingSection();
      });
    });

    // Finish toggle buttons
    document.querySelectorAll('[data-book-finish]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.bookFinish === ui.bookingFinish);
    });

    // 7-Day strip
    const days = Store.getUpcomingDays(7);
    const dayStrip = document.getElementById('bookDayStrip');
    dayStrip.innerHTML = days
      .map((d) => {
        const isClosed = state.closedDays.includes(d.iso);
        const freeCount = isClosed
          ? 0
          : state.slotTimes.filter((t) => Store.getSlotState(state, d.iso, t).status === 'free').length;
        const selected = ui.selectedDate === d.iso;
        return `
          <button type="button" class="day-btn ${selected ? 'is-selected' : ''}" data-book-day="${d.iso}" ${freeCount === 0 ? 'disabled' : ''}>
            <span class="day-w">${esc(d.weekday)}</span>
            <span class="day-n">${d.dayNum}</span>
            <span class="day-s ${freeCount === 0 ? 'is-zero' : ''}">${isClosed ? 'Вых.' : freeCount > 0 ? `${freeCount} своб.` : 'Занято'}</span>
          </button>
        `;
      })
      .join('');
    dayStrip.querySelectorAll('[data-book-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedDate = btn.dataset.bookDay;
        ui.selectedTime = '';
        renderBookingSection();
      });
    });

    document.getElementById('selectedDateHint').textContent = Store.formatDateHuman(ui.selectedDate);

    // Time slots
    const slotGrid = document.getElementById('bookSlotGrid');
    slotGrid.innerHTML = state.slotTimes
      .map((time) => {
        const info = Store.getSlotState(state, ui.selectedDate, time);
        const isFree = info.status === 'free';
        const selected = isFree && ui.selectedTime === time;
        return `
          <button type="button" class="slot-btn ${selected ? 'is-selected' : ''}" data-book-time="${time}" ${isFree ? '' : 'disabled'}>
            <span class="slot-time">${time}</span>
            <span class="slot-state">${isFree ? (selected ? 'Выбрано' : 'Свободно') : esc(info.label)}</span>
          </button>
        `;
      })
      .join('');
    slotGrid.querySelectorAll('[data-book-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedTime = btn.dataset.bookTime;
        renderBookingSection();
      });
    });

    // Summary receipt
    const curSrv = services.find((s) => s.id === ui.selectedServiceId) || services[0];
    const curCls = Store.CAR_CLASSES.find((c) => c.id === ui.selectedClass) || Store.CAR_CLASSES[0];
    const estPrice = Store.calcServicePrice(curSrv, curCls.id);

    document.getElementById('sumService').textContent = curSrv.short || curSrv.name;
    document.getElementById('sumClass').textContent = curCls.label;
    document.getElementById('sumFinish').textContent = ui.bookingFinish === 'satin' ? 'Сатин Stealth PPF' : 'Глянец PPF';
    document.getElementById('sumSlot').textContent = ui.selectedTime
      ? `${Store.formatDateHuman(ui.selectedDate)}, ${ui.selectedTime}`
      : 'Нет свободных окон';
    document.getElementById('sumDuration').textContent = curSrv.duration;
    document.getElementById('sumPrice').textContent = `от ${Store.formatPrice(estPrice)}`;

    const statusLbl = document.getElementById('summaryStatusLabel');
    statusLbl.textContent = ui.selectedTime ? 'Слот свободен' : 'Выберите дату';
    document.getElementById('submitBookingBtn').disabled = !ui.selectedTime;
  }

  function initBookingForm() {
    document.querySelectorAll('[data-book-finish]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.bookingFinish = btn.dataset.bookFinish;
        renderBookingSection();
      });
    });

    const submitBtn = document.getElementById('submitBookingBtn');
    const errBox = document.getElementById('bookingError');
    const formPanel = document.getElementById('bookingFormPanel');
    const successPanel = document.getElementById('bookingSuccessPanel');
    const summaryCard = document.getElementById('bookingSummaryCard');

    submitBtn.addEventListener('click', () => {
      errBox.hidden = true;
      const carModel = document.getElementById('bookCarModel').value.trim();
      const clientName = document.getElementById('bookClientName').value.trim();
      const contact = document.getElementById('bookContact').value.trim();
      const comment = document.getElementById('bookComment').value.trim();

      if (!ui.selectedDate || !ui.selectedTime) {
        errBox.textContent = 'Выберите свободную дату и время в боксе.';
        errBox.hidden = false;
        return;
      }
      if (!carModel) {
        errBox.textContent = 'Укажите марку и модель автомобиля (например, BMW X5).';
        errBox.hidden = false;
        document.getElementById('bookCarModel').focus();
        return;
      }
      if (!clientName) {
        errBox.textContent = 'Укажите ваше имя.';
        errBox.hidden = false;
        document.getElementById('bookClientName').focus();
        return;
      }
      if (!contact) {
        errBox.textContent = 'Укажите телефон или @telegram для подтверждения записи.';
        errBox.hidden = false;
        document.getElementById('bookContact').focus();
        return;
      }

      try {
        const res = Store.createBooking({
          date: ui.selectedDate,
          time: ui.selectedTime,
          serviceId: ui.selectedServiceId,
          carClass: ui.selectedClass,
          carModel,
          finish: ui.bookingFinish,
          clientName,
          contact,
          comment,
          source: 'Онлайн-сайт',
        });
        state = res.state;
        const b = res.booking;

        document.getElementById('confirmedCode').textContent = `#${b.id}`;
        document.getElementById('confirmedHeadline').textContent = `${b.carModel} — окно забронировано`;
        document.getElementById('confirmedDetails').innerHTML = `
          <div class="summary-row"><span class="summary-k">Дата и время</span><span class="summary-v mono">${esc(Store.formatDateHuman(b.date))}, ${esc(b.time)}</span></div>
          <div class="summary-row"><span class="summary-k">Услуга</span><span class="summary-v">${esc(b.serviceName)}</span></div>
          <div class="summary-row"><span class="summary-k">Клиент</span><span class="summary-v">${esc(b.clientName)} · <span class="mono">${esc(b.contact)}</span></span></div>
          <div class="summary-row"><span class="summary-k">Ориентировочно</span><span class="summary-v mono">от ${Store.formatPrice(b.price)}</span></div>
        `;

        formPanel.hidden = true;
        summaryCard.hidden = true;
        successPanel.hidden = false;
        document.getElementById('bookingLayout').style.gridTemplateColumns = '1fr';

        renderStudioMeta();
        renderBookingSection();
        successPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) {
        errBox.textContent = err.message || 'Не удалось оформить запись.';
        errBox.hidden = false;
      }
    });

    document.getElementById('bookAnotherBtn').addEventListener('click', () => {
      document.getElementById('bookCarModel').value = '';
      document.getElementById('bookClientName').value = '';
      document.getElementById('bookContact').value = '';
      document.getElementById('bookComment').value = '';
      formPanel.hidden = false;
      summaryCard.hidden = false;
      successPanel.hidden = true;
      document.getElementById('bookingLayout').style.gridTemplateColumns = '';
      renderBookingSection();
    });
  }

  // =========================================================================
  // SUBTLE PREMIUM GSAP MOTION (unslop + motion-design compliant)
  // =========================================================================
  function initMotion() {
    if (typeof window.gsap === 'undefined') return;
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const gsap = window.gsap;
    if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

    // Hero entrance — single quiet decelerated settle
    gsap.from('[data-reveal] > *', {
      y: 18,
      opacity: 0,
      duration: 0.65,
      stagger: 0.08,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
    });

    gsap.from('[data-reveal-car]', {
      x: 24,
      opacity: 0,
      duration: 0.85,
      delay: 0.12,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
    });
  }

  // Live sync whenever Owner Cabinet modifies slots/prices/studio name!
  Store.subscribe((next) => {
    state = next;
    renderStudioMeta();
    renderServicesSection();
    renderBookingSection();
  });

  renderStudioMeta();
  initComparisonStage();
  initLayerStack();
  renderServicesSection();
  renderBookingSection();
  initBookingForm();
  initMotion();
})();
