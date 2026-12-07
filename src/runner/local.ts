import * as vscode from 'vscode';
import type { ProblemStatement } from '../api/types';
import { executeLocal, type LocalExecution } from './execute';
import { INSTALL_HINT, resolveCompiler, type Toolchain } from './toolchain';

let cachedCompiler: Toolchain | undefined;

function config() {
  const cfg = vscode.workspace.getConfiguration('codeforces');
  return {
    compilerPath: cfg.get<string>('cpp.compiler', ''),
    flagsRaw: cfg.get<string>('cpp.flags', '-std=gnu++20 -O2 -Wall'),
    timeoutMs: cfg.get<number>('cpp.timeoutMs', 5000),
  };
}

export async function compilerToolchain(): Promise<Toolchain> {
  if (cachedCompiler) {
    return cachedCompiler;
  }
  const { compilerPath } = config();
  const found = await resolveCompiler(compilerPath);
  if (!found) {
    throw new Error(INSTALL_HINT);
  }
  cachedCompiler = found;
  return found;
}

export function resetCompilerCache(): void {
  cachedCompiler = undefined;
}

export async function runLocal(
  statement: ProblemStatement,
  solutionUri: vscode.Uri,
  context: vscode.ExtensionContext,
): Promise<LocalExecution> {
  const { flagsRaw, timeoutMs } = config();
  const toolchain = await compilerToolchain();

  return executeLocal(statement, solutionUri, {
    compiler: toolchain.compiler,
    flags: flagsRaw.split(/\s+/).filter(Boolean),
    timeoutMs,
    cacheDir: vscode.Uri.joinPath(context.globalStorageUri, 'build'),
  });
}
