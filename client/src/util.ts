export function debounce(fn: () => void, millis: number): () => void {
  let timer: ReturnType<typeof setTimeout>;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, millis);
  };
}

export function findLast<T>(array: Array<T> | undefined, predicate: (item: T) => boolean): T | undefined {
  return array?.slice().reverse().find(predicate);
}

/**
 * Sliding windows implementation (replaces Deno std library).
 */
export function slidingWindows<T>(arr: T[], size: number, options?: { step?: number; partial?: boolean }): T[][] {
  const step = options?.step ?? 1;
  const partial = options?.partial ?? false;
  const result: T[][] = [];

  for (let i = 0; i < arr.length; i += step) {
    const window = arr.slice(i, i + size);
    if (window.length === size || partial) {
      result.push(window);
    }
  }

  return result;
}

interface Config {
  theme?: string;
  serverUrl?: string;
  ctx?: string;
}

export function getInjectConfig(): Config {
  const peek = Reflect.get(window, 'peek');

  if (peek) return { ctx: 'webview', ...peek };

  const params: Config = {};

  new URLSearchParams(location.search).forEach((value, key) => {
    params[key as keyof Config] = value;
  });

  params.serverUrl = params.serverUrl || location.host;
  params.ctx = 'browser';

  return params;
}
