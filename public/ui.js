// Accessible dialog primitives: focus trap, Escape handling, focus restore.
// Used for both dynamic confirm/alert dialogs and the static admin modals.
import { t } from './lib/i18n.mjs';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

const VARIANT_CLASS = {
  primary: '',
  secondary: 'secondary',
  success: 'success',
  danger: 'danger'
};

function getFocusable(container) {
  return [...container.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
    (el) => !el.hasAttribute('hidden') && el.getClientRects().length > 0
  );
}

// Traps Tab/Shift+Tab inside `container`, handles Escape and restores focus on release.
export function createFocusTrap(container, { onEscape, initialFocus } = {}) {
  const previousFocus = document.activeElement;

  function onKeydown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (onEscape) onEscape();
      return;
    }
    if (e.key !== 'Tab') return;

    const items = getFocusable(container);
    if (!items.length) {
      e.preventDefault();
      if (typeof container.focus === 'function') container.focus();
      return;
    }

    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  document.addEventListener('keydown', onKeydown, true);

  const target = initialFocus || getFocusable(container)[0] || container;
  if (target && typeof target.focus === 'function') target.focus();

  return {
    release() {
      document.removeEventListener('keydown', onKeydown, true);
      if (
        previousFocus &&
        typeof previousFocus.focus === 'function' &&
        document.contains(previousFocus)
      ) {
        previousFocus.focus();
      }
    }
  };
}

let dialogSeq = 0;

// Opens a modal dialog and resolves with the chosen action's value
// (or `dismissValue` when closed with Escape / backdrop click).
export function openModal({ title, message = '', actions = [], dismissValue = null } = {}) {
  dialogSeq += 1;
  const titleId = `kt-dialog-title-${dialogSeq}`;
  const messageId = `kt-dialog-message-${dialogSeq}`;
  const resolvedActions = actions.length
    ? actions
    : [{ label: t('common.ok'), value: true, variant: 'primary', autofocus: true }];

  const overlay = document.createElement('div');
  overlay.className = 'modal';

  const card = document.createElement('div');
  card.className = 'card modal-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', titleId);
  card.tabIndex = -1;

  const heading = document.createElement('h3');
  heading.id = titleId;
  heading.textContent = title;
  card.appendChild(heading);

  if (message) {
    const msg = document.createElement('p');
    msg.id = messageId;
    msg.className = 'muted';
    msg.textContent = message;
    card.setAttribute('aria-describedby', messageId);
    card.appendChild(msg);
  }

  const actionsEl = document.createElement('div');
  actionsEl.className = 'modal-actions';

  let trap = null;
  let closed = false;
  let resolvePromise;
  const promise = new Promise((resolve) => {
    resolvePromise = resolve;
  });

  function close(value) {
    if (closed) return;
    closed = true;
    overlay.remove();
    if (trap) trap.release();
    resolvePromise(value);
  }

  let initialButton = null;
  for (const action of resolvedActions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = ['btn', VARIANT_CLASS[action.variant] || ''].filter(Boolean).join(' ');
    btn.textContent = action.label;
    btn.addEventListener('click', () => close(action.value));
    actionsEl.appendChild(btn);
    if (action.autofocus) initialButton = btn;
  }
  card.appendChild(actionsEl);
  overlay.appendChild(card);

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close(dismissValue);
  });

  document.body.appendChild(overlay);
  trap = createFocusTrap(card, {
    onEscape: () => close(dismissValue),
    initialFocus: initialButton || actionsEl.querySelector('button')
  });

  return promise;
}

// Resolves true when confirmed, false when cancelled / dismissed.
export function confirmDialog({
  title,
  message = '',
  confirmText = t('common.confirm'),
  cancelText = t('common.cancel'),
  danger = false
} = {}) {
  return openModal({
    title,
    message,
    dismissValue: false,
    actions: [
      { label: cancelText, value: false, variant: 'secondary', autofocus: danger },
      { label: confirmText, value: true, variant: danger ? 'danger' : 'success', autofocus: !danger }
    ]
  }).then((value) => value === true);
}

// Resolves when the user acknowledges the message.
export function alertDialog({ title = t('common.error'), message = '', okText } = {}) {
  return openModal({
    title,
    message,
    actions: [{ label: okText || t('common.ok'), value: true, variant: 'primary', autofocus: true }]
  }).then(() => undefined);
}
