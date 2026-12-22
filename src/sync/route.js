function route() {
  return location.pathname + location.search + location.hash;
}

export function syncRoute(bridge) {
  let previous = route();

  function publish() {
    const current = route();
    if (current === previous) return;
    previous = current;
    bridge.send('route', current);
  }

  for (const method of ['pushState', 'replaceState']) {
    const original = history[method];
    history[method] = function (...args) {
      const result = original.apply(this, args);
      publish();
      return result;
    };
  }

  window.addEventListener('popstate', publish);
  window.addEventListener('hashchange', publish);
  bridge.on('route', path => {
    if (typeof path !== 'string' || !path.startsWith('/')) return;
    const target = new URL(path, location.origin);
    if (target.origin !== location.origin || target.href === location.href) return;

    previous = path;
    location.replace(target.href);
  });

  bridge.send('ready', previous);
}
