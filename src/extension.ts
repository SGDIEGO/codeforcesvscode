import * as vscode from 'vscode';
import { CodeforcesApi } from './api/codeforces';
import {
  problemKey,
  problemUrl,
  submitUrl,
  type FilterState,
  type ProblemStatement,
  type ProblemSummary,
} from './api/types';
import { BrowserManager } from './browser/manager';
import { StatementService } from './browser/statement-service';
import { JsonStore } from './cache/store';
import { ensureIntelliSense } from './cpp/intellisense';
import {
  ensureSolution,
  findSingleSolution,
  problemRefFromUri,
  readSolution,
  solutionsDir,
  type ProblemRef,
} from './editor/workspace';
import { parseProblemKey } from './problems/key';
import { pickFilterState } from './problems/filterPicker';
import {
  describeFilters,
  hasFilters,
  loadFilters,
  ratingColor,
  saveFilters,
} from './problems/filters';
import { ProblemProvider } from './problems/provider';
import { ProfileViewProvider } from './profile/view';
import {
  dailyBand,
  dailyDateKey,
  normalizeDailyConfig,
  recentDailyKeys,
  recordDailyPick,
  selectDaily,
  DAILY_HISTORY_KEY,
  DAILY_STATE_KEY,
  type DailyConfig,
  type DailyHistoryEntry,
  type DailyState,
} from './problems/daily';
import {
  normalizeRandomConfig,
  pickRandom,
  randomBand,
  randomCandidates,
  recentRandomKeys,
  recordRandomPick,
  shouldKeepPending,
  RANDOM_HISTORY_KEY,
  RANDOM_STATE_KEY,
  type RandomConfig,
  type RandomHistoryEntry,
  type RandomRange,
  type RandomState,
} from './problems/random';
import { CompileError } from './runner/build';
import { CodeforcesTests } from './runner/controller';
import { listDebugCases, prepareDebug, type DebugCaseList } from './runner/debug';
import { resetCompilerCache, runLocal } from './runner/local';
import { formatCaseOutcome } from './runner/report';
import {
  addCustomTest,
  ensureCustomTestsFile,
  readCustomTests,
  removeCustomTest,
} from './runner/tests';
import { assertNoEmptyCase, formatCustomCase, type CustomCase } from './runner/tests-format';
import { INSTALL_HINT, resolveCompiler } from './runner/toolchain';
import { StatementPanel } from './webview/statement';

const HANDLE_KEY = 'codeforces.handle';
const CURRENT_PROBLEM_KEY = 'codeforces.currentProblem';

let output!: vscode.OutputChannel;
let statusBar!: vscode.StatusBarItem;
let problemStatus!: vscode.StatusBarItem;
let extensionContext: vscode.ExtensionContext;
let api!: CodeforcesApi;
let browser!: BrowserManager;
let statements!: StatementService;
let provider!: ProblemProvider;
let panel!: StatementPanel;
let profileView!: ProfileViewProvider;
let storedFilters: FilterState = {};
let handle: string | undefined;
let userRating: number | undefined;
let currentKey: string | undefined;
let dailyTimer: NodeJS.Timeout | undefined;
let intelliSenseSignature: string | undefined;
let intelliSensePending: Promise<void> | undefined;

function log(line: string): void {
  output.appendLine(line);
}

export function activate(context: vscode.ExtensionContext): void {
  extensionContext = context;
  output = vscode.window.createOutputChannel('Codeforces');

  const store = new JsonStore(vscode.Uri.joinPath(context.globalStorageUri, 'cache'));
  api = new CodeforcesApi(store, log, () => {
    const minutes = vscode.workspace
      .getConfiguration('codeforces')
      .get<number>('cache.minutes', 360);
    return Math.max(1, minutes) * 60 * 1000;
  });
  browser = new BrowserManager({
    profileDir: vscode.Uri.joinPath(context.globalStorageUri, 'browser-profile').fsPath,
    preference: () =>
      vscode.workspace.getConfiguration('codeforces').get<string>('browser.preference', 'auto'),
    log,
  });
  statements = new StatementService(store, browser, log);

  storedFilters = loadFilters(context);
  handle = context.globalState.get<string>(HANDLE_KEY);
  if (!handle && storedFilters.status) {
    delete storedFilters.status;
    void saveFilters(context, storedFilters);
  }
  currentKey = context.workspaceState.get<{ key?: string }>(CURRENT_PROBLEM_KEY)?.key;

  provider = new ProblemProvider(api, storedFilters);
  const tests = new CodeforcesTests(context, output, provider, statements);
  panel = new StatementPanel(statements, log);
  profileView = new ProfileViewProvider({
    api,
    getHandle: () => handle,
    getSolvedCount: () => provider.solvedSet()?.size,
    log,
  });

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'codeforces.setHandle';
  statusBar.text = '$(account) Codeforces';
  statusBar.tooltip = 'Conectar tu handle de Codeforces';
  statusBar.show();

  problemStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  problemStatus.command = 'codeforces.openStatement';
  problemStatus.tooltip = 'Abrir el enunciado del problema actual';
  problemStatus.hide();

  context.subscriptions.push(
    output,
    statusBar,
    problemStatus,
    tests,
    { dispose: () => panel.dispose() },
    { dispose: () => {
      if (dailyTimer) {
        clearTimeout(dailyTimer);
        dailyTimer = undefined;
      }
    } },
    vscode.window.registerTreeDataProvider('codeforces.problems', provider),
    vscode.window.registerWebviewViewProvider('codeforces.profile', profileView, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('codeforces.openProblem', (arg?: unknown) => openProblem(arg)),
    vscode.commands.registerCommand('codeforces.openFile', (arg?: unknown) => openFile(arg)),
    vscode.commands.registerCommand('codeforces.searchProblems', () => searchProblems()),
    vscode.commands.registerCommand('codeforces.refreshProblems', () => refreshProblems()),
    vscode.commands.registerCommand('codeforces.dailyChallenge', () => dailyChallenge()),
    vscode.commands.registerCommand('codeforces.randomChallenge', () => randomChallenge()),
    vscode.commands.registerCommand('codeforces.randomReroll', () => randomReroll()),
    vscode.commands.registerCommand('codeforces.randomClear', () => randomClear()),
    vscode.commands.registerCommand('codeforces.openProfile', () => openProfile()),
    vscode.commands.registerCommand('codeforces.refreshProfile', () => profileView.refresh(true)),
    vscode.commands.registerCommand('codeforces.openProfileSettings', () => openProfileSettings()),
    vscode.commands.registerCommand('codeforces.setupIntelliSense', () =>
      vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Configurando IntelliSense...' },
        () =>
          configureIntelliSense({ force: true, announce: true, requireExisting: false }),
      ),
    ),
    vscode.commands.registerCommand('codeforces.loadMore', () => provider.loadMore()),
    vscode.commands.registerCommand('codeforces.filterProblems', () => filterProblems()),
    vscode.commands.registerCommand('codeforces.clearProblemFilters', () => clearProblemFilters()),
    vscode.commands.registerCommand('codeforces.openStatement', (arg?: unknown) => openStatement(arg)),
    vscode.commands.registerCommand('codeforces.openInBrowser', (arg?: unknown) => openInBrowser(arg)),
    vscode.commands.registerCommand('codeforces.runLocal', (arg?: unknown) => runLocalCommand(arg)),
    vscode.commands.registerCommand('codeforces.debugLocal', (arg?: unknown) => debugLocalCommand(arg)),
    vscode.commands.registerCommand('codeforces.addTestCase', (arg?: unknown) => addTestCaseCommand(arg)),
    vscode.commands.registerCommand('codeforces.editTestCases', (arg?: unknown) => editTestCasesCommand(arg)),
    vscode.commands.registerCommand('codeforces.removeTestCase', (arg?: unknown) => removeTestCaseCommand(arg)),
    vscode.commands.registerCommand('codeforces.copyAndOpenSubmit', (arg?: unknown) =>
      copyAndOpenSubmit(arg),
    ),
    vscode.commands.registerCommand('codeforces.setHandle', () => setHandle()),
    vscode.commands.registerCommand('codeforces.clearHandle', () => clearHandle()),
    vscode.commands.registerCommand('codeforces.accountMenu', () => accountMenu()),
    vscode.commands.registerCommand('codeforces.closeBrowser', () => closeBrowser()),
    vscode.window.onDidChangeActiveTextEditor(() => {
      void updateProblemStatus();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('codeforces.cpp')) {
        resetCompilerCache();
        void configureIntelliSense({ force: true, announce: false, requireExisting: true });
      }
      if (event.affectsConfiguration('codeforces.workspace.folder')) {
        provider.reset();
        void provider.ensureLoaded();
        void updateProblemStatus();
        void configureIntelliSense({ force: true, announce: false, requireExisting: true });
      }
      if (event.affectsConfiguration('codeforces.browser.preference')) {
        void browser.close();
      }
      if (event.affectsConfiguration('codeforces.daily')) {
        void refreshDaily(true).catch((error) => log(`[daily] ${String(error)}`));
      }
    }),
  );

  void (async () => {
    await refreshStatus();
    await provider.ensureLoaded();
    await provider.whenReady();
    if (handle) {
      await refreshSolved(false);
    }
    await refreshDaily(false);
    scheduleDailyRollover();
  })().catch((error) => report(error));
  void updateProblemStatus();
  syncRandomNode();
  void configureIntelliSense({ force: true, announce: false, requireExisting: true });
}

export function deactivate(): Thenable<void> | undefined {
  panel?.dispose();
  return browser?.close();
}

function report(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  log(`[error] ${message}`);
  void vscode.window.showErrorMessage(`Codeforces: ${message}`);
}

async function refreshStatus(): Promise<void> {
  if (!handle) {
    userRating = undefined;
    statusBar.text = '$(account) Codeforces';
    statusBar.tooltip = 'Conectar tu handle de Codeforces';
    statusBar.command = 'codeforces.setHandle';
    return;
  }

  statusBar.text = `$(account) ${handle}`;
  statusBar.tooltip = `Codeforces: conectado como ${handle}`;
  statusBar.command = 'codeforces.accountMenu';

  try {
    const info = await api.userInfo(handle);
    userRating = info.rating;
    if (info.rating !== undefined) {
      statusBar.text = `$(account) ${info.handle} (${info.rating})`;
      statusBar.tooltip = `Codeforces: ${info.handle}${
        info.rank ? ` · ${info.rank}` : ''
      } · rating ${info.rating}`;
    } else {
      statusBar.text = `$(account) ${info.handle}`;
      statusBar.tooltip = `Codeforces: ${info.handle}`;
    }
  } catch (error) {
    log(`[handle] ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function refreshSolved(force: boolean): Promise<void> {
  if (!handle) {
    provider.setSolved(undefined);
    return;
  }
  try {
    const solved = await api.solved(handle, force);
    provider.setSolved(solved);
    profileView.refresh(false);
    log(`[handle] ${solved.size} problemas resueltos`);
  } catch (error) {
    log(`[handle] no se pudieron cargar los resueltos: ${String(error)}`);
  }
}

function dailyConfig(): DailyConfig {
  const config = vscode.workspace.getConfiguration('codeforces');
  return normalizeDailyConfig({
    autoRating: config.get<boolean>('daily.autoRating', true),
    minRating: config.get<number>('daily.minRating', 800),
    maxRating: config.get<number>('daily.maxRating', 1600),
  });
}

/**
 * Fija el reto de hoy. Es determinista: la misma fecha, el mismo rango y los
 * mismos problemas producen siempre el mismo problema. El resultado se guarda
 * para que no cambie al reiniciar VS Code y para no repetirlo en dos semanas.
 */
async function refreshDaily(force: boolean): Promise<void> {
  await provider.ensureLoaded();
  await provider.whenReady();

  const date = dailyDateKey();
  const stored = extensionContext.globalState.get<DailyState>(DAILY_STATE_KEY);
  if (!force && stored?.date === date && stored.key) {
    provider.setDaily({ key: stored.key, date });
    return;
  }

  const problems = provider.allProblems();
  if (problems.length === 0) {
    provider.setDaily(undefined);
    return;
  }

  const history =
    extensionContext.globalState.get<DailyHistoryEntry[]>(DAILY_HISTORY_KEY) ?? [];
  const picked = selectDaily(
    problems,
    date,
    dailyBand(userRating, dailyConfig()),
    provider.solvedSet(),
    recentDailyKeys(history, date),
  );
  if (!picked) {
    provider.setDaily(undefined);
    return;
  }

  const key = problemKey(picked);
  await extensionContext.globalState.update(DAILY_STATE_KEY, { date, key });
  await extensionContext.globalState.update(
    DAILY_HISTORY_KEY,
    recordDailyPick(history, date, key),
  );
  provider.setDaily({ key, date });
  log(`[daily] ${date}: ${key}. ${picked.name}`);
}

function scheduleDailyRollover(): void {
  if (dailyTimer) {
    clearTimeout(dailyTimer);
  }
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0);
  const delay = Math.max(1000, next.getTime() - now.getTime());
  dailyTimer = setTimeout(() => {
    dailyTimer = undefined;
    void refreshDaily(false)
      .catch((error) => log(`[daily] ${String(error)}`))
      .finally(() => scheduleDailyRollover());
  }, delay);
}

async function dailyChallenge(): Promise<void> {
  try {
    await provider.ensureLoaded();
    await provider.whenReady();

    let stored = extensionContext.globalState.get<DailyState>(DAILY_STATE_KEY);
    if (!stored || stored.date !== dailyDateKey()) {
      await refreshDaily(false);
      stored = extensionContext.globalState.get<DailyState>(DAILY_STATE_KEY);
    }
    if (!stored) {
      void vscode.window.showInformationMessage(
        'No hay problemas disponibles para el reto diario.',
      );
      return;
    }
    await openProblem(stored.key);
  } catch (error) {
    report(error);
  }
}

function randomConfig(): RandomConfig {
  const config = vscode.workspace.getConfiguration('codeforces');
  return normalizeRandomConfig({
    autoRating: config.get<boolean>('random.autoRating', true),
    minRating: config.get<number>('random.minRating', 800),
    maxRating: config.get<number>('random.maxRating', 1600),
  });
}

function randomState(): RandomState | undefined {
  return extensionContext.globalState.get<RandomState>(RANDOM_STATE_KEY);
}

/** Refleja el reto pendiente guardado en el arbol al arrancar. */
function syncRandomNode(): void {
  provider.setRandom(randomState());
}

function describeRandomRange(range: RandomRange): string {
  if (range.minRating === undefined && range.maxRating === undefined) {
    return 'cualquier rating';
  }
  if (range.minRating === undefined) {
    return `hasta ${range.maxRating}`;
  }
  if (range.maxRating === undefined) {
    return `desde ${range.minRating}`;
  }
  return `${range.minRating}-${range.maxRating}`;
}

/**
 * Antes de decidir, refresca los envios del handle para saber al momento si el
 * reto pendiente ya fue aceptado.
 */
async function prepareRandom(): Promise<void> {
  await provider.ensureLoaded();
  await provider.whenReady();
  if (handle) {
    await refreshSolved(true);
  }
}

async function chooseRandomProblem(): Promise<string | undefined> {
  const problems = provider.allProblems();
  if (problems.length === 0) {
    void vscode.window.showInformationMessage(
      'No hay problemas de Codeforces disponibles para elegir.',
    );
    return undefined;
  }

  const range = randomBand(userRating, randomConfig());
  const history =
    extensionContext.globalState.get<RandomHistoryEntry[]>(RANDOM_HISTORY_KEY) ?? [];
  const dailyKey = provider.dailyKey();
  const recent = recentRandomKeys(history);
  const candidates = randomCandidates(problems, range, provider.solvedSet(), [
    ...(dailyKey ? [dailyKey] : []),
    ...recent,
  ]);
  if (candidates.length === 0) {
    void vscode.window.showWarningMessage(
      `No quedan problemas sin resolver entre ${describeRandomRange(
        range,
      )}. Ajusta codeforces.random.* o conecta tu handle.`,
    );
    return undefined;
  }

  const picked = pickRandom(candidates, recent);
  if (!picked) {
    return undefined;
  }
  const key = problemKey(picked);
  const pickedAt = Date.now();
  await extensionContext.globalState.update(RANDOM_STATE_KEY, { key, pickedAt });
  await extensionContext.globalState.update(
    RANDOM_HISTORY_KEY,
    recordRandomPick(history, key, pickedAt),
  );
  provider.setRandom({ key, pickedAt });
  log(`[random] ${key}. ${picked.name}`);
  return key;
}

async function confirmReplaceRandom(key: string): Promise<boolean> {
  const action = await vscode.window.showWarningMessage(
    `Tienes el reto aleatorio ${key} sin resolver. Si eliges otro, lo descartas.`,
    'Elegir otro',
    'Cancelar',
  );
  return action === 'Elegir otro';
}

/**
 * Reto aleatorio persistente: si hay uno pendiente se vuelve a abrir, y solo
 * se elige otro cuando ya se resolvio o cuando se fuerza con `randomReroll`.
 */
async function randomChallenge(): Promise<void> {
  try {
    await prepareRandom();
    const stored = randomState();

    if (stored && (await provider.find(stored.key)) === undefined) {
      await extensionContext.globalState.update(RANDOM_STATE_KEY, undefined);
      provider.setRandom(undefined);
    } else if (shouldKeepPending(stored, provider.solvedSet()) && stored) {
      provider.setRandom(stored);
      await openProblem(stored.key);
      const action = await vscode.window.showInformationMessage(
        `Reto aleatorio pendiente: ${stored.key}. Resuélvelo en Codeforces para desbloquear otro.`,
        'Elegir otro',
      );
      if (action !== 'Elegir otro' || !(await confirmReplaceRandom(stored.key))) {
        return;
      }
      const key = await chooseRandomProblem();
      if (key) {
        await openProblem(key);
      }
      return;
    }

    const key = await chooseRandomProblem();
    if (key) {
      await openProblem(key);
    }
  } catch (error) {
    report(error);
  }
}

/** Fuerza un problema nuevo aunque el anterior siga pendiente. */
async function randomReroll(): Promise<void> {
  try {
    await prepareRandom();
    const stored = randomState();
    if (shouldKeepPending(stored, provider.solvedSet()) && stored) {
      if (!(await confirmReplaceRandom(stored.key))) {
        return;
      }
    }
    const key = await chooseRandomProblem();
    if (key) {
      await openProblem(key);
    }
  } catch (error) {
    report(error);
  }
}

/** Libera el reto sin resolver, para quien no tiene handle conectado. */
async function randomClear(): Promise<void> {
  try {
    const stored = randomState();
    if (!stored) {
      void vscode.window.showInformationMessage('No hay ningun reto aleatorio pendiente.');
      return;
    }
    await extensionContext.globalState.update(RANDOM_STATE_KEY, undefined);
    provider.setRandom(undefined);
    log(`[random] liberado: ${stored.key}`);
    void vscode.window.showInformationMessage(
      `Reto aleatorio ${stored.key} marcado como resuelto.`,
    );
  } catch (error) {
    report(error);
  }
}

async function setHandle(): Promise<void> {  const raw = await vscode.window.showInputBox({
    title: 'Codeforces: conectar handle',
    prompt: 'Escribe tu handle publico de Codeforces. Solo se usa para marcar los problemas resueltos.',
    placeHolder: 'tu_handle',
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? undefined : 'Escribe un handle.'),
  });
  if (!raw?.trim()) {
    return;
  }

  try {
    const info = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Validando handle en Codeforces...' },
      () => api.userInfo(raw.trim(), true),
    );
    handle = info.handle;
    await extensionContext.globalState.update(HANDLE_KEY, handle);
    await refreshStatus();
    profileView.notifyHandleChanged(true);
    void refreshSolved(true).then(() => refreshDaily(true)).catch((error) => report(error));
    void vscode.window.showInformationMessage(`Codeforces: conectado como ${handle}.`);
  } catch (error) {
    report(error);
  }
}

async function clearHandle(): Promise<void> {
  await extensionContext.globalState.update(HANDLE_KEY, undefined);
  handle = undefined;
  userRating = undefined;
  provider.setSolved(undefined);
  profileView.notifyHandleChanged(true);
  if (storedFilters.status) {
    delete storedFilters.status;
    await saveFilters(extensionContext, storedFilters);
    provider.setFilters(storedFilters);
  }
  await refreshStatus();
  void refreshDaily(true).catch((error) => report(error));
  void vscode.window.showInformationMessage('Handle de Codeforces desconectado.');
}

async function accountMenu(): Promise<void> {
  interface Item extends vscode.QuickPickItem {
    action: 'profile' | 'refresh' | 'change' | 'clear' | 'browser';
  }
  const items: Item[] = [
    { label: '$(person) Ver perfil', action: 'profile' },
    { label: '$(refresh) Refrescar problemas resueltos', action: 'refresh' },
    { label: '$(account) Cambiar handle', action: 'change' },
    { label: '$(sign-out) Quitar handle', action: 'clear' },
    { label: '$(globe) Cerrar navegador interno', action: 'browser' },
  ];
  const picked = await vscode.window.showQuickPick(items, { title: 'Codeforces' });
  if (!picked) {
    return;
  }
  switch (picked.action) {
    case 'profile':
      await openProfile();
      break;
    case 'refresh':
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Cargando problemas resueltos...' },
        () => refreshSolved(true),
      );
      profileView.refresh(false);
      break;
    case 'change':
      await setHandle();
      break;
    case 'clear':
      await clearHandle();
      break;
    case 'browser':
      await closeBrowser();
      break;
  }
}

async function closeBrowser(): Promise<void> {
  await browser.close();
  void vscode.window.showInformationMessage('Navegador interno de Codeforces cerrado.');
}

async function openProfile(): Promise<void> {
  await vscode.commands.executeCommand('codeforces.profile.focus');
}

async function openProfileSettings(): Promise<void> {
  await vscode.env.openExternal(
    vscode.Uri.parse('https://codeforces.com/settings/profile'),
  );
}

interface IntelliSenseRunOptions {
  force: boolean;
  announce: boolean;
  requireExisting: boolean;
}

/**
 * Genera `compile_flags.txt` en la carpeta de soluciones para que clangd use
 * las cabeceras del compilador real (por ejemplo `bits/stdc++.h`). La firma
 * evita repetir la deteccion en cada problema abierto.
 */
async function configureIntelliSense(options: IntelliSenseRunOptions): Promise<void> {
  const config = vscode.workspace.getConfiguration('codeforces');
  if (!config.get<boolean>('cpp.setupIntelliSense', true)) {
    if (options.announce) {
      void vscode.window.showInformationMessage(
        'La configuracion automatica de IntelliSense esta desactivada.',
      );
    }
    return;
  }

  const directory = solutionsDir();
  if (!directory) {
    if (options.announce) {
      void vscode.window.showWarningMessage(
        'Abre una carpeta de trabajo para configurar IntelliSense.',
      );
    }
    return;
  }

  const compilerPath = config.get<string>('cpp.compiler', '');
  const flagsRaw = config.get<string>('cpp.flags', '-std=gnu++20 -O2 -Wall');
  const signature = `${directory.fsPath}|${compilerPath}|${flagsRaw}`;

  if (!options.force && signature === intelliSenseSignature) {
    return;
  }
  if (!options.force && intelliSensePending) {
    await intelliSensePending;
    return;
  }

  const run = (async () => {
    if (options.requireExisting) {
      try {
        await vscode.workspace.fs.stat(directory);
      } catch {
        return;
      }
    }

    const toolchain = await resolveCompiler(compilerPath);
    if (!toolchain) {
      log('[intellisense] no hay compilador de C++');
      if (options.announce) {
        void vscode.window.showWarningMessage(INSTALL_HINT);
      }
      return;
    }

    const result = await ensureIntelliSense({
      compiler: toolchain.compiler,
      flagsRaw,
      directory: directory.fsPath,
      log,
    });
    if (result.status !== 'skipped') {
      intelliSenseSignature = signature;
    }

    if (!options.announce) {
      return;
    }
    if (result.status === 'skipped') {
      void vscode.window.showWarningMessage(
        `No se pudo configurar IntelliSense: ${result.reason ?? 'motivo desconocido'}.`,
      );
      return;
    }
    const detail = result.status === 'unchanged' ? 'ya estaba configurado' : 'configurado';
    void vscode.window.showInformationMessage(
      `IntelliSense ${detail} en la carpeta de soluciones (compile_flags.txt).`,
    );
  })();

  const tracked = run.finally(() => {
    if (intelliSensePending === tracked) {
      intelliSensePending = undefined;
    }
  });
  intelliSensePending = tracked;
  await tracked;
}

async function summaryFor(key: string): Promise<ProblemSummary> {
  const summary = await provider.find(key);
  if (!summary) {
    throw new Error(
      `No encontre el problema ${key} en la lista de Codeforces. Refresca la lista e intentalo de nuevo.`,
    );
  }
  return summary;
}

async function refFor(key: string): Promise<ProblemRef> {
  const summary = await summaryFor(key);
  const created = await ensureSolution(summary);
  const ref = problemRefFromUri(created.uri);
  if (!ref) {
    throw new Error('No se pudo preparar la carpeta del problema.');
  }
  void configureIntelliSense({ force: false, announce: false, requireExisting: true });
  return ref;
}

function setCurrent(ref: ProblemRef): void {
  currentKey = ref.key;
  void extensionContext.workspaceState.update(CURRENT_PROBLEM_KEY, { key: ref.key });
}

async function openProblem(arg?: unknown): Promise<void> {
  try {
    const key = await resolveKey(arg);
    if (!key) {
      await promptNoProblem();
      return;
    }
    const ref = await refFor(key);
    const summary = await summaryFor(key);
    setCurrent(ref);
    await vscode.window.showTextDocument(ref.solutionUri, {
      preview: false,
      viewColumn: solutionColumn(),
    });
    panel.show(summary, ref);
    void updateProblemStatus();
  } catch (error) {
    report(error);
  }
}

async function openFile(arg?: unknown): Promise<void> {
  const ref = await resolveProblem(arg);
  if (!ref) {
    await promptNoProblem();
    return;
  }
  await vscode.window.showTextDocument(ref.solutionUri, {
    preview: false,
    viewColumn: solutionColumn(),
  });
  setCurrent(ref);
  void updateProblemStatus();
}

async function openStatement(arg?: unknown): Promise<void> {
  try {
    let key = await resolveKey(arg);
    if (!key) {
      key = await pickProblemKey();
    }
    if (!key) {
      return;
    }
    const summary = await summaryFor(key);
    const ref = await refFor(key);
    setCurrent(ref);
    panel.show(summary, ref);
    void updateProblemStatus();
  } catch (error) {
    report(error);
  }
}

async function openInBrowser(arg?: unknown): Promise<void> {
  try {
    const key = await resolveKey(arg);
    if (!key) {
      await promptNoProblem();
      return;
    }
    const summary = await summaryFor(key);
    await vscode.env.openExternal(vscode.Uri.parse(problemUrl(summary)));
  } catch (error) {
    report(error);
  }
}

async function searchProblems(): Promise<void> {
  const key = await pickProblemKey();
  if (key) {
    await openProblem(key);
  }
}

async function refreshProblems(): Promise<void> {
  try {
    await provider.refresh(true);
    if (handle) {
      void refreshSolved(true);
    }
  } catch (error) {
    report(error);
  }
}

function solutionColumn(): vscode.ViewColumn {
  for (const editor of vscode.window.visibleTextEditors) {
    if (problemRefFromUri(editor.document.uri)) {
      return editor.viewColumn ?? vscode.ViewColumn.One;
    }
  }
  return vscode.ViewColumn.One;
}

function keyFromArg(arg: unknown): string | undefined {
  if (typeof arg === 'string') {
    return parseProblemKey(arg);
  }
  if (arg instanceof vscode.Uri) {
    return problemRefFromUri(arg)?.key;
  }
  if (arg && typeof arg === 'object') {
    const record = arg as {
      key?: unknown;
      contestId?: unknown;
      index?: unknown;
      problem?: { key?: unknown; contestId?: unknown; index?: unknown };
    };
    if (typeof record.key === 'string') {
      return parseProblemKey(record.key);
    }
    if (typeof record.problem?.key === 'string') {
      return parseProblemKey(record.problem.key);
    }
    const contestId = record.contestId ?? record.problem?.contestId;
    const index = record.index ?? record.problem?.index;
    if (typeof contestId === 'number' && typeof index === 'string') {
      return problemKey({ contestId, index });
    }
  }
  return undefined;
}

/** Resuelve sin tocar el disco; un argumento explicito invalido no adivina. */
async function resolveKey(arg?: unknown): Promise<string | undefined> {
  if (arg !== undefined) {
    return keyFromArg(arg);
  }

  const editor = vscode.window.activeTextEditor;
  if (editor) {
    const ref = problemRefFromUri(editor.document.uri);
    if (ref) {
      return ref.key;
    }
  }

  if (currentKey) {
    return currentKey;
  }

  for (const visible of vscode.window.visibleTextEditors) {
    const ref = problemRefFromUri(visible.document.uri);
    if (ref) {
      return ref.key;
    }
  }

  const single = await findSingleSolution();
  return single?.key;
}

async function resolveProblem(arg?: unknown): Promise<ProblemRef | undefined> {
  const key = await resolveKey(arg);
  if (!key) {
    return undefined;
  }
  const ref = await refFor(key);
  setCurrent(ref);
  return ref;
}

async function requireProblem(arg?: unknown): Promise<ProblemRef | undefined> {
  const ref = await resolveProblem(arg);
  if (ref) {
    return ref;
  }

  const choice = await vscode.window.showWarningMessage(
    'No hay un problema de Codeforces abierto.',
    'Buscar problema...',
  );
  if (!choice) {
    return undefined;
  }

  const key = await pickProblemKey();
  if (!key) {
    return undefined;
  }
  const next = await refFor(key);
  await vscode.window.showTextDocument(next.solutionUri, { preview: false });
  setCurrent(next);
  void updateProblemStatus();
  return next;
}

async function promptNoProblem(): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    'No hay un problema de Codeforces abierto.',
    'Buscar problema...',
  );
  if (choice) {
    await searchProblems();
  }
}

async function updateProblemStatus(): Promise<void> {
  const key = await resolveKey();
  if (!key) {
    problemStatus.hide();
    return;
  }

  try {
    const summary = await provider.find(key);
    if (!summary) {
      problemStatus.hide();
      return;
    }
    problemStatus.text = `$(book) ${summary.contestId}${summary.index}. ${summary.name}`;
    problemStatus.tooltip = `${summary.name}\nRating: ${
      summary.rating ?? 'sin rating'
    }\nClick para ver el enunciado`;
    problemStatus.show();
  } catch {
    problemStatus.hide();
  }
}

function logFilters(): void {
  log(`[filtros] ${describeFilters(storedFilters)}`);
}

async function filterProblems(): Promise<void> {
  await provider.ensureLoaded();
  const next = await pickFilterState(storedFilters, provider.catalog(), Boolean(handle));
  if (!next) {
    return;
  }
  storedFilters = next;
  logFilters();
  await saveFilters(extensionContext, storedFilters);
  provider.setFilters(storedFilters);
}

async function clearProblemFilters(): Promise<void> {
  if (!hasFilters(storedFilters)) {
    return;
  }
  storedFilters = {};
  await saveFilters(extensionContext, storedFilters);
  provider.setFilters(storedFilters);
}

interface ProblemQuickItem extends vscode.QuickPickItem {
  key?: string;
  role?: 'problem' | 'empty';
}

async function pickProblemKey(): Promise<string | undefined> {
  await provider.ensureLoaded();
  return showProblemPicker();
}

function showProblemPicker(): Promise<string | undefined> {
  const quickPick = vscode.window.createQuickPick<ProblemQuickItem>();
  quickPick.placeholder = 'Busca un problema por nombre o ID (por ejemplo 1920A)';
  quickPick.matchOnDescription = true;
  quickPick.matchOnDetail = true;
  quickPick.ignoreFocusOut = true;

  const buttons = {
    filters: {
      iconPath: new vscode.ThemeIcon('settings-gear'),
      tooltip: 'Filtrar por rating, temas y estado',
    },
    clear: { iconPath: new vscode.ThemeIcon('clear-all'), tooltip: 'Limpiar filtros' },
  } satisfies Record<string, vscode.QuickInputButton>;

  const refreshHeader = (): void => {
    quickPick.title = hasFilters(storedFilters)
      ? `Problemas — ${describeFilters(storedFilters)}`
      : 'Problemas';
    quickPick.buttons = [
      buttons.filters,
      ...(hasFilters(storedFilters) ? [buttons.clear] : []),
    ];
  };
  refreshHeader();

  const load = (value: string): void => {
    const filters: FilterState = {
      ...storedFilters,
      search: value.trim() || undefined,
    };
    const list = provider.search(filters, 60);
    const items: ProblemQuickItem[] = list.map((problem) => {
      const key = problemKey(problem);
      const solved = provider.isSolved(key);
      const bits = [problem.rating !== undefined ? String(problem.rating) : 'sin rating'];
      if (solved) {
        bits.push('✓');
      }
      return {
        label: `${key}. ${problem.name}`,
        description: bits.join(' · '),
        detail: problem.tags.join(' · '),
        iconPath: new vscode.ThemeIcon(
          'circle-filled',
          ratingColor(problem.rating)
            ? new vscode.ThemeColor(ratingColor(problem.rating) as string)
            : undefined,
        ),
        role: 'problem',
        key,
      };
    });

    if (items.length === 0) {
      items.push({
        label: 'Sin resultados',
        description: 'Prueba con otros filtros o terminos',
        iconPath: new vscode.ThemeIcon('info'),
        role: 'empty',
      });
    }

    quickPick.items = items;
    const first = items.find((item) => item.role === 'problem');
    quickPick.activeItems = first ? [first] : [];
  };

  let timer: NodeJS.Timeout | undefined;
  let nestedPicker = false;
  let hiddenWhileNested = false;

  quickPick.onDidChangeValue((value) => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => load(value), 120);
  });

  return new Promise<string | undefined>((resolve) => {
    let settled = false;
    const finish = (value: string | undefined): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      quickPick.dispose();
      resolve(value);
    };

    quickPick.onDidTriggerButton(async (button) => {
      if (nestedPicker) {
        return;
      }
      nestedPicker = true;
      quickPick.busy = true;

      try {
        let next: FilterState | undefined;
        if (button === buttons.clear) {
          next = {};
        } else {
          next = await pickFilterState(storedFilters, provider.catalog(), Boolean(handle));
        }
        if (!next) {
          return;
        }
        storedFilters = next;
        logFilters();
        await saveFilters(extensionContext, storedFilters);
        provider.setFilters(storedFilters);
        refreshHeader();
        load(quickPick.value);
      } catch (error) {
        report(error);
      } finally {
        nestedPicker = false;
        quickPick.busy = false;
        if (!settled && hiddenWhileNested) {
          hiddenWhileNested = false;
          quickPick.show();
        }
      }
    });

    quickPick.onDidAccept(() => {
      const item = quickPick.selectedItems[0];
      if (item?.role === 'problem' && item.key) {
        finish(item.key);
      }
    });
    quickPick.onDidHide(() => {
      if (nestedPicker) {
        hiddenWhileNested = true;
        return;
      }
      finish(undefined);
    });

    quickPick.show();
    load('');
  });
}

async function loadStatementFor(ref: ProblemRef): Promise<ProblemStatement> {
  const summary = await summaryFor(ref.key);
  return (await statements.load(summary)).statement;
}

async function runLocalCommand(arg?: unknown): Promise<void> {
  const ref = await requireProblem(arg);
  if (!ref) {
    return;
  }

  try {
    const statement = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Cargando enunciado...' },
      () => loadStatementFor(ref),
    );
    const execution = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Compilando y ejecutando...' },
      () => runLocal(statement, ref.solutionUri, extensionContext),
    );

    if (execution.compileError) {
      output.clear();
      output.appendLine(execution.compileError);
      output.show(true);
      void vscode.window.showErrorMessage('La compilacion fallo. Revisa el panel "Codeforces".');
      return;
    }

    output.clear();
    if (execution.cases.length === 0) {
      output.appendLine('El enunciado no tiene ejemplos. Anade un test propio para probar.');
      output.show(true);
      void vscode.window.showInformationMessage(
        'Este problema no tiene ejemplos; anade un caso de prueba propio.',
      );
      return;
    }

    const total = execution.cases.length;
    const passed = execution.cases.filter((item) => item.passed).length;
    const unchecked = execution.cases.filter(
      (item) => item.kind === 'custom' && item.expected === undefined,
    ).length;

    for (const item of execution.cases) {
      for (const line of formatCaseOutcome(item)) {
        output.appendLine(line);
      }
      output.appendLine('');
    }
    output.show(true);

    void vscode.window.showInformationMessage(
      `Local: ${passed}/${total} casos correctos${
        unchecked ? ` (${unchecked} sin salida esperada)` : ''
      }.`,
    );
  } catch (error) {
    report(error);
  }
}

interface DebugCaseItem extends vscode.QuickPickItem {
  index?: number;
}

async function pickDebugCase(statement: ProblemStatement, ref: ProblemRef): Promise<number | undefined> {
  const cases: DebugCaseList = await listDebugCases(statement, ref.solutionUri);
  if (cases.count <= 1) {
    return 0;
  }

  const items: DebugCaseItem[] = cases.labels.map((label, index) => ({
    label,
    description: cases.previews[index] ?? '',
    index,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: '¿Qué caso quieres depurar?',
    matchOnDescription: true,
  });
  return picked?.index;
}

async function ensureCppTools(): Promise<boolean> {
  if (vscode.extensions.getExtension('ms-vscode.cpptools')) {
    return true;
  }

  const choice = await vscode.window.showWarningMessage(
    'Para depurar C++ hace falta la extension C/C++ de Microsoft.',
    'Instalar',
    'Ver en el Marketplace',
  );
  if (choice === 'Instalar') {
    await vscode.commands.executeCommand(
      'workbench.extensions.installExtension',
      'ms-vscode.cpptools',
    );
    void vscode.window.showInformationMessage(
      'Cuando termine la instalacion, vuelve a lanzar "Codeforces: Depurar localmente".',
    );
  } else if (choice === 'Ver en el Marketplace') {
    void vscode.env.openExternal(
      vscode.Uri.parse('https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpptools'),
    );
  }
  return false;
}

async function debugLocalCommand(arg?: unknown): Promise<void> {
  const ref = await requireProblem(arg);
  if (!ref) {
    return;
  }

  try {
    if (!(await ensureCppTools())) {
      return;
    }
    const statement = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Cargando enunciado...' },
      () => loadStatementFor(ref),
    );
    const caseIndex = await pickDebugCase(statement, ref);
    if (caseIndex === undefined) {
      return;
    }

    const session = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Compilando para depurar...' },
      () =>
        prepareDebug(statement, ref.solutionUri, caseIndex, {
          storageUri: extensionContext.globalStorageUri,
        }),
    );

    const folder = vscode.workspace.getWorkspaceFolder(ref.solutionUri);
    const started = await vscode.debug.startDebugging(folder, session.config);
    if (!started) {
      void vscode.window.showErrorMessage(
        'No se pudo iniciar el depurador. Comprueba que la extension C/C++ esta instalada y habilitada.',
      );
      return;
    }
    log(`[debug] ${ref.key}: ${session.name}`);
  } catch (error) {
    if (error instanceof CompileError) {
      output.clear();
      output.appendLine(error.output);
      output.show(true);
      void vscode.window.showErrorMessage('La compilacion fallo. Revisa el panel "Codeforces".');
      return;
    }
    report(error);
  }
}

interface AddModeItem extends vscode.QuickPickItem {
  mode: 'sample' | 'paste' | 'edit';
}

async function addTestCaseCommand(arg?: unknown): Promise<void> {
  const ref = await requireProblem(arg);
  if (!ref) {
    return;
  }

  try {
    const picked = await vscode.window.showQuickPick<AddModeItem>(
      [
        {
          label: '$(book) Copiar un ejemplo del enunciado',
          description: 'Anade la entrada y la salida de un ejemplo como test propio',
          mode: 'sample',
        },
        {
          label: '$(clippy) Pegar entrada del portapapeles',
          description: 'Lee la entrada completa (varias lineas) del portapapeles',
          mode: 'paste',
        },
        {
          label: '$(edit) Abrir tests.json',
          description: 'Edita los casos a mano',
          mode: 'edit',
        },
      ],
      { title: 'Anadir caso de prueba', placeHolder: 'Como quieres crear el caso' },
    );
    if (!picked) {
      return;
    }

    if (picked.mode === 'edit') {
      await editTestCasesCommand(ref.key);
      return;
    }

    let testCase: CustomCase | undefined;
    if (picked.mode === 'sample') {
      const statement = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Cargando enunciado...' },
        () => loadStatementFor(ref),
      );
      if (statement.samples.length === 0) {
        void vscode.window.showInformationMessage('Este enunciado no tiene ejemplos.');
        return;
      }
      interface SampleItem extends vscode.QuickPickItem {
        index: number;
      }
      const sample = await vscode.window.showQuickPick<SampleItem>(
        statement.samples.map((value, index) => ({
          label: `Ejemplo ${index + 1}`,
          description: value.input.trim().split('\n')[0]?.slice(0, 80) ?? '',
          index,
        })),
        { title: 'Elegir ejemplo' },
      );
      if (!sample) {
        return;
      }
      const value = statement.samples[sample.index];
      testCase = { input: value.input, expected: value.output };
    } else {
      const input = await vscode.env.clipboard.readText();
      if (!input.trim()) {
        void vscode.window.showWarningMessage(
          'El portapapeles esta vacio. Copia primero la entrada completa.',
        );
        return;
      }
      const expectedRaw = await vscode.window.showInputBox({
        title: 'Salida esperada (opcional)',
        prompt: 'Una sola linea. Deja vacio para solo mostrar el resultado.',
        placeHolder: 'vacio = sin comprobar',
        ignoreFocusOut: true,
      });
      if (expectedRaw === undefined) {
        return;
      }
      testCase = { input };
      if (expectedRaw.trim()) {
        testCase.expected = expectedRaw;
      }
    }

    assertNoEmptyCase(testCase);
    const cases = await addCustomTest(ref.solutionUri, testCase);
    const choice = await vscode.window.showInformationMessage(
      `Test ${cases.length} anadido a tests.json.`,
      'Probar local',
      'Editar tests.json',
    );
    if (choice === 'Probar local') {
      void vscode.commands.executeCommand('codeforces.runLocal', ref.key);
    } else if (choice === 'Editar tests.json') {
      void vscode.commands.executeCommand('codeforces.editTestCases', ref.key);
    }
  } catch (error) {
    report(error);
  }
}

async function editTestCasesCommand(arg?: unknown): Promise<void> {
  const ref = await resolveProblem(arg);
  if (!ref) {
    await promptNoProblem();
    return;
  }

  try {
    const uri = await ensureCustomTestsFile(ref.solutionUri);
    await vscode.window.showTextDocument(uri, {
      preview: false,
      viewColumn: solutionColumn(),
    });
  } catch (error) {
    report(error);
  }
}

interface TestCaseQuickItem extends vscode.QuickPickItem {
  index: number;
}

async function removeTestCaseCommand(arg?: unknown): Promise<void> {
  const ref = await resolveProblem(arg);
  if (!ref) {
    await promptNoProblem();
    return;
  }

  try {
    const cases = await readCustomTests(ref.solutionUri);
    if (cases.length === 0) {
      void vscode.window.showInformationMessage('Este problema no tiene tests propios.');
      return;
    }

    const items: TestCaseQuickItem[] = cases.map((testCase, index) => ({
      label: `Test ${index + 1}`,
      description: formatCustomCase(testCase).slice(0, 100),
      index,
    }));
    const picked = await vscode.window.showQuickPick(items, {
      title: 'Quitar caso de prueba',
      placeHolder: 'Elige el test que quieres borrar',
    });
    if (!picked) {
      return;
    }

    await removeCustomTest(ref.solutionUri, picked.index);
    void vscode.window.showInformationMessage(`Test ${picked.index + 1} eliminado.`);
  } catch (error) {
    report(error);
  }
}

async function copyAndOpenSubmit(arg?: unknown): Promise<void> {
  const ref = await requireProblem(arg);
  if (!ref) {
    return;
  }

  try {
    const summary = await summaryFor(ref.key);
    const code = await readSolution(ref);
    await vscode.env.clipboard.writeText(code);
    await vscode.env.openExternal(vscode.Uri.parse(submitUrl(summary)));
    void vscode.window.showInformationMessage(
      `Solucion copiada. Pega y envia en Codeforces (${ref.key}).`,
    );
  } catch (error) {
    report(error);
  }
}
