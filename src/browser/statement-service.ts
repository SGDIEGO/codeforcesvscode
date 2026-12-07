import type { JsonStore } from '../cache/store';
import { problemKey, problemUrl, type ProblemStatement, type ProblemSummary } from '../api/types';
import type { BrowserManager } from './manager';
import { STATEMENT_CACHE_VERSION, statementFromPage } from './statement';

export interface StatementLoad {
  statement: ProblemStatement;
  warning?: string;
}

/**
 * Descarga y cachea enunciados. La cache permite abrir un problema al
 * instante la segunda vez, e incluso si Cloudflare falla se conserva la
 * ultima copia buena.
 */
export class StatementService {
  constructor(
    private readonly store: JsonStore,
    private readonly browser: BrowserManager,
    private readonly log: (line: string) => void,
  ) {}

  private cacheKey(problem: ProblemSummary): string {
    return `statement-v${STATEMENT_CACHE_VERSION}-${problemKey(problem)}`;
  }

  async load(problem: ProblemSummary, force = false): Promise<StatementLoad> {
    const cached = await this.store.read<ProblemStatement>(this.cacheKey(problem), force ? 0 : undefined);
    if (cached) {
      return { statement: cached };
    }

    const stale = await this.store.read<ProblemStatement>(this.cacheKey(problem));
    try {
      this.log(`[statement] descargando ${problemKey(problem)}`);
      const page = await this.browser.fetchHtml(problemUrl(problem), '.problem-statement');
      const statement = statementFromPage(page.html);
      if (statement.samples.length === 0) {
        this.log(`[statement] ${problemKey(problem)} sin samples detectados`);
      }
      await this.store.write(this.cacheKey(problem), statement);
      return { statement };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (stale) {
        this.log(`[statement] usando copia guardada: ${message}`);
        return {
          statement: stale,
          warning: `No se pudo actualizar el enunciado; se muestra la copia guardada. ${message}`,
        };
      }
      throw error;
    }
  }
}
