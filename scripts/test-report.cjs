// Pruebas del informe del runner local.
// Ejecuta sobre out/:  npx tsc && node scripts/test-report.cjs
const assert = require('node:assert/strict');
const path = require('node:path');

const report = require(path.join(__dirname, '..', 'out', 'runner', 'report.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function outcome(overrides) {
  return {
    index: 0,
    label: 'Ejemplo 1',
    kind: 'sample',
    passed: true,
    ...overrides,
  };
}

test('un caso correcto muestra la salida completa', () => {
  const lines = report.formatCaseOutcome(
    outcome({ actual: 'R\nB\nB\nR\n', expected: 'R\nB\nB\nR\n' }),
  );
  assert.deepEqual(lines, ['Ejemplo 1: OK', 'Salida:', 'R', 'B', 'B', 'R']);
});

test('la salida larga no se trunca', () => {
  const actual = Array.from({ length: 500 }, (_, i) => `linea ${i + 1}`).join('\n');
  const lines = report.formatCaseOutcome(outcome({ actual, expected: actual }));
  assert.equal(lines.length, 502);
  assert.equal(lines[1], 'Salida:');
  assert.equal(lines[2], 'linea 1');
  assert.equal(lines[501], 'linea 500');
});

test('la salida vacia se indica sin inventar contenido', () => {
  const lines = report.formatCaseOutcome(outcome({ actual: '  \n\n', expected: '' }));
  assert.deepEqual(lines, ['Ejemplo 1: OK', 'Salida:', '(sin salida)']);
});

test('un caso fallido muestra solo el diagnostico', () => {
  const lines = report.formatCaseOutcome(
    outcome({
      passed: false,
      actual: 'R\nB',
      expected: 'R\nB\nB\nR',
      detail: 'Faltan 2 token(s).',
    }),
  );
  assert.deepEqual(lines, ['Ejemplo 1: FALLO', 'Faltan 2 token(s).']);
});

test('sin expectativa se muestra la salida completa', () => {
  const lines = report.formatCaseOutcome(
    outcome({ label: 'Test 1', kind: 'custom', actual: 'R\nB\nB\nR\n' }),
  );
  assert.deepEqual(lines, ['Test 1: SIN EXPECTATIVA', 'Salida:', 'R', 'B', 'B', 'R']);
});

test('los saltos CRLF se muestran como lineas normales', () => {
  const lines = report.formatCaseOutcome(
    outcome({ actual: 'R\r\nB\r\n', expected: 'R B' }),
  );
  assert.deepEqual(lines, ['Ejemplo 1: OK', 'Salida:', 'R', 'B']);
});

test('el timeout aparece en la cabecera', () => {
  const lines = report.formatCaseOutcome(
    outcome({ passed: false, timedOut: true, detail: 'Tiempo de ejecucion excedido (5000 ms).' }),
  );
  assert.equal(lines[0], 'Ejemplo 1: FALLO (timeout)');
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
    console.log('\nInforme OK');
  }
})();
