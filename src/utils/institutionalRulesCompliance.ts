import {
  AdaptedMaterial,
  AppliedRuleNotice,
  Evaluation,
  InstitutionalRuleEntry,
  InstitutionalRulesConfig,
  LessonPlan,
  ReferenceDocumentEntry,
  ReviewRequirementNotice,
  RuleScope,
  TemplateEntry,
} from '../types';

export const INSTITUTIONAL_RULES_DISCLAIMER =
  'Aviso informativo: Estas reglas, campos obligatorios y documentos de referencia reflejan únicamente criterios pedagógicos y organizativos internos configurados por el centro. No constituyen asesoría jurídica ni normativa legal oficial.';

export const PLAN_REQUIRED_FIELD_OPTIONS = [
  'Objetivos',
  'Competencias LOMLOE',
  'Materiales',
  'Introducción',
  'Actividades principales',
  'Actividades diferenciadas (DUA)',
  'Evaluación',
  'Criterios de logro',
  'Tarea de seguimiento',
] as const;

export const EVAL_REQUIRED_FIELD_OPTIONS = [
  'Instrucciones para estudiantes',
  'Objetivo de aprendizaje',
  'Criterios de corrección',
  'Clave de respuestas docente',
  'Rúbrica editable (escala 1-4)',
  'Niveles cognitivos (Bloom)',
] as const;

export const PLAN_FORMAT_PRESETS = [
  'Estructura modular de sesión (Inicio 10 min · Desarrollo 25 min · Diferenciación DUA · Evaluación y Cierre)',
  'Secuencia ABP por retos (Pregunta guía · Investigación cooperativa · Producto · Rúbrica)',
  'Sesión de laboratorio / práctica guiada (Hipótesis · Procedimiento · Registro · Conclusiones)',
  'Unidad didáctica compacta (Objetivos · Saberes · Actividades multinivel · Criterios)',
] as const;

export const EVAL_FORMAT_PRESETS = [
  'Prueba separada (Hoja de alumnado sin respuestas + Clave y criterios docentes + Rúbrica escala 1-4)',
  'Evaluación competencial mixta (Ítems objetivos + Caso práctico + Rúbrica analítica)',
  'Control formativo breve (3-5 preguntas progresivas + Feedback inmediato)',
  'Proyecto o desempeño aplicado (Consigna estudiantil + Escala de logro 1-4)',
] as const;

export interface ActiveRulesSnapshot {
  target: Exclude<RuleScope, 'general'>;
  reglasActivas: InstitutionalRuleEntry[];
  camposObligatorios: string[];
  formatoActivo: string;
  plantillaActiva: TemplateEntry | null;
  documentosReferencia: ReferenceDocumentEntry[];
  summaryLines: string[];
}

function matchesScope(ruleScope: RuleScope | undefined, target: Exclude<RuleScope, 'general'>): boolean {
  if (!ruleScope || ruleScope === 'general') return true;
  return ruleScope === target;
}

/**
 * Construye una instantánea estrictamente basada en lo configurado actualmente por Coordinación/Administración.
 * Nunca inventa requisitos ni añade reglas desactivadas.
 */
export function buildActiveRulesSnapshot(params: {
  institutionalRules: InstitutionalRuleEntry[];
  rulesConfig: InstitutionalRulesConfig;
  templates: TemplateEntry[];
  referenceDocuments: ReferenceDocumentEntry[];
  target: Exclude<RuleScope, 'general'>;
}): ActiveRulesSnapshot {
  const { institutionalRules, rulesConfig, templates, referenceDocuments, target } = params;

  const reglasActivas = institutionalRules.filter(
    (r) => r.activa && r.estado === 'Activo' && matchesScope(r.ambito, target)
  );

  const camposObligatorios =
    target === 'planificacion'
      ? (rulesConfig.camposObligatoriosPlanificacion || []).filter((c) => c.trim().length > 0)
      : target === 'evaluacion'
      ? (rulesConfig.camposObligatoriosEvaluacion || []).filter((c) => c.trim().length > 0)
      : [];

  const formatoActivo =
    target === 'planificacion'
      ? (rulesConfig.formatoPlanificacion || '').trim()
      : target === 'evaluacion'
      ? (rulesConfig.formatoEvaluacion || '').trim()
      : '';

  const activeTemplates = templates.filter((t) => t.activa && t.estado === 'Aprobado');
  const matchingTemplate =
    activeTemplates.find(
      (t) =>
        t.codigo === rulesConfig.plantillaActiva &&
        (!t.tipoRecurso || t.tipoRecurso === 'general' || t.tipoRecurso === target)
    ) ||
    activeTemplates.find((t) => t.tipoRecurso === target) ||
    activeTemplates.find((t) => t.codigo === rulesConfig.plantillaActiva) ||
    null;

  const documentosReferencia = referenceDocuments.filter(
    (doc) => doc.activo && doc.estado !== 'Archivado'
  );

  const summaryLines: string[] = [];
  reglasActivas.forEach((r) => {
    summaryLines.push(`${r.nombre}: ${r.descripcion}`);
  });
  if (formatoActivo) {
    summaryLines.push(`Formato institucional configurado: ${formatoActivo}`);
  }
  if (camposObligatorios.length > 0) {
    summaryLines.push(`Campos obligatorios configurados: ${camposObligatorios.join(', ')}`);
  }
  if (matchingTemplate) {
    summaryLines.push(
      `Plantilla aprobada (${matchingTemplate.codigo}): ${matchingTemplate.titulo}${
        matchingTemplate.formato ? ` — Formato: ${matchingTemplate.formato}` : ''
      }`
    );
  }
  documentosReferencia.forEach((d) => {
    const snippet = d.resumen ? ` (${d.resumen.slice(0, 180)})` : '';
    summaryLines.push(`Documento de referencia «${d.titulo}» [${d.curso}]${snippet}`);
  });

  return {
    target,
    reglasActivas,
    camposObligatorios,
    formatoActivo,
    plantillaActiva: matchingTemplate,
    documentosReferencia,
    summaryLines,
  };
}

function buildBaseConsideredList(snapshot: ActiveRulesSnapshot): AppliedRuleNotice[] {
  const considered: AppliedRuleNotice[] = [];

  snapshot.reglasActivas.forEach((r) => {
    considered.push({
      id: `rule-${r.id}`,
      nombre: r.nombre,
      origen: 'regla',
      detalle: r.descripcion,
    });
  });

  if (snapshot.camposObligatorios.length > 0) {
    considered.push({
      id: `fields-${snapshot.target}`,
      nombre: 'Campos obligatorios configurados',
      origen: 'campo_obligatorio',
      detalle: snapshot.camposObligatorios.join(', '),
    });
  }

  if (snapshot.formatoActivo) {
    considered.push({
      id: `format-${snapshot.target}`,
      nombre: 'Formato institucional indicado',
      origen: 'formato',
      detalle: snapshot.formatoActivo,
    });
  }

  if (snapshot.plantillaActiva) {
    considered.push({
      id: `tpl-${snapshot.plantillaActiva.id}`,
      nombre: `Plantilla ${snapshot.plantillaActiva.codigo}`,
      origen: 'plantilla',
      detalle: snapshot.plantillaActiva.titulo,
    });
  }

  snapshot.documentosReferencia.forEach((d) => {
    considered.push({
      id: `doc-${d.id}`,
      nombre: d.titulo,
      origen: 'documento',
      detalle: d.resumen ? `${d.curso} · ${d.resumen.slice(0, 140)}` : `Ámbito: ${d.curso}`,
    });
  });

  return considered;
}

function hasFieldContentForPlan(plan: LessonPlan, fieldName: string): boolean {
  const f = fieldName.toLowerCase();
  if (f.includes('objetivo')) return plan.objetivos.trim().length >= 10;
  if (f.includes('competencia') || f.includes('lomloe')) return plan.competencias.trim().length >= 10;
  if (f.includes('material')) return plan.materiales.trim().length >= 6;
  if (f.includes('introducci')) return plan.introduccion.trim().length >= 10;
  if (f.includes('principal')) return plan.actividadesPrincipales.trim().length >= 15;
  if (f.includes('diferenciad') || f.includes('dua')) return plan.actividadesDiferenciadas.trim().length >= 12;
  if (f.includes('evaluaci')) return (plan.evaluacion || '').trim().length >= 10;
  if (f.includes('criterio')) return (plan.criteriosLogro || plan.criteriosEvaluacion || '').trim().length >= 10;
  if (f.includes('tarea') || f.includes('seguimiento')) return plan.tareas.trim().length >= 6;

  const combined = `${plan.titulo} ${plan.objetivos} ${plan.competencias} ${plan.actividadesPrincipales} ${plan.actividadesDiferenciadas} ${plan.criteriosEvaluacion} ${plan.tareas}`.toLowerCase();
  return combined.trim().length > 0;
}

export function evaluateLessonPlanCompliance(
  plan: LessonPlan,
  snapshot: ActiveRulesSnapshot,
  selectedRuleTexts?: string[]
): {
  reglasConsideradas: AppliedRuleNotice[];
  requisitosRevision: ReviewRequirementNotice[];
} {
  let reglasConsideradas = buildBaseConsideredList(snapshot);

  if (selectedRuleTexts) {
    const allowedSet = new Set(selectedRuleTexts);
    reglasConsideradas = reglasConsideradas.filter((item) => {
      if (item.origen !== 'regla') return true;
      const matchingRule = snapshot.reglasActivas.find((r) => `rule-${r.id}` === item.id);
      if (!matchingRule) return true;
      return allowedSet.has(`${matchingRule.nombre}: ${matchingRule.descripcion}`);
    });
  }

  const requisitosRevision: ReviewRequirementNotice[] = [];

  snapshot.reglasActivas.forEach((rule) => {
    const isIncluded =
      !selectedRuleTexts || selectedRuleTexts.includes(`${rule.nombre}: ${rule.descripcion}`);
    if (!isIncluded) {
      requisitosRevision.push({
        id: `rev-unselected-${rule.id}`,
        titulo: rule.nombre,
        motivo: 'Esta regla activa fue desmarcada durante la generación; conviene verificar si aplica a esta sesión.',
      });
      return;
    }
    if (rule.requiereRevision) {
      requisitosRevision.push({
        id: `rev-rule-${rule.id}`,
        titulo: rule.nombre,
        motivo: 'Regla marcada por Coordinación para revisión docente humana antes de su aprobación.',
      });
    }
  });

  snapshot.camposObligatorios.forEach((field) => {
    if (!hasFieldContentForPlan(plan, field)) {
      requisitosRevision.push({
        id: `rev-field-${field}`,
        titulo: `Campo obligatorio: ${field}`,
        motivo: 'Se encuentra vacío o breve según los campos obligatorios configurados.',
      });
    }
  });

  if (snapshot.documentosReferencia.length > 0) {
    requisitosRevision.push({
      id: 'rev-ref-docs',
      titulo: 'Alineación con documentos de referencia',
      motivo: `Contrastar el contenido generado frente a ${snapshot.documentosReferencia.length} documento(s) de referencia activo(s).`,
    });
  }

  return { reglasConsideradas, requisitosRevision };
}

function hasFieldContentForEvaluation(evaluation: Evaluation, fieldName: string): boolean {
  const f = fieldName.toLowerCase();
  if (f.includes('instruccion')) return (evaluation.instruccionesEstudiantes || '').trim().length >= 10;
  if (f.includes('objetivo')) return (evaluation.objetivoAprendizaje || '').trim().length >= 8;
  if (f.includes('correcci')) return (evaluation.criteriosCorreccion || '').trim().length >= 10;
  if (f.includes('clave') || f.includes('respuesta')) {
    return evaluation.preguntas.length > 0 && evaluation.preguntas.every((q) => q.respuestaCorrecta.trim().length > 0);
  }
  if (f.includes('rúbrica') || f.includes('rubrica')) return evaluation.rubrica.length >= 2;
  if (f.includes('cognitiv') || f.includes('bloom')) return evaluation.nivelesCognitivos.trim().length >= 4;
  return true;
}

export function evaluateEvaluationCompliance(
  evaluation: Evaluation,
  snapshot: ActiveRulesSnapshot
): {
  reglasConsideradas: AppliedRuleNotice[];
  requisitosRevision: ReviewRequirementNotice[];
} {
  const reglasConsideradas = buildBaseConsideredList(snapshot);
  const requisitosRevision: ReviewRequirementNotice[] = [];

  snapshot.reglasActivas.forEach((rule) => {
    if (rule.requiereRevision) {
      requisitosRevision.push({
        id: `rev-rule-${rule.id}`,
        titulo: rule.nombre,
        motivo: 'Regla marcada por Coordinación para revisión docente humana.',
      });
    }
  });

  snapshot.camposObligatorios.forEach((field) => {
    if (!hasFieldContentForEvaluation(evaluation, field)) {
      requisitosRevision.push({
        id: `rev-field-${field}`,
        titulo: `Campo obligatorio: ${field}`,
        motivo: 'Requiere revisión o ampliación para cumplir con los campos configurados por Coordinación.',
      });
    }
  });

  if (snapshot.documentosReferencia.length > 0) {
    requisitosRevision.push({
      id: 'rev-ref-docs',
      titulo: 'Contraste con documentos de referencia',
      motivo: `Verificar la alineación de ítems y rúbrica con los ${snapshot.documentosReferencia.length} documento(s) de referencia activos.`,
    });
  }

  return { reglasConsideradas, requisitosRevision };
}

export function evaluateMaterialCompliance(
  material: AdaptedMaterial,
  snapshot: ActiveRulesSnapshot
): {
  reglasConsideradas: AppliedRuleNotice[];
  requisitosRevision: ReviewRequirementNotice[];
} {
  const reglasConsideradas = buildBaseConsideredList(snapshot);
  const requisitosRevision: ReviewRequirementNotice[] = [];

  snapshot.reglasActivas.forEach((rule) => {
    if (rule.requiereRevision) {
      requisitosRevision.push({
        id: `rev-rule-${rule.id}`,
        titulo: rule.nombre,
        motivo: 'Regla configurada con revisión docente obligatoria antes de entregar al grupo.',
      });
    }
  });

  if (snapshot.documentosReferencia.length > 0) {
    requisitosRevision.push({
      id: 'rev-ref-docs',
      titulo: 'Validación frente a documentos de referencia',
      motivo: `Revisar que el nivel de lectura (${material.edadONivelLectura || 'indicado'}) respete las pautas de los documentos activos.`,
    });
  }

  return { reglasConsideradas, requisitosRevision };
}
