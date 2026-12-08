import type { CodeforcesResponse } from './types';

const USER_AGENT = 'codeforces-cpp-workbench/0.4.1';
/** La API publica pide como maximo una peticion cada dos segundos. */
const MIN_INTERVAL_MS = 2000;

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

let lastRequest = 0;
let queue: Promise<unknown> = Promise.resolve();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Serializa las peticiones y respeta el limite de la API. Un fallo de una
 * peticion no bloquea las siguientes: la cola siempre avanza.
 */
function throttle(): Promise<void> {
  const next = queue.then(async () => {
    const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastRequest));
    if (wait > 0) {
      await sleep(wait);
    }
    lastRequest = Date.now();
  });
  queue = next.catch(() => undefined);
  return next;
}

export function apiUrl(path: string, params: Record<string, string | number | undefined> = {}): string {
  const url = new URL(`https://codeforces.com/api/${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

/**
 * GET a la API publica. No usa cookies: todo lo que pedimos aqui es publico.
 * Los enunciados no pasan por esta funcion porque Cloudflare los bloquea.
 */
export async function apiGet<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  timeoutMs = 20000,
): Promise<T> {
  await throttle();

  let response: Response;
  try {
    response = await fetch(apiUrl(path, params), {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new ApiError(
      `No se pudo conectar con la API de Codeforces: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  const text = await response.text();
  let payload: CodeforcesResponse<T>;
  try {
    payload = JSON.parse(text) as CodeforcesResponse<T>;
  } catch {
    throw new ApiError(
      `La API de Codeforces respondio ${response.status} con contenido inesperado.`,
    );
  }

  if (!response.ok || payload.status !== 'OK' || payload.result === undefined) {
    throw new ApiError(payload.comment || `La API de Codeforces respondio ${response.status}.`);
  }

  return payload.result;
}
