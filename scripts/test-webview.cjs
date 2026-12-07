// Pruebas del panel del enunciado con `vscode` simulado.
// Ejecuta sobre out/:  npx tsc && node scripts/test-webview.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const fake = {
  panel: undefined,
  messageHandler: undefined,
  commands: [],
  posted: [],
  stats: 0,
  statementLoads: [],
  statementMode: 'ok',
};

const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-webview-'));

class Uri {
  constructor(fsPath) {
    this.fsPath = path.resolve(fsPath);
    this.scheme = 'file';
    this.path = this.fsPath.replace(/\\/g, '/');
  }
  static file(value) {
    return new Uri(value);
  }
  static joinPath(base, ...segments) {
    return new Uri(path.join(base.fsPath, ...segments));
  }
  static parse(value) {
    return { scheme: value.split(':')[0], value, toString: () => value };
  }
  toString() {
    return `file:///${this.path.replace(/^\//, '')}`;
  }
}

const vscodeStub = {
  ViewColumn: { One: 1, Beside: -2 },
  Uri,
  window: {
    createWebviewPanel: (_viewType, _title, _column, _options) => {
      const panel = {
        title: '',
        webview: {
          html: '',
          postMessage: (message) => {
            fake.posted.push(message);
            return Promise.resolve(true);
          },
          onDidReceiveMessage: (handler) => {
            fake.messageHandler = handler;
            return { dispose: () => undefined };
          },
        },
        onDidDispose: () => ({ dispose: () => undefined }),
        reveal: () => undefined,
      };
      fake.panel = panel;
      return panel;
    },
    showErrorMessage: async () => undefined,
    showInformationMessage: async () => undefined,
  },
  workspace: {
    workspaceFolders: undefined,
    getConfiguration: () => ({ get: (_key, fallback) => fallback }),
    asRelativePath: (uri) => uri.fsPath,
    fs: {
      async stat(uri) {
        fake.stats += 1;
        await fs.promises.stat(uri.fsPath);
      },
      async readFile(uri) {
        return fs.promises.readFile(uri.fsPath);
      },
      async writeFile(uri, data) {
        await fs.promises.mkdir(path.dirname(uri.fsPath), { recursive: true });
        await fs.promises.writeFile(uri.fsPath, data);
      },
      async createDirectory(uri) {
        await fs.promises.mkdir(uri.fsPath, { recursive: true });
      },
    },
  },
  commands: {
    executeCommand: async (command, key) => {
      fake.commands.push({ command, key });
    },
  },
  env: {
    openExternal: async () => true,
  },
};

vscodeStub.workspace.workspaceFolders = [{ uri: Uri.file(workspaceDir) }];

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscodeStub;
  return originalLoad.call(this, request, parent, isMain);
};

const statement = require(path.join(__dirname, '..', 'out', 'webview', 'statement.js'));
const clipboardImage = require(path.join(__dirname, '..', 'out', 'editor', 'clipboard-image.js'));

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let clipboardResult = { dataUri: PNG, width: 100, height: 50 };
let clipboardError;
clipboardImage.readClipboardImage = async () => {
  if (clipboardError) {
    throw clipboardError;
  }
  return clipboardResult;
};

const STATEMENT = {
  html: '<p>Enunciado de prueba con $$$n$$$.</p>',
  samples: [{ input: '1 2\n', output: '3\n' }],
  timeLimitMs: 2000,
  memoryLimitMb: 256,
  fetchedAt: 1,
};

const statements = {
  async load(summary, force) {
    fake.statementLoads.push({ summary, force });
    if (fake.statementMode === 'error') {
      throw new Error('No se pudo leer el enunciado.');
    }
    return { statement: STATEMENT, warning: undefined };
  },
};

const log = [];
const panel = new statement.StatementPanel(statements, (line) => log.push(line));

function problemParts(key) {
  const match = /^(\d+)([A-Z]\d?)$/.exec(key);
  return { contestId: Number(match[1]), index: match[2] };
}

function summaryFor(key, overrides = {}) {
  return {
    ...problemParts(key),
    name: 'Problema de prueba',
    rating: 1200,
    tags: ['math', 'greedy'],
    ...overrides,
  };
}

function refFor(key) {
  return {
    ...problemParts(key),
    slug: 'problema-de-prueba',
    key,
    solutionUri: Uri.file(
      path.join(workspaceDir, 'codeforces', `${key}-problema-de-prueba`, 'solution.cpp'),
    ),
  };
}

function captureHtml(key, overrides = {}) {
  panel.show(summaryFor(key, overrides), refFor(key));
  return fake.panel.webview.html;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('la barra tiene seis botones de accion', () => {
  const html = captureHtml('1920A');
  const actions = [...html.matchAll(/data-action="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(actions, ['open', 'local', 'debug', 'addtest', 'browser', 'submit']);
});

test('cada boton es un icono con etiqueta y tooltip', () => {
  const html = captureHtml('1920B');
  for (const action of ['open', 'local', 'debug', 'addtest', 'browser', 'submit']) {
    const button = new RegExp(`<button class="icon" data-action="${action}"([^>]*)>`).exec(html);
    assert.ok(button, `falta el boton ${action}`);
    assert.match(button[1], /aria-label="[^"]+"/, `sin aria-label en ${action}`);
    assert.match(button[1], /data-tip="[^"]+"/, `sin tooltip en ${action}`);
    assert.ok(!button[1].includes('title='), 'el tooltip nativo duplicaria el personalizado');
  }
  assert.ok(!/>(Abrir archivo|Probar local|Enviar)</.test(html), 'no debe quedar texto de boton');
});

test('los iconos son SVG en linea con el color del tema', () => {
  const html = captureHtml('1920C');
  const icons = [...html.matchAll(/<svg viewBox="0 0 24 24"[^>]*stroke="currentColor"/g)];
  assert.equal(icons.length, 7, 'seis acciones y el boton de pegar imagen');
  assert.ok(html.includes('data-tip="Añadir test: crea un caso propio'), 'tooltip de Añadir test');
  assert.ok(html.includes('data-tip="Copiar y abrir envío: copia la solución'), 'tooltip de envío');
});

test('el panel tiene pestanas de enunciado y diagrama', () => {
  const html = captureHtml('1920D');
  assert.match(html, /role="tablist"/);
  assert.match(html, /data-tab="statement"/);
  assert.match(html, /data-tab="diagram"/);
  assert.match(html, /id="statement-view"/);
  assert.match(html, /id="diagram-view"/);
});

test('MathJax entiende el TeX de Codeforces ($$$)', () => {
  const html = captureHtml('1920E');
  assert.ok(html.includes("inlineMath: [['$$$', '$$$']"), 'matematica en linea');
  assert.ok(html.includes("displayMath: [['$$$$', '$$$$']"), 'matematica en bloque');
  assert.ok(html.includes('cdn.jsdelivr.net/npm/mathjax@3'), 'MathJax desde CDN');
});

test('el diagrama usa el iframe oficial de draw.io', () => {
  const html = captureHtml('1920F');
  assert.match(html, /frame-src https:\/\/embed\.diagrams\.net/);
  assert.ok(html.includes('https://embed.diagrams.net/?embed=1&proto=json'));
  assert.ok(html.includes('useInternalClipboard: true'), 'portapapeles interno');
  assert.ok(html.includes('suppressNewWindows: true'), 'sin ventanas emergentes');
  assert.ok(html.includes("action: 'load'"), 'accion load');
  assert.ok(html.includes('autosave: 1'), 'autoguardado');
});

test('el diagrama ofrece pegar imagenes con Ctrl+Shift+V', () => {
  const html = captureHtml('1920G');
  assert.ok(html.includes('id="paste-image"'), 'boton de pegar');
  assert.ok(html.includes('Pegar imagen del portapapeles (Ctrl+Shift+V)'), 'tooltip del atajo');
  assert.ok(html.includes('passThroughKeys'), 'atajo dentro del iframe');
  assert.ok(html.includes("command: 'pasteImage'"), 'comando reenviado al panel');
  assert.ok(html.includes("action: 'getDiff'"), 'pide el XML actual antes de fusionar');
  assert.ok(html.includes("action: 'merge'"), 'fusiona sin recargar el diagrama');
});

test('el script del panel es JavaScript valido', () => {
  const html = captureHtml('1920H');
  const match = /<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match, 'falta el script del panel');
  assert.doesNotThrow(() => new Function(match[1]));
});

test('show pinta el enunciado de inmediato, sin leer el diagrama', () => {
  fake.stats = 0;
  const html = captureHtml('1920I');
  assert.equal(fake.stats, 0, 'no debe consultar el diagrama al abrir');
  assert.ok(html.includes('id="statement-content"'));
  assert.ok(html.includes('Cargando enunciado…'));
  assert.ok(!/<iframe[\s>]/i.test(html), 'el iframe no se crea al abrir');
});

test('el enunciado llega por mensaje tras cargarlo', async () => {
  fake.posted.length = 0;
  captureHtml('1920J');
  await tick();
  const loading = fake.posted.find((message) => message.type === 'statementLoading');
  const data = fake.posted.find((message) => message.type === 'statementData');
  assert.ok(loading, 'avisa de la carga');
  assert.ok(data, 'envia el enunciado');
  assert.equal(data.key, '1920J');
  assert.equal(data.statement.timeLimitMs, 2000);
  assert.match(data.statement.html, /Enunciado de prueba/);
  assert.equal(data.warning, undefined);
});

test('si el enunciado falla, se puede reintentar', async () => {
  fake.statementMode = 'error';
  fake.posted.length = 0;
  captureHtml('1920K');
  await tick();
  const error = fake.posted.find((message) => message.type === 'statementError');
  assert.ok(error);
  assert.match(error.message, /No se pudo leer/);

  fake.statementMode = 'ok';
  fake.posted.length = 0;
  await fake.messageHandler({ type: 'reloadStatement', key: '1920K' });
  await tick();
  assert.equal(fake.statementLoads.at(-1).force, true, 'reintentar debe forzar la descarga');
  assert.ok(fake.posted.some((message) => message.type === 'statementData'));
});

test('el diagrama se carga solo cuando la webview lo pide', async () => {
  captureHtml('1921A');
  await tick();
  fake.posted.length = 0;
  assert.deepEqual(fake.posted, [], 'no debe enviarse nada sin pedirlo');

  await fake.messageHandler({ type: 'loadDiagram', key: '1921A' });
  const reply = fake.posted.find((message) => message.type === 'diagramData');
  assert.ok(reply, 'responde con el diagrama');
  assert.equal(reply.key, '1921A');
  assert.ok(reply.xml.includes('<mxfile'), 'devuelve la plantilla vacia');
});

test('un diagrama invalido responde con error y no toca el enunciado', async () => {
  const dir = path.join(workspaceDir, 'codeforces', '9999A-problema-de-prueba');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'diagram.drawio'), 'no es un diagrama', 'utf8');

  const html = captureHtml('9999A');
  assert.ok(html.includes('id="statement-content"'), 'el enunciado sigue pintado');

  await fake.messageHandler({ type: 'loadDiagram', key: '9999A' });
  const reply = fake.posted.find((message) => message.type === 'diagramError');
  assert.ok(reply);
  assert.match(reply.message, /no es un XML de draw\.io valido/);
});

test('guarda el diagrama cuando draw.io lo pide', async () => {
  const key = '9998A';
  const html = captureHtml(key);
  assert.ok(html);

  const xml = `<mxfile host="app.diagrams.net"><diagram id="p" name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>`;
  await fake.messageHandler({ type: 'saveDiagram', key, xml });

  const saved = fs.readFileSync(
    path.join(workspaceDir, 'codeforces', `${key}-problema-de-prueba`, 'diagram.drawio'),
    'utf8',
  );
  assert.equal(saved, xml);
});

test('ignora peticiones de un problema que ya no esta abierto', async () => {
  captureHtml('1922A');
  await tick();
  fake.posted.length = 0;

  await fake.messageHandler({ type: 'loadDiagram', key: '1922B' });
  assert.deepEqual(fake.posted, []);

  await fake.messageHandler({ type: 'pasteImage', key: '1922B' });
  assert.deepEqual(fake.posted, []);
});

test('un nombre con </script> no se inyecta en el HTML', () => {
  const html = captureHtml('1923A', {
    name: '</script><img src=x onerror=alert(1)>',
  });
  assert.ok(!html.includes('<img src=x'), 'el nombre viaja escapado');
  assert.equal((html.match(/<\/script>/g) ?? []).length, 3, 'solo los tres scripts propios');
});

test('las acciones siguen llegando a los comandos', async () => {
  captureHtml('1924A');
  await tick();
  fake.commands.length = 0;

  const expected = {
    open: 'codeforces.openFile',
    local: 'codeforces.runLocal',
    debug: 'codeforces.debugLocal',
    addtest: 'codeforces.addTestCase',
    browser: 'codeforces.openInBrowser',
    submit: 'codeforces.copyAndOpenSubmit',
  };
  for (const [type, command] of Object.entries(expected)) {
    await fake.messageHandler({ type, key: '1924A' });
    assert.deepEqual(fake.commands.at(-1), { command, key: '1924A' });
  }
});

test('pegar imagen devuelve el data URI del portapapeles', async () => {
  captureHtml('1925A');
  await tick();
  fake.posted.length = 0;
  clipboardError = undefined;
  clipboardResult = { dataUri: PNG, width: 100, height: 50 };

  await fake.messageHandler({ type: 'pasteImage', key: '1925A' });
  const reply = fake.posted.find((message) => message.type === 'clipboardImage');
  assert.ok(reply, 'responde con la imagen');
  assert.equal(reply.dataUri, PNG);
  assert.equal(reply.width, 100);
  assert.equal(reply.height, 50);
});

test('un portapapeles vacio responde con un error legible', async () => {
  captureHtml('1926A');
  await tick();
  fake.posted.length = 0;
  clipboardError = new Error('No hay ninguna imagen en el portapapeles.');
  await fake.messageHandler({ type: 'pasteImage', key: '1926A' });
  const reply = fake.posted.find((message) => message.type === 'pasteImageError');
  assert.ok(reply);
  assert.match(reply.message, /No hay ninguna imagen/);
  clipboardError = undefined;
});

test('insertDiagramImage devuelve el XML listo para merge', async () => {
  captureHtml('1927A');
  await tick();
  fake.posted.length = 0;

  const xml =
    '<mxfile host="app.diagrams.net"><diagram id="p" name="Page-1">' +
    '<mxGraphModel dx="800" dy="600" grid="1" pageScale="1" pageWidth="850" pageHeight="1100">' +
    '<root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

  await fake.messageHandler({
    type: 'insertDiagramImage',
    key: '1927A',
    xml,
    dataUri: PNG,
    width: 100,
    height: 50,
  });

  const reply = fake.posted.find((message) => message.type === 'diagramImageMerged');
  assert.ok(reply, 'devuelve el diagrama fusionado');
  assert.match(reply.xml, /shape=image/);
  assert.match(reply.xml, /image=data:image\/png,/);
  assert.ok(!reply.xml.includes('image=data:image/png;base64,'), 'estilo compatible con draw.io');
});

test('exportar el diagrama escribe diagram.png', async () => {
  const key = '1928A';
  captureHtml(key);
  await tick();
  fake.posted.length = 0;

  await fake.messageHandler({
    type: 'exportDiagram',
    key,
    format: 'png',
    data: PNG,
  });

  const file = path.join(workspaceDir, 'codeforces', `${key}-problema-de-prueba`, 'diagram.png');
  assert.ok(fs.existsSync(file), 'debe crear diagram.png');
  assert.deepEqual(fs.readFileSync(file), Buffer.from(PNG.split(',')[1], 'base64'));
});

test('el analisis del portapapeles valida la imagen y avisa en macOS/Linux', () => {
  const payload = PNG.split(',')[1];
  const parsed = clipboardImage.parseClipboardImageOutput(
    JSON.stringify({ width: 100, height: 50, data: payload }),
  );
  assert.equal(parsed.dataUri, PNG);
  assert.equal(parsed.width, 100);
  assert.equal(parsed.height, 50);

  assert.throws(
    () => clipboardImage.parseClipboardImageOutput('{"empty":true}'),
    /No hay ninguna imagen.*Win\+Shift\+S/,
  );
  assert.throws(() => clipboardImage.parseClipboardImageOutput('{'), /resultado inesperado/);
  assert.throws(
    () => clipboardImage.parseClipboardImageOutput(JSON.stringify({ width: 1, height: 1, data: 'AAAA' })),
    /formato valido|PNG valida|esta vacia/,
  );
});

(async () => {
  let failures = 0;
  for (const { name, fn } of tests) {
    fake.posted.length = 0;
    fake.commands.length = 0;
    fake.statementMode = 'ok';
    clipboardError = undefined;
    try {
      await fn();
      console.log(`OK    ${name}`);
    } catch (error) {
      failures += 1;
      console.log(`FALLO ${name}\n      ${error.message}`);
    }
  }
  fs.rmSync(workspaceDir, { recursive: true, force: true });
  console.log(failures === 0 ? '\nWebview OK' : `\n${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
})();
