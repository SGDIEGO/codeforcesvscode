// Pruebas de filtros, claves de problema y paginacion del arbol.
// Ejecuta sobre out/:  npx tsc && node scripts/test-problems.cjs
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

// --- vscode simulado -------------------------------------------------------
class EventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (listener) => {
      this.listeners.push(listener);
      return { dispose: () => undefined };
    };
  }
  fire(value) {
    for (const listener of this.listeners) listener(value);
  }
}

class TreeItem {
  constructor(label, collapsibleState) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}

const config = { pageSize: 100 };

const vscodeStub = {
  EventEmitter,
  TreeItem,
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  ThemeIcon: class {
    constructor(id, color) {
      this.id = id;
      this.color = color;
    }
  },
  ThemeColor: class {
    constructor(id) {
      this.id = id;
    }
  },
  MarkdownString: class {
    constructor(value) {
      this.value = value;
    }
  },
  workspace: {
    getConfiguration: () => ({
      get: (key, fallback) => (key === 'problemsPageSize' ? config.pageSize : fallback),
    }),
  },
  window: {},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscodeStub;
  return originalLoad.call(this, request, parent, isMain);
};

const filters = require(path.join(__dirname, '..', 'out', 'problems', 'filters.js'));
const keys = require(path.join(__dirname, '..', 'out', 'problems', 'key.js'));
const providerModule = require(path.join(__dirname, '..', 'out', 'problems', 'provider.js'));

const PROBLEMS = [
  { contestId: 1920, index: 'A', name: 'Satisfying Constraints', rating: 800, tags: ['greedy', 'math'] },
  { contestId: 1920, index: 'B', name: 'Summation Game', rating: 1100, tags: ['games', 'greedy'] },
  { contestId: 1920, index: 'C', name: 'Partitioning the Array', rating: 1600, tags: ['math'] },
  { contestId: 1920, index: 'D', name: 'Array Repetition', tags: ['binary search'] },
  { contestId: 4, index: 'A', name: 'Watermelon', rating: 800, tags: ['brute force', 'math'] },
];

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('busca por clave, contestId y nombre', () => {
  const byKey = filters.filterProblems(PROBLEMS, { search: '4A' });
  assert.deepEqual(byKey.map((p) => p.name), ['Watermelon']);
  const byContest = filters.filterProblems(PROBLEMS, { search: '1920' });
  assert.equal(byContest.length, 4);
  const byName = filters.filterProblems(PROBLEMS, { search: 'water' });
  assert.equal(byName.length, 1);
});

test('el rango de rating excluye los problemas sin rating', () => {
  const result = filters.filterProblems(PROBLEMS, { minRating: 800, maxRating: 1100 });
  assert.deepEqual(result.map((p) => p.index), ['A', 'B', 'A']);
});

test('los tags se combinan con AND', () => {
  const result = filters.filterProblems(PROBLEMS, { tags: ['greedy', 'math'] });
  assert.deepEqual(result.map((p) => `${p.contestId}${p.index}`), ['1920A']);
});

test('los tags no distinguen mayusculas', () => {
  const result = filters.filterProblems(PROBLEMS, { tags: ['MATH'] });
  assert.equal(result.length, 3);
});

test('filtra resueltos y no resueltos', () => {
  const solved = new Set(['1920A', '4A']);
  assert.deepEqual(
    filters.filterProblems(PROBLEMS, { status: 'solved' }, solved).map((p) => p.index),
    ['A', 'A'],
  );
  assert.equal(filters.filterProblems(PROBLEMS, { status: 'unsolved' }, solved).length, 3);
  assert.equal(filters.filterProblems(PROBLEMS, { status: 'all' }).length, 5);
});

test('sin filtros devuelve todos', () => {
  assert.equal(filters.filterProblems(PROBLEMS, {}).length, PROBLEMS.length);
  assert.equal(filters.hasFilters({}), false);
  assert.equal(filters.hasFilters({ status: 'solved' }), true);
});

test('normalizeFilters descarta valores invalidos', () => {
  assert.deepEqual(filters.normalizeFilters(null), {});
  assert.deepEqual(
    filters.normalizeFilters({
      search: '  dos  ',
      minRating: -5,
      maxRating: 1600,
      tags: ['math', 'math', 3],
      status: 'raro',
    }),
    { search: 'dos', maxRating: 1600, tags: ['math'] },
  );
});

test('describeFilters resume los filtros activos', () => {
  assert.equal(filters.describeFilters({}), 'Sin filtros');
  assert.equal(
    filters.describeFilters({ minRating: 800, maxRating: 1200, tags: ['math'], status: 'solved' }),
    'Rating 800–1200 · 1 tema · Resueltos',
  );
  assert.equal(filters.describeFilters({ search: 'dp' }), '"dp"');
});

test('tagCatalog cuenta y ordena los temas', () => {
  const catalog = filters.tagCatalog(PROBLEMS);
  const math = catalog.find((entry) => entry.tag === 'math');
  assert.equal(math.count, 3);
  assert.deepEqual(
    catalog.map((entry) => entry.tag),
    [...catalog.map((entry) => entry.tag)].sort((a, b) => a.localeCompare(b)),
  );
});

test('ratingColor asigna la franja de Codeforces', () => {
  assert.equal(filters.ratingColor(undefined), undefined);
  assert.equal(filters.ratingColor(800), 'charts.foreground');
  assert.equal(filters.ratingColor(1300), 'charts.green');
  assert.equal(filters.ratingColor(1500), 'charts.blue');
  assert.equal(filters.ratingColor(1800), 'charts.purple');
  assert.equal(filters.ratingColor(2000), 'charts.orange');
  assert.equal(filters.ratingColor(2500), 'charts.red');
});

test('parseProblemKey acepta las formas habituales', () => {
  assert.equal(keys.parseProblemKey('1920A'), '1920A');
  assert.equal(keys.parseProblemKey('1920 A'), '1920A');
  assert.equal(keys.parseProblemKey('1920/A'), '1920A');
  assert.equal(keys.parseProblemKey('1920a-satisfying-constraints'), '1920A');
  assert.equal(
    keys.parseProblemKey('https://codeforces.com/problemset/problem/1920/A'),
    '1920A',
  );
  assert.equal(
    keys.parseProblemKey('https://codeforces.com/contest/1920/submit/A'),
    '1920A',
  );
  assert.equal(
    keys.parseProblemKey('https://codeforces.com/gym/104555/problem/B1'),
    '104555B1',
  );
  assert.equal(keys.parseProblemKey('no es un problema'), undefined);
  assert.equal(keys.parseProblemKey(''), undefined);
});

test('el arbol pagina y carga mas', async () => {
  config.pageSize = 2;
  const provider = new providerModule.ProblemProvider(
    { problemset: async () => ({ data: { problems: PROBLEMS, fetchedAt: Date.now() } }) },
    {},
  );
  await provider.ensureLoaded();
  let children = provider.getChildren();
  assert.equal(children[0].kind, 'search');
  assert.deepEqual(
    children.filter((node) => node.kind === 'problem').map((node) => node.problem.name),
    ['Satisfying Constraints', 'Summation Game'],
  );
  assert.equal(children.at(-1).kind, 'more');

  await provider.loadMore();
  children = provider.getChildren();
  assert.equal(children.filter((node) => node.kind === 'problem').length, 4);
  assert.equal(children.at(-1).kind, 'more');
});

test('aplicar filtros repinta y busca con limite', async () => {
  config.pageSize = 100;
  const provider = new providerModule.ProblemProvider(
    { problemset: async () => ({ data: { problems: PROBLEMS, fetchedAt: Date.now() } }) },
    {},
  );
  await provider.ensureLoaded();
  provider.setFilters({ tags: ['math'] });
  const nodes = provider.getChildren().filter((node) => node.kind === 'problem');
  assert.equal(nodes.length, 3);

  const found = provider.search({ search: 'water' }, 10);
  assert.equal(found.length, 1);
  assert.equal(provider.isSolved('4A'), false);

  provider.setSolved(new Set(['4A']));
  assert.equal(provider.isSolved('4A'), true);
  const solvedNodes = provider.getChildren().filter((node) => node.kind === 'problem');
  assert.equal(
    solvedNodes.find((node) => node.problem.contestId === 4).solved,
    true,
  );
  assert.equal(
    solvedNodes.find((node) => node.problem.contestId === 1920 && node.problem.index === 'A').solved,
    false,
  );
});

test('find devuelve el problema por clave', async () => {
  const provider = new providerModule.ProblemProvider(
    { problemset: async () => ({ data: { problems: PROBLEMS, fetchedAt: Date.now() } }) },
    {},
  );
  const found = await provider.find('1920C');
  assert.equal(found.name, 'Partitioning the Array');
  assert.equal(await provider.find('9999Z'), undefined);
});

test('el reto diario se muestra primero y se marca si esta resuelto', async () => {
  const provider = new providerModule.ProblemProvider(
    { problemset: async () => ({ data: { problems: PROBLEMS, fetchedAt: Date.now() } }) },
    {},
  );
  await provider.ensureLoaded();
  provider.setDaily({ key: '1920A', date: '2026-12-06' });

  const first = provider.getChildren()[0];
  assert.equal(first.kind, 'daily');
  assert.equal(first.date, '2026-12-06');
  assert.equal(first.problem.contestId, 1920);

  const item = provider.getTreeItem(first);
  assert.match(item.label, /^Reto diario: 1920A\./);
  assert.equal(item.contextValue, 'codeforces.daily');
  assert.equal(item.description, '800');

  provider.setSolved(new Set(['1920A']));
  const solvedItem = provider.getTreeItem(provider.getChildren()[0]);
  assert.equal(solvedItem.description, '800 ✓');

  provider.setDaily(undefined);
  assert.equal(provider.getChildren()[0].kind, 'search');
});

test('el reto aleatorio se muestra junto al diario y cambia de estado', async () => {
  const provider = new providerModule.ProblemProvider(
    { problemset: async () => ({ data: { problems: PROBLEMS, fetchedAt: Date.now() } }) },
    {},
  );
  await provider.ensureLoaded();
  provider.setDaily({ key: '1920A', date: '2026-12-06' });
  provider.setRandom({ key: '1920B', pickedAt: 1730000000000 });

  const nodes = provider.getChildren();
  assert.equal(nodes[0].kind, 'daily');
  assert.equal(nodes[1].kind, 'random');
  assert.equal(provider.dailyKey(), '1920A');

  provider.setSolved(new Set(['1920B']));
  const solvedItem = provider.getTreeItem(provider.getChildren()[1]);
  assert.match(solvedItem.label, /^Aleatorio: 1920B\./);
  assert.equal(solvedItem.contextValue, 'codeforces.random.solved');
  assert.match(solvedItem.description, /✓ resuelto/);

  provider.setRandom({ key: '1920C', pickedAt: 1730000001000 });
  const pendingItem = provider.getTreeItem(provider.getChildren()[1]);
  assert.equal(pendingItem.contextValue, 'codeforces.random.pending');
  assert.equal(pendingItem.description, '1600 pendiente');

  provider.setRandom(undefined);
  assert.equal(provider.getChildren()[1].kind, 'search');
});

(async () => {
  let failures = 0;
  for (const { name, fn } of tests) {
    config.pageSize = 100;
    try {
      await fn();
      console.log(`OK    ${name}`);
    } catch (error) {
      failures += 1;
      console.log(`FALLO ${name}\n      ${error.message}`);
    }
  }
  console.log(failures === 0 ? '\nProblemas OK' : `\n${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
})();
