import * as vscode from 'vscode';
import type { FilterState, SolvedFilter } from '../api/types';
import { hasFilters, type TagCount } from './filters';

type FilterAction = 'rating' | 'tags' | 'status' | 'clear';

interface MenuItem extends vscode.QuickPickItem {
  action: FilterAction;
}

interface RatingItem extends vscode.QuickPickItem {
  value: number | null;
}

interface StatusItem extends vscode.QuickPickItem {
  value: SolvedFilter;
}

interface TagItem extends vscode.QuickPickItem {
  tag: string;
}

const RATINGS: number[] = [];
for (let rating = 800; rating <= 3500; rating += 100) {
  RATINGS.push(rating);
}

function ratingText(min?: number, max?: number): string {
  if (min === undefined && max === undefined) {
    return 'Cualquiera';
  }
  if (min !== undefined && max !== undefined) {
    return `${min}–${max}`;
  }
  return min !== undefined ? `≥ ${min}` : `≤ ${max}`;
}

function statusText(status?: SolvedFilter): string {
  switch (status) {
    case 'solved':
      return 'Resueltos';
    case 'unsolved':
      return 'No resueltos';
    default:
      return 'Todos';
  }
}

function pickAction(current: FilterState, hasHandle: boolean): Promise<FilterAction | undefined> {
  const menu = vscode.window.createQuickPick<MenuItem>();
  menu.title = 'Filtros de problemas';
  menu.placeholder = 'Rating, temas, estado o limpiar';
  menu.ignoreFocusOut = true;
  menu.items = [
    {
      label: `Rating: ${ratingText(current.minRating, current.maxRating)}`,
      description: 'Cambiar',
      iconPath: new vscode.ThemeIcon('graph'),
      action: 'rating',
    },
    {
      label: `Temas: ${current.tags?.length ? `${current.tags.length} seleccionados` : 'Todos'}`,
      description: 'Elegir',
      iconPath: new vscode.ThemeIcon('tag'),
      action: 'tags',
    },
    ...(hasHandle
      ? [
          {
            label: `Estado: ${statusText(current.status)}`,
            description: 'Cambiar',
            iconPath: new vscode.ThemeIcon('check'),
            action: 'status' as const,
          },
        ]
      : []),
    ...(hasFilters(current)
      ? [
          {
            label: 'Limpiar filtros',
            iconPath: new vscode.ThemeIcon('clear-all'),
            action: 'clear' as const,
          },
        ]
      : []),
  ];

  return new Promise<FilterAction | undefined>((resolve) => {
    let settled = false;
    const finish = (value: FilterAction | undefined): void => {
      if (settled) {
        return;
      }
      settled = true;
      menu.dispose();
      resolve(value);
    };

    menu.onDidAccept(() => {
      const item = menu.selectedItems[0];
      if (item) {
        finish(item.action);
      }
    });
    menu.onDidHide(() => finish(undefined));
    menu.show();
  });
}

async function pickBound(title: string, placeholder: string, current?: number): Promise<number | null | undefined> {
  const items: RatingItem[] = [
    {
      label: title === 'Rating minimo' ? 'Sin minimo' : 'Sin maximo',
      description: current === undefined ? 'actual' : undefined,
      iconPath: new vscode.ThemeIcon('circle-outline'),
      value: null,
    },
    ...RATINGS.map((rating) => ({
      label: String(rating),
      description: current === rating ? 'actual' : undefined,
      iconPath: new vscode.ThemeIcon('circle-filled'),
      value: rating,
    })),
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title,
    placeHolder: placeholder,
    ignoreFocusOut: true,
  });
  return picked ? picked.value : undefined;
}

export async function pickRatingRange(
  current: FilterState,
): Promise<{ minRating?: number; maxRating?: number } | undefined> {
  const min = await pickBound('Rating minimo', 'Desde que rating', current.minRating);
  if (min === undefined) {
    return undefined;
  }

  const max = await pickBound('Rating maximo', 'Hasta que rating', current.maxRating);
  if (max === undefined) {
    return undefined;
  }

  if (min !== null && max !== null && min > max) {
    void vscode.window.showWarningMessage('El rating minimo no puede ser mayor que el maximo.');
    return undefined;
  }

  const next: { minRating?: number; maxRating?: number } = {};
  if (min !== null) {
    next.minRating = min;
  }
  if (max !== null) {
    next.maxRating = max;
  }
  return next;
}

export async function pickStatus(current?: SolvedFilter): Promise<SolvedFilter | undefined> {
  const items: StatusItem[] = [
    {
      label: 'Todos',
      description: (current ?? 'all') === 'all' ? 'actual' : undefined,
      iconPath: new vscode.ThemeIcon('list-unordered'),
      value: 'all',
    },
    {
      label: 'Resueltos',
      description: current === 'solved' ? 'actual' : undefined,
      iconPath: new vscode.ThemeIcon('check'),
      value: 'solved',
    },
    {
      label: 'No resueltos',
      description: current === 'unsolved' ? 'actual' : undefined,
      iconPath: new vscode.ThemeIcon('circle-outline'),
      value: 'unsolved',
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: 'Estado',
    placeHolder: 'Elige que problemas quieres ver',
    ignoreFocusOut: true,
  });
  return picked?.value;
}

/**
 * Selector multiple de temas. Con Enter sin marcar nada se toma la fila
 * resaltada: escribir + Enter filtra por ese tema.
 */
export function pickTags(
  current: string[],
  catalog: TagCount[],
): Promise<string[] | undefined> {
  if (catalog.length === 0) {
    void vscode.window.showWarningMessage(
      'El catalogo de temas aun no esta cargado. Espera a que termine de cargar la lista de problemas.',
    );
    return Promise.resolve(undefined);
  }

  return new Promise<string[] | undefined>((resolve) => {
    const chosen = new Set(current.map((tag) => tag.toLowerCase()));
    const items: TagItem[] = catalog.map((entry) => ({
      label: entry.tag,
      description: `${entry.count} problemas`,
      picked: chosen.has(entry.tag.toLowerCase()),
      tag: entry.tag,
    }));

    const picker = vscode.window.createQuickPick<TagItem>();
    picker.title = `Temas (${catalog.length})`;
    picker.placeholder =
      'Marca con el checkbox o escribe y pulsa Enter. Varios temas se combinan (AND)';
    picker.canSelectMany = true;
    picker.matchOnDescription = true;
    picker.ignoreFocusOut = true;
    picker.items = items;
    picker.selectedItems = items.filter((item) => item.picked);

    let settled = false;
    const finish = (value: string[] | undefined): void => {
      if (settled) {
        return;
      }
      settled = true;
      picker.dispose();
      resolve(value);
    };

    picker.onDidAccept(() => {
      const picked = picker.selectedItems.length
        ? picker.selectedItems
        : picker.activeItems.slice(0, 1);
      finish(picked.map((item) => item.tag));
    });
    picker.onDidHide(() => finish(undefined));

    picker.show();
  });
}

export async function pickFilterState(
  current: FilterState,
  catalog: TagCount[],
  hasHandle: boolean,
): Promise<FilterState | undefined> {
  const action = await pickAction(current, hasHandle);
  if (!action) {
    return undefined;
  }

  if (action === 'clear') {
    return {};
  }

  if (action === 'rating') {
    const next = await pickRatingRange(current);
    if (!next) {
      return undefined;
    }
    const filters: FilterState = { ...current };
    delete filters.minRating;
    delete filters.maxRating;
    if (next.minRating !== undefined) {
      filters.minRating = next.minRating;
    }
    if (next.maxRating !== undefined) {
      filters.maxRating = next.maxRating;
    }
    return filters;
  }

  if (action === 'status') {
    const status = await pickStatus(current.status);
    if (!status) {
      return undefined;
    }
    const filters: FilterState = { ...current };
    if (status === 'all') {
      delete filters.status;
    } else {
      filters.status = status;
    }
    return filters;
  }

  const tags = await pickTags(current.tags ?? [], catalog);
  if (tags === undefined) {
    return undefined;
  }
  const filters: FilterState = { ...current };
  if (tags.length) {
    filters.tags = tags;
  } else {
    delete filters.tags;
  }
  return filters;
}
