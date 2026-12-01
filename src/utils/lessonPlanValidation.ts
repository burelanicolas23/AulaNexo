import {
  containsForbiddenPiiKey,
  scanObjectStringsForStudentPii,
  scanTextsForStudentPii,
} from './piiValidation.ts';

export interface LessonPlanGenerationInput {
  curso: string;
  asignatura: string;
  tema: string;
  duracion: string;
  objetivoAprendizaje: string;
  nivelEstudiantes: string;
  metodologia: string;
  reglasInstitucionales: string[];
  camposObligatorios?: string[];
  formatoInstitucional?: string;
  documentosReferencia?: Array<{ titulo: string; curso: string; resumen?: string }>;
  competenciasOpcionales?: string;
  conocimientosPrevios?: string;
  recursos?: string;
  plantilla?: string;
  incluirTicketSalida?: boolean;
  incluirTarea?: boolean;
}

export interface GeneratedLessonPlanPayload {
  titulo: string;
  objetivos: string;
  competencias: string;
  materiales: string;
  introduccion: string;
  actividadesPrincipales: string;
  actividadesDiferenciadas: string;
  evaluacion: string;
  criteriosLogro: string;
  tareaSeguimiento: string;
  tiempoEstimado: string;
}

export const GENERATED_PLAN_FIELDS: ReadonlyArray<keyof GeneratedLessonPlanPayload> = [
  'titulo',
  'objetivos',
  'competencias',
  'materiales',
  'introduccion',
  'actividadesPrincipales',
  'actividadesDiferenciadas',
  'evaluacion',
  'criteriosLogro',
  'tareaSeguimiento',
  'tiempoEstimado',
];

const FIELD_LABELS: Record<keyof GeneratedLessonPlanPayload, string> = {
  titulo: 'Título',
  objetivos: 'Objetivos',
  competencias: 'Competencias',
  materiales: 'Materiales',
  introduccion: 'Introducción',
  actividadesPrincipales: 'Actividades principales',
  actividadesDiferenciadas: 'Actividades diferenciadas',
  evaluacion: 'Evaluación',
  criteriosLogro: 'Criterios de logro',
  tareaSeguimiento: 'Tarea de seguimiento',
  tiempoEstimado: 'Tiempo estimado',
};

const FIELD_BOUNDS: Record<keyof GeneratedLessonPlanPayload, { min: number; max: number }> = {
  titulo: { min: 4, max: 160 },
  objetivos: { min: 12, max: 3000 },
  competencias: { min: 10, max: 2000 },
  materiales: { min: 6, max: 2000 },
  introduccion: { min: 15, max: 2500 },
  actividadesPrincipales: { min: 20, max: 4000 },
  actividadesDiferenciadas: { min: 15, max: 3000 },
  evaluacion: { min: 12, max: 2500 },
  criteriosLogro: { min: 12, max: 2500 },
  tareaSeguimiento: { min: 8, max: 2000 },
  tiempoEstimado: { min: 2, max: 60 },
};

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

function isPlaceholder(val: string): boolean {
  const normalized = val.trim().toLowerCase();
  if (!normalized) return true;
  if (PLACEHOLDER_VALUES.has(normalized)) return true;
  return /^[\W_]+$/.test(normalized);
}

function cleanText(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

export function validateLessonPlanInput(raw: unknown):
  | { valid: true; data: LessonPlanGenerationInput }
  | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'El cuerpo de la solicitud debe ser un objeto JSON válido.' };
  }

  const forbiddenKey = containsForbiddenPiiKey(raw);
  if (forbiddenKey) {
    return {
      valid: false,
      error: 'No se permite enviar información personal sensible de estudiantes en la solicitud.',
    };
  }

  const obj = raw as Record<string, unknown>;
  const curso = cleanText(obj.curso);
  const asignatura = cleanText(obj.asignatura);
  const tema = cleanText(obj.tema);
  const duracion = cleanText(obj.duracion);
  const objetivoAprendizaje = cleanText(obj.objetivoAprendizaje ?? obj.objetivos);
  const nivelEstudiantes = cleanText(obj.nivelEstudiantes ?? obj.nivel);
  const metodologia = cleanText(obj.metodologia);
  const competenciasOpcionales = cleanText(obj.competenciasOpcionales ?? obj.competencias).slice(0, 500);
  const conocimientosPrevios = cleanText(obj.conocimientosPrevios).slice(0, 500);
  const recursos = cleanText(obj.recursos).slice(0, 500);

  if (curso.length < 2 || curso.length > 120) {
    return { valid: false, error: 'Indica un curso válido (entre 2 y 120 caracteres).' };
  }
  if (asignatura.length < 2 || asignatura.length > 120) {
    return { valid: false, error: 'Indica una asignatura válida (entre 2 y 120 caracteres).' };
  }
  if (tema.length < 3 || tema.length > 200) {
    return { valid: false, error: 'Indica un tema central de al menos 3 caracteres.' };
  }
  if (duracion.length < 2 || duracion.length > 80) {
    return { valid: false, error: 'Selecciona o especifica una duración válida para la sesión.' };
  }
  if (objetivoAprendizaje.length < 5 || objetivoAprendizaje.length > 1500) {
    return {
      valid: false,
      error: 'Describe al menos un objetivo de aprendizaje claro (mínimo 5 caracteres).',
    };
  }
  if (nivelEstudiantes.length < 2 || nivelEstudiantes.length > 300) {
    return { valid: false, error: 'Especifica el nivel de los estudiantes (entre 2 y 300 caracteres).' };
  }
  if (metodologia.length < 2 || metodologia.length > 200) {
    return { valid: false, error: 'Selecciona o especifica una metodología válida.' };
  }

  const piiHit = scanTextsForStudentPii([
    tema,
    objetivoAprendizaje,
    nivelEstudiantes,
    competenciasOpcionales,
    conocimientosPrevios,
    recursos,
  ]);
  if (piiHit) {
    return {
      valid: false,
      error: `Se detectó posible información personal (${piiHit}). Evita incluir datos personales de estudiantes.`,
    };
  }

  let reglasInstitucionales: string[] = [];
  if (Array.isArray(obj.reglasInstitucionales)) {
    reglasInstitucionales = obj.reglasInstitucionales
      .filter((r): r is string => typeof r === 'string')
      .map((r) => r.trim())
      .filter((r) => r.length >= 2)
      .slice(0, 20)
      .map((r) => r.slice(0, 500));
  } else if (typeof obj.reglasInstitucionales === 'string' && obj.reglasInstitucionales.trim()) {
    reglasInstitucionales = [obj.reglasInstitucionales.trim().slice(0, 500)];
  }

  const camposObligatorios = Array.isArray(obj.camposObligatorios)
    ? obj.camposObligatorios
        .filter((f): f is string => typeof f === 'string')
        .map((f) => f.trim().slice(0, 100))
        .filter((f) => f.length >= 2)
        .slice(0, 20)
    : [];

  const formatoInstitucional = cleanText(obj.formatoInstitucional).slice(0, 400);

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
      curso,
      asignatura,
      tema,
      duracion,
      objetivoAprendizaje,
      nivelEstudiantes,
      metodologia,
      reglasInstitucionales,
      camposObligatorios,
      formatoInstitucional: formatoInstitucional || undefined,
      documentosReferencia,
      competenciasOpcionales: cleanText(obj.competenciasOpcionales ?? obj.competencias).slice(0, 500),
      conocimientosPrevios: cleanText(obj.conocimientosPrevios).slice(0, 500),
      recursos: cleanText(obj.recursos).slice(0, 500),
      plantilla: cleanText(obj.plantilla).slice(0, 60) || 'PL-ESO-2026',
      incluirTicketSalida: Boolean(obj.incluirTicketSalida),
      incluirTarea: Boolean(obj.incluirTarea),
    },
  };
}

export function validateGeneratedLessonPlanOutput(raw: unknown):
  | { valid: true; data: GeneratedLessonPlanPayload }
  | { valid: false; error: string; missingFields: string[]; invalidFields: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      error: 'Gemini devolvió una respuesta vacía o con formato no estructurado.',
      missingFields: [...GENERATED_PLAN_FIELDS],
      invalidFields: [],
    };
  }

  const outputForbiddenKey = containsForbiddenPiiKey(raw);
  if (outputForbiddenKey) {
    return {
      valid: false,
      error: 'La respuesta generada contiene campos no permitidos de datos personales.',
      missingFields: [],
      invalidFields: [outputForbiddenKey],
    };
  }

  const outputPiiHit = scanObjectStringsForStudentPii(raw);
  if (outputPiiHit) {
    return {
      valid: false,
      error: `La planificación devuelta incluye posible información personal (${outputPiiHit}) y fue rechazada.`,
      missingFields: [],
      invalidFields: ['Privacidad'],
    };
  }

  const obj = raw as Record<string, unknown>;
  const missingFields: string[] = [];
  const invalidFields: string[] = [];
  const sanitized: Partial<GeneratedLessonPlanPayload> = {};

  for (const field of GENERATED_PLAN_FIELDS) {
    const val = obj[field];
    if (typeof val !== 'string') {
      missingFields.push(FIELD_LABELS[field]);
      continue;
    }
    const trimmed = val.trim();
    const { min, max } = FIELD_BOUNDS[field];
    if (isPlaceholder(trimmed) || trimmed.length < min) {
      invalidFields.push(FIELD_LABELS[field]);
      continue;
    }
    sanitized[field] = trimmed.slice(0, max);
  }

  if (missingFields.length > 0 || invalidFields.length > 0) {
    const parts: string[] = [];
    if (missingFields.length > 0) {
      parts.push(`faltan secciones obligatorias (${missingFields.join(', ')})`);
    }
    if (invalidFields.length > 0) {
      parts.push(`secciones incompletas o inválidas (${invalidFields.join(', ')})`);
    }
    return {
      valid: false,
      error: `La planificación devuelta por Gemini es incompleta: ${parts.join(' y ')}.`,
      missingFields,
      invalidFields,
    };
  }

  return {
    valid: true,
    data: sanitized as GeneratedLessonPlanPayload,
  };
}
