const mirroredNavigationKey = '__react-version-slider-mirrored-route';

function route() {
  return location.pathname + location.search + location.hash;
}

export function syncRoute(bridge) {
  let previous = sessionStorage.getItem(mirroredNavigationKey) ? route() : undefined;
  sessionStorage.removeItem(mirroredNavigationKey);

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

    sessionStorage.setItem(mirroredNavigationKey, '1');
    location.replace(target.href);
  });

  publish();
}
