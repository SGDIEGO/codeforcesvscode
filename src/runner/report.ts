import type { CaseOutcome } from './execute';

export function caseStatus(outcome: CaseOutcome): string {
  if (outcome.kind === 'custom' && outcome.expected === undefined) {
    return 'SIN EXPECTATIVA';
  }
  return outcome.passed ? 'OK' : 'FALLO';
}

/**
 * Lineas del informe de un caso para el canal "Codeforces". En los casos
 * correctos se muestra la salida completa del programa, sin truncar; en los
 * fallidos basta con el diagnostico de la comparacion.
 */
export function formatCaseOutcome(outcome: CaseOutcome): string[] {
  const header = `${outcome.label}: ${caseStatus(outcome)}${
    outcome.timedOut ? ' (timeout)' : ''
  }`;
  const lines = [header];

  if (!outcome.passed) {
    if (outcome.detail) {
      lines.push(outcome.detail);
    }
    return lines;
  }

  const actual = (outcome.actual ?? '').replace(/\r\n?/g, '\n');
  if (!actual.trim()) {
    lines.push('Salida:', '(sin salida)');
    return lines;
  }

  lines.push('Salida:');
  lines.push(...actual.replace(/\n+$/, '').split('\n'));
  return lines;
}
