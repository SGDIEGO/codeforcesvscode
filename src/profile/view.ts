import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type { CodeforcesApi } from '../api/codeforces';
import type { RatingChange, SubmissionSummary, UserInfo } from '../api/types';
import { buildProfileViewModel, type ProfileViewModel } from './view-model';

const VIEW_ID = 'codeforces.profile';
const PROFILE_URL = 'https://codeforces.com/settings/profile';

interface IncomingMessage {
  type?: string;
  contestId?: number;
  index?: string;
}

interface ProfileSnapshot {
  info: UserInfo;
  rating: RatingChange[];
  submissions: SubmissionSummary[];
  solvedCount?: number;
  fetchedAt: number;
  warnings: string[];
}

export interface ProfileViewOptions {
  api: CodeforcesApi;
  getHandle: () => string | undefined;
  getSolvedCount?: () => number | undefined;
  log: (line: string) => void;
}

function nonce(): string {
  return randomBytes(16).toString('hex');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** HTML de la vista lateral. Los datos llegan despues por postMessage. */
export function renderProfileShell(): string {
  const n = nonce();
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'nonce-${n}' 'unsafe-inline'; script-src 'nonce-${n}';">
<style nonce="${n}">
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
         color: var(--vscode-foreground); background: var(--vscode-sideBar-background); }
  .top { position: sticky; top: 0; z-index: 2; display: flex; align-items: flex-start; gap: 8px;
         padding: 12px 14px 8px; background: var(--vscode-sideBar-background);
         border-bottom: 1px solid var(--vscode-sideBar-border, var(--vscode-panel-border)); }
  .identity { display: flex; gap: 10px; min-width: 0; flex: 1; }
  .avatar-wrap { position: relative; width: 48px; height: 48px; flex: none; border-radius: 50%;
                 overflow: hidden; background: var(--vscode-input-background);
                 border: 1px solid var(--vscode-panel-border); }
  .avatar-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .avatar-fallback { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
                     font-weight: 600; font-size: 15px; color: var(--vscode-descriptionForeground); }
  .who { min-width: 0; flex: 1; }
  .handle-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .handle { font-size: 1rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rank { font-size: 0.7rem; padding: 1px 6px; border-radius: 999px; border: 1px solid currentColor;
          white-space: nowrap; }
  .muted { color: var(--vscode-descriptionForeground); font-size: 0.76rem; overflow: hidden;
           text-overflow: ellipsis; }
  .actions { display: flex; gap: 2px; flex: none; }
  button.icon { width: 26px; height: 26px; padding: 0; border: 0; border-radius: 5px; background: transparent;
                color: var(--vscode-foreground); cursor: pointer; display: inline-flex; align-items: center;
                justify-content: center; }
  button.icon:hover { background: var(--vscode-toolbar-hoverBackground); }
  button.icon svg { width: 16px; height: 16px; }
  .empty { padding: 30px 18px; text-align: center; }
  .empty svg { width: 44px; height: 44px; color: var(--vscode-descriptionForeground); }
  .empty h2 { font-size: 0.95rem; margin: 12px 0 4px; font-weight: 600; }
  .empty p { color: var(--vscode-descriptionForeground); font-size: 0.8rem; margin: 0 0 14px;
             line-height: 1.5; }
  .loading { display: flex; gap: 8px; align-items: center; padding: 18px 14px;
             color: var(--vscode-descriptionForeground); font-size: 0.8rem; }
  .spinner { width: 12px; height: 12px; border: 2px solid currentColor; border-right-color: transparent;
             border-radius: 50%; animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .banner { margin: 10px 14px 0; padding: 8px 10px; border-radius: 5px; font-size: 0.76rem;
            display: flex; gap: 8px; align-items: center; line-height: 1.4; }
  .banner.error { background: var(--vscode-inputValidation-errorBackground);
                  border: 1px solid var(--vscode-inputValidation-errorBorder); }
  .banner.warning { background: var(--vscode-inputValidation-warningBackground);
                    border: 1px solid var(--vscode-inputValidation-warningBorder); }
  .banner span { flex: 1; }
  button.link { border: 0; background: transparent; color: var(--vscode-textLink-foreground); cursor: pointer;
                padding: 0; font: inherit; font-size: 0.76rem; }
  button.link:hover { text-decoration: underline; }
  .stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;
           padding: 12px 14px 0; }
  .stat { background: var(--vscode-editorWidget-background); border: 1px solid var(--vscode-panel-border);
          border-radius: 6px; padding: 7px 8px; min-width: 0; }
  .stat .label { color: var(--vscode-descriptionForeground); font-size: 0.68rem; text-transform: uppercase;
                 letter-spacing: 0.03em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .stat .value { font-size: 1rem; font-weight: 600; margin-top: 1px; overflow: hidden;
                 text-overflow: ellipsis; white-space: nowrap; }
  .block { padding: 14px 14px 0; }
  .block-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; }
  .block-head h2 { font-size: 0.8rem; font-weight: 600; margin: 0; flex: 1; text-transform: uppercase;
                   letter-spacing: 0.04em; color: var(--vscode-descriptionForeground); }
  .delta { font-size: 0.75rem; font-weight: 600; }
  .delta.up { color: #2ecc71; }
  .delta.down { color: #ef4444; }
  .chart-wrap { min-height: 64px; }
  #chart { width: 100%; height: auto; display: block; overflow: visible; }
  .chart-area { fill: var(--vscode-charts-blue, #3b82f6); opacity: 0.12; }
  .chart-line { fill: none; stroke: var(--vscode-charts-blue, #3b82f6); stroke-width: 2;
                stroke-linejoin: round; stroke-linecap: round; }
  .chart-dot { fill: var(--vscode-charts-blue, #3b82f6); }
  .chart-axis { display: flex; justify-content: space-between; color: var(--vscode-descriptionForeground);
                font-size: 0.68rem; margin-top: 2px; }
  .chart-axis span:nth-child(2) { font-weight: 600; color: var(--vscode-foreground); }
  .submissions { display: flex; flex-direction: column; }
  .sub { display: flex; width: 100%; text-align: left; gap: 8px; padding: 7px 2px; border: 0;
         border-bottom: 1px solid var(--vscode-panel-border); background: transparent; color: inherit;
         cursor: pointer; font: inherit; }
  .sub:hover { background: var(--vscode-list-hoverBackground); }
  .dot { width: 7px; height: 7px; border-radius: 50%; margin-top: 5px; flex: none; background: currentColor; }
  .tone-ok { color: #2ecc71; }
  .tone-error { color: #ef4444; }
  .tone-warn { color: #f59e0b; }
  .tone-muted { color: var(--vscode-descriptionForeground); }
  .sub-main { min-width: 0; flex: 1; display: flex; flex-direction: column; }
  .sub-problem { font-size: 0.8rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub-meta { font-size: 0.68rem; color: var(--vscode-descriptionForeground); overflow: hidden;
              text-overflow: ellipsis; white-space: nowrap; }
  .sub-meta2 { font-size: 0.64rem; color: var(--vscode-descriptionForeground); opacity: 0.85;
               overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .foot { display: flex; align-items: center; gap: 8px; padding: 10px 14px 4px; }
  .foot .muted { flex: 1; }
  .note { color: var(--vscode-descriptionForeground); font-size: 0.68rem; line-height: 1.45;
          padding: 6px 14px 16px; margin: 0; }
  button.primary { border: 1px solid var(--vscode-button-border, transparent);
                   background: var(--vscode-button-background); color: var(--vscode-button-foreground);
                   border-radius: 4px; padding: 5px 10px; cursor: pointer; font: inherit;
                   font-size: 0.78rem; }
  button.primary:hover { background: var(--vscode-button-hoverBackground); }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<header class="top">
  <div class="identity" id="identity" hidden>
    <div class="avatar-wrap">
      <img id="avatar" alt="" hidden>
      <span class="avatar-fallback" id="avatar-fallback"></span>
    </div>
    <div class="who">
      <div class="handle-row"><span class="handle" id="handle"></span><span class="rank" id="rank"></span></div>
      <div class="muted" id="name" hidden></div>
      <div class="muted" id="place" hidden></div>
      <div class="muted" id="member"></div>
    </div>
  </div>
  <div class="actions">
    <button class="icon" id="refresh" type="button" title="Actualizar perfil" aria-label="Actualizar perfil">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
    </button>
    <button class="icon" id="edit" type="button" title="Editar perfil en Codeforces" aria-label="Editar perfil en Codeforces">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
    </button>
  </div>
</header>

<div class="empty" id="empty" hidden>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
  <h2>Perfil de Codeforces</h2>
  <p>Conecta tu handle público para ver tu rating, tu historial y tus envíos recientes.</p>
  <button class="primary" id="connect" type="button">Conectar handle</button>
</div>

<div class="loading" id="loading" hidden><span class="spinner"></span><span id="loading-text">Cargando perfil…</span></div>
<div class="banner error" id="error" hidden><span id="error-text"></span><button class="link" id="retry" type="button">Reintentar</button></div>
<div class="banner warning" id="warning" hidden><span id="warning-text"></span></div>

<main id="content" hidden>
  <div class="stats" id="stats"></div>
  <section class="block">
    <div class="block-head"><h2>Rating</h2><span class="delta" id="chart-delta"></span></div>
    <div class="chart-wrap">
      <svg id="chart" viewBox="0 0 280 96" role="img" aria-label="Evolución del rating"></svg>
      <div class="muted" id="chart-empty" hidden>Sin concursos puntuados.</div>
    </div>
    <div class="chart-axis"><span id="chart-min"></span><span id="chart-last"></span><span id="chart-max"></span></div>
  </section>
  <section class="block">
    <div class="block-head"><h2>Envíos recientes</h2><button class="link" id="submissions-link" type="button">Ver todos</button></div>
    <div class="submissions" id="submissions"></div>
  </section>
  <div class="foot">
    <span class="muted" id="updated"></span>
    <button class="link" id="profile-link" type="button">Abrir perfil</button>
  </div>
  <p class="note">Datos públicos de Codeforces. Para editar tu perfil se abre la web oficial.</p>
</main>

<script nonce="${n}">
(function () {
  var vscode = acquireVsCodeApi();
  var state = { data: null };

  function $(id) { return document.getElementById(id); }
  function send(type, extra) {
    var message = { type: type };
    if (extra) {
      for (var key in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, key)) message[key] = extra[key];
      }
    }
    vscode.postMessage(message);
  }

  $('refresh').addEventListener('click', function () { send('refresh'); });
  $('edit').addEventListener('click', function () { send('openSettings'); });
  $('retry').addEventListener('click', function () { send('refresh'); });
  $('connect').addEventListener('click', function () { send('connect'); });
  $('profile-link').addEventListener('click', function () { send('openProfile'); });
  $('submissions-link').addEventListener('click', function () { send('openSubmissions'); });

  function setIdentity(data) {
    $('identity').hidden = false;
    $('handle').textContent = data.handle;
    var rank = $('rank');
    rank.textContent = data.rank || 'Sin rango';
    rank.style.color = data.ratingColor;
    rank.style.borderColor = data.ratingColor;
    $('name').hidden = !data.name;
    $('name').textContent = data.name || '';
    $('place').hidden = !data.place;
    $('place').textContent = data.place || '';
    $('member').textContent = 'Miembro desde ' + data.memberSince + ' · ' + data.lastOnline;

    var avatar = $('avatar');
    var fallback = $('avatar-fallback');
    var initials = String(data.handle || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
    fallback.textContent = initials;
    fallback.hidden = false;
    avatar.hidden = true;
    avatar.alt = 'Avatar de ' + data.handle;
    if (data.avatar && data.avatar.indexOf('https://') === 0) {
      avatar.onload = function () { avatar.hidden = false; fallback.hidden = true; };
      avatar.onerror = function () { avatar.hidden = true; fallback.hidden = false; };
      avatar.src = data.avatar;
    }
  }

  function addStat(label, value, color) {
    var card = document.createElement('div');
    card.className = 'stat';
    var labelNode = document.createElement('div');
    labelNode.className = 'label';
    labelNode.textContent = label;
    var valueNode = document.createElement('div');
    valueNode.className = 'value';
    valueNode.textContent = value;
    if (color) valueNode.style.color = color;
    card.appendChild(labelNode);
    card.appendChild(valueNode);
    $('stats').appendChild(card);
  }

  function renderStats(data) {
    $('stats').textContent = '';
    addStat('Rating', data.rating === undefined ? '—' : String(data.rating), data.ratingColor);
    addStat('Máximo', data.maxRating === undefined ? '—' : String(data.maxRating));
    addStat('Contribución', data.contribution === undefined ? '—' : String(data.contribution));
    addStat('Amigos', data.friends === undefined ? '—' : String(data.friends));
    addStat('Resueltos', data.solved === undefined ? '—' : String(data.solved));
    addStat('Concursos', String(data.contests));
  }

  function svgNode(name, attributes) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (var key in attributes) {
      if (Object.prototype.hasOwnProperty.call(attributes, key)) node.setAttribute(key, attributes[key]);
    }
    return node;
  }

  function renderChart(data) {
    var svg = $('chart');
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var points = data.chart.points || [];
    $('chart-empty').hidden = points.length > 0;
    svg.hidden = points.length === 0;

    $('chart-min').textContent = data.chart.min === undefined ? '' : String(data.chart.min);
    $('chart-max').textContent = data.chart.max === undefined ? '' : String(data.chart.max);
    $('chart-last').textContent = data.chart.last === undefined ? '' : 'Actual ' + data.chart.last;

    var delta = $('chart-delta');
    delta.className = 'delta';
    if (data.chart.delta === undefined || data.chart.delta === 0) {
      delta.textContent = '';
    } else {
      delta.textContent = (data.chart.delta > 0 ? '+' : '') + data.chart.delta;
      delta.className = 'delta ' + (data.chart.delta > 0 ? 'up' : 'down');
    }

    if (points.length === 0) return;

    var coords = points.map(function (point) {
      return point.x.toFixed(1) + ',' + point.y.toFixed(1);
    }).join(' ');
    if (points.length > 1) {
      var area = coords + ' ' + points[points.length - 1].x.toFixed(1) + ',96 ' +
        points[0].x.toFixed(1) + ',96';
      svg.appendChild(svgNode('polygon', { class: 'chart-area', points: area }));
      svg.appendChild(svgNode('polyline', { class: 'chart-line', points: coords }));
    }
    var last = points[points.length - 1];
    svg.appendChild(svgNode('circle', { class: 'chart-dot', cx: last.x, cy: last.y, r: 3 }));
  }

  function renderSubmissions(data) {
    var list = $('submissions');
    list.textContent = '';
    if (!data.submissions.length) {
      var empty = document.createElement('div');
      empty.className = 'muted';
      empty.textContent = 'Sin envíos recientes.';
      list.appendChild(empty);
      return;
    }
    data.submissions.forEach(function (submission) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'sub';
      row.title = 'Abrir ' + submission.key + ' en la extensión\\n' + submission.verdict + ' · ' +
        submission.language + ' · ' + submission.when + ' · ' + submission.duration + ' · ' +
        submission.memory;
      row.addEventListener('click', function () {
        send('openProblem', { contestId: submission.contestId, index: submission.index });
      });

      var dot = document.createElement('span');
      dot.className = 'dot tone-' + submission.tone;

      var main = document.createElement('span');
      main.className = 'sub-main';
      var problem = document.createElement('span');
      problem.className = 'sub-problem';
      problem.textContent = submission.key + '. ' + submission.name;
      var meta = document.createElement('span');
      meta.className = 'sub-meta';
      meta.textContent = submission.verdict + ' · ' + submission.when;
      var meta2 = document.createElement('span');
      meta2.className = 'sub-meta2';
      meta2.textContent = submission.language + ' · ' + submission.duration + ' · ' + submission.memory;
      main.appendChild(problem);
      main.appendChild(meta);
      main.appendChild(meta2);

      row.appendChild(dot);
      row.appendChild(main);
      list.appendChild(row);
    });
  }

  function renderData(data) {
    state.data = data;
    $('loading').hidden = true;
    $('empty').hidden = true;
    $('content').hidden = false;
    setIdentity(data);
    renderStats(data);
    renderChart(data);
    renderSubmissions(data);
    $('updated').textContent = 'Actualizado ' + data.updated;
  }

  window.addEventListener('message', function (event) {
    var message = event.data || {};
    switch (message.type) {
      case 'profileEmpty':
        state.data = null;
        $('identity').hidden = true;
        $('content').hidden = true;
        $('loading').hidden = true;
        $('error').hidden = true;
        $('warning').hidden = true;
        $('empty').hidden = false;
        break;
      case 'profileLoading':
        $('error').hidden = true;
        $('warning').hidden = true;
        $('empty').hidden = true;
        if (state.data) {
          $('loading').hidden = true;
          $('updated').textContent = 'Actualizando…';
        } else {
          $('content').hidden = true;
          $('loading').hidden = false;
        }
        break;
      case 'profileData':
        $('error').hidden = true;
        if (message.warnings && message.warnings.length) {
          $('warning').hidden = false;
          $('warning-text').textContent = message.warnings.join(' ');
        } else {
          $('warning').hidden = true;
        }
        renderData(message.data);
        break;
      case 'profileError':
        $('loading').hidden = true;
        $('error').hidden = false;
        $('error-text').textContent = message.message || 'No se pudo cargar el perfil.';
        if (!state.data) {
          $('content').hidden = true;
          $('empty').hidden = true;
        }
        break;
      default:
        break;
    }
  });
})();
</script>
</body>
</html>`;
}

export class ProfileViewProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private generation = 0;
  private pending: Promise<void> | undefined;

  constructor(private readonly options: ProfileViewOptions) {}

  resolveWebviewView(
    view: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = renderProfileShell();
    view.webview.onDidReceiveMessage((message: IncomingMessage) =>
      void this.handleMessage(message),
    );
    view.onDidChangeVisibility(() => {
      if (view.visible) {
        void this.load(false);
      }
    });
    view.onDidDispose(() => {
      if (this.view === view) {
        this.view = undefined;
      }
    });
    void this.load(false);
  }

  /** Fuerza una recarga; la vista solo existe si el usuario la abrio. */
  refresh(force = true): void {
    void this.load(force);
  }

  notifyHandleChanged(force = true): void {
    if (!this.view) {
      return;
    }
    void this.load(force);
  }

  whenIdle(): Promise<void> {
    return this.pending ?? Promise.resolve();
  }

  private post(message: unknown): void {
    void this.view?.webview.postMessage(message);
  }

  private load(force: boolean): Promise<void> {
    const run = this.loadInternal(force);
    const tracked = run.finally(() => {
      if (this.pending === tracked) {
        this.pending = undefined;
      }
    });
    this.pending = tracked;
    return tracked;
  }

  private async loadInternal(force: boolean): Promise<void> {
    if (!this.view) {
      return;
    }

    const generation = ++this.generation;
    const handle = this.options.getHandle();
    if (!handle) {
      this.post({ type: 'profileEmpty' });
      return;
    }

    this.post({ type: 'profileLoading', handle });
    try {
      const info = await this.options.api.userInfo(handle, force);
      if (this.stale(generation)) {
        return;
      }

      const warnings: string[] = [];
      let rating: RatingChange[] = [];
      let submissions: SubmissionSummary[] = [];
      const [ratingResult, submissionsResult] = await Promise.allSettled([
        this.options.api.ratingHistory(handle, force),
        this.options.api.recentSubmissions(handle, 20, force),
      ]);
      if (ratingResult.status === 'fulfilled') {
        rating = ratingResult.value;
      } else {
        warnings.push(`No se pudo cargar el historial de rating: ${errorMessage(ratingResult.reason)}`);
      }
      if (submissionsResult.status === 'fulfilled') {
        submissions = submissionsResult.value;
      } else {
        warnings.push(`No se pudieron cargar los envíos: ${errorMessage(submissionsResult.reason)}`);
      }

      if (this.stale(generation)) {
        return;
      }

      const snapshot: ProfileSnapshot = {
        info,
        rating,
        submissions,
        solvedCount: this.options.getSolvedCount?.(),
        fetchedAt: Date.now(),
        warnings,
      };
      const data: ProfileViewModel = buildProfileViewModel(
        snapshot.info,
        snapshot.rating,
        snapshot.submissions,
        snapshot.solvedCount,
        snapshot.fetchedAt,
      );
      this.options.log(
        `[profile] ${handle}: ${rating.length} concursos, ${submissions.length} envios`,
      );
      this.post({ type: 'profileData', handle, data, warnings });
    } catch (error) {
      if (this.stale(generation)) {
        return;
      }
      this.options.log(`[profile] ${handle}: ${errorMessage(error)}`);
      this.post({ type: 'profileError', handle, message: errorMessage(error) });
    }
  }

  private stale(generation: number): boolean {
    return !this.view || generation !== this.generation;
  }

  private async handleMessage(message: IncomingMessage): Promise<void> {
    switch (message?.type) {
      case 'refresh':
        await this.load(true);
        break;
      case 'connect':
        await vscode.commands.executeCommand('codeforces.setHandle');
        break;
      case 'openSettings':
        await this.openUrl(PROFILE_URL);
        break;
      case 'openProfile': {
        const handle = this.options.getHandle();
        if (handle) {
          await this.openUrl(`https://codeforces.com/profile/${encodeURIComponent(handle)}`);
        }
        break;
      }
      case 'openSubmissions': {
        const handle = this.options.getHandle();
        if (handle) {
          await this.openUrl(`https://codeforces.com/submissions/${encodeURIComponent(handle)}`);
        }
        break;
      }
      case 'openProblem': {
        const contestId = Number(message.contestId);
        const index = typeof message.index === 'string' ? message.index.trim() : '';
        if (!Number.isInteger(contestId) || contestId <= 0 || !/^[A-Za-z][A-Za-z0-9]*$/.test(index)) {
          return;
        }
        await vscode.commands.executeCommand('codeforces.openProblem', `${contestId}${index}`);
        break;
      }
      default:
        break;
    }
  }

  private async openUrl(url: string): Promise<void> {
    await vscode.env.openExternal(vscode.Uri.parse(url));
  }
}

export { VIEW_ID };
