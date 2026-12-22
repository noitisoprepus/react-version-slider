function describe(element) {
  let selector;
  let text;

  if (element.dataset.testid) selector = `[data-testid="${CSS.escape(element.dataset.testid)}"]`;
  else if (element.id) selector = `#${CSS.escape(element.id)}`;
  else {
    const parts = [];
    for (let node = element; node !== document.body && node.parentElement; node = node.parentElement) {
      const index = Array.from(node.parentElement.children).indexOf(node) + 1;
      parts.unshift(`${node.localName}:nth-child(${index})`);
    }
    selector = ['body', ...parts].join(' > ');
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement)) {
      text = element.textContent.trim().replace(/\s+/g, ' ').slice(0, 120);
    }
  }

  return { selector, tag: element.localName, type: element.type, text };
}

function matchingElement(target) {
  if (typeof target?.selector !== 'string') return;

  let matches;
  try {
    matches = document.querySelectorAll(target.selector);
  } catch {
    return;
  }

  const element = matches[0];
  if (matches.length !== 1 || !(element instanceof HTMLElement) || element.localName !== target.tag || element.type !== target.type) return;
  if (target.text !== undefined && element.textContent.trim().replace(/\s+/g, ' ').slice(0, 120) !== target.text) return;
  return element;
}

function canMirrorClick(element) {
  if (!(element instanceof HTMLElement)) return false;
  if (element instanceof HTMLInputElement && element.type !== 'button') return false;
  if (element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement || element instanceof HTMLLabelElement) return false;
  if (element instanceof HTMLButtonElement && element.type === 'submit' && element.form) return false;
  if (element instanceof HTMLAnchorElement && (element.origin !== location.origin || (element.target && element.target !== '_self') || element.hasAttribute('download'))) return false;
  return true;
}

function isTextInput(element) {
  return element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel', 'number'].includes(element.type));
}

export function syncInteractions(bridge) {
  document.addEventListener('click', event => {
    if (!event.isTrusted || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;

    const element = event.target.closest('button, a[href], input, select, textarea, label, summary, [role="button"], [role="link"]') || event.target;
    if (canMirrorClick(element)) bridge.send('click', describe(element));
  }, true);

  bridge.on('click', target => {
    const element = matchingElement(target);
    if (canMirrorClick(element)) element.click();
  });

  document.addEventListener('input', event => {
    if (event.isTrusted && isTextInput(event.target)) {
      bridge.send('text', { target: describe(event.target), value: event.target.value });
    }
  }, true);

  bridge.on('text', message => {
    const element = matchingElement(message?.target);
    if (!isTextInput(element) || typeof message.value !== 'string' || element.value === message.value) return;

    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, message.value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
