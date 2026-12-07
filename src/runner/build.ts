import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import * as vscode from 'vscode';

export class CompileError extends Error {
  constructor(readonly output: string) {
    super('La compilacion fallo.');
    this.name = 'CompileError';
  }
}

export interface BuildOptions {
  compiler: string;
  flags: string[];
  cacheDir: vscode.Uri;
  exeName: string;
}

export interface BuildArtifacts {
  exe: vscode.Uri;
  buildDir: vscode.Uri;
  cached: boolean;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Compila `solution.cpp` en una carpeta de cache por hash del codigo y los
 * flags. Si el binario ya existe, no se vuelve a compilar.
 */
export async function buildSolution(
  solutionUri: vscode.Uri,
  options: BuildOptions,
): Promise<BuildArtifacts> {
  const source = Buffer.from(await vscode.workspace.fs.readFile(solutionUri)).toString('utf8');
  const key = sha256(
    [process.platform, options.compiler, options.flags.join(' '), options.exeName, source].join('\n'),
  );
  const buildDir = vscode.Uri.joinPath(options.cacheDir, key.slice(0, 16));
  const exe = vscode.Uri.joinPath(buildDir, options.exeName);

  try {
    await vscode.workspace.fs.stat(exe);
    return { exe, buildDir, cached: true };
  } catch {
    // todavia no existe
  }

  await vscode.workspace.fs.createDirectory(buildDir);

  try {
    await runCompiler(options.compiler, [...options.flags, solutionUri.fsPath, '-o', exe.fsPath], buildDir.fsPath);
  } catch (error) {
    if (error instanceof CompileError) {
      throw error;
    }
    throw new CompileError(error instanceof Error ? error.message : String(error));
  }

  return { exe, buildDir, cached: false };
}

export function runCompiler(compiler: string, args: string[], cwd: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    execFile(
      compiler,
      args,
      { cwd, timeout: 120000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) {
          resolve();
          return;
        }
        const output = `${stdout ?? ''}${stderr ?? ''}`.trim() || error.message;
        reject(new CompileError(output));
      },
    );
  });
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  error?: string;
}

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

/** Ejecuta el binario con la entrada del caso por stdin, con timeout. */
export function runBinary(
  exe: string,
  input: string,
  timeoutMs: number,
  cwd: string,
): Promise<RunResult> {
  return new Promise<RunResult>((resolve) => {
    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);
    let timedOut = false;
    let settled = false;
    let spawnError: string | undefined;

    const child = spawn(exe, [], {
      cwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const finish = (exitCode: number | null, signal: string | null): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout: stdout.toString('utf8'),
        stderr: stderr.toString('utf8'),
        exitCode,
        signal,
        timedOut,
        error: spawnError,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, Math.max(100, timeoutMs));

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout = Buffer.concat([stdout, chunk]);
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr = Buffer.concat([stderr, chunk]);
      }
    });
    child.on('error', (error) => {
      spawnError = error.message;
      finish(null, null);
    });
    child.on('close', (code, signal) => finish(code, signal));

    child.stdin.on('error', () => undefined);
    child.stdin.end(input, 'utf8');
  });
}

function killTree(pid: number | undefined): void {
  if (!pid) {
    return;
  }
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => undefined);
    return;
  }
  try {
    process.kill(-pid);
  } catch {
    try {
      process.kill(pid);
    } catch {
      // ya no existe
    }
  }
}

export function exeNameFor(mode: 'run' | 'debug'): string {
  return process.platform === 'win32' ? `${mode}.exe` : mode;
}

export function buildDirName(exe: string): string {
  return path.dirname(exe);
}
