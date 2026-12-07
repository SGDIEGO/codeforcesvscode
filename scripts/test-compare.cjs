// Pruebas del comparador por tokens (el criterio de Codeforces).
// Ejecuta sobre out/:  npx tsc && node scripts/test-compare.cjs
const assert = require('node:assert/strict');
const path = require('node:path');

const compare = require(path.join(__dirname, '..', 'out', 'runner', 'compare.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('ignora espacios y saltos de linea', () => {
  const result = compare.compareOutputs('1 2\n3\n', '1   2 3');
  assert.equal(result.passed, true);
});

test('acepta el resultado vacio si se espera vacio', () => {
  assert.equal(compare.compareOutputs('', '').passed, true);
  assert.equal(compare.compareOutputs(undefined, undefined).passed, true);
});

test('detecta un token distinto', () => {
  const result = compare.compareOutputs('1 3 3', '1 2 3');
  assert.equal(result.passed, false);
  assert.match(result.detail, /Token 2/);
  assert.match(result.detail, /esperado 2/);
  assert.match(result.detail, /obtenido 3/);
});

test('detecta tokens que faltan', () => {
  const result = compare.compareOutputs('1 2', '1 2 3');
  assert.equal(result.passed, false);
  assert.match(result.detail, /Faltan 1 token/);
  assert.match(result.detail, /es 3\./);
});

test('detecta tokens de mas', () => {
  const result = compare.compareOutputs('1 2 3 4', '1 2 3');
  assert.equal(result.passed, false);
  assert.match(result.detail, /Sobran 1 token/);
  assert.match(result.detail, /es 4\./);
});

test('los saltos de linea de Windows no cambian el resultado', () => {
  assert.equal(compare.compareOutputs('a\r\nb\r\n', 'a\nb').passed, true);
});

test('tokenize recorta y separa por cualquier espacio', () => {
  assert.deepEqual(compare.tokenize('  hola\tmundo\n\n'), ['hola', 'mundo']);
  assert.deepEqual(compare.tokenize(undefined), []);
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
  console.log(failures === 0 ? '\nComparador OK' : `\n${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
})();
