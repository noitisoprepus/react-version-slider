export function syncScroll(bridge) {
  let timer;
  let applied;

  window.addEventListener('scroll', () => {
    if (applied?.x === window.scrollX && applied?.y === window.scrollY) return;
    applied = undefined;
    clearTimeout(timer);
    timer = setTimeout(() => bridge.send('scroll', { x: window.scrollX, y: window.scrollY }), 40);
  }, { passive: true });

  bridge.on('scroll', position => {
    if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return;
    clearTimeout(timer);
    window.scrollTo({ left: position.x, top: position.y, behavior: 'instant' });
    applied = { x: window.scrollX, y: window.scrollY };
  });
}
