// Pruebas del reto aleatorio persistente.
// Ejecuta sobre out/:  npx tsc && node scripts/test-random.cjs
const assert = require('node:assert/strict');
const path = require('node:path');

const random = require(path.join(__dirname, '..', 'out', 'problems', 'random.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function problem(contestId, index, rating) {
  return { contestId, index, name: `Problema ${contestId}${index}`, rating, tags: [] };
}

const A = problem(1000, 'A', 1200);
const B = problem(1000, 'B', 1300);
const C = problem(1000, 'C', 1400);
const D = problem(1000, 'D', 1500);

test('la configuracion por defecto es adaptativa con 800-1600', () => {
  assert.deepEqual(random.normalizeRandomConfig(undefined), {
    autoRating: true,
    minRating: 800,
    maxRating: 1600,
  });
  assert.deepEqual(random.normalizeRandomConfig({ autoRating: false, minRating: 900 }), {
    autoRating: false,
    minRating: 900,
    maxRating: 1600,
  });
});

test('la banda aleatoria sigue tu rating con +-200', () => {
  const config = random.normalizeRandomConfig(undefined);
  assert.deepEqual(random.randomBand(1400, config), { minRating: 1200, maxRating: 1600 });
  assert.deepEqual(random.randomBand(undefined, config), { minRating: 800, maxRating: 1600 });
  const fixed = { autoRating: false, minRating: 1000, maxRating: 1100 };
  assert.deepEqual(random.randomBand(1400, fixed), { minRating: 1000, maxRating: 1100 });
});

test('los candidatos respetan rango, resueltos y excluidos', () => {
  const problems = [A, B, C, D, problem(1000, 'E', undefined)];
  const solved = new Set(['1000B']);
  const candidates = random.randomCandidates(
    problems,
    { minRating: 1200, maxRating: 1400 },
    solved,
    ['1000D'],
  );
  assert.deepEqual(
    candidates.map((item) => `${item.contestId}${item.index}`),
    ['1000A', '1000C'],
  );
});

test('sin limites no se descartan los problemas sin rating', () => {
  const problems = [problem(1000, 'E', undefined), A];
  const candidates = random.randomCandidates(problems, {});
  assert.equal(candidates.length, 2);
});

test('se evitan los ultimos elegidos cuando hay alternativas', () => {
  const picked = random.pickRandom([A, B, C], ['1000A', '1000B'], () => 0);
  assert.equal(picked, C);
});

test('si todos son recientes se permite repetir', () => {
  const picked = random.pickRandom([A, B], ['1000A', '1000B'], () => 0.5);
  assert.equal(picked, B);
});

test('un aleatorio fuera de rango no rompe la eleccion', () => {
  const picked = random.pickRandom([A, B, C], [], () => 1);
  assert.equal(picked, C);
  assert.equal(random.pickRandom([], [], () => 0), undefined);
});

test('el historial no duplica y respeta el limite', () => {
  let history = [];
  for (let i = 0; i < 5; i++) {
    history = random.recordRandomPick(history, `1000${'ABCDE'[i]}`, i + 1, 3);
  }
  assert.deepEqual(
    history.map((entry) => entry.key),
    ['1000C', '1000D', '1000E'],
  );

  const moved = random.recordRandomPick(history, '1000D', 99, 3);
  assert.deepEqual(
    moved.map((entry) => entry.key),
    ['1000C', '1000E', '1000D'],
  );
});

test('las claves recientes salen de las ultimas elecciones', () => {
  const history = [
    { key: '1000A', pickedAt: 1 },
    { key: '1000B', pickedAt: 2 },
    { key: '1000C', pickedAt: 3 },
  ];
  assert.deepEqual(random.recentRandomKeys(history, 2), ['1000B', '1000C']);
});

test('el reto sigue pendiente mientras no este resuelto', () => {
  const state = { key: '1000A', pickedAt: 1 };
  assert.equal(random.shouldKeepPending(state, new Set()), true);
  assert.equal(random.shouldKeepPending(state, undefined), true);
  assert.equal(random.shouldKeepPending(state, new Set(['1000A'])), false);
  assert.equal(random.shouldKeepPending(undefined, new Set()), false);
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
    console.log('\nAleatorio OK');
  }
})();
