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

  const target = { selector, tag: element.localName, type: element.type, text, name: element.name };
  if (isCheckbox(element)) target.value = element.value;
  if (matchingElement(target) === element) return target;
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
  if (element.name !== target.name || element.matches(':disabled') || element.readOnly) return;
  if (isCheckbox(element) && element.value !== target.value) return;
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

function isCheckbox(element) {
  return element instanceof HTMLInputElement && element.type === 'checkbox';
}

function selectedValues(element) {
  return Array.from(element.selectedOptions, option => option.value);
}

export function syncInteractions(bridge) {
  document.addEventListener('click', event => {
    if (!event.isTrusted || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;

    const element = event.target.closest('button, a[href], input, select, textarea, label, summary, [role="button"], [role="link"]') || event.target;
    const target = canMirrorClick(element) && describe(element);
    if (target) bridge.send('click', target);
  }, true);

  bridge.on('click', target => {
    const element = matchingElement(target);
    if (canMirrorClick(element)) element.click();
  });

  document.addEventListener('input', event => {
    if (event.isTrusted && isTextInput(event.target)) {
      const target = describe(event.target);
      if (target) bridge.send('text', { target, value: event.target.value });
    }
  }, true);

  bridge.on('text', message => {
    const element = matchingElement(message?.target);
    if (!isTextInput(element) || typeof message.value !== 'string' || element.value === message.value) return;

    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, message.value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });

  document.addEventListener('change', event => {
    const element = event.target;
    if (!event.isTrusted || !(isCheckbox(element) || element instanceof HTMLSelectElement)) return;
    const target = describe(element);
    if (!target) return;
    if (isCheckbox(element)) bridge.send('control', { target, checked: element.checked });
    else bridge.send('control', { target, values: selectedValues(element) });
  }, true);

  bridge.on('control', message => {
    const element = matchingElement(message?.target);
    if (isCheckbox(element)) {
      if (typeof message.checked === 'boolean' && element.checked !== message.checked) element.click();
      return;
    }

    if (!(element instanceof HTMLSelectElement) || !Array.isArray(message.values)) return;
    const values = new Set(message.values);
    const options = Array.from(element.options);
    if ([...values].some(value => options.filter(option => option.value === value).length !== 1)) return;
    if (JSON.stringify(selectedValues(element)) === JSON.stringify(message.values)) return;

    if (element.multiple) {
      for (const option of options) option.selected = values.has(option.value);
    } else {
      element.value = message.values[0] ?? '';
    }
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
