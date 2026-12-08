import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';

export const COMPILE_FLAGS_FILE = 'compile_flags.txt';
export const DEFAULT_STANDARD = 'gnu++20';

/**
 * clangd busca una base de compilacion. Sin ella cae en clang/MSVC y no
 * encuentra las cabeceras de libstdc++ (`bits/stdc++.h`). Este archivo le da
 * el estandar y las rutas reales del compilador detectado.
 */
export function standardFlag(flagsRaw: string): string {
  const match = /(?:^|\s)-std=([^\s]+)/.exec(flagsRaw);
  return match ? `-std=${match[1]}` : `-std=${DEFAULT_STANDARD}`;
}

export function normalizeCompilerPath(value: string): string {
  return path.normalize(value.trim()).replace(/\\/g, '/');
}

export function parseIncludeSearch(stderr: string): string[] {
  const lines = stderr.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('#include <...> search starts here:'));
  if (start === -1) {
    return [];
  }

  const includes: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.includes('End of search list.')) {
      break;
    }
    const cleaned = line.replace(/\(framework directory\)\s*$/, '').trim();
    if (!cleaned || cleaned.startsWith('(')) {
      continue;
    }
    includes.push(normalizeCompilerPath(cleaned));
  }
  return includes;
}

function englishEnv(): NodeJS.ProcessEnv {
  return { ...process.env, LC_ALL: 'C', LANG: 'C' };
}

async function compilerMachine(compiler: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      compiler,
      ['-dumpmachine'],
      { windowsHide: true, timeout: 10000, env: englishEnv() },
      (error, stdout) => {
        resolve(error ? undefined : stdout.trim() || undefined);
      },
    );
  });
}

function compilerIncludes(compiler: string, standard: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(compiler, [standard, '-E', '-x', 'c++', '-v', '-'], {
      windowsHide: true,
      env: englishEnv(),
    });
    let stderr = '';
    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const finish = (error?: Error, includes?: string[]): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      if (error) {
        reject(error);
      } else {
        resolve(includes ?? []);
      }
    };

    timer = setTimeout(() => {
      child.kill();
      finish(new Error('El compilador tardo demasiado en responder.'));
    }, 15000);

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => finish(error));
    child.on('close', (code) => {
      if (code !== 0) {
        finish(new Error(`El compilador termino con codigo ${code}.`));
        return;
      }
      const includes = parseIncludeSearch(stderr);
      if (includes.length === 0) {
        finish(new Error('El compilador no devolvio rutas de inclusion.'));
        return;
      }
      finish(undefined, includes);
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end('');
  });
}

export interface CompileFlagsOptions {
  platform: NodeJS.Platform;
  standard: string;
  machine?: string;
  includes: string[];
}

export function buildCompileFlags(options: CompileFlagsOptions): string[] {
  const flags = [options.standard];
  if (options.platform === 'win32') {
    if (options.machine) {
      flags.push('-target', options.machine);
    }
    flags.push('-D_REENTRANT');
  }
  for (const include of options.includes) {
    flags.push('-isystem', include);
  }
  return flags;
}

export type CompileFlagsWriteStatus = 'created' | 'updated' | 'unchanged';

export interface CompileFlagsWriteResult {
  status: CompileFlagsWriteStatus;
  file: string;
}

export async function writeCompileFlags(
  file: string,
  flags: string[],
): Promise<CompileFlagsWriteResult> {
  const content = `${flags.join('\n')}\n`;
  try {
    const current = await readFile(file, 'utf8');
    if (current === content) {
      return { status: 'unchanged', file };
    }
    await writeFile(file, content, 'utf8');
    return { status: 'updated', file };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content, 'utf8');
    return { status: 'created', file };
  }
}

export interface IntelliSenseOptions {
  compiler: string;
  flagsRaw: string;
  directory: string;
  platform?: NodeJS.Platform;
  log?: (line: string) => void;
}

export interface IntelliSenseResult {
  status: CompileFlagsWriteStatus | 'skipped';
  file?: string;
  reason?: string;
}

export async function ensureIntelliSense(
  options: IntelliSenseOptions,
): Promise<IntelliSenseResult> {
  const platform = options.platform ?? process.platform;
  const standard = standardFlag(options.flagsRaw);
  let machine: string | undefined;
  let includes: string[] = [];

  if (platform === 'win32') {
    machine = await compilerMachine(options.compiler);
    if (!machine) {
      const reason = 'No se pudo detectar el target del compilador.';
      options.log?.(`[intellisense] ${reason}`);
      return { status: 'skipped', reason };
    }

    try {
      includes = (await compilerIncludes(options.compiler, standard)).filter((include) =>
        existsSync(include),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      options.log?.(`[intellisense] ${reason}`);
      return { status: 'skipped', reason };
    }

    if (includes.length === 0) {
      const reason = 'No se encontraron cabeceras del compilador.';
      options.log?.(`[intellisense] ${reason}`);
      return { status: 'skipped', reason };
    }
  }

  const flags = buildCompileFlags({ platform, standard, machine, includes });
  const file = path.join(options.directory, COMPILE_FLAGS_FILE);

  try {
    const result = await writeCompileFlags(file, flags);
    options.log?.(`[intellisense] ${result.status}: ${file}`);
    return result;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    options.log?.(`[intellisense] ${reason}`);
    return { status: 'skipped', reason };
  }
}
