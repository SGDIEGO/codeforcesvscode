import { parse, type HTMLElement } from 'node-html-parser';
import type { ProblemStatement, Sample } from '../api/types';

function normalizeText(value: string): string {
  const text = value.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  return text
    .split('\n')
    .map((line) => line.replace(/\s+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

function sampleText(pre: HTMLElement | null): string {
  if (!pre) {
    return '';
  }
  const content = pre.getAttribute('data-content');
  if (content !== undefined && content !== null) {
    return normalizeText(content);
  }
  const lines = pre.querySelectorAll('.test-example-line');
  if (lines.length) {
    return normalizeText(lines.map((line) => line.textContent).join('\n'));
  }
  return normalizeText(pre.textContent);
}

function parseSeconds(text: string): number | undefined {
  const match = /(\d+(?:\.\d+)?)\s*(milliseconds?|ms|seconds?|s)\b/i.exec(text);
  if (!match) {
    return undefined;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  return /ms|millisecond/i.test(match[2]) ? Math.round(value) : Math.round(value * 1000);
}

function parseMegabytes(text: string): number | undefined {
  const match = /(\d+(?:\.\d+)?)\s*(kilobytes?|kb|megabytes?|mb|gigabytes?|gb)\b/i.exec(text);
  if (!match) {
    return undefined;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  if (/gb|gigabyte/i.test(match[2])) {
    return Math.round(value * 1024);
  }
  if (/kb|kilobyte/i.test(match[2])) {
    return Math.max(1, Math.round(value / 1024));
  }
  return Math.round(value);
}

function propertyValue(element: HTMLElement | null): string | undefined {
  if (!element) {
    return undefined;
  }
  const clone = parse(element.outerHTML);
  clone.querySelector('.property-title')?.remove();
  const text = clone.textContent.replace(/\s+/g, ' ').trim();
  return text && !/^standard (input|output)$/i.test(text) ? text : undefined;
}

function absoluteUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('data:') || trimmed.startsWith('mailto:')) {
    return trimmed;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  if (trimmed.startsWith('/')) {
    return `https://codeforces.com${trimmed}`;
  }
  return trimmed;
}

/**
 * Limpia el HTML del enunciado y reescribe enlaces e imagenes relativos.
 * No se ejecuta nada del contenido: scripts, iframes y manejadores fuera.
 */
function sanitize(html: string): string {
  const wrapped = parse(`<div class="problem-statement">${html}</div>`);
  const root = wrapped.querySelector('.problem-statement');
  if (!root) {
    return '';
  }

  root.querySelector('.header')?.remove();
  root.querySelectorAll('.input-output-copier').forEach((node) => node.remove());
  root.querySelectorAll('script, iframe, object, embed').forEach((node) => node.remove());

  for (const element of root.querySelectorAll('*')) {
    for (const [name, value] of Object.entries(element.attributes)) {
      const lower = name.toLowerCase();
      if (lower.startsWith('on') || lower === 'srcdoc') {
        element.removeAttribute(name);
        continue;
      }
      if ((lower === 'href' || lower === 'src') && /^\s*javascript:/i.test(value)) {
        element.removeAttribute(name);
        continue;
      }
      if (lower === 'href' || lower === 'src') {
        element.setAttribute(name, absoluteUrl(value));
      }
    }
    if (element.tagName === 'A') {
      element.setAttribute('rel', 'noreferrer');
    }
  }

  return root.innerHTML;
}

export interface ParsedStatement {
  html: string;
  samples: Sample[];
  timeLimitMs?: number;
  memoryLimitMb?: number;
  inputFile?: string;
  outputFile?: string;
}

/**
 * Extrae los datos que necesita la extension del HTML de `.problem-statement`.
 * Los samples usan `data-content` cuando Codeforces lo incluye; si no, se
 * reconstruyen a partir de las lineas de `.test-example-line`.
 */
export function parseStatementHtml(html: string): ParsedStatement {
  const wrapped = parse(`<div class="problem-statement">${html}</div>`);
  const root = wrapped.querySelector('.problem-statement');
  if (!root) {
    throw new Error('El enunciado de Codeforces no tiene el formato esperado.');
  }

  const timeLimitMs = parseSeconds(root.querySelector('.time-limit')?.textContent ?? '');
  const memoryLimitMb = parseMegabytes(root.querySelector('.memory-limit')?.textContent ?? '');
  const inputFile = propertyValue(root.querySelector('.input-file'));
  const outputFile = propertyValue(root.querySelector('.output-file'));

  const samples: Sample[] = [];
  for (const block of root.querySelectorAll('.sample-test')) {
    const input = sampleText(block.querySelector('.input pre'));
    const output = sampleText(block.querySelector('.output pre'));
    if (input || output) {
      samples.push({ input, output });
    }
  }

  const cleaned = sanitize(html);
  if (!cleaned.trim()) {
    throw new Error('El enunciado de Codeforces llego vacio.');
  }

  return { html: cleaned, samples, timeLimitMs, memoryLimitMb, inputFile, outputFile };
}

/** Alarga la vida de la cache si cambia el formato de lo que guardamos. */
export const STATEMENT_CACHE_VERSION = 1;

export function statementFromPage(html: string, fetchedAt = Date.now()): ProblemStatement {
  const parsed = parseStatementHtml(html);
  return { ...parsed, fetchedAt };
}
