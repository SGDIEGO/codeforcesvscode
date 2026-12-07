// Pruebas de la vista de perfil: formato, modelo, mapeo de la API y mensajes.
// Ejecuta sobre out/:  npx tsc && node scripts/test-profile.cjs
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const opened = [];
const executed = [];
let messageListener;
let visibilityListener;
let disposeListener;

const vscodeStub = {
  Uri: {
    parse(value) {
      return { value, toString: () => value };
    },
  },
  env: {
    async openExternal(uri) {
      opened.push(uri.toString ? uri.toString() : String(uri));
    },
  },
  commands: {
    async executeCommand(command, arg) {
      executed.push([command, arg]);
      return true;
    },
  },
  window: {},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscodeStub;
  return originalLoad.call(this, request, parent, isMain);
};

const format = require(path.join(__dirname, '..', 'out', 'profile', 'format.js'));
const viewModel = require(path.join(__dirname, '..', 'out', 'profile', 'view-model.js'));
const view = require(path.join(__dirname, '..', 'out', 'profile', 'view.js'));
const apiProfile = require(path.join(__dirname, '..', 'out', 'api', 'profile.js'));

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);
const NOW_SECONDS = Math.floor(NOW / 1000);

const INFO = {
  handle: 'tourist',
  rating: 3800,
  rank: 'legendary grandmaster',
  maxRating: 3971,
  maxRank: 'legendary grandmaster',
  contribution: 150,
  friendOfCount: 42,
  country: 'Russia',
  organization: 'ITMO',
  firstName: 'Gennady',
  lastName: 'Korotkevich',
  avatar: 'https://userpic.codeforces.org/422/title/5b9e6d1a.jpg',
  registrationTimeSeconds: 1266580800,
  lastOnlineTimeSeconds: NOW_SECONDS - 120,
};

const RATING = [
  {
    contestId: 1,
    contestName: 'Contest 1',
    handle: 'tourist',
    rank: 10,
    ratingUpdateTimeSeconds: NOW_SECONDS - 86400,
    oldRating: 1500,
    newRating: 1600,
  },
  {
    contestId: 2,
    contestName: 'Contest 2',
    handle: 'tourist',
    rank: 5,
    ratingUpdateTimeSeconds: NOW_SECONDS - 43200,
    oldRating: 1600,
    newRating: 1550,
  },
];

const SUBMISSIONS = [
  {
    id: 1,
    creationTimeSeconds: NOW_SECONDS - 3600,
    verdict: 'OK',
    programmingLanguage: 'GNU G++20',
    timeConsumedMillis: 15,
    memoryConsumedBytes: 1024 * 1024,
    problem: { contestId: 1920, index: 'A', name: 'Satisfying Constraints', rating: 800 },
  },
  {
    id: 2,
    creationTimeSeconds: NOW_SECONDS - 7200,
    verdict: 'WRONG_ANSWER',
    programmingLanguage: 'GNU G++20',
    timeConsumedMillis: 20,
    memoryConsumedBytes: 2048,
    problem: { contestId: 1920, index: 'B', name: 'Summation Game', rating: 1100 },
  },
];

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('formatDate y timeAgo producen textos legibles', () => {
  assert.equal(format.formatDate(undefined), '—');
  assert.match(format.formatDate(Date.UTC(2026, 5, 15, 12) / 1000), /2026/);
  assert.equal(format.timeAgo(NOW_SECONDS - 30, NOW), 'ahora');
  assert.equal(format.timeAgo(NOW_SECONDS - 180, NOW), 'hace 3 min');
  assert.equal(format.timeAgo(NOW_SECONDS - 7200, NOW), 'hace 2 h');
  assert.equal(format.timeAgo(NOW_SECONDS - 3 * 86400, NOW), 'hace 3 d');
  assert.equal(format.timeAgo(undefined, NOW), '—');
});

test('los veredictos se traducen y se agrupan por tono', () => {
  assert.equal(format.verdictText('OK'), 'Aceptado');
  assert.equal(format.verdictText('WRONG_ANSWER'), 'Respuesta incorrecta');
  assert.equal(format.verdictText('TIME_LIMIT_EXCEEDED'), 'Tiempo límite');
  assert.equal(format.verdictText('OTRO_ESTADO'), 'otro estado');
  assert.equal(format.verdictText(undefined), 'Sin veredicto');
  assert.equal(format.verdictTone('OK'), 'ok');
  assert.equal(format.verdictTone('WRONG_ANSWER'), 'error');
  assert.equal(format.verdictTone('TIME_LIMIT_EXCEEDED'), 'warn');
  assert.equal(format.verdictTone(undefined), 'muted');
});

test('rankColor usa las franjas de Codeforces', () => {
  assert.equal(format.rankColor(undefined), 'var(--vscode-descriptionForeground)');
  assert.equal(format.rankColor(800), '#9aa4b2');
  assert.equal(format.rankColor(1300), '#2ecc71');
  assert.equal(format.rankColor(1500), '#03a89e');
  assert.equal(format.rankColor(1800), '#3b82f6');
  assert.equal(format.rankColor(2000), '#a855f7');
  assert.equal(format.rankColor(2300), '#f59e0b');
  assert.equal(format.rankColor(2600), '#ef4444');
  assert.equal(format.rankColor(3300), '#dc2626');
});

test('formatDuration y formatMemory respetan las unidades', () => {
  assert.equal(format.formatDuration(15), '15 ms');
  assert.equal(format.formatDuration(-1), '—');
  assert.equal(format.formatMemory(512), '512 B');
  assert.equal(format.formatMemory(2048), '2.0 KB');
  assert.equal(format.formatMemory(5 * 1024 * 1024), '5.0 MB');
});

test('ratingSeries normaliza los puntos y calcula el delta', () => {
  const series = format.ratingSeries(RATING, 280, 96, 8);
  assert.equal(series.points.length, 2);
  assert.equal(series.min, 1550);
  assert.equal(series.max, 1600);
  assert.equal(series.last, 1550);
  assert.equal(series.delta, -50);
  for (const point of series.points) {
    assert.ok(point.x >= 8 && point.x <= 272);
    assert.ok(point.y >= 8 && point.y <= 88);
  }

  const single = format.ratingSeries([RATING[0]], 280, 96, 8);
  assert.equal(single.points[0].x, 140);
  assert.equal(single.delta, undefined);
  assert.equal(format.ratingSeries([], 280, 96, 8).points.length, 0);
  assert.equal(format.polylinePoints(series.points), `${series.points[0].x.toFixed(1)},${series.points[0].y.toFixed(1)} ${series.points[1].x.toFixed(1)},${series.points[1].y.toFixed(1)}`);
});

test('buildProfileViewModel arma todo lo que pinta la vista', () => {
  const model = viewModel.buildProfileViewModel(INFO, RATING, SUBMISSIONS, 123, NOW);
  assert.equal(model.handle, 'tourist');
  assert.equal(model.name, 'Gennady Korotkevich');
  assert.equal(model.place, 'Russia · ITMO');
  assert.equal(model.avatar, INFO.avatar);
  assert.equal(model.rating, 3800);
  assert.equal(model.maxRating, 3971);
  assert.equal(model.solved, 123);
  assert.equal(model.contests, 2);
  assert.equal(model.ratingColor, '#dc2626');
  assert.equal(model.chart.min, 1550);
  assert.equal(model.chart.delta, -50);
  assert.equal(model.submissions.length, 2);
  assert.equal(model.submissions[0].key, '1920A');
  assert.equal(model.submissions[0].verdict, 'Aceptado');
  assert.equal(model.submissions[0].when, 'hace 1 h');
  assert.equal(model.submissions[0].duration, '15 ms');
  assert.equal(model.submissions[0].memory, '1.0 MB');
  assert.equal(model.updated, 'ahora');
});

test('el mapeo de user.info conserva los campos publicos', () => {
  const mapped = apiProfile.mapUserInfo(INFO);
  assert.equal(mapped.handle, 'tourist');
  assert.equal(mapped.maxRating, 3971);
  assert.equal(mapped.country, 'Russia');
  assert.equal(mapped.avatar, INFO.avatar);
  assert.equal(mapped.registrationTimeSeconds, INFO.registrationTimeSeconds);
});

test('el mapeo de rating descarta entradas invalidas', () => {
  const mapped = apiProfile.mapRatingChange(RATING[0]);
  assert.equal(mapped.newRating, 1600);
  assert.equal(apiProfile.mapRatingChange({ contestName: 'x' }), undefined);
});

test('el mapeo de envios exige contestId, indice y nombre', () => {
  const mapped = apiProfile.mapSubmission(SUBMISSIONS[0]);
  assert.equal(mapped.problem.name, 'Satisfying Constraints');
  assert.equal(mapped.programmingLanguage, 'GNU G++20');
  assert.equal(
    apiProfile.mapSubmission({ id: 1, creationTimeSeconds: 0, problem: { contestId: 1920 } }),
    undefined,
  );
});

function createView() {
  const messages = [];
  const viewObject = {
    visible: true,
    webview: {
      options: {},
      html: '',
      cspSource: 'vscode-resource:',
      onDidReceiveMessage(listener) {
        messageListener = listener;
        return { dispose() {} };
      },
      postMessage(message) {
        messages.push(message);
        return Promise.resolve(true);
      },
    },
    onDidChangeVisibility(listener) {
      visibilityListener = listener;
      return { dispose() {} };
    },
    onDidDispose(listener) {
      disposeListener = listener;
      return { dispose() {} };
    },
  };
  return { viewObject, messages };
}

function createProvider(overrides = {}) {
  const calls = [];
  const api = {
    async userInfo(handle, force) {
      calls.push(['userInfo', handle, force]);
      return INFO;
    },
    async ratingHistory(handle, force) {
      calls.push(['ratingHistory', handle, force]);
      return RATING;
    },
    async recentSubmissions(handle, count, force) {
      calls.push(['recentSubmissions', handle, count, force]);
      return SUBMISSIONS;
    },
    ...overrides.api,
  };
  const provider = new view.ProfileViewProvider({
    api,
    getHandle: overrides.getHandle ?? (() => 'tourist'),
    getSolvedCount: overrides.getSolvedCount ?? (() => 123),
    log: () => undefined,
  });
  return { provider, calls, api };
}

test('la vista resuelve y publica los datos del perfil', async () => {
  const { provider } = createProvider();
  const { viewObject, messages } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();

  assert.match(viewObject.webview.html, /Content-Security-Policy/);
  assert.match(viewObject.webview.html, /default-src 'none'/);
  assert.match(viewObject.webview.html, /script-src 'nonce-[a-f0-9]+';/);
  assert.doesNotMatch(viewObject.webview.html, /script-src[^;]*unsafe-inline/);
  assert.doesNotMatch(viewObject.webview.html, /<script[^>]+src=/);
  assert.match(viewObject.webview.html, /Perfil de Codeforces/);
  assert.equal(messages[0].type, 'profileLoading');
  const data = messages.find((message) => message.type === 'profileData');
  assert.ok(data);
  assert.equal(data.data.handle, 'tourist');
  assert.equal(data.data.solved, 123);
  assert.equal(data.data.submissions.length, 2);
  assert.equal(data.warnings.length, 0);

  const script = viewObject.webview.html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/);
  assert.ok(script);
  assert.doesNotThrow(() => new Function(script[1]));
});

test('sin handle la vista muestra el estado vacio', async () => {
  const { provider } = createProvider({ getHandle: () => undefined });
  const { viewObject, messages } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();
  assert.deepEqual(messages.map((message) => message.type), ['profileEmpty']);
});

test('un error de user.info se comunica a la vista', async () => {
  const { provider } = createProvider({
    api: {
      async userInfo() {
        throw new Error('sin conexion');
      },
    },
  });
  const { viewObject, messages } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();
  const error = messages.find((message) => message.type === 'profileError');
  assert.ok(error);
  assert.match(error.message, /sin conexion/);
});

test('si falla el rating se muestran los datos y un aviso', async () => {
  const { provider } = createProvider({
    api: {
      async ratingHistory() {
        throw new Error('rating caido');
      },
    },
  });
  const { viewObject, messages } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();
  const data = messages.find((message) => message.type === 'profileData');
  assert.ok(data);
  assert.equal(data.data.contests, 0);
  assert.match(data.warnings.join(' '), /rating caido/);
});

test('el boton de refrescar fuerza una nueva carga', async () => {
  const { provider, calls } = createProvider();
  const { viewObject } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();
  calls.length = 0;
  messageListener({ type: 'refresh' });
  await provider.whenIdle();
  assert.equal(calls[0][0], 'userInfo');
  assert.equal(calls[0][2], true);
});

test('los enlaces abren solo URLs de Codeforces', async () => {
  opened.length = 0;
  const { provider } = createProvider();
  const { viewObject } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();

  messageListener({ type: 'openProfile' });
  messageListener({ type: 'openSubmissions' });
  messageListener({ type: 'openSettings' });
  await provider.whenIdle();

  assert.deepEqual(opened, [
    'https://codeforces.com/profile/tourist',
    'https://codeforces.com/submissions/tourist',
    'https://codeforces.com/settings/profile',
  ]);
});

test('un envio abre el problema y valida contestId e indice', async () => {
  executed.length = 0;
  const { provider } = createProvider();
  const { viewObject } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();

  messageListener({ type: 'openProblem', contestId: 1920, index: 'A' });
  messageListener({ type: 'openProblem', contestId: -1, index: 'A' });
  messageListener({ type: 'openProblem', contestId: 1920, index: '<script>' });
  await provider.whenIdle();

  assert.deepEqual(executed, [['codeforces.openProblem', '1920A']]);
});

test('notificar un cambio de handle recarga o vacia la vista', async () => {
  let current = 'tourist';
  const { provider } = createProvider({ getHandle: () => current });
  const { viewObject, messages } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();
  messages.length = 0;

  current = undefined;
  provider.notifyHandleChanged(true);
  await provider.whenIdle();
  assert.deepEqual(messages.map((message) => message.type), ['profileEmpty']);
});

test('la visibilidad vuelve a cargar la vista', async () => {
  let loads = 0;
  const { provider } = createProvider({
    api: {
      async userInfo(handle, force) {
        loads += 1;
        return INFO;
      },
    },
  });
  const { viewObject } = createView();
  provider.resolveWebviewView(viewObject, {}, { onCancellationRequested: () => ({ dispose() {} }) });
  await provider.whenIdle();
  loads = 0;
  visibilityListener();
  await provider.whenIdle();
  assert.equal(loads, 1);
  assert.equal(typeof disposeListener, 'function');
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`OK    ${name}`);
    } catch (error) {
      failed += 1;
      console.error(`FALLO ${name}`);
      console.error(error);
    }
  }
  if (failed > 0) {
    console.error(`\n${failed} prueba(s) fallaron`);
    process.exitCode = 1;
  } else {
    console.log('\nPerfil OK');
  }
})();
