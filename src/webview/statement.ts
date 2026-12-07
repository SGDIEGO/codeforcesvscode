import * as vscode from 'vscode';
import type { ProblemSummary } from '../api/types';
import { problemUrl } from '../api/types';
import type { StatementService } from '../browser/statement-service';
import { readClipboardImage } from '../editor/clipboard-image';
import {
  diagramUri,
  readDiagram,
  writeDiagram,
  writeDiagramExport,
} from '../editor/diagram';
import { insertDiagramImage } from '../editor/diagram-image';
import type { ProblemRef } from '../editor/workspace';

function nonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** JSON seguro dentro de un <script>: evita que un "</script>" cierre la etiqueta. */
function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function ratingClass(rating?: number): string {
  if (rating === undefined) {
    return 'unrated';
  }
  if (rating < 1200) {
    return 'r1';
  }
  if (rating < 1400) {
    return 'r2';
  }
  if (rating < 1600) {
    return 'r3';
  }
  if (rating < 1900) {
    return 'r4';
  }
  if (rating < 2100) {
    return 'r5';
  }
  if (rating < 2400) {
    return 'r6';
  }
  return 'r7';
}

type Action = 'open' | 'local' | 'debug' | 'addtest' | 'submit' | 'browser';

/** Iconos de linea (24x24) dibujados con el color del tema. */
const ICONS: Record<Action, string> = {
  open: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
  local: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
  debug: '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3 3 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
  addtest: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  submit: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  browser: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
};

/** Boton solo-icono: el texto del tooltip aparece al pasar el raton. */
function actionButton(action: Action, label: string, tip: string): string {
  return `<button class="icon" data-action="${action}" aria-label="${label}" data-tip="${tip}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[action]}</svg></button>`;
}

function render(problem: ProblemSummary, ref: ProblemRef): string {
  const n = nonce();
  const key = ref.key;
  const title = `${key}. ${problem.name}`;
  const rating = problem.rating !== undefined ? String(problem.rating) : 'sin rating';
  const tags = problem.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'nonce-${n}' 'unsafe-inline'; script-src 'nonce-${n}' https://cdn.jsdelivr.net; font-src https: data:; connect-src https:; frame-src https://embed.diagrams.net;">
<script nonce="${n}">
  window.MathJax = {
    tex: {
      inlineMath: [['$$$', '$$$'], ['\\\\(', '\\\\)']],
      displayMath: [['$$$$', '$$$$'], ['\\\\[', '\\\\]']]
    },
    options: { skipHtmlTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'] },
    svg: { fontCache: 'local' }
  };
</script>
<script src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js" async></script>
<style nonce="${n}">
  html, body { height: 100%; }
  body { margin: 0; display: flex; flex-direction: column; font-family: var(--vscode-font-family);
         color: var(--vscode-foreground); line-height: 1.6; }
  .toolbar { flex: none; display: flex; gap: 10px; align-items: center; padding: 10px 20px;
             background: var(--vscode-editor-background); border-bottom: 1px solid var(--vscode-panel-border); z-index: 2; }
  .toolbar h1 { font-size: 1.05rem; margin: 0 auto 0 0; font-weight: 600; min-width: 0;
                overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .actions { display: flex; gap: 2px; align-items: center; flex: none; }
  button.icon { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px;
                padding: 0; border: none; border-radius: 5px; background: transparent; color: var(--vscode-foreground); cursor: pointer; }
  button.icon svg { width: 17px; height: 17px; }
  button.icon:hover { background: var(--vscode-toolbar-hoverBackground, rgba(90,93,94,.31)); }
  button.icon:active { background: var(--vscode-toolbar-activeBackground, rgba(99,102,103,.4)); }
  button.icon:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  button.icon::after { content: attr(data-tip); position: absolute; top: calc(100% + 8px); right: 0; z-index: 10;
                       width: max-content; max-width: 340px; white-space: normal; text-align: left;
                       padding: 5px 9px; border-radius: 4px; font-size: 0.75rem; line-height: 1.45;
                       background: var(--vscode-editorHoverWidget-background); color: var(--vscode-editorHoverWidget-foreground);
                       border: 1px solid var(--vscode-editorHoverWidget-border, var(--vscode-panel-border));
                       opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .08s ease; }
  button.icon:hover::after, button.icon:focus-visible::after { opacity: 1; visibility: visible; }
  .tabs { flex: none; display: flex; gap: 2px; padding: 0 16px; background: var(--vscode-editor-background);
          border-bottom: 1px solid var(--vscode-panel-border); }
  .tab { border: none; border-bottom: 2px solid transparent; background: transparent; color: var(--vscode-foreground);
         font: inherit; font-size: 0.85rem; padding: 8px 12px; cursor: pointer; opacity: .75; }
  .tab:hover { opacity: 1; }
  .tab.active { opacity: 1; border-bottom-color: var(--vscode-focusBorder); font-weight: 600; }
  .tab:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  #statement-view { flex: 1; overflow: auto; padding-bottom: 4rem; }
  #diagram-view { flex: 1; position: relative; min-height: 0; }
  #diagram-host { position: absolute; inset: 0; }
  #diagram-host iframe { display: block; width: 100%; height: 100%; border: 0; background: var(--vscode-editor-background); }
  .diagram-status { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
                    justify-content: center; gap: 12px; padding: 24px; text-align: center;
                    background: var(--vscode-editor-background); }
  .diagram-status[hidden] { display: none; }
  .diagram-status p { margin: 0; max-width: 460px; }
  .diagram-status button { border: 1px solid var(--vscode-button-border, transparent);
                           background: var(--vscode-button-background); color: var(--vscode-button-foreground);
                           padding: 5px 12px; border-radius: 3px; cursor: pointer; font: inherit; }
  .diagram-status button:hover { background: var(--vscode-button-hoverBackground); }
  .diagram-status button[hidden] { display: none; }
  .diagram-tools { position: absolute; top: 56px; right: 12px; z-index: 3; display: flex; gap: 6px; }
  .diagram-tools[hidden] { display: none; }
  .diagram-tools button.icon { background: var(--vscode-editorWidget-background, var(--vscode-editor-background));
                               border: 1px solid var(--vscode-editorWidget-border, var(--vscode-panel-border)); }
  .diagram-tools button.icon:disabled { opacity: .5; cursor: default; }
  .diagram-tools button.icon:disabled::after { content: none; }
  .diagram-toast { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 4;
                   max-width: min(560px, calc(100% - 32px)); padding: 7px 14px; border-radius: 6px;
                   font-size: 0.8rem; line-height: 1.45;
                   background: var(--vscode-notifications-background, var(--vscode-editorWidget-background));
                   color: var(--vscode-notifications-foreground, var(--vscode-foreground));
                   border: 1px solid var(--vscode-notifications-border, var(--vscode-panel-border));
                   box-shadow: 0 2px 8px rgba(0,0,0,.25); }
  .diagram-toast[hidden] { display: none; }
  .diagram-toast.error { border-color: var(--vscode-inputValidation-errorBorder, #f85149); }
  .badge { font-size: 0.72rem; padding: 2px 8px; border-radius: 10px; text-transform: uppercase; letter-spacing: .04em; font-weight: 600; }
  .badge.unrated { background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .badge.r1 { background: rgba(128,128,128,.2); color: #9e9e9e; }
  .badge.r2 { background: rgba(46,160,67,.18); color: #3fb950; }
  .badge.r3 { background: rgba(56,139,253,.18); color: #58a6ff; }
  .badge.r4 { background: rgba(88,166,255,.18); color: #79c0ff; }
  .badge.r5 { background: rgba(163,113,247,.2); color: #bc8cff; }
  .badge.r6 { background: rgba(210,153,34,.2); color: #d29922; }
  .badge.r7 { background: rgba(248,81,73,.18); color: #f85149; }
  .meta { padding: 10px 24px 0; display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; max-width: 960px; }
  .meta .stat { font-size: 0.8rem; opacity: .85; }
  .tag { display: inline-block; font-size: 0.75rem; padding: 2px 8px; border-radius: 10px;
         background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .content { padding: 4px 24px; max-width: 960px; }
  .content .section-title { font-size: 0.95rem; font-weight: 600; margin: 20px 0 6px; }
  .content .sample-test { display: flex; flex-wrap: wrap; gap: 16px; margin: 10px 0; }
  .content .sample-test .input, .content .sample-test .output { flex: 1 1 260px; min-width: 0; }
  .content .sample-test .title { font-size: 0.78rem; text-transform: uppercase; letter-spacing: .05em; opacity: .7; margin-bottom: 4px; }
  .content pre { background: var(--vscode-textCodeBlock-background); padding: 10px 12px; border-radius: 6px;
                 overflow-x: auto; margin: 0; font-family: var(--vscode-editor-font-family); font-size: 0.88em; line-height: 1.5; }
  .content code { font-family: var(--vscode-editor-font-family); font-size: 0.9em; }
  .content img { max-width: 100%; }
  .content table { border-collapse: collapse; }
  .content td, .content th { border: 1px solid var(--vscode-panel-border); padding: 4px 10px; }
  .content p { margin: 8px 0; }
  .content ul, .content ol { margin: 8px 0; padding-left: 24px; }
  .content a { color: var(--vscode-textLink-foreground); }
  .statement-status { display: flex; flex-direction: column; align-items: center; gap: 12px;
                      padding: 40px 24px; text-align: center; }
  .statement-status[hidden] { display: none; }
  .statement-status p { margin: 0; max-width: 520px; }
  .statement-status button { border: 1px solid var(--vscode-button-border, transparent);
                             background: var(--vscode-button-background); color: var(--vscode-button-foreground);
                             padding: 5px 12px; border-radius: 3px; cursor: pointer; font: inherit; }
  .statement-status button:hover { background: var(--vscode-button-hoverBackground); }
  .statement-status button[hidden] { display: none; }
  .warning { margin: 10px 24px 0; padding: 8px 12px; border-left: 3px solid var(--vscode-editorWarning-foreground);
             background: var(--vscode-textBlockQuote-background); font-size: 0.85rem; }
  .warning[hidden] { display: none; }
</style>
</head>
<body>
  <div class="toolbar">
    <h1>${escapeHtml(title)}</h1>
    <span class="badge ${ratingClass(problem.rating)}">${escapeHtml(rating)}</span>
    <div class="actions">
      ${actionButton('open', 'Abrir archivo', 'Abrir archivo: abre la solución de este problema en el editor')}
      ${actionButton('local', 'Probar local', 'Probar local: compila con g++ y ejecuta los ejemplos y tus tests en tu equipo')}
      ${actionButton('debug', 'Depurar local', 'Depurar: compila sin optimizar y abre el depurador en el caso que elijas (solo local)')}
      ${actionButton('addtest', 'Añadir caso de prueba', 'Añadir test: crea un caso propio de stdin/stdout para probar y depurar')}
      ${actionButton('browser', 'Abrir en Codeforces', 'Abrir en Codeforces: abre el enunciado en tu navegador habitual')}
      ${actionButton('submit', 'Copiar y abrir envío', 'Copiar y abrir envío: copia la solución y abre la página de envío de Codeforces para pegarla y enviarla')}
    </div>
  </div>
  <div class="tabs" role="tablist" aria-label="Vistas del problema">
    <button class="tab active" type="button" role="tab" aria-selected="true" aria-controls="statement-view" data-tab="statement">Enunciado</button>
    <button class="tab" type="button" role="tab" aria-selected="false" aria-controls="diagram-view" data-tab="diagram">Diagrama</button>
  </div>
  <div id="statement-view" role="tabpanel" aria-label="Enunciado">
    <div class="meta">
      ${tags}
      <span class="stat" id="limits" hidden></span>
    </div>
    <div class="warning" id="statement-warning" hidden></div>
    <div class="content" id="statement-content" hidden></div>
    <div class="statement-status" id="statement-status">
      <p id="statement-status-text">Cargando enunciado…</p>
      <button type="button" id="statement-retry" hidden>Reintentar</button>
      <button type="button" id="statement-browser" hidden>Abrir en Codeforces</button>
    </div>
  </div>
  <div id="diagram-view" role="tabpanel" aria-label="Diagrama" hidden>
    <div id="diagram-host"></div>
    <div class="diagram-tools" id="diagram-tools" hidden>
      <button class="icon" type="button" id="paste-image" aria-label="Pegar imagen" data-tip="Pegar imagen del portapapeles (Ctrl+Shift+V)">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>
      </button>
    </div>
    <div class="diagram-toast" id="diagram-toast" hidden></div>
    <div class="diagram-status" id="diagram-status" hidden>
      <p id="diagram-status-text"></p>
      <button type="button" id="diagram-retry" hidden>Reintentar</button>
    </div>
  </div>
<script nonce="${n}">
  const api = acquireVsCodeApi();
  const problem = ${safeJson({ key, name: problem.name, rating: problem.rating, tags: problem.tags })};

  const tabs = Array.from(document.querySelectorAll('[data-tab]'));
  const views = {
    statement: document.getElementById('statement-view'),
    diagram: document.getElementById('diagram-view'),
  };
  const host = document.getElementById('diagram-host');
  const status = document.getElementById('diagram-status');
  const statusText = document.getElementById('diagram-status-text');
  const retry = document.getElementById('diagram-retry');
  const pasteTools = document.getElementById('diagram-tools');
  const pasteButton = document.getElementById('paste-image');
  const toast = document.getElementById('diagram-toast');
  const statementContent = document.getElementById('statement-content');
  const statementStatus = document.getElementById('statement-status');
  const statementStatusText = document.getElementById('statement-status-text');
  const statementRetry = document.getElementById('statement-retry');
  const statementBrowser = document.getElementById('statement-browser');
  const statementWarning = document.getElementById('statement-warning');
  const limits = document.getElementById('limits');

  let frame;
  let ready = false;
  let dirty = false;
  let lastXml;
  let saveTimer;
  let loadTimer;
  let activeTab = 'statement';
  let diagramState = 'idle';
  let pasteBusy = false;
  let pendingImage;
  let pendingMerge;
  let pasteTimer;
  let toastTimer;
  let typesetTries = 0;

  function formatLimit(ms) {
    if (!ms) return '';
    return ms % 1000 === 0 ? ms / 1000 + ' s' : (ms / 1000).toFixed(2) + ' s';
  }

  function typeset() {
    if (window.MathJax && window.MathJax.typesetPromise) {
      window.MathJax.typesetPromise([statementContent]).catch(() => undefined);
      return;
    }
    if (typesetTries++ < 40) setTimeout(typeset, 250);
  }

  function showToast(text, isError) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.classList.toggle('error', !!isError);
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, isError ? 6000 : 3000);
  }

  function updatePaste() {
    pasteButton.disabled = pasteBusy;
  }

  function failPaste(message) {
    clearTimeout(pasteTimer);
    pendingImage = undefined;
    pendingMerge = undefined;
    pasteBusy = false;
    updatePaste();
    showToast(message, true);
  }

  function requestPaste() {
    if (diagramState !== 'ready' || !ready || !frame || pasteBusy) return;
    pasteBusy = true;
    updatePaste();
    showToast('Leyendo el portapapeles…', false);
    api.postMessage({ type: 'pasteImage', key: problem.key });
    clearTimeout(pasteTimer);
    pasteTimer = setTimeout(() => {
      if (pasteBusy) failPaste('No se pudo leer el portapapeles a tiempo.');
    }, 20000);
  }

  function cancelPaste() {
    if (!pasteBusy) return;
    clearTimeout(pasteTimer);
    pendingImage = undefined;
    pendingMerge = undefined;
    pasteBusy = false;
    updatePaste();
    toast.hidden = true;
  }

  function flushSave() {
    if (!frame || !dirty || !lastXml) return;
    clearTimeout(saveTimer);
    saveTimer = undefined;
    dirty = false;
    api.postMessage({ type: 'saveDiagram', key: problem.key, xml: lastXml });
  }

  function queueSave(xml) {
    lastXml = xml;
    dirty = true;
    if (!frame) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 400);
  }

  function showStatus(text, withRetry) {
    statusText.textContent = text;
    status.hidden = false;
    retry.hidden = !withRetry;
    pasteTools.hidden = true;
  }

  function hideStatus() { status.hidden = true; }

  function send(message) {
    if (!frame || !frame.contentWindow) return;
    frame.contentWindow.postMessage(JSON.stringify(message), 'https://embed.diagrams.net');
  }

  function requestDiagram() {
    if (diagramState !== 'idle') return;
    diagramState = 'loading';
    showStatus('Cargando diagrama…', false);
    api.postMessage({ type: 'loadDiagram', key: problem.key });
  }

  function ensureDiagram() {
    if (frame || diagramState !== 'ready' || !lastXml) return;

    showStatus('Cargando draw.io…', false);
    frame = document.createElement('iframe');
    frame.title = 'draw.io: ' + problem.key;
    frame.setAttribute('allow', 'clipboard-read; clipboard-write');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.src = 'https://embed.diagrams.net/?embed=1&proto=json&spin=1&libraries=1&noSaveBtn=1&noExitBtn=1&saveAndExit=0&configure=1';
    host.appendChild(frame);

    loadTimer = setTimeout(() => {
      if (!ready) showStatus('No se pudo cargar draw.io. Comprueba tu conexión.', true);
    }, 5000);
  }

  function activate(name) {
    activeTab = name;
    tabs.forEach((tab) => {
      const active = tab.dataset.tab === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Object.keys(views).forEach((key) => {
      const view = views[key];
      if (view) view.hidden = key !== name;
    });

    if (name === 'diagram') {
      if (diagramState === 'idle') requestDiagram();
      else if (diagramState === 'ready') ensureDiagram();
    } else {
      cancelPaste();
      flushSave();
    }
  }

  retry.addEventListener('click', () => {
    if (!frame) return;
    clearTimeout(loadTimer);
    frame.remove();
    frame = undefined;
    ready = false;
    ensureDiagram();
  });

  function parseMessage(data) {
    if (typeof data !== 'string') return data;
    try { return JSON.parse(data); } catch { return undefined; }
  }

  function handleDrawio(data) {
    const message = parseMessage(data);
    if (!message || typeof message.event !== 'string') return;

    switch (message.event) {
      case 'configure':
        send({
          action: 'configure',
          config: {
            useInternalClipboard: true,
            suppressNewWindows: true,
            passThroughKeys: [{ key: 'v', ctrl: true, shift: true, command: 'pasteImage' }],
          },
        });
        break;
      case 'init':
        ready = true;
        clearTimeout(loadTimer);
        hideStatus();
        pasteTools.hidden = false;
        if (lastXml) {
          send({
            action: 'load',
            xml: lastXml,
            autosave: 1,
            exportProtocol: true,
            dark: document.body.classList.contains('vscode-dark') || document.body.classList.contains('vscode-high-contrast'),
            title: problem.key,
          });
        }
        break;
      case 'autosave':
      case 'save':
        if (typeof message.xml === 'string' && message.xml) queueSave(message.xml);
        break;
      case 'shortcut':
        if (message.command === 'pasteImage') requestPaste();
        break;
      case 'getDiff':
        if (!pendingImage) break;
        if (typeof message.xml !== 'string' || !message.xml) {
          failPaste('draw.io no devolvió el diagrama actual.');
          break;
        }
        {
          const image = pendingImage;
          pendingImage = undefined;
          clearTimeout(pasteTimer);
          api.postMessage({
            type: 'insertDiagramImage',
            key: problem.key,
            xml: message.xml,
            dataUri: image.dataUri,
            width: image.width,
            height: image.height,
          });
          pasteTimer = setTimeout(() => {
            if (pasteBusy) failPaste('No se pudo preparar la imagen para el diagrama.');
          }, 15000);
        }
        break;
      case 'merge':
        if (!pasteBusy) break;
        clearTimeout(pasteTimer);
        if (message.error) {
          pendingMerge = undefined;
          failPaste('draw.io no pudo insertar la imagen.');
        } else {
          pasteBusy = false;
          if (pendingMerge) {
            lastXml = pendingMerge;
            queueSave(lastXml);
          }
          pendingMerge = undefined;
          updatePaste();
          showToast('Imagen pegada en el diagrama.', false);
        }
        break;
      case 'export': {
        const data = typeof message.data === 'string' ? message.data
          : typeof message.xml === 'string' ? message.xml : undefined;
        if (message.format && data) {
          api.postMessage({ type: 'exportDiagram', key: problem.key, format: message.format, data });
        }
        break;
      }
      case 'openLink':
        if (typeof message.href === 'string') {
          api.postMessage({ type: 'openLink', href: message.href });
        }
        break;
    }
  }

  function handleExtension(message) {
    if (!message || message.key !== problem.key) return;

    if (message.type === 'statementLoading') {
      statementStatus.hidden = false;
      statementStatusText.textContent = 'Cargando enunciado…';
      statementRetry.hidden = true;
      statementBrowser.hidden = true;
      statementWarning.hidden = true;
      statementContent.hidden = true;
      return;
    }

    if (message.type === 'statementData') {
      const statement = message.statement || {};
      statementContent.innerHTML = typeof statement.html === 'string' ? statement.html : '';
      statementContent.hidden = false;
      statementStatus.hidden = true;
      statementWarning.hidden = !message.warning;
      statementWarning.textContent = message.warning || '';
      const bits = [];
      if (statement.timeLimitMs) bits.push('Tiempo: ' + formatLimit(statement.timeLimitMs));
      if (statement.memoryLimitMb) bits.push('Memoria: ' + statement.memoryLimitMb + ' MB');
      if (statement.inputFile) bits.push('Entrada: ' + statement.inputFile);
      if (statement.outputFile) bits.push('Salida: ' + statement.outputFile);
      limits.textContent = bits.join(' · ');
      limits.hidden = bits.length === 0;
      typesetTries = 0;
      typeset();
      return;
    }

    if (message.type === 'statementError') {
      statementStatus.hidden = false;
      statementStatusText.textContent = message.message || 'No se pudo cargar el enunciado.';
      statementRetry.hidden = false;
      statementBrowser.hidden = false;
      statementContent.hidden = true;
      return;
    }

    if (message.type === 'clipboardImage') {
      if (!pasteBusy || activeTab !== 'diagram' || !ready) return;
      if (typeof message.dataUri !== 'string' || !message.dataUri) {
        failPaste('El portapapeles no contiene una imagen válida.');
        return;
      }
      pendingImage = { dataUri: message.dataUri, width: Number(message.width), height: Number(message.height) };
      clearTimeout(pasteTimer);
      send({ action: 'getDiff' });
      pasteTimer = setTimeout(() => {
        if (pasteBusy) failPaste('draw.io no respondió a tiempo.');
      }, 8000);
      return;
    }

    if (message.type === 'diagramImageMerged') {
      if (!pasteBusy) return;
      if (typeof message.xml !== 'string' || !message.xml) {
        failPaste('No se pudo preparar la imagen para el diagrama.');
        return;
      }
      pendingMerge = message.xml;
      clearTimeout(pasteTimer);
      send({ action: 'merge', xml: pendingMerge });
      pasteTimer = setTimeout(() => {
        if (pasteBusy) failPaste('draw.io no confirmó la inserción de la imagen.');
      }, 15000);
      return;
    }

    if (message.type === 'pasteImageError') {
      failPaste(message.message || 'No se pudo pegar la imagen.');
      return;
    }

    if (message.type === 'diagramData') {
      if (typeof message.xml !== 'string' || !message.xml) {
        diagramState = 'error';
        showStatus('El diagrama no tiene contenido válido.', false);
        return;
      }
      lastXml = message.xml;
      diagramState = 'ready';
      if (activeTab === 'diagram') ensureDiagram();
      return;
    }

    if (message.type === 'diagramError') {
      diagramState = 'error';
      showStatus(message.message || 'No se pudo cargar el diagrama.', false);
    }
  }

  window.addEventListener('message', (event) => {
    if (event.origin === 'https://embed.diagrams.net') {
      handleDrawio(event.data);
      return;
    }
    if (event.data && typeof event.data === 'object' && typeof event.data.type === 'string') {
      handleExtension(event.data);
    }
  });

  document.querySelectorAll('button[data-action]').forEach((button) => {
    button.addEventListener('click', () => api.postMessage({ type: button.dataset.action, key: problem.key }));
  });
  pasteButton.addEventListener('click', requestPaste);
  document.addEventListener('keydown', (event) => {
    if (activeTab !== 'diagram') return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'v') {
      event.preventDefault();
      requestPaste();
    }
  });
  statementRetry.addEventListener('click', () => {
    api.postMessage({ type: 'reloadStatement', key: problem.key });
  });
  statementBrowser.addEventListener('click', () => {
    api.postMessage({ type: 'browser', key: problem.key });
  });
  statementContent.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href]');
    if (!anchor) return;
    event.preventDefault();
    const href = anchor.getAttribute('href');
    if (href) api.postMessage({ type: 'openLink', key: problem.key, href });
  });
  tabs.forEach((tab) => tab.addEventListener('click', () => activate(tab.dataset.tab)));
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
</script>
</body>
</html>`;
}

interface WebviewMessage {
  type?: string;
  key?: string;
  xml?: string;
  format?: string;
  data?: string;
  href?: string;
  dataUri?: string;
  width?: number;
  height?: number;
}

interface CurrentPanel {
  summary: ProblemSummary;
  ref: ProblemRef;
  diagram?: vscode.Uri;
  diagramError?: string;
  generation: number;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class StatementPanel {
  private panel: vscode.WebviewPanel | undefined;
  private current: CurrentPanel | undefined;

  constructor(
    private readonly statements: StatementService,
    private readonly log: (line: string) => void,
  ) {}

  /**
   * Pinta el enunciado sin esperar al navegador. Si ya es el problema actual,
   * solo lo revela: el iframe de draw.io conserva su estado.
   */
  show(summary: ProblemSummary, ref: ProblemRef): void {
    if (this.panel && this.current?.ref.key === ref.key) {
      this.panel.reveal(undefined, true);
      return;
    }

    if (!this.panel) {
      const panel = vscode.window.createWebviewPanel(
        'codeforces.statement',
        'Codeforces',
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
        { enableScripts: true, retainContextWhenHidden: true },
      );
      panel.onDidDispose(() => {
        this.panel = undefined;
        this.current = undefined;
      });
      panel.webview.onDidReceiveMessage((message: WebviewMessage) =>
        this.handleMessage(message),
      );
      this.panel = panel;
    }

    let diagram: vscode.Uri | undefined;
    let diagramError: string | undefined;
    try {
      diagram = diagramUri(ref);
    } catch (error) {
      diagramError = errorMessage(error);
    }

    this.current = { summary, ref, diagram, diagramError, generation: 0 };
    this.panel.title = `${ref.key}. ${summary.name}`;
    this.panel.webview.html = render(summary, ref);
    void this.loadStatement(false);
  }

  private post(message: unknown): void {
    void this.panel?.webview.postMessage(message);
  }

  private async loadStatement(force: boolean): Promise<void> {
    const current = this.current;
    if (!current) {
      return;
    }
    const generation = ++current.generation;
    this.post({ type: 'statementLoading', key: current.ref.key });

    try {
      const load = await this.statements.load(current.summary, force);
      if (this.current !== current || current.generation !== generation) {
        return;
      }
      this.post({
        type: 'statementData',
        key: current.ref.key,
        statement: load.statement,
        warning: load.warning,
      });
    } catch (error) {
      if (this.current !== current || current.generation !== generation) {
        return;
      }
      this.log(`[statement] ${current.ref.key}: ${errorMessage(error)}`);
      this.post({
        type: 'statementError',
        key: current.ref.key,
        message: errorMessage(error),
      });
    }
  }

  private async handleMessage(message: WebviewMessage): Promise<void> {
    const key = message?.key;
    const current = this.current;
    if (!current || (key && key !== current.ref.key)) {
      return;
    }

    switch (message?.type) {
      case 'open':
        void vscode.commands.executeCommand('codeforces.openFile', current.ref.key);
        break;
      case 'local':
        void vscode.commands.executeCommand('codeforces.runLocal', current.ref.key);
        break;
      case 'debug':
        void vscode.commands.executeCommand('codeforces.debugLocal', current.ref.key);
        break;
      case 'addtest':
        void vscode.commands.executeCommand('codeforces.addTestCase', current.ref.key);
        break;
      case 'browser':
        void vscode.commands.executeCommand('codeforces.openInBrowser', current.ref.key);
        break;
      case 'submit':
        void vscode.commands.executeCommand('codeforces.copyAndOpenSubmit', current.ref.key);
        break;
      case 'reloadStatement':
        void this.loadStatement(true);
        break;
      case 'pasteImage': {
        try {
          const image = await readClipboardImage();
          if (this.current !== current) return;
          this.post({
            type: 'clipboardImage',
            key: current.ref.key,
            dataUri: image.dataUri,
            width: image.width,
            height: image.height,
          });
        } catch (error) {
          if (this.current !== current) return;
          this.post({ type: 'pasteImageError', key: current.ref.key, message: errorMessage(error) });
        }
        break;
      }
      case 'insertDiagramImage': {
        try {
          const merged = insertDiagramImage(message.xml ?? '', {
            dataUri: message.dataUri ?? '',
            width: Number(message.width ?? 0),
            height: Number(message.height ?? 0),
          });
          this.post({ type: 'diagramImageMerged', key: current.ref.key, xml: merged.xml });
        } catch (error) {
          this.post({ type: 'pasteImageError', key: current.ref.key, message: errorMessage(error) });
        }
        break;
      }
      case 'loadDiagram': {
        if (!current.diagram) {
          this.post({
            type: 'diagramError',
            key: current.ref.key,
            message: current.diagramError ?? 'No se pudo abrir el diagrama de este problema.',
          });
          return;
        }
        try {
          const xml = await readDiagram(current.diagram);
          if (this.current !== current) return;
          this.post({ type: 'diagramData', key: current.ref.key, xml });
        } catch (error) {
          if (this.current !== current) return;
          this.post({ type: 'diagramError', key: current.ref.key, message: errorMessage(error) });
        }
        break;
      }
      case 'saveDiagram': {
        if (!current.diagram) {
          void vscode.window.showErrorMessage(
            'Codeforces: no se pudo guardar el diagrama: falta la carpeta del problema.',
          );
          return;
        }
        try {
          await writeDiagram(current.diagram, message.xml ?? '');
        } catch (error) {
          void vscode.window.showErrorMessage(`Codeforces: ${errorMessage(error)}`);
        }
        break;
      }
      case 'exportDiagram': {
        if (!current.diagram) {
          void vscode.window.showErrorMessage(
            'Codeforces: no se pudo exportar el diagrama: falta la carpeta del problema.',
          );
          return;
        }
        try {
          const target = await writeDiagramExport(
            current.diagram,
            message.format ?? '',
            message.data ?? '',
          );
          void vscode.window.showInformationMessage(
            `Codeforces: diagrama exportado en ${vscode.workspace.asRelativePath(target)}.`,
          );
        } catch (error) {
          void vscode.window.showErrorMessage(`Codeforces: ${errorMessage(error)}`);
        }
        break;
      }
      case 'openLink':
        try {
          const uri = vscode.Uri.parse(message.href ?? '');
          if (uri.scheme !== 'http' && uri.scheme !== 'https') {
            throw new Error('Enlace no permitido.');
          }
          await vscode.env.openExternal(uri);
        } catch (error) {
          void vscode.window.showErrorMessage(`Codeforces: ${errorMessage(error)}`);
        }
        break;
    }
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = undefined;
    this.current = undefined;
  }

  /** Abre el enunciado en el navegador externo (fallback si Cloudflare falla). */
  static browserUrl(problem: ProblemSummary): string {
    return problemUrl(problem);
  }
}
