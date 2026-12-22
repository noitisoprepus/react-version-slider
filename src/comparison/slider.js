const divider = document.querySelector('#divider');
let split = 50;

function setSplit(value) {
  split = Math.max(0, Math.min(100, value));
  document.documentElement.style.setProperty('--split', `${split}%`);
  divider.setAttribute('aria-valuenow', String(Math.round(split)));
}

divider.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  divider.focus();
  document.documentElement.classList.add('dragging');
  divider.setPointerCapture(event.pointerId);
  setSplit(event.clientX / window.innerWidth * 100);
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  divider.addEventListener(type, () => document.documentElement.classList.remove('dragging'));
}

divider.addEventListener('pointermove', event => {
  if (divider.hasPointerCapture(event.pointerId)) {
    setSplit(event.clientX / window.innerWidth * 100);
  }
});

divider.addEventListener('keydown', event => {
  const values = { ArrowLeft: split - 5, ArrowRight: split + 5, Home: 0, End: 100 };
  if (!Object.hasOwn(values, event.key)) return;
  event.preventDefault();
  setSplit(values[event.key]);
});
