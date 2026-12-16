(() => {
  'use strict';

  const CARD_SELECTOR = 'div.content blockquote.hover-card';
  const ACTIVE_CLASS = 'is-pointer-active';
  const EXITING_CLASS = 'is-pointer-exiting';
  const POINTER_LAYER_CLASS = 'has-pointer-layer';
  const RELEASE_DELAY = 340;
  const ENTRY_STAGGER = {
    slow: 28,
    fast: 10,
    fastThreshold: 1.5,
  };
  const EXIT_STAGGER = 50;
  const EXIT_TRANSITION_MS = 180;

  if (!document.querySelector(CARD_SELECTOR)) {
    return;
  }

  document.documentElement.classList.add('tracks-card-pointer');

  const activeRecords = new Map();
  const pendingActivations = new Map();
  const exitClassTimers = new Map();
  const activationOrder = [];

  let pointerPosition = null;
  let currentCard = null;
  let lastScroll = { x: window.scrollX, y: window.scrollY };
  let lastScrollAt = performance.now();
  let lastPointerMoveAt = null;
  let exitTimer = null;
  let nextActivationAt = 0;

  function containsPoint(rect, point) {
    return (
      point.x >= rect.left &&
      point.x <= rect.right &&
      point.y >= rect.top &&
      point.y <= rect.bottom
    );
  }

  function segmentEntry(rect, start, end) {
    let entry = 0;
    let exit = 1;

    for (const [origin, destination, minimum, maximum] of [
      [start.x, end.x, rect.left, rect.right],
      [start.y, end.y, rect.top, rect.bottom],
    ]) {
      const delta = destination - origin;

      if (delta === 0) {
        if (origin < minimum || origin > maximum) {
          return null;
        }
        continue;
      }

      const first = (minimum - origin) / delta;
      const second = (maximum - origin) / delta;
      entry = Math.max(entry, Math.min(first, second));
      exit = Math.min(exit, Math.max(first, second));

      if (entry > exit) {
        return null;
      }
    }

    return entry;
  }

  function crossedCards(start, end, rectOffset = { x: 0, y: 0 }) {
    return Array.from(document.querySelectorAll(CARD_SELECTOR))
      .map((card) => {
        const bounds = card.getBoundingClientRect();
        const rect = {
          left: bounds.left + rectOffset.x,
          right: bounds.right + rectOffset.x,
          top: bounds.top + rectOffset.y,
          bottom: bounds.bottom + rectOffset.y,
        };

        if (containsPoint(rect, start)) {
          return null;
        }

        const entry = segmentEntry(rect, start, end);
        return entry === null ? null : { card, entry };
      })
      .filter(Boolean)
      .sort((a, b) => a.entry - b.entry)
      .map(({ card }) => card);
  }

  function cardAtPoint(point) {
    return (
      Array.from(document.querySelectorAll(CARD_SELECTOR))
        .reverse()
        .find((card) => containsPoint(card.getBoundingClientRect(), point)) ||
      null
    );
  }

  function flushReleases() {
    if (exitTimer !== null) {
      return;
    }

    const record = activationOrder[0];
    if (!record || !record.ready || record.card === currentCard) {
      return;
    }

    record.card.classList.add(EXITING_CLASS);
    record.card.classList.remove(ACTIVE_CLASS);
    activeRecords.delete(record.card);
    activationOrder.shift();
    const cleanupTimer = window.setTimeout(() => {
      exitClassTimers.delete(record.card);
      record.card.classList.remove(EXITING_CLASS);
    }, EXIT_TRANSITION_MS);
    exitClassTimers.set(record.card, cleanupTimer);

    exitTimer = window.setTimeout(() => {
      exitTimer = null;
      flushReleases();
    }, EXIT_STAGGER);
  }

  function activate(card) {
    if (activeRecords.has(card)) {
      return;
    }

    const cleanupTimer = exitClassTimers.get(card);
    if (cleanupTimer !== undefined) {
      window.clearTimeout(cleanupTimer);
      exitClassTimers.delete(card);
    }

    card.classList.remove(EXITING_CLASS);
    if (
      card === currentCard &&
      card.classList.contains('hover-card--coolors')
    ) {
      card.classList.add(POINTER_LAYER_CLASS);
    }
    card.classList.add(ACTIVE_CLASS);
    const record = { card, ready: false, timer: null };
    activeRecords.set(card, record);
    activationOrder.push(record);
    record.timer = window.setTimeout(() => {
      record.timer = null;
      record.ready = true;
      flushReleases();
    }, RELEASE_DELAY);
  }

  function scheduleActivation(card, stagger) {
    if (activeRecords.has(card) || pendingActivations.has(card)) {
      return;
    }

    const startAt = Math.max(performance.now(), nextActivationAt);
    nextActivationAt = startAt + stagger;
    const delay = Math.max(0, startAt - performance.now());

    if (delay === 0) {
      activate(card);
      return;
    }

    const timer = window.setTimeout(() => {
      pendingActivations.delete(card);
      activate(card);
    }, delay);
    pendingActivations.set(card, timer);
  }

  function updateCurrentCard(nextCard) {
    if (nextCard === currentCard) {
      return;
    }

    const previousCard = currentCard;
    currentCard = nextCard;

    if (previousCard) {
      flushReleases();
    }
  }

  function getEntryStagger(distance, elapsed) {
    const speed = distance / Math.max(elapsed, 1);
    return speed >= ENTRY_STAGGER.fastThreshold
      ? ENTRY_STAGGER.fast
      : ENTRY_STAGGER.slow;
  }

  function processPointerPosition(nextPosition, elapsed) {
    const crossings = pointerPosition
      ? crossedCards(pointerPosition, nextPosition)
      : [];
    const stagger = pointerPosition
      ? getEntryStagger(
          Math.hypot(
            nextPosition.x - pointerPosition.x,
            nextPosition.y - pointerPosition.y
          ),
          elapsed
        )
      : ENTRY_STAGGER.slow;

    pointerPosition = nextPosition;
    const nextCard = cardAtPoint(nextPosition);

    updateCurrentCard(nextCard);
    crossings.forEach((card) => scheduleActivation(card, stagger));
    if (nextCard) {
      scheduleActivation(nextCard, stagger);
    }
  }

  function resetAnimations() {
    pendingActivations.forEach((timer) => window.clearTimeout(timer));
    pendingActivations.clear();
    activeRecords.forEach((record) => {
      if (record.timer !== null) {
        window.clearTimeout(record.timer);
      }
    });
    activeRecords.clear();
    activationOrder.length = 0;
    exitClassTimers.forEach((timer) => window.clearTimeout(timer));
    exitClassTimers.clear();
    if (exitTimer !== null) {
      window.clearTimeout(exitTimer);
      exitTimer = null;
    }

    document.querySelectorAll(CARD_SELECTOR).forEach((card) => {
      card.classList.remove(ACTIVE_CLASS, EXITING_CLASS, POINTER_LAYER_CLASS);
    });

    pointerPosition = null;
    currentCard = null;
    lastScroll = { x: window.scrollX, y: window.scrollY };
    lastScrollAt = performance.now();
    lastPointerMoveAt = null;
    nextActivationAt = 0;
  }

  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') {
        return;
      }

      const elapsed =
        lastPointerMoveAt === null
          ? 0
          : event.timeStamp - lastPointerMoveAt;
      lastPointerMoveAt = event.timeStamp;
      processPointerPosition(
        { x: event.clientX, y: event.clientY },
        elapsed
      );
    },
    { passive: true }
  );

  document.addEventListener('pointerout', (event) => {
    if (event.pointerType === 'touch' || event.relatedTarget !== null) {
      return;
    }

    pointerPosition = null;
    updateCurrentCard(null);
  });

  window.addEventListener(
    'scroll',
    () => {
      const nextScroll = { x: window.scrollX, y: window.scrollY };
      const scrollDelta = {
        x: nextScroll.x - lastScroll.x,
        y: nextScroll.y - lastScroll.y,
      };
      const now = performance.now();
      const elapsed = now - lastScrollAt;

      if (pointerPosition && (scrollDelta.x !== 0 || scrollDelta.y !== 0)) {
        const relativeEnd = {
          x: pointerPosition.x + scrollDelta.x,
          y: pointerPosition.y + scrollDelta.y,
        };
        const crossings = crossedCards(pointerPosition, relativeEnd, scrollDelta);
        const nextCard = cardAtPoint(pointerPosition);
        const stagger = getEntryStagger(
          Math.hypot(scrollDelta.x, scrollDelta.y),
          elapsed
        );

        updateCurrentCard(nextCard);
        crossings.forEach((card) => scheduleActivation(card, stagger));
        if (nextCard) {
          scheduleActivation(nextCard, stagger);
        }
      }

      lastScroll = nextScroll;
      lastScrollAt = now;
    },
    { passive: true }
  );

  window.addEventListener('blur', () => {
    pointerPosition = null;
    updateCurrentCard(null);
  });

  window.addEventListener('pagehide', resetAnimations);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      resetAnimations();
    }
  });
})();
