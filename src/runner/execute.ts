import * as vscode from 'vscode';
import type { ProblemStatement } from '../api/types';
import { buildSolution, CompileError, runBinary, type RunResult } from './build';
import { compareOutputs } from './compare';
import { readCustomTests } from './tests';

export type CaseKind = 'sample' | 'custom';

export interface CaseOutcome {
  index: number;
  label: string;
  kind: CaseKind;
  passed: boolean;
  actual?: string;
  expected?: string;
  detail?: string;
  stderr?: string;
  timedOut?: boolean;
  durationMs?: number;
}

export interface LocalExecution {
  cases: CaseOutcome[];
  compileError?: string;
  stderr?: string;
  cached?: boolean;
  timeoutMs?: number;
}

export interface ExecuteOptions {
  compiler: string;
  flags: string[];
  timeoutMs: number;
  cacheDir: vscode.Uri;
}

function firstLine(text: string | undefined): string {
  const value = (text ?? '').trim();
  if (!value) {
    return '';
  }
  const line = value.split('\n')[0] ?? '';
  return line.length > 120 ? `${line.slice(0, 117)}...` : line;
}

function describeRunFailure(result: RunResult): string | undefined {
  if (result.error) {
    return `No se pudo ejecutar el programa: ${result.error}`;
  }
  const stderr = firstLine(result.stderr);
  if (result.exitCode !== null && result.exitCode !== 0) {
    return `El programa termino con codigo ${result.exitCode}.${stderr ? ` ${stderr}` : ''}`;
  }
  if (result.signal) {
    return `El programa termino por la senal ${result.signal}.${stderr ? ` ${stderr}` : ''}`;
  }
  return undefined;
}

/**
 * Compila una sola vez y ejecuta cada caso con su entrada por stdin.
 * La comparacion es por tokens, como hace el checker de Codeforces.
 */
export async function executeLocal(
  statement: ProblemStatement,
  solutionUri: vscode.Uri,
  options: ExecuteOptions,
): Promise<LocalExecution> {
  const custom = await readCustomTests(solutionUri);
  const cases = [
    ...statement.samples.map((sample, index) => ({
      input: sample.input,
      expected: sample.output,
      kind: 'sample' as const,
      label: `Ejemplo ${index + 1}`,
    })),
    ...custom.map((testCase, index) => ({
      input: testCase.input,
      expected: testCase.expected,
      kind: 'custom' as const,
      label: `Test ${index + 1}`,
    })),
  ];

  if (cases.length === 0) {
    return { cases: [] };
  }

  let artifacts;
  try {
    artifacts = await buildSolution(solutionUri, {
      compiler: options.compiler,
      flags: options.flags,
      cacheDir: options.cacheDir,
      exeName: process.platform === 'win32' ? 'run.exe' : 'run',
    });
  } catch (error) {
    if (error instanceof CompileError) {
      return { cases: [], compileError: error.output };
    }
    return {
      cases: [],
      compileError: error instanceof Error ? error.message : String(error),
    };
  }

  const timeoutMs = Math.max(options.timeoutMs, Math.round((statement.timeLimitMs ?? 0) * 3));
  const outcomes: CaseOutcome[] = [];
  const stderrChunks: string[] = [];

  for (let index = 0; index < cases.length; index++) {
    const testCase = cases[index];
    const started = Date.now();
    const result = await runBinary(artifacts.exe.fsPath, testCase.input, timeoutMs, artifacts.buildDir.fsPath);
    const durationMs = Date.now() - started;
    if (result.stderr.trim()) {
      stderrChunks.push(`${testCase.label}:\n${result.stderr.trim()}`);
    }

    if (result.timedOut) {
      outcomes.push({
        index,
        label: testCase.label,
        kind: testCase.kind,
        passed: false,
        actual: result.stdout,
        expected: testCase.expected,
        detail: `Tiempo de ejecucion excedido (${timeoutMs} ms).`,
        stderr: result.stderr,
        timedOut: true,
        durationMs,
      });
      continue;
    }

    const failure = describeRunFailure(result);
    if (failure) {
      outcomes.push({
        index,
        label: testCase.label,
        kind: testCase.kind,
        passed: false,
        actual: result.stdout,
        expected: testCase.expected,
        detail: failure,
        stderr: result.stderr,
        durationMs,
      });
      continue;
    }

    if (testCase.expected === undefined) {
      outcomes.push({
        index,
        label: testCase.label,
        kind: testCase.kind,
        passed: true,
        actual: result.stdout,
        detail: firstLine(result.stdout)
          ? `Obtenido: ${firstLine(result.stdout)}`
          : 'El programa no imprimio nada.',
        durationMs,
      });
      continue;
    }

    const comparison = compareOutputs(result.stdout, testCase.expected);
    outcomes.push({
      index,
      label: testCase.label,
      kind: testCase.kind,
      passed: comparison.passed,
      actual: result.stdout,
      expected: testCase.expected,
      detail: comparison.detail,
      stderr: result.stderr,
      durationMs,
    });
  }

  return {
    cases: outcomes,
    stderr: stderrChunks.length ? stderrChunks.join('\n\n') : undefined,
    cached: artifacts.cached,
    timeoutMs,
  };
}
