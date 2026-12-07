export interface Comparison {
  passed: boolean;
  detail?: string;
}

export function tokenize(text: string | undefined): string[] {
  return (text ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function quote(token: string | undefined): string {
  if (token === undefined) {
    return '(nada)';
  }
  return token.length > 80 ? `${token.slice(0, 77)}...` : token;
}

/**
 * Codeforces compara tokens: los espacios y los saltos de linea no importan.
 * Esta funcion replica ese criterio para los samples locales.
 */
export function compareOutputs(actual: string | undefined, expected: string | undefined): Comparison {
  const actualTokens = tokenize(actual);
  const expectedTokens = tokenize(expected);

  const shared = Math.min(actualTokens.length, expectedTokens.length);
  for (let index = 0; index < shared; index++) {
    if (actualTokens[index] !== expectedTokens[index]) {
      return {
        passed: false,
        detail: `Token ${index + 1}: esperado ${quote(expectedTokens[index])}, obtenido ${quote(
          actualTokens[index],
        )}.`,
      };
    }
  }

  if (actualTokens.length < expectedTokens.length) {
    return {
      passed: false,
      detail: `Faltan ${expectedTokens.length - actualTokens.length} token(s). El primero que falta es ${quote(
        expectedTokens[actualTokens.length],
      )}.`,
    };
  }

  if (actualTokens.length > expectedTokens.length) {
    return {
      passed: false,
      detail: `Sobran ${actualTokens.length - expectedTokens.length} token(s). El primero de mas es ${quote(
        actualTokens[expectedTokens.length],
      )}.`,
    };
  }

  return { passed: true };
}
