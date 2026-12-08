// Pruebas de la generacion de compile_flags.txt para clangd.
// Ejecuta sobre out/:  npx tsc && node scripts/test-intellisense.cjs
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const intellisense = require(path.join(__dirname, '..', 'out', 'cpp', 'intellisense.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('el estandar sale de los flags del runner', () => {
  assert.equal(intellisense.standardFlag('-std=gnu++20 -O2 -Wall'), '-std=gnu++20');
  assert.equal(intellisense.standardFlag('-O2 -std=gnu++17'), '-std=gnu++17');
  assert.equal(intellisense.standardFlag('-O2 -Wall'), '-std=gnu++20');
});

test('se leen las rutas reales de la busqueda de cabeceras', () => {
  const stderr = [
    'ignoring nonexistent directory "/no/existe"',
    '#include "..." search starts here:',
    '#include <...> search starts here:',
    ' C:/msys64/ucrt64/lib/gcc/x86_64-w64-mingw32/16.2.0/include/c++',
    ' C:/msys64/ucrt64/lib/gcc/x86_64-w64-mingw32/16.2.0/include/c++/x86_64-w64-mingw32',
    ' (framework directory)',
    'End of search list.',
    'ignorando la salida',
  ].join('\n');
  const includes = intellisense.parseIncludeSearch(stderr);
  assert.deepEqual(includes, [
    'C:/msys64/ucrt64/lib/gcc/x86_64-w64-mingw32/16.2.0/include/c++',
    'C:/msys64/ucrt64/lib/gcc/x86_64-w64-mingw32/16.2.0/include/c++/x86_64-w64-mingw32',
  ]);
});

test('sin lista de busqueda no se inventan rutas', () => {
  assert.deepEqual(intellisense.parseIncludeSearch('g++: error: algo'), []);
});

test('en Windows se anade target y _REENTRANT', () => {
  const flags = intellisense.buildCompileFlags({
    platform: 'win32',
    standard: '-std=gnu++20',
    machine: 'x86_64-w64-mingw32',
    includes: ['C:/uno', 'C:/dos'],
  });
  assert.deepEqual(flags, [
    '-std=gnu++20',
    '-target',
    'x86_64-w64-mingw32',
    '-D_REENTRANT',
    '-isystem',
    'C:/uno',
    '-isystem',
    'C:/dos',
  ]);
});

test('fuera de Windows no se pone target', () => {
  const flags = intellisense.buildCompileFlags({
    platform: 'linux',
    standard: '-std=gnu++20',
    includes: ['/usr/include/c++/13'],
  });
  assert.deepEqual(flags, ['-std=gnu++20', '-isystem', '/usr/include/c++/13']);
});

test('compile_flags.txt se crea, se actualiza y no se reescribe igual', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cf-intellisense-'));
  const file = path.join(dir, intellisense.COMPILE_FLAGS_FILE);

  const created = await intellisense.writeCompileFlags(file, ['-std=gnu++20', '-D_REENTRANT']);
  assert.equal(created.status, 'created');
  assert.equal(readFileSync(file, 'utf8'), '-std=gnu++20\n-D_REENTRANT\n');

  const unchanged = await intellisense.writeCompileFlags(file, ['-std=gnu++20', '-D_REENTRANT']);
  assert.equal(unchanged.status, 'unchanged');

  const updated = await intellisense.writeCompileFlags(file, ['-std=gnu++17']);
  assert.equal(updated.status, 'updated');
  assert.equal(readFileSync(file, 'utf8'), '-std=gnu++17\n');
});

test('en plataformas sin Windows solo escribe el estandar', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cf-intellisense-'));
  const result = await intellisense.ensureIntelliSense({
    compiler: 'g++',
    flagsRaw: '-O2 -std=gnu++17 -Wall',
    directory: dir,
    platform: 'linux',
  });
  assert.equal(result.status, 'created');
  assert.equal(
    readFileSync(path.join(dir, 'compile_flags.txt'), 'utf8'),
    '-std=gnu++17\n',
  );
});

test('un compilador inexistente en Windows no deja archivo', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cf-intellisense-'));
  const result = await intellisense.ensureIntelliSense({
    compiler: path.join(dir, 'no-existe.exe'),
    flagsRaw: '-std=gnu++20',
    directory: dir,
    platform: 'win32',
  });
  assert.equal(result.status, 'skipped');
  assert.throws(() => readFileSync(path.join(dir, 'compile_flags.txt'), 'utf8'));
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
    console.log('\nIntelliSense OK');
  }
})();
