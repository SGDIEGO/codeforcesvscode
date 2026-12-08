// Pruebas de los argumentos del navegador y del ocultador de ventanas.
// Ejecuta sobre out/:  npx tsc && node scripts/test-browser.cjs
const assert = require('node:assert/strict');
const path = require('node:path');

const manager = require(path.join(__dirname, '..', 'out', 'browser', 'manager.js'));
const hider = require(path.join(__dirname, '..', 'out', 'browser', 'hide-window.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('el navegador usa un perfil propio y evita el throttling', () => {
  const args = manager.browserArguments('C:/tmp/perfil');
  assert.ok(args.includes('--user-data-dir=C:/tmp/perfil'));
  assert.ok(args.includes('--window-position=-32000,-32000'));
  assert.ok(args.includes('--disable-background-timer-throttling'));
  assert.ok(args.includes('--disable-renderer-backgrounding'));
  assert.ok(args.includes('--disable-backgrounding-occluded-windows'));
  const features = args.find((arg) => arg.startsWith('--disable-features='));
  assert.ok(features);
  assert.match(features, /CalculateNativeWinOcclusion/);
  assert.match(features, /Translate/);
  assert.equal(args[args.length - 1], 'about:blank');
});

test('solo se ocultan ventanas en Windows y con un PID valido', () => {
  assert.equal(hider.shouldHideBrowserWindow('win32', 1234), true);
  assert.equal(hider.shouldHideBrowserWindow('win32', undefined), false);
  assert.equal(hider.shouldHideBrowserWindow('win32', 0), false);
  assert.equal(hider.shouldHideBrowserWindow('linux', 1234), false);
  assert.equal(hider.shouldHideBrowserWindow('darwin', 1234), false);
});

test('el script del ocultador apunta al PID y usa ShowWindow', () => {
  const script = hider.buildHiderScript(4321);
  assert.match(script, /Hide\(4321\)/);
  assert.match(script, /ShowWindow/);
  assert.match(script, /GetWindowThreadProcessId/);
  assert.match(script, /AddSeconds\(10\)/);
});

test('ocultar sin PID no lanza ni arranca PowerShell', () => {
  assert.doesNotThrow(() => hider.hideBrowserWindows(undefined));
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
    console.log('\nNavegador OK');
  }
})();
