// Pruebas del parser del enunciado con un fixture real de Codeforces (1920A).
// Ejecuta sobre out/:  npx tsc && node scripts/test-statement-parse.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const statement = require(path.join(__dirname, '..', 'out', 'browser', 'statement.js'));

const fixture = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'problem-1920A.html'),
  'utf8',
);
const parsed = statement.parseStatementHtml(fixture);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('lee los limites de tiempo y memoria', () => {
  assert.equal(parsed.timeLimitMs, 1000);
  assert.equal(parsed.memoryLimitMb, 256);
});

test('los ficheros estandar no se muestran como nombres raros', () => {
  assert.equal(parsed.inputFile, undefined);
  assert.equal(parsed.outputFile, undefined);
});

test('extrae los ejemplos con su entrada y salida', () => {
  assert.equal(parsed.samples.length, 1);
  const first = parsed.samples[0];
  assert.match(first.input, /^6\b/);
  assert.match(first.input, /1 3/);
  assert.match(first.output, /^7\b/);
  assert.match(first.output, /800000000/);
});

test('conserva las formulas $$$ de Codeforces', () => {
  assert.ok(parsed.html.includes('$$$n$$$'), 'el TeX debe llegar al webview');
});

test('quita la cabecera y los scripts del HTML', () => {
  assert.ok(!parsed.html.includes('class="header"'), 'sin cabecera duplicada');
  assert.ok(!/<script/i.test(parsed.html), 'sin scripts');
  assert.ok(!/<iframe/i.test(parsed.html), 'sin iframes');
  assert.ok(!/\son\w+=/i.test(parsed.html), 'sin manejadores inline');
});

test('reescribe los enlaces relativos a codeforces.com', () => {
  for (const match of parsed.html.matchAll(/href="([^"]+)"/g)) {
    const href = match[1];
    assert.ok(
      /^(https:)?\/\//.test(href) || href.startsWith('#'),
      `enlace sin reescribir: ${href}`,
    );
  }
});

test('statementFromPage anade la fecha de descarga', () => {
  const value = statement.statementFromPage(fixture, 1234);
  assert.equal(value.fetchedAt, 1234);
  assert.equal(value.timeLimitMs, 1000);
});

test('un enunciado vacio falla con un mensaje legible', () => {
  assert.throws(() => statement.parseStatementHtml(''), /llego vacio|formato esperado/);
});

test('el HTML generado no cierra el script del panel', () => {
  assert.ok(!parsed.html.includes('</script>'));
});

console.log(`Fixture: ${parsed.samples.length} ejemplos, ${parsed.timeLimitMs} ms, ${parsed.memoryLimitMb} MB`);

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
  console.log(failures === 0 ? '\nEnunciado OK' : `\n${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
})();
