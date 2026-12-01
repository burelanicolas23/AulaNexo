import {
  containsForbiddenPiiKey,
  scanObjectStringsForStudentPii,
  scanTextsForStudentPii,
} from './piiValidation.ts';

export interface EvaluationGenerationInput {
  asignatura: string;
  curso: string;
  tema: string;
  tipoEvaluacion: string;
  dificultad: string;
  cantidadPreguntas: number;
  tiposPreguntas: string[];
  objetivoAprendizaje: string;
  incluirRubrica: boolean;
  reglasInstitucionales?: string[];
  camposObligatorios?: string[];
  formatoInstitucional?: string;
  documentosReferencia?: Array<{ titulo: string; curso: string; resumen?: string }>;
}

export interface GeneratedEvaluationQuestion {
  tipo: string;
  nivelCognitivo: string;
  dificultad: string;
  enunciado: string;
  opciones: string[];
  respuestaCorrecta: string;
  criterioAsociado: string;
  explicacionDocente: string;
  puntos: number;
}

export interface GeneratedRubricCriterion {
  criterio: string;
  excelente: string;
  adecuado: string;
  enProceso: string;
}

export interface GeneratedEvaluationPayload {
  titulo: string;
  instruccionesEstudiantes: string;
  tiempoEstimado: string;
  nivelesCognitivos: string;
  criteriosCorreccion: string;
  preguntas: GeneratedEvaluationQuestion[];
  rubrica: GeneratedRubricCriterion[];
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

export function validateEvaluationInput(raw: unknown):
  | { valid: true; data: EvaluationGenerationInput }
  | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'La solicitud debe contener un objeto JSON válido.' };
  }

  const piiKey = containsForbiddenPiiKey(raw);
  if (piiKey) {
    return {
      valid: false,
      error: 'No se permite enviar datos personales sensibles de estudiantes en la evaluación.',
    };
  }

  const obj = raw as Record<string, unknown>;
  const asignatura = cleanText(obj.asignatura);
  const curso = cleanText(obj.curso);
  const tema = cleanText(obj.tema);
  const tipoEvaluacion = cleanText(obj.tipoEvaluacion ?? obj.tipo);
  const dificultad = cleanText(obj.dificultad);
  const objetivoAprendizaje = cleanText(obj.objetivoAprendizaje ?? obj.objetivo);
  const rawCount = Number(obj.cantidadPreguntas ?? obj.numPreguntas);
  const rawTipos = obj.tiposPreguntas ?? obj.formatos;

  if (asignatura.length < 2 || asignatura.length > 100) {
    return { valid: false, error: 'Selecciona o indica una asignatura válida (2 a 100 caracteres).' };
  }
  if (curso.length < 2 || curso.length > 80) {
    return { valid: false, error: 'Selecciona o indica un curso válido (2 a 80 caracteres).' };
  }
  if (tema.length < 3 || tema.length > 160) {
    return { valid: false, error: 'Introduce un tema de evaluación de entre 3 y 160 caracteres.' };
  }
  if (tipoEvaluacion.length < 2 || tipoEvaluacion.length > 60) {
    return { valid: false, error: 'Selecciona un tipo de evaluación válido.' };
  }
  if (dificultad.length < 2 || dificultad.length > 80) {
    return { valid: false, error: 'Selecciona un nivel de dificultad válido.' };
  }
  if (!Number.isInteger(rawCount) || rawCount < 3 || rawCount > 12) {
    return { valid: false, error: 'La cantidad de preguntas debe ser un número entero entre 3 y 12.' };
  }
  if (objetivoAprendizaje.length < 5 || objetivoAprendizaje.length > 1500) {
    return {
      valid: false,
      error: 'Describe el objetivo de aprendizaje que se desea evaluar (mínimo 5 caracteres).',
    };
  }

  const tiposPreguntas = Array.isArray(rawTipos)
    ? rawTipos
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && t.length <= 60)
        .slice(0, 8)
    : [];

  if (tiposPreguntas.length === 0) {
    return { valid: false, error: 'Selecciona al menos un tipo de pregunta para generar la evaluación.' };
  }

  const piiHit = scanTextsForStudentPii([tema, objetivoAprendizaje, curso, asignatura]);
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
      asignatura,
      curso,
      tema,
      tipoEvaluacion,
      dificultad,
      cantidadPreguntas: rawCount,
      tiposPreguntas,
      objetivoAprendizaje,
      incluirRubrica: obj.incluirRubrica !== false,
      reglasInstitucionales,
      camposObligatorios,
      formatoInstitucional: formatoInstitucional || undefined,
      documentosReferencia,
    },
  };
}

export function validateGeneratedEvaluationOutput(
  raw: unknown,
  expectedQuestionCount?: number
):
  | { valid: true; data: GeneratedEvaluationPayload }
  | { valid: false; error: string; missingFields: string[]; invalidFields: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      error: 'Gemini devolvió una respuesta vacía o sin estructura JSON válida.',
      missingFields: [
        'Título',
        'Instrucciones para estudiantes',
        'Criterios de corrección',
        'Preguntas',
        'Rúbrica',
      ],
      invalidFields: [],
    };
  }

  const piiKey = containsForbiddenPiiKey(raw);
  if (piiKey) {
    return {
      valid: false,
      error: 'La evaluación generada contiene campos de datos personales no permitidos.',
      missingFields: [],
      invalidFields: [piiKey],
    };
  }

  const outputPiiHit = scanObjectStringsForStudentPii(raw);
  if (outputPiiHit) {
    return {
      valid: false,
      error: `La evaluación generada incluye posible información personal (${outputPiiHit}) y fue rechazada.`,
      missingFields: [],
      invalidFields: ['Privacidad'],
    };
  }

  const obj = raw as Record<string, unknown>;
  const missingFields: string[] = [];
  const invalidFields: string[] = [];

  const titulo = cleanText(obj.titulo);
  const instruccionesEstudiantes = cleanText(obj.instruccionesEstudiantes);
  const tiempoEstimado = cleanText(obj.tiempoEstimado);
  const nivelesCognitivos = cleanText(obj.nivelesCognitivos);
  const criteriosCorreccion = cleanText(obj.criteriosCorreccion);

  if (!titulo) missingFields.push('Título');
  else if (isPlaceholder(titulo) || titulo.length < 4) invalidFields.push('Título');

  if (!instruccionesEstudiantes) missingFields.push('Instrucciones para estudiantes');
  else if (isPlaceholder(instruccionesEstudiantes) || instruccionesEstudiantes.length < 15) {
    invalidFields.push('Instrucciones para estudiantes');
  }

  if (!tiempoEstimado) missingFields.push('Tiempo estimado');
  else if (isPlaceholder(tiempoEstimado) || tiempoEstimado.length < 2) {
    invalidFields.push('Tiempo estimado');
  }

  if (!nivelesCognitivos) missingFields.push('Niveles cognitivos');
  else if (isPlaceholder(nivelesCognitivos) || nivelesCognitivos.length < 4) {
    invalidFields.push('Niveles cognitivos');
  }

  if (!criteriosCorreccion) missingFields.push('Criterios de corrección');
  else if (isPlaceholder(criteriosCorreccion) || criteriosCorreccion.length < 15) {
    invalidFields.push('Criterios de corrección');
  }

  const rawQuestions = Array.isArray(obj.preguntas) ? obj.preguntas : [];
  if (rawQuestions.length === 0) {
    missingFields.push('Preguntas');
  }

  const validatedQuestions: GeneratedEvaluationQuestion[] = [];
  rawQuestions.forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      invalidFields.push(`Pregunta ${index + 1}`);
      return;
    }
    const q = item as Record<string, unknown>;
    const tipo = cleanText(q.tipo);
    const nivelCognitivo = cleanText(q.nivelCognitivo);
    const dificultad = cleanText(q.dificultad);
    const enunciado = cleanText(q.enunciado);
    const respuestaCorrecta = cleanText(q.respuestaCorrecta);
    const criterioAsociado = cleanText(q.criterioAsociado);
    const explicacionDocente = cleanText(q.explicacionDocente);
    const puntosNum = Number(q.puntos);
    const rawOpts = Array.isArray(q.opciones)
      ? q.opciones
          .filter((o): o is string => typeof o === 'string')
          .map((o) => o.trim())
          .filter((o) => o.length > 0 && !isPlaceholder(o))
          .slice(0, 8)
      : [];

    const isMultipleChoice =
      tipo.toLowerCase().includes('opción múltiple') ||
      tipo.toLowerCase().includes('opcion multiple') ||
      tipo.toLowerCase().includes('selección');

    if (
      !tipo ||
      isPlaceholder(tipo) ||
      !nivelCognitivo ||
      isPlaceholder(nivelCognitivo) ||
      !dificultad ||
      isPlaceholder(dificultad) ||
      enunciado.length < 8 ||
      isPlaceholder(enunciado) ||
      respuestaCorrecta.length < 1 ||
      isPlaceholder(respuestaCorrecta) ||
      criterioAsociado.length < 2 ||
      isPlaceholder(criterioAsociado) ||
      explicacionDocente.length < 5 ||
      isPlaceholder(explicacionDocente) ||
      !Number.isFinite(puntosNum) ||
      puntosNum <= 0 ||
      puntosNum > 100 ||
      (isMultipleChoice && rawOpts.length < 2)
    ) {
      invalidFields.push(`Pregunta ${index + 1}`);
      return;
    }

    validatedQuestions.push({
      tipo: tipo.slice(0, 60),
      nivelCognitivo: nivelCognitivo.slice(0, 60),
      dificultad: dificultad.slice(0, 60),
      enunciado: enunciado.slice(0, 1000),
      opciones: rawOpts.map((o) => o.slice(0, 300)),
      respuestaCorrecta: respuestaCorrecta.slice(0, 800),
      criterioAsociado: criterioAsociado.slice(0, 160),
      explicacionDocente: explicacionDocente.slice(0, 800),
      puntos: Math.round(puntosNum * 10) / 10,
    });
  });

  if (
    expectedQuestionCount &&
    rawQuestions.length > 0 &&
    validatedQuestions.length !== expectedQuestionCount
  ) {
    invalidFields.push(
      `Cantidad de preguntas (${validatedQuestions.length} válidas de ${expectedQuestionCount} solicitadas)`
    );
  }

  const rawRubric = Array.isArray(obj.rubrica) ? obj.rubrica : [];
  if (rawRubric.length === 0) {
    missingFields.push('Rúbrica');
  }

  const validatedRubric: GeneratedRubricCriterion[] = [];
  rawRubric.slice(0, 20).forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      invalidFields.push(`Criterio de rúbrica ${index + 1}`);
      return;
    }
    const row = item as Record<string, unknown>;
    const criterio = cleanText(row.criterio);
    const excelente = cleanText(row.excelente);
    const adecuado = cleanText(row.adecuado);
    const enProceso = cleanText(row.enProceso);

    if (
      criterio.length < 3 ||
      isPlaceholder(criterio) ||
      excelente.length < 5 ||
      isPlaceholder(excelente) ||
      adecuado.length < 5 ||
      isPlaceholder(adecuado) ||
      enProceso.length < 5 ||
      isPlaceholder(enProceso)
    ) {
      invalidFields.push(`Criterio de rúbrica ${index + 1}`);
      return;
    }

    validatedRubric.push({
      criterio: criterio.slice(0, 160),
      excelente: excelente.slice(0, 400),
      adecuado: adecuado.slice(0, 400),
      enProceso: enProceso.slice(0, 400),
    });
  });

  if (validatedRubric.length < 2 && rawRubric.length > 0) {
    invalidFields.push('Rúbrica (mínimo 2 criterios completos)');
  }

  if (missingFields.length > 0 || invalidFields.length > 0) {
    const parts: string[] = [];
    if (missingFields.length > 0) {
      parts.push(`faltan secciones obligatorias (${missingFields.join(', ')})`);
    }
    if (invalidFields.length > 0) {
      parts.push(`elementos incompletos o inválidos (${invalidFields.join(', ')})`);
    }
    return {
      valid: false,
      error: `La evaluación devuelta por Gemini es incompleta: ${parts.join(' y ')}.`,
      missingFields,
      invalidFields,
    };
  }

  return {
    valid: true,
    data: {
      titulo: titulo.slice(0, 160),
      instruccionesEstudiantes: instruccionesEstudiantes.slice(0, 2000),
      tiempoEstimado: tiempoEstimado.slice(0, 60),
      nivelesCognitivos: nivelesCognitivos.slice(0, 160),
      criteriosCorreccion: criteriosCorreccion.slice(0, 2500),
      preguntas: validatedQuestions,
      rubrica: validatedRubric,
    },
  };
}
