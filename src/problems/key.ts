/**
 * Normaliza las formas habituales de referirse a un problema:
 * "1920A", "1920/A", la URL del problemset o la del contest.
 */
export function parseProblemKey(value: string): string | undefined {
  const text = value.trim();
  if (!text) {
    return undefined;
  }

  const direct = /^(\d{1,7})\s*([A-Z]\d?)$/i.exec(text);
  if (direct) {
    return `${direct[1]}${direct[2].toUpperCase()}`;
  }

  const slash = /^(\d{1,7})\/([A-Z]\d?)$/i.exec(text);
  if (slash) {
    return `${slash[1]}${slash[2].toUpperCase()}`;
  }

  const folder = /^(\d{1,7})([A-Z]\d?)-/i.exec(text);
  if (folder) {
    return `${folder[1]}${folder[2].toUpperCase()}`;
  }

  const patterns = [
    /\/problemset\/problem\/(\d+)\/([A-Z]\d?)/i,
    /\/contest\/(\d+)\/(?:problem|submit)\/([A-Z]\d?)/i,
    /\/gym\/(\d+)\/(?:problem|submit)\/([A-Z]\d?)/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) {
      return `${match[1]}${match[2].toUpperCase()}`;
    }
  }

  return undefined;
}
