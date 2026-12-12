export class TemplateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateValidationError';
  }
}

/**
 * Extracts unique {{variable}} keys in order of appearance.
 */
export function extractVariables(body: string): string[] {
  const regex = /\{\{(\w+)\}\}/g;
  const seen = new Set<string>();
  const variables: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    const key = match[1];
    if (!seen.has(key)) {
      seen.add(key);
      variables.push(key);
    }
  }

  return variables;
}

/**
 * Replaces every {{key}} placeholder with its value from variablesMap.
 * Throws TemplateValidationError if any required variable is missing or empty.
 */
export function renderTemplate(
  body: string,
  variablesMap: Record<string, string | number | undefined | null>
): string {
  const requiredKeys = extractVariables(body);
  const missingKeys = requiredKeys.filter((key) => {
    const val = variablesMap[key];
    return val === undefined || val === null || String(val).trim() === '';
  });

  if (missingKeys.length > 0) {
    throw new TemplateValidationError(
      `Missing required template variable(s): ${missingKeys.join(', ')}`
    );
  }

  return body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    return String(variablesMap[key]);
  });
}
