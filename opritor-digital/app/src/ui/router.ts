import { useEffect, useState } from 'react';

export interface Route {
  path: string;
  parts: string[];
}

function parse(): Route {
  const h = (typeof location !== 'undefined' ? location.hash : '').replace(/^#/, '') || '/projects';
  return { path: h, parts: h.split('/').filter(Boolean) };
}

export function navigate(path: string, replace = false) {
  const h = `#${path}`;
  if (replace) history.replaceState(null, '', h);
  else if (location.hash !== h) location.hash = h;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute(): Route {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => setR(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}
