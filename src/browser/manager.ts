import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import WebSocket, { type RawData } from 'ws';
import { hideBrowserWindows } from './hide-window';

interface BrowserCandidate {
  name: 'chrome' | 'edge' | 'chromium';
  path: string;
}

const WINDOWS_BROWSERS: BrowserCandidate[] = [
  { name: 'chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
  { name: 'chrome', path: 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' },
  { name: 'chromium', path: 'C:\\Program Files\\Chromium\\Application\\chrome.exe' },
  { name: 'edge', path: 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe' },
  { name: 'edge', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' },
];

const POSIX_BROWSERS: BrowserCandidate[] = [
  { name: 'chrome', path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
  { name: 'chrome', path: '/usr/bin/google-chrome' },
  { name: 'chromium', path: '/Applications/Chromium.app/Contents/MacOS/Chromium' },
  { name: 'chromium', path: '/usr/bin/chromium' },
  { name: 'edge', path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' },
  { name: 'edge', path: '/usr/bin/microsoft-edge' },
];

export class BrowserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BrowserError';
  }
}

export function findBrowser(preference = 'auto'): string | undefined {
  const wanted = (preference ?? 'auto').trim();
  if (wanted && wanted !== 'auto' && wanted !== 'chrome' && wanted !== 'edge') {
    return existsSync(wanted) ? wanted : undefined;
  }
  const candidates = process.platform === 'win32' ? WINDOWS_BROWSERS : POSIX_BROWSERS;
  const filter = wanted === 'auto' || !wanted ? undefined : wanted;
  return candidates.find(
    (candidate) => (!filter || candidate.name === filter) && existsSync(candidate.path),
  )?.path;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

class CdpConnection {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private closed = false;

  private constructor(
    private readonly socket: WebSocket,
    private readonly onClosed: (error: Error) => void,
  ) {
    socket.on('message', (raw: RawData) => {
      let message: { id?: number; result?: unknown; error?: { message?: string } };
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (typeof message.id !== 'number') {
        return;
      }
      const pending = this.pending.get(message.id);
      if (!pending) {
        return;
      }
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(new Error(message.error.message || 'CDP error'));
      } else {
        pending.resolve(message.result);
      }
    });
    socket.on('error', (error) => {
      this.fail(error instanceof Error ? error : new Error(String(error)));
    });
    socket.on('close', () => {
      this.fail(new Error('La conexion con el navegador se cerro.'));
    });
  }

  static connect(url: string): Promise<CdpConnection> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => {
        socket.terminate();
        reject(new BrowserError('Tiempo de espera agotado al conectar con el navegador.'));
      }, 8000);

      let connection: CdpConnection | undefined;
      socket.on('open', () => {
        clearTimeout(timer);
        connection = new CdpConnection(socket, () => undefined);
        resolve(connection);
      });
      socket.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      socket.on('close', () => {
        clearTimeout(timer);
        if (!connection) {
          reject(new BrowserError('El navegador cerro la conexion.'));
        }
      });
    });
  }

  private fail(error: Error): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    this.onClosed(error);
  }

  send<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (this.closed) {
      return Promise.reject(new BrowserError('La conexion con el navegador esta cerrada.'));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new BrowserError(`El navegador no respondio a ${method}.`));
      }, 20000);
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      this.socket.send(JSON.stringify({ id, method, params }), (error) => {
        if (error) {
          const pending = this.pending.get(id);
          if (pending) {
            clearTimeout(pending.timer);
            this.pending.delete(id);
          }
          reject(error);
        }
      });
    });
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new BrowserError('Conexion cerrada.'));
    }
    this.pending.clear();
    this.socket.close();
  }
}

interface PageTarget {
  type?: string;
  url?: string;
  webSocketDebuggerUrl?: string;
}

function devToolsPort(profileDir: string): number | undefined {
  const file = path.join(profileDir, 'DevToolsActivePort');
  if (!existsSync(file)) {
    return undefined;
  }
  try {
    const [first] = readFileSync(file, 'utf8').split('\n');
    const port = Number.parseInt(first.trim(), 10);
    return Number.isFinite(port) && port > 0 ? port : undefined;
  } catch {
    return undefined;
  }
}

async function reachable(port: number | undefined): Promise<boolean> {
  if (!port) {
    return false;
  }
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(2000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchedPage {
  html: string;
  title: string;
  url: string;
}

export interface BrowserOptions {
  profileDir: string;
  preference: () => string;
  log: (line: string) => void;
}

/**
 * Flags del Chrome dedicado. La ventana se coloca fuera de pantalla y ademas
 * se oculta en Windows; los flags de throttling evitan que Chrome frene la
 * pagina (y el reto de Cloudflare) por estar oculta.
 */
export function browserArguments(profileDir: string): string[] {
  return [
    `--user-data-dir=${profileDir}`,
    '--remote-debugging-port=0',
    '--disable-blink-features=AutomationControlled',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-search-engine-choice-screen',
    '--disable-features=Translate,MediaRouter,CalculateNativeWinOcclusion',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--window-position=-32000,-32000',
    '--window-size=1280,1000',
    'about:blank',
  ];
}

/**
 * Chrome dedicado, fuera de pantalla, controlado por CDP.
 *
 * Cloudflare sirve los enunciados solo a un navegador real: por eso no se usa
 * `fetch` desde Node. El perfil es propio de la extension y conserva la
 * cookie de Cloudflare entre problemas, asi que normalmente solo se resuelve
 * el reto una vez.
 */
export class BrowserManager {
  private child: ChildProcess | undefined;
  private port: number | undefined;
  private pageWs: string | undefined;

  constructor(private readonly options: BrowserOptions) {}

  private get profileDir(): string {
    return this.options.profileDir;
  }

  async ensureStarted(): Promise<number> {
    if (await reachable(this.port)) {
      return this.port as number;
    }
    this.port = devToolsPort(this.profileDir);
    if (await reachable(this.port)) {
      return this.port as number;
    }

    const browser = findBrowser(this.options.preference());
    if (!browser) {
      throw new BrowserError(
        'No encontre Chrome ni Edge instalado. Instala uno para leer los enunciados de Codeforces.',
      );
    }

    mkdirSync(this.profileDir, { recursive: true });
    const args = browserArguments(this.profileDir);

    try {
      this.child = spawn(browser, args, { detached: true, stdio: 'ignore', windowsHide: false });
      this.child.unref();
      hideBrowserWindows(this.child.pid, this.options.log);
    } catch (error) {
      throw new BrowserError(
        `No se pudo abrir el navegador: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const port = devToolsPort(this.profileDir);
      if (port && (await reachable(port))) {
        this.port = port;
        this.options.log(`[browser] iniciado en el puerto ${port}`);
        return port;
      }
      await sleep(500);
    }

    throw new BrowserError(
      'El navegador interno no arranco a tiempo. Prueba a cerrar Chrome y volver a intentarlo.',
    );
  }

  private async pageTarget(port: number): Promise<string> {
    if (this.pageWs) {
      return this.pageWs;
    }
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(5000),
    });
    const targets = (await response.json()) as PageTarget[];
    const usable = targets.filter(
      (target) => target.type === 'page' && target.webSocketDebuggerUrl,
    );
    const existing = usable.find((target) => (target.url ?? '').includes('codeforces.com')) ?? usable[0];
    if (existing?.webSocketDebuggerUrl) {
      this.pageWs = existing.webSocketDebuggerUrl;
      return this.pageWs;
    }

    // Chrome moderno exige PUT para crear pestanas.
    const created = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
      method: 'PUT',
      signal: AbortSignal.timeout(5000),
    });
    const target = (await created.json()) as PageTarget;
    if (!target.webSocketDebuggerUrl) {
      throw new BrowserError('El navegador no creo una pestana utilizable.');
    }
    this.pageWs = target.webSocketDebuggerUrl;
    return this.pageWs;
  }

  /**
   * Navega a `url` y espera a que exista `selector`. Devuelve el innerHTML de
   * ese nodo. Si Cloudflare no deja pasar, se informa con un mensaje claro.
   */
  async fetchHtml(url: string, selector: string, timeoutMs = 45000): Promise<FetchedPage> {
    const port = await this.ensureStarted();
    const wsUrl = await this.pageTarget(port);
    const connection = await CdpConnection.connect(wsUrl);

    try {
      await connection.send('Page.enable');
      await connection.send('Page.navigate', { url });

      const deadline = Date.now() + timeoutMs;
      let lastTitle = '';
      let lastState = '';

      while (Date.now() < deadline) {
        await sleep(700);
        const evaluated = await connection.send<{
          result?: { value?: { found?: boolean; html?: string; title?: string; state?: string } };
        }>('Runtime.evaluate', {
          expression: `(() => {
            const node = document.querySelector(${JSON.stringify(selector)});
            return {
              found: !!node,
              html: node ? node.innerHTML : '',
              title: document.title,
              state: document.readyState,
            };
          })()`,
          returnByValue: true,
        });
        const value = evaluated.result?.value;
        lastTitle = value?.title ?? lastTitle;
        lastState = value?.state ?? lastState;
        if (value?.found && value.html) {
          return { html: value.html, title: lastTitle, url };
        }
        if (/Just a moment|Attention Required|Verifying/i.test(lastTitle)) {
          // Turnstile esta trabajando: seguir esperando.
          continue;
        }
      }

      const suffix = lastTitle ? ` (pagina: ${lastTitle})` : '';
      throw new BrowserError(
        `Codeforces no mostro el contenido a tiempo${suffix}. Estado: ${lastState || 'desconocido'}.`,
      );
    } finally {
      connection.close();
    }
  }

  async close(): Promise<void> {
    this.pageWs = undefined;
    this.port = undefined;
    const child = this.child;
    this.child = undefined;
    if (!child?.pid) {
      return;
    }
    if (process.platform === 'win32') {
      await new Promise<void>((resolve) => {
        execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => resolve());
      });
      return;
    }
    try {
      process.kill(-child.pid);
    } catch {
      try {
        process.kill(child.pid);
      } catch {
        // ya no existe
      }
    }
  }
}
