import { createHash } from 'node:crypto';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ProblemStatement } from '../api/types';
import { CompileError, runCompiler } from './build';
import { compilerToolchain } from './local';
import { readCustomTests } from './tests';
import { DEBUGGER_HINT, resolveDebugger } from './toolchain';

/**
 * El runner normal compila con -O2: las variables se optimizan y los
 * breakpoints saltan de linea. Para depurar se compila aparte, sin optimizar.
 */
export const DEBUG_FLAGS = ['-std=gnu++20', '-O0', '-g3', '-Wall'];

const WRAPPER = `#include <cstdio>

int cf_user_main();

int main(int argc, char** argv) {
    if (argc > 1) {
        if (!freopen(argv[1], "r", stdin)) {
            return 2;
        }
    }
    return cf_user_main();
}
`;

export interface DebugCaseList {
  count: number;
  labels: string[];
  previews: string[];
}

export interface DebugSessionInfo {
  name: string;
  config: vscode.DebugConfiguration;
  caseIndex: number;
  labels: string[];
}

export interface DebugOptions {
  storageUri: vscode.Uri;
}

function describeInput(input: string): string {
  const first = input.trim().split('\n')[0] ?? '';
  return first.length > 80 ? `${first.slice(0, 77)}...` : first;
}

export async function listDebugCases(
  statement: ProblemStatement,
  solutionUri: vscode.Uri,
): Promise<DebugCaseList> {
  const custom = await readCustomTests(solutionUri);
  const labels = [
    ...statement.samples.map((_, index) => `Ejemplo ${index + 1}`),
    ...custom.map((_, index) => `Test ${index + 1}`),
  ];
  const inputs = [
    ...statement.samples.map((sample) => sample.input),
    ...custom.map((testCase) => testCase.input),
  ];
  return {
    count: labels.length,
    labels,
    previews: inputs.map(describeInput),
  };
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Compila `solution.cpp` con un `main` auxiliar que redirige stdin desde el
 * archivo del caso. Asi se puede depurar con cppdbg sin tocar el codigo del
 * usuario y sin depender de redirecciones del depurador.
 */
export async function prepareDebug(
  statement: ProblemStatement,
  solutionUri: vscode.Uri,
  caseIndex: number,
  options: DebugOptions,
): Promise<DebugSessionInfo> {
  const custom = await readCustomTests(solutionUri);
  const inputs = [
    ...statement.samples.map((sample) => sample.input),
    ...custom.map((testCase) => testCase.input),
  ];
  const labels = [
    ...statement.samples.map((_, index) => `Ejemplo ${index + 1}`),
    ...custom.map((_, index) => `Test ${index + 1}`),
  ];
  const selected = inputs[caseIndex];
  if (selected === undefined) {
    throw new Error('No encontre el caso que quieres depurar.');
  }

  const toolchain = await compilerToolchain();
  const debuggerPath = vscode.workspace
    .getConfiguration('codeforces')
    .get<string>('cpp.debugger', '');
  const debuggerTool = await resolveDebugger(debuggerPath, toolchain.compiler);
  if (!debuggerTool) {
    throw new Error(DEBUGGER_HINT);
  }

  const source = Buffer.from(await vscode.workspace.fs.readFile(solutionUri)).toString('utf8');
  const key = sha256([process.platform, toolchain.compiler, DEBUG_FLAGS.join(' '), source, WRAPPER].join('\n'));
  const buildDir = vscode.Uri.joinPath(options.storageUri, 'build', `debug-${key.slice(0, 16)}`);
  await vscode.workspace.fs.createDirectory(buildDir);

  const base = vscode.Uri.file(buildDir.fsPath);
  const object = vscode.Uri.joinPath(base, process.platform === 'win32' ? 'solution.o' : 'solution.o');
  const wrapper = vscode.Uri.joinPath(base, 'debug-main.cpp');
  const exe = vscode.Uri.joinPath(base, process.platform === 'win32' ? 'debug.exe' : 'debug');
  const input = vscode.Uri.joinPath(base, 'debug-input.txt');

  await vscode.workspace.fs.writeFile(wrapper, Buffer.from(WRAPPER, 'utf8'));
  await vscode.workspace.fs.writeFile(input, Buffer.from(selected, 'utf8'));

  try {
    await runCompiler(
      toolchain.compiler,
      [...DEBUG_FLAGS, '-Dmain=cf_user_main', '-c', solutionUri.fsPath, '-o', object.fsPath],
      buildDir.fsPath,
    );
    await runCompiler(
      toolchain.compiler,
      [...DEBUG_FLAGS, wrapper.fsPath, object.fsPath, '-o', exe.fsPath],
      buildDir.fsPath,
    );
  } catch (error) {
    if (error instanceof CompileError) {
      throw error;
    }
    throw new CompileError(error instanceof Error ? error.message : String(error));
  }

  const compilerDir = path.dirname(toolchain.compiler);
  const config: vscode.DebugConfiguration = {
    type: 'cppdbg',
    request: 'launch',
    name: `Codeforces: ${labels[caseIndex] ?? `Caso ${caseIndex + 1}`}`,
    program: exe.fsPath,
    args: [input.fsPath],
    cwd: buildDir.fsPath,
    externalConsole: false,
    stopAtEntry: false,
    MIMode: debuggerTool.mode,
    environment: [
      { name: 'PATH', value: compilerDir + path.delimiter + (process.env.PATH ?? '') },
    ],
    setupCommands: [
      {
        description: 'Habilitar pretty-printing de la STL',
        text: '-enable-pretty-printing',
        ignoreFailures: true,
      },
    ],
  };
  if (debuggerTool.path) {
    config.miDebuggerPath = debuggerTool.path;
  }

  return { name: config.name, config, caseIndex, labels };
}
