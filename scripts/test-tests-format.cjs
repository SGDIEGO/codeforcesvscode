// Pruebas del formato de tests.json (propio o copiado a mano).
// Ejecuta sobre out/:  npx tsc && node scripts/test-tests-format.cjs
const assert = require('node:assert/strict');
const path = require('node:path');

const format = require(path.join(__dirname, '..', 'out', 'runner', 'tests-format.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('un texto suelto es un caso sin salida esperada', () => {
  const cases = format.parseCustomTests('["1 2"]');
  assert.deepEqual(cases, [{ input: '1 2' }]);
});

test('acepta { input, expected }', () => {
  const cases = format.parseCustomTests('[{ "input": "1 2", "expected": "3" }]');
  assert.deepEqual(cases, [{ input: '1 2', expected: '3' }]);
});

test('acepta el alias output', () => {
  const cases = format.parseCustomTests('[{ "input": "1 2", "output": "3" }]');
  assert.deepEqual(cases, [{ input: '1 2', expected: '3' }]);
});

test('convierte listas y numeros a texto', () => {
  const cases = format.parseCustomTests('[{"input":[1,2,3],"expected":[6]}]');
  assert.deepEqual(cases, [{ input: '1\n2\n3', expected: '6' }]);
});

test('un archivo vacio no tiene casos', () => {
  assert.deepEqual(format.parseCustomTests('   '), []);
  assert.deepEqual(format.parseCustomTests('[]'), []);
});

test('rechaza JSON invalido con un mensaje claro', () => {
  assert.throws(() => format.parseCustomTests('{'), /JSON valido/);
});

test('rechaza una raiz que no es lista', () => {
  assert.throws(() => format.parseCustomTests('{ "input": "1" }'), /lista de casos/);
});

test('rechaza un caso sin input de texto', () => {
  assert.throws(() => format.parseCustomTests('[{ "expected": "3" }]'), /test 1.*"input"/);
  assert.throws(() => format.parseCustomTests('[{ "input": {} }]'), /test 1.*"input"/);
});

test('serializa con formato estable y termina en salto de linea', () => {
  const text = format.serializeCustomTests([{ input: '1 2', expected: '3' }]);
  assert.equal(text, '[\n  {\n    "input": "1 2",\n    "expected": "3"\n  }\n]\n');
  assert.deepEqual(format.parseCustomTests(text), [{ input: '1 2', expected: '3' }]);
});

test('la etiqueta muestra la primera linea y la salida', () => {
  assert.equal(format.formatCustomCase({ input: '5\n1', expected: '6\n' }), 'stdin: 5 -> 6');
  assert.equal(format.formatCustomCase({ input: '5', expected: '6' }), 'stdin: 5 -> 6');
  assert.equal(format.formatCustomCase({ input: '5' }), 'stdin: 5');
});

test('la etiqueta recorta entradas largas', () => {
  const label = format.formatCustomCase({ input: 'x'.repeat(100) });
  assert.ok(label.length < 80, `demasiado larga: ${label.length}`);
  assert.match(label, /\.\.\.$/);
});

test('no se permite un caso con entrada vacia', () => {
  assert.throws(() => format.assertNoEmptyCase({ input: '   ' }), /no puede estar vacia/);
});

(async () => {
  let failures = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`OK    ${name}`);
    } catch (error) {
      failures += 1;
      console.log(`FALLO ${name}\n      ${error.message}`);
    }
  }
  console.log(failures === 0 ? '\ntests.json OK' : `\n${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
})();
