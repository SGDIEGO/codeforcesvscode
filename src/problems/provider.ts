import * as vscode from 'vscode';
import type { CodeforcesApi } from '../api/codeforces';
import { problemKey, problemUrl, type FilterState, type ProblemSummary } from '../api/types';
import {
  describeFilters,
  filterProblems,
  hasFilters,
  ratingColor,
  sameFilters,
  tagCatalog,
  type TagCount,
} from './filters';

export type ProblemNode =
  | { kind: 'daily'; problem: ProblemSummary; solved: boolean; date: string }
  | { kind: 'random'; problem: ProblemSummary; solved: boolean; pickedAt: number }
  | { kind: 'search' }
  | { kind: 'loading' }
  | { kind: 'more' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'problem'; problem: ProblemSummary; solved: boolean };

interface ProblemTreeItem extends vscode.TreeItem {
  key?: string;
}

/**
 * Arbol de problemas con la lista completa ya filtrada en memoria.
 * La API se consulta una vez (con cache) y luego busqueda, rating y tags
 * solo repintan el arbol.
 */
export class ProblemProvider implements vscode.TreeDataProvider<ProblemNode> {
  private readonly emitter = new vscode.EventEmitter<ProblemNode | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;

  private all: ProblemSummary[] = [];
  private filtered: ProblemSummary[] = [];
  private visible = 0;
  private loading = false;
  private loadedOnce = false;
  private error: string | undefined;
  private filters: FilterState;
  private solved: Set<string> | undefined;
  private daily: { key: string; date: string } | undefined;
  private random: { key: string; pickedAt: number } | undefined;
  private generation = 0;
  private readonly readyWaiters: Array<() => void> = [];

  constructor(
    private readonly api: CodeforcesApi,
    filters: FilterState = {},
  ) {
    this.filters = { ...filters };
  }

  currentFilters(): FilterState {
    return { ...this.filters };
  }

  catalog(): TagCount[] {
    return tagCatalog(this.all);
  }

  /** Busqueda para el selector rapido, respetando los filtros activos. */
  search(filters: FilterState, limit: number): ProblemSummary[] {
    return filterProblems(this.all, filters, this.solved).slice(0, limit);
  }

  isSolved(key: string): boolean {
    return this.solved?.has(key) ?? false;
  }

  setSolved(solved: Set<string> | undefined): void {
    this.solved = solved;
    this.applyFilters();
  }

  setFilters(filters: FilterState): void {
    if (sameFilters(this.filters, filters)) {
      return;
    }
    this.filters = { ...filters };
    this.applyFilters();
  }

  /** Fija el reto diario que se muestra destacado al principio del arbol. */
  setDaily(daily: { key: string; date: string } | undefined): void {
    if (this.daily?.key === daily?.key && this.daily?.date === daily?.date) {
      return;
    }
    this.daily = daily;
    this.emitter.fire(undefined);
  }

  /** Fija el reto aleatorio pendiente, tambien destacado al principio. */
  setRandom(random: { key: string; pickedAt: number } | undefined): void {
    if (this.random?.key === random?.key && this.random?.pickedAt === random?.pickedAt) {
      return;
    }
    this.random = random;
    this.emitter.fire(undefined);
  }

  dailyKey(): string | undefined {
    return this.daily?.key;
  }

  allProblems(): ProblemSummary[] {
    return this.all;
  }

  solvedSet(): Set<string> | undefined {
    return this.solved;
  }

  /** Espera a que termine una carga en curso (para no elegir el reto a medias). */
  whenReady(): Promise<void> {
    if (!this.loading) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.readyWaiters.push(resolve);
    });
  }

  private applyFilters(): void {
    this.filtered = filterProblems(this.all, this.filters, this.solved);
    const pageSize = this.pageSize();
    this.visible = Math.min(Math.max(this.visible, pageSize), this.filtered.length);
    this.emitter.fire(undefined);
  }

  private pageSize(): number {
    const value = vscode.workspace
      .getConfiguration('codeforces')
      .get<number>('problemsPageSize', 100);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 100;
  }

  getChildren(node?: ProblemNode): ProblemNode[] {
    if (node) {
      return [];
    }

    const nodes: ProblemNode[] = [];
    const daily = this.daily;
    const dailyProblem = daily
      ? this.all.find((problem) => problemKey(problem) === daily.key)
      : undefined;
    if (daily && dailyProblem) {
      nodes.push({
        kind: 'daily',
        problem: dailyProblem,
        solved: this.solved?.has(daily.key) ?? false,
        date: daily.date,
      });
    }
    const random = this.random;
    const randomProblem = random
      ? this.all.find((problem) => problemKey(problem) === random.key)
      : undefined;
    if (random && randomProblem) {
      nodes.push({
        kind: 'random',
        problem: randomProblem,
        solved: this.solved?.has(random.key) ?? false,
        pickedAt: random.pickedAt,
      });
    }
    nodes.push({ kind: 'search' });
    for (const problem of this.filtered.slice(0, this.visible)) {
      nodes.push({
        kind: 'problem',
        problem,
        solved: this.solved?.has(problemKey(problem)) ?? false,
      });
    }

    if (this.loading && this.filtered.length === 0) {
      nodes.push({ kind: 'loading' });
    } else if (this.error && this.all.length === 0) {
      nodes.push({ kind: 'error', message: this.error });
    } else if (this.loadedOnce && this.all.length > 0 && this.filtered.length === 0) {
      nodes.push({ kind: 'empty' });
    } else if (this.visible < this.filtered.length) {
      nodes.push({ kind: 'more' });
    }

    return nodes;
  }

  getTreeItem(node: ProblemNode): vscode.TreeItem {
    switch (node.kind) {
      case 'daily': {
        const { problem, solved, date } = node;
        const key = problemKey(problem);
        const item = new vscode.TreeItem(
          `Reto diario: ${key}. ${problem.name}`,
          vscode.TreeItemCollapsibleState.None,
        );
        item.iconPath = new vscode.ThemeIcon('calendar');
        const bits: string[] = [];
        if (problem.rating !== undefined) {
          bits.push(String(problem.rating));
        }
        if (solved) {
          bits.push('✓');
        }
        item.description = bits.join(' ');
        item.contextValue = 'codeforces.daily';
        item.tooltip = new vscode.MarkdownString(
          `**Reto diario** · ${date}\n\n` +
            `**${key}. ${problem.name}**\n\n` +
            `Rating: ${problem.rating ?? 'sin rating'}\n\n` +
            `Resuelto: ${solved ? 'si' : 'no'}\n\n` +
            `${problem.tags.join(' · ') || 'Sin temas'}`,
        );
        item.command = {
          command: 'codeforces.openProblem',
          title: 'Abrir reto diario',
          arguments: [key],
        };
        return item;
      }
      case 'random': {
        const { problem, solved, pickedAt } = node;
        const key = problemKey(problem);
        const item = new vscode.TreeItem(
          `Aleatorio: ${key}. ${problem.name}`,
          vscode.TreeItemCollapsibleState.None,
        );
        item.iconPath = new vscode.ThemeIcon(solved ? 'pass-filled' : 'flame');
        const bits: string[] = [];
        if (problem.rating !== undefined) {
          bits.push(String(problem.rating));
        }
        bits.push(solved ? '✓ resuelto' : 'pendiente');
        item.description = bits.join(' ');
        item.contextValue = solved ? 'codeforces.random.solved' : 'codeforces.random.pending';
        item.tooltip = new vscode.MarkdownString(
          `**Reto aleatorio** · elegido el ${new Date(pickedAt).toLocaleDateString()}\n\n` +
            `**${key}. ${problem.name}**\n\n` +
            `Rating: ${problem.rating ?? 'sin rating'}\n\n` +
            `Resuelto: ${solved ? 'si' : 'no'}\n\n` +
            `${problem.tags.join(' · ') || 'Sin temas'}`,
        );
        item.command = {
          command: 'codeforces.openProblem',
          title: 'Abrir reto aleatorio',
          arguments: [key],
        };
        return item;
      }
      case 'search': {
        const active = hasFilters(this.filters);
        const item = new vscode.TreeItem('Buscar problema...', vscode.TreeItemCollapsibleState.None);
        item.iconPath = new vscode.ThemeIcon('search');
        item.description = active
          ? describeFilters(this.filters)
          : this.filtered.length
            ? `${this.filtered.length} problemas`
            : undefined;
        item.tooltip = active
          ? `Filtros activos: ${describeFilters(this.filters)}\nClick para buscar; el engranaje cambia los filtros.`
          : 'Busca un problema por nombre o ID. El engranaje filtra por rating, temas y estado.';
        item.contextValue = active ? 'codeforces.search.active' : 'codeforces.search';
        item.command = { command: 'codeforces.searchProblems', title: 'Buscar problema' };
        return item;
      }
      case 'loading': {
        const item = new vscode.TreeItem('Cargando problemas...', vscode.TreeItemCollapsibleState.None);
        item.iconPath = new vscode.ThemeIcon('loading~spin');
        return item;
      }
      case 'more': {
        const item = new vscode.TreeItem(
          this.loading ? 'Cargando...' : 'Cargar mas...',
          vscode.TreeItemCollapsibleState.None,
        );
        item.iconPath = new vscode.ThemeIcon('ellipsis');
        item.command = { command: 'codeforces.loadMore', title: 'Cargar mas' };
        return item;
      }
      case 'empty': {
        const item = new vscode.TreeItem(
          'Sin problemas con estos filtros',
          vscode.TreeItemCollapsibleState.None,
        );
        item.iconPath = new vscode.ThemeIcon('info');
        item.description = 'limpiar filtros';
        item.command = { command: 'codeforces.clearProblemFilters', title: 'Limpiar filtros' };
        return item;
      }
      case 'error': {
        const item = new vscode.TreeItem('No se pudo cargar', vscode.TreeItemCollapsibleState.None);
        item.iconPath = new vscode.ThemeIcon('warning');
        item.tooltip = node.message;
        item.description = 'reintentar';
        item.command = { command: 'codeforces.refreshProblems', title: 'Reintentar' };
        return item;
      }
      case 'problem': {
        const { problem, solved } = node;
        const key = problemKey(problem);
        const item = new vscode.TreeItem(
          `${key}. ${problem.name}`,
          vscode.TreeItemCollapsibleState.None,
        ) as ProblemTreeItem;
        item.key = key;
        const bits: string[] = [];
        if (problem.rating !== undefined) {
          bits.push(String(problem.rating));
        }
        if (solved) {
          bits.push('✓');
        }
        item.description = bits.join(' ');
        const color = ratingColor(problem.rating);
        item.iconPath = color
          ? new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor(color))
          : new vscode.ThemeIcon('circle-outline');
        item.contextValue = 'codeforces.problem';
        item.tooltip = new vscode.MarkdownString(
          `**${key}. ${problem.name}**\n\n` +
            `Rating: ${problem.rating ?? 'sin rating'}\n\n` +
            `Resuelto: ${solved ? 'si' : 'no'}\n\n` +
            `${problem.tags.join(' · ') || 'Sin temas'}`,
        );
        item.command = {
          command: 'codeforces.openProblem',
          title: 'Abrir problema',
          arguments: [key],
        };
        return item;
      }
    }
  }

  getUrl(problem: ProblemSummary): string {
    return problemUrl(problem);
  }

  async find(key: string): Promise<ProblemSummary | undefined> {
    await this.ensureLoaded();
    return this.all.find((problem) => problemKey(problem) === key);
  }

  async ensureLoaded(force = false): Promise<void> {
    if (this.loading) {
      return;
    }
    if (this.loadedOnce && !force && this.all.length > 0) {
      return;
    }

    const generation = ++this.generation;
    this.loading = true;
    this.error = undefined;
    this.emitter.fire(undefined);

    try {
      const load = await this.api.problemset(force);
      if (generation !== this.generation) {
        return;
      }
      this.all = load.data.problems;
      this.loadedOnce = true;
      if (load.warning) {
        this.error = load.warning;
      }
      this.filtered = filterProblems(this.all, this.filters, this.solved);
      const pageSize = this.pageSize();
      this.visible = Math.min(pageSize, this.filtered.length);
    } catch (error) {
      if (generation === this.generation) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    } finally {
      if (generation === this.generation) {
        this.loading = false;
        this.emitter.fire(undefined);
      }
      this.notifyReady();
    }
  }

  private notifyReady(): void {
    const waiters = this.readyWaiters.splice(0);
    waiters.forEach((resolve) => resolve());
  }

  async loadMore(): Promise<void> {
    if (this.visible < this.filtered.length) {
      const pageSize = this.pageSize();
      this.visible = Math.min(this.visible + pageSize, this.filtered.length);
      this.emitter.fire(undefined);
      return;
    }
    await this.ensureLoaded();
  }

  async refresh(force = true): Promise<void> {
    this.generation += 1;
    this.loading = false;
    this.loadedOnce = false;
    this.all = [];
    this.filtered = [];
    this.visible = 0;
    this.emitter.fire(undefined);
    await this.ensureLoaded(force);
  }

  reset(): void {
    this.generation += 1;
    this.loading = false;
    this.loadedOnce = false;
    this.all = [];
    this.filtered = [];
    this.visible = 0;
    this.error = undefined;
    this.emitter.fire(undefined);
  }
}
