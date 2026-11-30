// Validación centralizada de datos personales sensibles de estudiantes (cliente y servidor)

const FORBIDDEN_PII_KEY_TOKENS = [
  'dni',
  'nie',
  'pasaporte',
  'rut',
  'curp',
  'cedula',
  'cédula',
  'telefon',
  'teléfon',
  'movil',
  'móvil',
  'celular',
  'domicilio',
  'direccion',
  'dirección',
  'nacimiento',
  'diagnostico',
  'diagnóstico',
  'expediente',
  'alumno_id',
  'student_id',
  'estudiante_id',
  'alumnoid',
  'studentid',
  'nombre_alumno',
  'nombrealumno',
  'apellido_alumno',
  'apellidoalumno',
  'email_alumno',
  'correo_alumno',
];

const PII_REGEX_CHECKS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: 'documento de identidad (DNI/NIE)',
    pattern: /\b(?:[XYZ]\d{7}[A-HJ-NP-TV-Z]|\d{8}[A-HJ-NP-TV-Z])\b/i,
  },
  {
    label: 'correo electrónico',
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  },
  {
    label: 'número telefónico',
    pattern: /(?:(?:\+34|0034)[\s-]?|\b)[6789]\d{2}(?:[\s-]?\d{3}[\s-]?\d{3}|(?:[\s-]?\d{2}){3})\b/,
  },
  {
    label: 'identificador o expediente personal de estudiante',
    pattern:
      /\b(?:nombre(?:s)?\s+del?\s+(?:alumno|estudiante)|apellidos?\s+del?\s+(?:alumno|estudiante)|diagn[oó]stico\s+(?:cl[ií]nico|m[eé]dico)|expediente\s+(?:escolar|cl[ií]nico)|fecha\s+de\s+nacimiento\s+del?\s+(?:alumno|estudiante)|(?:NIA|NRE|CIP|SIP)\s*:)\b/i,
  },
];

export function containsForbiddenPiiKey(obj: unknown, depth = 0): string | null {
  if (!obj || typeof obj !== 'object' || depth > 8) return null;

  if (Array.isArray(obj)) {
    for (const item of obj) {
      const nested = containsForbiddenPiiKey(item, depth + 1);
      if (nested) return nested;
    }
    return null;
  }

  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const normalized = key.toLowerCase();
    if (FORBIDDEN_PII_KEY_TOKENS.some((token) => normalized.includes(token))) {
      return key;
    }
    const nested = containsForbiddenPiiKey(value, depth + 1);
    if (nested) return nested;
  }

  return null;
}

export function detectSensitiveStudentPii(text: string): string | null {
  if (!text || typeof text !== 'string') return null;
  for (const { label, pattern } of PII_REGEX_CHECKS) {
    if (pattern.test(text)) {
      return label;
    }
  }
  return null;
}

export function scanTextsForStudentPii(texts: Array<string | undefined | null>): string | null {
  for (const text of texts) {
    if (!text) continue;
    const hit = detectSensitiveStudentPii(text);
    if (hit) return hit;
  }
  return null;
}

export function scanObjectStringsForStudentPii(value: unknown, depth = 0): string | null {
  if (depth > 8 || value === null || value === undefined) return null;
  if (typeof value === 'string') {
    return detectSensitiveStudentPii(value);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = scanObjectStringsForStudentPii(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const val of Object.values(value as Record<string, unknown>)) {
      const hit = scanObjectStringsForStudentPii(val, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}
