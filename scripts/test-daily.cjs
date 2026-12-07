// Pruebas del reto diario: fecha, rango de rating, seleccion determinista e
// historial para no repetir problemas recientes.
// Ejecuta sobre out/:  npx tsc && node scripts/test-daily.cjs
const assert = require('node:assert/strict');
const path = require('node:path');

const daily = require(path.join(__dirname, '..', 'out', 'problems', 'daily.js'));
const { problemKey } = require(path.join(__dirname, '..', 'out', 'api', 'types.js'));

const PROBLEMS = [
  { contestId: 4, index: 'A', name: 'Watermelon', rating: 800, tags: ['math'] },
  { contestId: 1920, index: 'A', name: 'Satisfying Constraints', rating: 800, tags: ['greedy'] },
  { contestId: 1920, index: 'B', name: 'Summation Game', rating: 1100, tags: ['games'] },
  { contestId: 1920, index: 'C', name: 'Partitioning the Array', rating: 1600, tags: ['math'] },
  { contestId: 1920, index: 'D', name: 'Array Repetition', tags: ['binary search'] },
  { contestId: 2000, index: 'E', name: 'Too Hard', rating: 2400, tags: ['dp'] },
];

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const keys = (problems) => problems.map(problemKey);

test('dailyDateKey usa la fecha local en YYYY-MM-DD', () => {
  const value = daily.dailyDateKey(new Date(2026, 11, 6, 23, 59, 59));
  assert.equal(value, '2026-12-06');
  assert.equal(daily.dailyDateKey(new Date(2026, 0, 1, 0, 0, 0)), '2026-01-01');
});

test('hashString es estable y reparte las fechas', () => {
  assert.equal(daily.hashString('2026-12-06'), daily.hashString('2026-12-06'));
  assert.notEqual(daily.hashString('2026-12-06'), daily.hashString('2026-12-07'));
  assert.ok(Number.isInteger(daily.hashString('2026-12-06')));
});

test('dailyBand con autoRating usa una banda de +-200', () => {
  const band = daily.dailyBand(1500, { autoRating: true, minRating: 800, maxRating: 1600 });
  assert.deepEqual(band, { minRating: 1300, maxRating: 1700 });

  const low = daily.dailyBand(900, { autoRating: true, minRating: 800, maxRating: 1600 });
  assert.deepEqual(low, { minRating: 800, maxRating: 1100 });
});

test('dailyBand sin rating cae al rango fijo y ordena los limites', () => {
  const band = daily.dailyBand(undefined, { autoRating: true, minRating: 1600, maxRating: 800 });
  assert.deepEqual(band, { minRating: 800, maxRating: 1600 });
});

test('dailyBand con 0 significa sin limite', () => {
  const band = daily.dailyBand(undefined, { autoRating: true, minRating: 0, maxRating: 0 });
  assert.deepEqual(band, { minRating: undefined, maxRating: undefined });
});

test('autoRating desactivado usa el rango fijo aunque haya rating', () => {
  const band = daily.dailyBand(2400, { autoRating: false, minRating: 1200, maxRating: 1400 });
  assert.deepEqual(band, { minRating: 1200, maxRating: 1400 });
});

test('dailyCandidates filtra rating y problemas resueltos', () => {
  const range = { minRating: 800, maxRating: 1600 };
  const solved = new Set(['4A']);
  const result = daily.dailyCandidates(PROBLEMS, range, solved);
  assert.deepEqual(keys(result), ['1920A', '1920B', '1920C']);
});

test('dailyCandidates excluye problemas sin rating si hay limites', () => {
  const result = daily.dailyCandidates(PROBLEMS, { minRating: 800 });
  assert.equal(result.some((problem) => problem.rating === undefined), false);
});

test('selectDaily es determinista para la misma fecha y datos', () => {
  const range = { minRating: 800, maxRating: 1600 };
  const first = daily.selectDaily(PROBLEMS, '2026-12-06', range);
  const second = daily.selectDaily(PROBLEMS, '2026-12-06', range);
  assert.ok(first);
  assert.equal(problemKey(first), problemKey(second));
});

test('selectDaily evita los problemas recientes', () => {
  const range = { minRating: 800, maxRating: 1600 };
  const first = daily.selectDaily(PROBLEMS, '2026-12-06', range);
  assert.ok(first);
  const key = problemKey(first);
  const again = daily.selectDaily(PROBLEMS, '2026-12-06', range, undefined, [key]);
  assert.ok(again);
  assert.notEqual(problemKey(again), key);
});

test('selectDaily repite si todos los candidatos estan resueltos', () => {
  const range = { minRating: 800, maxRating: 1600 };
  const solved = new Set(['4A', '1920A', '1920B', '1920C']);
  const picked = daily.selectDaily(PROBLEMS, '2026-12-06', range, solved);
  assert.ok(picked);
  assert.equal(solved.has(problemKey(picked)), true);
});

test('selectDaily devuelve undefined sin candidatos', () => {
  const picked = daily.selectDaily(PROBLEMS, '2026-12-06', { minRating: 3000 });
  assert.equal(picked, undefined);
});

test('recentDailyKeys ignora hoy, ordena y limita', () => {
  const history = [
    { date: '2026-11-30', key: '4A' },
    { date: '2026-12-01', key: '1920A' },
    { date: '2026-12-02', key: '1920B' },
    { date: '2026-12-06', key: '1920C' },
  ];
  assert.deepEqual(daily.recentDailyKeys(history, '2026-12-06', 2), ['1920A', '1920B']);
});

test('recordDailyPick reemplaza el dia y conserva el historial ordenado', () => {
  const history = [
    { date: '2026-12-05', key: '4A' },
    { date: '2026-12-06', key: '1920A' },
  ];
  const next = daily.recordDailyPick(history, '2026-12-06', '1920B', 10);
  assert.deepEqual(next, [
    { date: '2026-12-05', key: '4A' },
    { date: '2026-12-06', key: '1920B' },
  ]);
});

test('recordDailyPick recorta el historial al limite', () => {
  const history = [];
  for (let day = 1; day <= 5; day++) {
    history.push({ date: `2026-12-0${day}`, key: `1920${String.fromCharCode(64 + day)}` });
  }
  const next = daily.recordDailyPick(history, '2026-12-06', '2000A', 3);
  assert.equal(next.length, 3);
  assert.equal(next[2].date, '2026-12-06');
  assert.equal(next[2].key, '2000A');
});

test('normalizeDailyConfig rellena los valores por defecto', () => {
  assert.deepEqual(daily.normalizeDailyConfig(undefined), {
    autoRating: true,
    minRating: 800,
    maxRating: 1600,
  });
  assert.deepEqual(
    daily.normalizeDailyConfig({ autoRating: false, minRating: 1000, maxRating: 1200 }),
    { autoRating: false, minRating: 1000, maxRating: 1200 },
  );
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
    console.log('\nReto diario OK');
  }
})();
