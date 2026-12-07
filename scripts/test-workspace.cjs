// Pruebas de la carpeta de solucion, la plantilla y el reconocimiento de rutas.
// Ejecuta sobre out/:  npx tsc && node scripts/test-workspace.cjs
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

// --- sistema de archivos en memoria ---------------------------------------
const files = new Map(); // fsPath -> string (archivo) | 'dir'

const norm = (value) => value.replace(/\\/g, '/').replace(/\/+$/, '');

class Uri {
  constructor(fsPath) {
    this.fsPath = norm(fsPath);
    this.scheme = 'file';
    this.path = this.fsPath;
  }
  static joinPath(base, ...parts) {
    return new Uri([base.fsPath, ...parts].join('/'));
  }
  static file(value) {
    return new Uri(value);
  }
  toString() {
    return `file:///${this.fsPath}`;
  }
}

const fsStub = {
  async stat(uri) {
    if (!files.has(norm(uri.fsPath))) {
      throw new Error('ENOENT');
    }
    return { type: files.get(norm(uri.fsPath)) === 'dir' ? 2 : 1 };
  },
  async createDirectory(uri) {
    files.set(norm(uri.fsPath), 'dir');
  },
  async writeFile(uri, data) {
    files.set(norm(uri.fsPath), Buffer.from(data).toString('utf8'));
  },
  async readFile(uri) {
    if (!files.has(norm(uri.fsPath))) {
      throw new Error('ENOENT');
    }
    return Buffer.from(files.get(norm(uri.fsPath)), 'utf8');
  },
};

const documents = [];

const vscodeStub = {
  Uri,
  RelativePattern: class {},
  workspace: {
    workspaceFolders: [{ uri: new Uri('C:/ws') }],
    getConfiguration: () => ({ get: (_key, fallback) => fallback }),
    fs: fsStub,
    findFiles: async () => documents,
    textDocuments: documents,
    openTextDocument: async (uri) => ({
      getText: () => files.get(norm(uri.fsPath)),
    }),
  },
  window: { activeTextEditor: undefined },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscodeStub;
  return originalLoad.call(this, request, parent, isMain);
};

const ws = require(path.join(__dirname, '..', 'out', 'editor', 'workspace.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('slugify limpia acentos y signos', () => {
  assert.equal(ws.slugify('Satisfying Constraints'), 'satisfying-constraints');
  assert.equal(ws.slugify('¡Año Nuevo! ¿Sí?'), 'ano-nuevo-si');
  assert.equal(ws.slugify('***'), '');
});

test('la carpeta usa contestId + indice + slug', () => {
  assert.equal(
    ws.problemFolderName({ contestId: 1920, index: 'A', name: 'Satisfying Constraints' }),
    '1920A-satisfying-constraints',
  );
  assert.equal(ws.problemFolderName({ contestId: 1, index: 'B1', name: '???' }), '1B1-problema');
});

test('crea solution.cpp con la plantilla completa', async () => {
  const result = await ws.ensureSolution({
    contestId: 1920,
    index: 'A',
    name: 'Satisfying Constraints',
  });
  assert.equal(result.created, true);
  assert.equal(
    result.uri.fsPath,
    'C:/ws/codeforces/1920A-satisfying-constraints/solution.cpp',
  );
  const code = files.get(result.uri.fsPath);
  assert.match(code, /#include <bits\/stdc\+\+\.h>/);
  assert.match(code, /int main\(\)/);
  assert.ok(!/class Solution/.test(code), 'Codeforces usa programa completo');
});

test('no pisa una solucion existente', async () => {
  const uri = new Uri('C:/ws/codeforces/1920A-satisfying-constraints/solution.cpp');
  files.set(uri.fsPath, 'mi codigo');
  const result = await ws.ensureSolution({
    contestId: 1920,
    index: 'A',
    name: 'Satisfying Constraints',
  });
  assert.equal(result.created, false);
  assert.equal(files.get(uri.fsPath), 'mi codigo');
});

test('reconoce la ruta de una solucion', () => {
  const uri = new Uri('C:/ws/codeforces/1920A-satisfying-constraints/solution.cpp');
  const ref = ws.problemRefFromUri(uri);
  assert.ok(ref);
  assert.equal(ref.contestId, 1920);
  assert.equal(ref.index, 'A');
  assert.equal(ref.slug, 'satisfying-constraints');
  assert.equal(ref.key, '1920A');
});

test('acepta indices con numero', () => {
  const ref = ws.problemRefFromUri(new Uri('C:/ws/codeforces/1970B1-two/solution.cpp'));
  assert.ok(ref);
  assert.equal(ref.key, '1970B1');
});

test('ignora otros archivos y carpetas', () => {
  assert.equal(ws.problemRefFromUri(new Uri('C:/ws/codeforces/1920A-x/main.cpp')), undefined);
  assert.equal(ws.problemRefFromUri(new Uri('C:/ws/codeforces/notas/solution.cpp')), undefined);
  assert.equal(ws.problemRefFromUri(new Uri('C:/ws/otro/solution.cpp')), undefined);
});

test('encuentra la unica solucion del workspace', async () => {
  documents.length = 0;
  documents.push(new Uri('C:/ws/codeforces/1920A-satisfying-constraints/solution.cpp'));
  const single = await ws.findSingleSolution();
  assert.equal(single?.key, '1920A');

  documents.push(new Uri('C:/ws/codeforces/1921B-arranging-cats/solution.cpp'));
  assert.equal(await ws.findSingleSolution(), undefined);
});

test('readSolution prefiere el documento abierto', async () => {
  const ref = ws.problemRefFromUri(
    new Uri('C:/ws/codeforces/1920A-satisfying-constraints/solution.cpp'),
  );
  documents.length = 0;
  documents.push({
    uri: ref.solutionUri,
    getText: () => 'sin guardar',
  });
  assert.equal(await ws.readSolution(ref), 'sin guardar');
});

(async () => {
  let failures = 0;
  for (const { name, fn } of tests) {
    files.clear();
    documents.length = 0;
    try {
      await fn();
      console.log(`OK    ${name}`);
    } catch (error) {
      failures += 1;
      console.log(`FALLO ${name}\n      ${error.message}`);
    }
  }
  console.log(failures === 0 ? '\nWorkspace OK' : `\n${failures} fallo(s)`);
  process.exit(failures === 0 ? 0 : 1);
})();
