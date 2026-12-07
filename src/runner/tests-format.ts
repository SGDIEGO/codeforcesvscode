export const TESTS_FILE_NAME = 'tests.json';

/** Caso propio: entrada completa por stdin y salida esperada opcional. */
export interface CustomCase {
  input: string;
  expected?: string;
}

export class TestsFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TestsFileError';
  }
}

function asText(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join('\n');
  }
  return undefined;
}

/** Acepta `{ input, expected }`, `{ input, output }` y la forma corta `"entrada"`. */
function normalizeCase(entry: unknown, index: number): CustomCase {
  if (typeof entry === 'string') {
    return { input: entry };
  }

  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const record = entry as Record<string, unknown>;
    const input = asText(record.input);
    if (input === undefined) {
      throw new TestsFileError(`El test ${index + 1} no tiene "input" de texto.`);
    }
    const expected = asText(record.expected ?? record.output);
    return expected === undefined ? { input } : { input, expected };
  }

  throw new TestsFileError(
    `El test ${index + 1} debe ser un objeto { "input": "...", "expected": "..." } o un texto.`,
  );
}

export function parseCustomTests(text: string): CustomCase[] {
  if (!text.trim()) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new TestsFileError('tests.json no es JSON valido.');
  }

  if (!Array.isArray(parsed)) {
    throw new TestsFileError('tests.json debe ser una lista de casos.');
  }

  return parsed.map((entry, index) => normalizeCase(entry, index));
}

export function serializeCustomTests(cases: CustomCase[]): string {
  return `${JSON.stringify(cases, null, 2)}\n`;
}

export function formatCustomCase(testCase: CustomCase): string {
  const input = testCase.input.trim().split('\n')[0] ?? '';
  const preview = input.length > 60 ? `${input.slice(0, 57)}...` : input;
  assertNoEmptyCase(testCase);
  return testCase.expected === undefined
    ? `stdin: ${preview || '(vacio)'}`
    : `stdin: ${preview || '(vacio)'} -> ${testCase.expected.trim().split('\n')[0]}`;
}

export function assertNoEmptyCase(testCase: CustomCase): void {
  if (!testCase.input.trim()) {
    throw new TestsFileError('La entrada del test no puede estar vacia.');
  }
}
