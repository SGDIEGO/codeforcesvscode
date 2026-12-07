import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ProblemSummary } from '../api/types';
import { problemKey } from '../api/types';
import { SOLUTION_TEMPLATE } from './template';

const SOLUTION_NAME = 'solution.cpp';
const FOLDER_PATTERN = /^(\d{1,7})([A-Z]\d?)-([a-z0-9-]+)$/i;

export function workspaceRoot(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

export function solutionsDir(): vscode.Uri | undefined {
  const root = workspaceRoot();
  if (!root) {
    return undefined;
  }
  const folder = vscode.workspace
    .getConfiguration('codeforces')
    .get<string>('workspace.folder', 'codeforces');
  return vscode.Uri.joinPath(root, folder);
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

export function problemFolderName(problem: Pick<ProblemSummary, 'contestId' | 'index' | 'name'>): string {
  const slug = slugify(problem.name) || 'problema';
  return `${problem.contestId}${problem.index}-${slug}`;
}

export function problemDir(problem: Pick<ProblemSummary, 'contestId' | 'index' | 'name'>): vscode.Uri {
  const base = solutionsDir();
  if (!base) {
    throw new Error('Abre una carpeta antes de resolver problemas.');
  }
  return vscode.Uri.joinPath(base, problemFolderName(problem));
}

export function solutionUri(problem: Pick<ProblemSummary, 'contestId' | 'index' | 'name'>): vscode.Uri {
  return vscode.Uri.joinPath(problemDir(problem), SOLUTION_NAME);
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

export async function ensureSolution(
  problem: Pick<ProblemSummary, 'contestId' | 'index' | 'name'>,
): Promise<{ uri: vscode.Uri; created: boolean }> {
  const dir = problemDir(problem);
  const uri = vscode.Uri.joinPath(dir, SOLUTION_NAME);

  if (await exists(uri)) {
    return { uri, created: false };
  }

  await vscode.workspace.fs.createDirectory(dir);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(SOLUTION_TEMPLATE, 'utf8'));
  return { uri, created: true };
}

export interface ProblemRef {
  contestId: number;
  index: string;
  slug: string;
  key: string;
  solutionUri: vscode.Uri;
}

/** Reconoce `codeforces/1920A-satisfying-constraints/solution.cpp`. */
export function problemRefFromUri(uri: vscode.Uri): ProblemRef | undefined {
  if (path.basename(uri.fsPath).toLowerCase() !== SOLUTION_NAME) {
    return undefined;
  }
  const folder = path.basename(path.dirname(uri.fsPath));
  const match = FOLDER_PATTERN.exec(folder);
  if (!match) {
    return undefined;
  }
  const contestId = Number(match[1]);
  const index = match[2].toUpperCase();
  return {
    contestId,
    index,
    slug: match[3],
    key: problemKey({ contestId, index }),
    solutionUri: uri,
  };
}

export function activeProblem(): ProblemRef | undefined {
  const editor = vscode.window.activeTextEditor;
  return editor ? problemRefFromUri(editor.document.uri) : undefined;
}

/** Ultimo recurso antes de preguntar: una sola solucion en el workspace. */
export async function findSingleSolution(): Promise<ProblemRef | undefined> {
  const base = solutionsDir();
  if (!base) {
    return undefined;
  }
  const files = await vscode.workspace.findFiles(
    new vscode.RelativePattern(base, '**/solution.cpp'),
  );
  if (files.length !== 1) {
    return undefined;
  }
  return problemRefFromUri(files[0]);
}

export async function readSolution(ref: ProblemRef): Promise<string> {
  const open = vscode.workspace.textDocuments.find(
    (document) => document.uri.toString() === ref.solutionUri.toString(),
  );
  if (open) {
    return open.getText();
  }
  const document = await vscode.workspace.openTextDocument(ref.solutionUri);
  return document.getText();
}
