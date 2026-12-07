import type { RatingChange } from '../api/types';

export interface ChartPoint {
  x: number;
  y: number;
  rating: number;
  time: number;
  label: string;
}

export interface RatingSeries {
  points: ChartPoint[];
  min?: number;
  max?: number;
  last?: number;
  delta?: number;
}

export function formatDate(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  return new Date(seconds * 1000).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function timeAgo(seconds?: number, now = Date.now()): string {
  if (seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  const diff = Math.max(0, Math.floor(now / 1000) - seconds);
  if (diff < 60) {
    return 'ahora';
  }
  if (diff < 60 * 60) {
    return `hace ${Math.floor(diff / 60)} min`;
  }
  if (diff < 24 * 60 * 60) {
    return `hace ${Math.floor(diff / 3600)} h`;
  }
  if (diff < 30 * 24 * 60 * 60) {
    return `hace ${Math.floor(diff / 86400)} d`;
  }
  return formatDate(seconds);
}

const VERDICTS: Record<string, string> = {
  OK: 'Aceptado',
  WRONG_ANSWER: 'Respuesta incorrecta',
  TIME_LIMIT_EXCEEDED: 'Tiempo límite',
  MEMORY_LIMIT_EXCEEDED: 'Memoria límite',
  COMPILATION_ERROR: 'Error de compilación',
  RUNTIME_ERROR: 'Error en ejecución',
  IDLENESS_LIMIT_EXCEEDED: 'Límite de inactividad',
  SECURITY_VIOLATED: 'Seguridad',
  CRASHED: 'Crashed',
  INPUT_PREPARATION_CRASHED: 'Entrada inválida',
  CHALLENGED: 'Retado',
  SKIPPED: 'Omitido',
  TESTING: 'Probando',
  REJECTED: 'Rechazado',
  FAILED: 'Fallido',
  PARTIAL: 'Parcial',
};

export function verdictText(verdict?: string): string {
  if (!verdict) {
    return 'Sin veredicto';
  }
  return VERDICTS[verdict] ?? verdict.replace(/_/g, ' ').toLowerCase();
}

export type VerdictTone = 'ok' | 'error' | 'warn' | 'muted';

export function verdictTone(verdict?: string): VerdictTone {
  switch (verdict) {
    case 'OK':
      return 'ok';
    case 'COMPILATION_ERROR':
    case 'CHALLENGED':
    case 'REJECTED':
    case 'FAILED':
    case 'SECURITY_VIOLATED':
      return 'error';
    case 'WRONG_ANSWER':
    case 'RUNTIME_ERROR':
    case 'CRASHED':
    case 'INPUT_PREPARATION_CRASHED':
      return 'error';
    case 'TIME_LIMIT_EXCEEDED':
    case 'MEMORY_LIMIT_EXCEEDED':
    case 'IDLENESS_LIMIT_EXCEEDED':
    case 'PARTIAL':
      return 'warn';
    default:
      return 'muted';
  }
}

/** Colores de rango de Codeforces, legibles en tema claro y oscuro. */
export function rankColor(rating?: number): string {
  if (rating === undefined) {
    return 'var(--vscode-descriptionForeground)';
  }
  if (rating < 1200) return '#9aa4b2';
  if (rating < 1400) return '#2ecc71';
  if (rating < 1600) return '#03a89e';
  if (rating < 1900) return '#3b82f6';
  if (rating < 2100) return '#a855f7';
  if (rating < 2400) return '#f59e0b';
  if (rating < 3000) return '#ef4444';
  return '#dc2626';
}

export function ratingDelta(change: RatingChange): number {
  return change.newRating - change.oldRating;
}

export function formatDuration(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) {
    return '—';
  }
  return `${milliseconds} ms`;
}

export function formatMemory(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Convierte los cambios de rating en puntos de un SVG. Se usan solo los
 * ultimos concursos y se deja un margen para que la linea no toque el borde.
 */
export function ratingSeries(
  changes: RatingChange[],
  width = 280,
  height = 96,
  padding = 8,
  maxPoints = 30,
): RatingSeries {
  const slice = changes.slice(-Math.max(1, maxPoints));
  if (slice.length === 0) {
    return { points: [] };
  }

  const ratings = slice.map((change) => change.newRating);
  const min = Math.min(...ratings);
  const max = Math.max(...ratings);
  const span = Math.max(1, max - min);
  const innerWidth = Math.max(1, width - padding * 2);
  const innerHeight = Math.max(1, height - padding * 2);

  const points = slice.map((change, index) => ({
    x:
      slice.length === 1
        ? width / 2
        : padding + (index / (slice.length - 1)) * innerWidth,
    y: padding + (1 - (change.newRating - min) / span) * innerHeight,
    rating: change.newRating,
    time: change.ratingUpdateTimeSeconds,
    label: change.contestName,
  }));

  const last = slice[slice.length - 1].newRating;
  const previous = slice.length > 1 ? slice[slice.length - 2].newRating : undefined;
  return {
    points,
    min,
    max,
    last,
    delta: previous === undefined ? undefined : last - previous,
  };
}

export function polylinePoints(points: ChartPoint[]): string {
  return points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
}
