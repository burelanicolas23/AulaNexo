import {
  containsForbiddenPiiKey,
  scanObjectStringsForStudentPii,
  scanTextsForStudentPii,
} from './piiValidation.ts';

export const MATERIAL_ADAPTATION_TYPES = [
  'Simplificar lenguaje',
  'Resumir',
  'Ampliar explicación',
  'Crear versión avanzada',
  'Crear actividad',
  'Adaptar para estudiantes con dificultades de lectura',
] as const;

export const LEGACY_ADAPTATION_TYPE_ALIASES: Record<string, string> = {
  'Adaptar para dislexia': 'Adaptar para estudiantes con dificultades de lectura',
  'Adaptar para estudiantes con menor nivel de lectura':
    'Adaptar para estudiantes con dificultades de lectura',
  'Convertir en actividad': 'Crear actividad',
};

export interface MaterialAdaptationInput {
  textoOriginal: string;
  tipoAdaptacion: string;
  edadONivelLectura: string;
  instruccionesPersonalizadas: string;
  curso: string;
  asignatura: string;
  archivoNombre?: string;
  reglasInstitucionales?: string[];
  documentosReferencia?: Array<{ titulo: string; curso: string; resumen?: string }>;
}

export interface GeneratedAdaptedSection {
  encabezado: string;
  contenido: string;
}

export interface GeneratedAdaptationPayload {
  tituloSugerido: string;
  etiquetaCorta: string;
  secciones: GeneratedAdaptedSection[];
  notaDocente: string;
}

const PLACEHOLDER_VALUES = new Set([
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'tbd',
  'todo',
  'pendiente',
  'sin definir',
  '...',
  '-',
]);

function cleanText(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function isPlaceholder(val: string): boolean {
  const normalized = val.trim().toLowerCase();
  if (!normalized) return true;
  if (PLACEHOLDER_VALUES.has(normalized)) return true;
  return /^[\W_]+$/.test(normalized);
}

export function normalizeAdaptationType(rawType: string): string {
  const trimmed = rawType.trim();
  return LEGACY_ADAPTATION_TYPE_ALIASES[trimmed] || trimmed;
}

export function validateMaterialAdaptationInput(raw: unknown):
  | { valid: true; data: MaterialAdaptationInput }
  | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'La solicitud debe contener un objeto JSON válido.' };
  }

  const piiKey = containsForbiddenPiiKey(raw);
  if (piiKey) {
    return {
      valid: false,
      error: 'No se permite incluir datos personales sensibles de estudiantes en el material.',
    };
  }

  const obj = raw as Record<string, unknown>;
  const textoOriginal = cleanText(obj.textoOriginal);
  const rawTipo = cleanText(obj.tipoAdaptacion);
  const tipoAdaptacion = normalizeAdaptationType(rawTipo);
  const edadONivelLectura = cleanText(obj.edadONivelLectura);
  const instruccionesPersonalizadas = cleanText(obj.instruccionesPersonalizadas);
  const curso = cleanText(obj.curso) || '2.º ESO';
  const asignatura = cleanText(obj.asignatura) || 'General';
  const archivoNombre = cleanText(obj.archivoNombre);

  if (textoOriginal.length < 15 || textoOriginal.length > 25000) {
    return {
      valid: false,
      error: 'Introduce o carga un texto de origen válido (entre 15 y 25 000 caracteres).',
    };
  }

  if (
    !MATERIAL_ADAPTATION_TYPES.includes(
      tipoAdaptacion as (typeof MATERIAL_ADAPTATION_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      error: 'Selecciona un tipo de adaptación válido de la lista disponible.',
    };
  }

  if (edadONivelLectura.length < 2 || edadONivelLectura.length > 100) {
    return {
      valid: false,
      error: 'Indica la edad o el nivel de lectura al que se dirige la adaptación (2 a 100 caracteres).',
    };
  }

  if (instruccionesPersonalizadas.length > 1200) {
    return {
      valid: false,
      error: 'Las instrucciones personalizadas no pueden superar los 1200 caracteres.',
    };
  }

  const piiHit = scanTextsForStudentPii([
    textoOriginal,
    edadONivelLectura,
    instruccionesPersonalizadas,
  ]);
  if (piiHit) {
    return {
      valid: false,
      error: `Se detectó posible información personal (${piiHit}). Evita incluir datos personales de estudiantes.`,
    };
  }

  const reglasInstitucionales = Array.isArray(obj.reglasInstitucionales)
    ? obj.reglasInstitucionales
        .filter((r): r is string => typeof r === 'string')
        .map((r) => r.trim().slice(0, 500))
        .filter((r) => r.length >= 2)
        .slice(0, 20)
    : [];

  const documentosReferencia = Array.isArray(obj.documentosReferencia)
    ? obj.documentosReferencia
        .filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === 'object')
        .map((d) => ({
          titulo: cleanText(d.titulo).slice(0, 160),
          curso: cleanText(d.curso).slice(0, 80),
          resumen: cleanText(d.resumen).slice(0, 400) || undefined,
        }))
        .filter((d) => d.titulo.length >= 2)
        .slice(0, 10)
    : [];

  return {
    valid: true,
    data: {
      textoOriginal,
      tipoAdaptacion,
      edadONivelLectura,
      instruccionesPersonalizadas,
      curso: curso.slice(0, 80),
      asignatura: asignatura.slice(0, 100),
      archivoNombre: archivoNombre ? archivoNombre.slice(0, 160) : undefined,
      reglasInstitucionales,
      documentosReferencia,
    },
  };
}

export function validateGeneratedAdaptationOutput(raw: unknown):
  | { valid: true; data: GeneratedAdaptationPayload }
  | { valid: false; error: string; missingFields: string[]; invalidFields: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      error: 'Gemini devolvió una respuesta vacía o sin estructura JSON válida.',
      missingFields: ['Título sugerido', 'Secciones adaptadas', 'Nota docente'],
      invalidFields: [],
    };
  }

  const piiKey = containsForbiddenPiiKey(raw);
  if (piiKey) {
    return {
      valid: false,
      error: 'La adaptación generada contiene campos de datos personales no permitidos.',
      missingFields: [],
      invalidFields: [piiKey],
    };
  }

  const outputPiiHit = scanObjectStringsForStudentPii(raw);
  if (outputPiiHit) {
    return {
      valid: false,
      error: `La adaptación generada incluye posible información personal (${outputPiiHit}) y fue rechazada.`,
      missingFields: [],
      invalidFields: ['Privacidad'],
    };
  }

  const obj = raw as Record<string, unknown>;
  const missingFields: string[] = [];
  const invalidFields: string[] = [];

  const tituloSugerido = cleanText(obj.tituloSugerido);
  const etiquetaCorta = cleanText(obj.etiquetaCorta);
  const notaDocente = cleanText(obj.notaDocente);

  if (!tituloSugerido) missingFields.push('Título sugerido');
  else if (isPlaceholder(tituloSugerido) || tituloSugerido.length < 4) {
    invalidFields.push('Título sugerido');
  }

  if (!etiquetaCorta) missingFields.push('Etiqueta');
  else if (isPlaceholder(etiquetaCorta) || etiquetaCorta.length < 2) {
    invalidFields.push('Etiqueta');
  }

  if (!notaDocente) missingFields.push('Nota docente');
  else if (isPlaceholder(notaDocente) || notaDocente.length < 10) {
    invalidFields.push('Nota docente');
  }

  const rawSections = Array.isArray(obj.secciones) ? obj.secciones : [];
  if (rawSections.length === 0) {
    missingFields.push('Secciones adaptadas');
  }

  const validatedSections: GeneratedAdaptedSection[] = [];
  rawSections.slice(0, 15).forEach((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      invalidFields.push(`Sección ${idx + 1}`);
      return;
    }
    const sec = item as Record<string, unknown>;
    const encabezado = cleanText(sec.encabezado);
    const contenido = cleanText(sec.contenido);

    if (
      encabezado.length < 2 ||
      isPlaceholder(encabezado) ||
      contenido.length < 8 ||
      isPlaceholder(contenido)
    ) {
      invalidFields.push(`Sección ${idx + 1}`);
      return;
    }

    validatedSections.push({
      encabezado: encabezado.slice(0, 180),
      contenido: contenido.slice(0, 4000),
    });
  });

  if (missingFields.length > 0 || invalidFields.length > 0) {
    const parts: string[] = [];
    if (missingFields.length > 0) {
      parts.push(`faltan secciones (${missingFields.join(', ')})`);
    }
    if (invalidFields.length > 0) {
      parts.push(`elementos incompletos (${invalidFields.join(', ')})`);
    }
    return {
      valid: false,
      error: `La adaptación devuelta por Gemini es incompleta: ${parts.join(' y ')}.`,
      missingFields,
      invalidFields,
    };
  }

  return {
    valid: true,
    data: {
      tituloSugerido: tituloSugerido.slice(0, 160),
      etiquetaCorta: etiquetaCorta.slice(0, 40),
      secciones: validatedSections,
      notaDocente: notaDocente.slice(0, 600),
    },
  };
}

export function formatSectionsAsPlainText(sections: GeneratedAdaptedSection[]): string {
  return sections
    .map((sec) => `${sec.encabezado}\n${sec.contenido}`)
    .join('\n\n')
    .trim();
}

export function parsePlainTextToSections(
  text: string,
  fallbackHeading = 'Texto adaptado'
): GeneratedAdaptedSection[] {
  const normalized = text.trim();
  if (!normalized) return [];

  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block, index) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2) {
      const heading = lines[0].replace(/^#{1,4}\s*/, '').replace(/^\*\*|\*\*$/g, '').trim();
      const body = lines.slice(1).join('\n').trim();
      return {
        encabezado: heading.slice(0, 180) || `${fallbackHeading} ${index + 1}`,
        contenido: body.slice(0, 4000),
      };
    }
    return {
      encabezado: blocks.length > 1 ? `Bloque ${index + 1}` : fallbackHeading,
      contenido: lines[0].slice(0, 4000),
    };
  });
}
