import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  DEFAULT_INSTITUTION_ID,
  INITIAL_ADAPTATIONS,
  INITIAL_COURSES,
  INITIAL_EVALUATIONS,
  INITIAL_INSTITUTIONAL_RULES,
  INITIAL_INSTITUTIONS,
  INITIAL_PLANS,
  INITIAL_REVIEW_COMMENTS,
  INITIAL_RUBRICS,
  INITIAL_RULES_CONFIG,
  INITIAL_SUBJECTS,
  INITIAL_TEMPLATES,
  INITIAL_TEACHER_NOTIFICATIONS,
  INITIAL_VERSION_HISTORY,
} from '../data/initialData';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AdaptedMaterial,
  BasicHistoryItem,
  CourseEntry,
  Evaluation,
  InstitutionalRuleEntry,
  InstitutionalRulesConfig,
  InstitutionEntry,
  LessonPlan,
  ResourceStatus,
  ReviewComment,
  RubricEntity,
  SubjectEntry,
  TeacherNotification,
  TemplateEntry,
  VersionHistoryEntry,
} from '../types';
import { sanitizeSectionFlags } from '../utils/reviewWorkflow';

const STUDENT_PII_KEYS = new Set([
  'studentname',
  'studentemail',
  'studentdni',
  'dni',
  'nie',
  'telefonoestudiante',
  'diagnosticoalumno',
  'direccionestudiante',
  'nombrealumno',
  'apellidosalumno',
  'fechanacimientoalumno',
]);

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120) || `id-${Date.now()}`;
}

export function sanitizeStr(value: unknown, maxLen: number, fallback = ''): string {
  const s = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
  const safe = s.length > 0 ? s : fallback;
  return safe.slice(0, maxLen);
}

export function stripUndefinedAndStudentPii<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedAndStudentPii(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (STUDENT_PII_KEYS.has(k.toLowerCase())) continue;
      clean[k] = stripUndefinedAndStudentPii(v);
    }
    return clean as T;
  }
  return value;
}

export function nowTimeLabel(): string {
  const d = new Date();
  return `Hoy ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatFirestoreTimestamp(ts: unknown, fallback = 'Hoy'): string {
  if (ts instanceof Timestamp) {
    const d = ts.toDate();
    return d.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  if (ts && typeof ts === 'object' && 'seconds' in ts) {
    const d = new Date(Number((ts as { seconds: number }).seconds) * 1000);
    return d.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return fallback;
}

export function normalizeHistory(
  hist: BasicHistoryItem[] | undefined,
  fallbackAutor: string,
  fallbackAccion = 'Registro guardado'
): BasicHistoryItem[] {
  const list = Array.isArray(hist) && hist.length > 0
    ? hist
    : [{ fecha: nowTimeLabel(), autor: sanitizeStr(fallbackAutor, 100, 'AulaNexo'), accion: sanitizeStr(fallbackAccion, 240, 'Registro inicial') }];
  return list.slice(0, 15).map((h) => ({
    fecha: sanitizeStr(h.fecha, 40, nowTimeLabel()),
    autor: sanitizeStr(h.autor, 100, 'AulaNexo'),
    accion: sanitizeStr(h.accion, 240, 'Actualización'),
  }));
}

export function appendBasicHistory(
  existing: BasicHistoryItem[] | undefined,
  autor: string,
  accion: string
): BasicHistoryItem[] {
  const entry: BasicHistoryItem = {
    fecha: nowTimeLabel(),
    autor: sanitizeStr(autor, 100, 'AulaNexo'),
    accion: sanitizeStr(accion, 240, 'Actualización'),
  };
  const base = Array.isArray(existing) ? existing : [];
  return [entry, ...base].slice(0, 15);
}

export async function persistInstitution(inst: InstitutionEntry): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(inst.id);
  const ref = doc(db, 'institutions', id);
  const payload = {
    id,
    institutionId: sanitizeId(inst.institutionId || id),
    nombre: sanitizeStr(inst.nombre, 120, 'Colegio San Marcos'),
    codigo: sanitizeStr(inst.codigo, 40, 'CSM-2026'),
    ciudad: sanitizeStr(inst.ciudad, 80, 'Madrid'),
    etapas: sanitizeStr(inst.etapas, 160, 'ESO y Bachillerato'),
    anioAcademico: sanitizeStr(inst.anioAcademico, 30, '2026-2027'),
    authorUid: sanitizeId(inst.authorUid || auth.currentUser.uid),
    authorName: sanitizeStr(inst.authorName, 100, 'Administración'),
    estado: inst.estado,
    historialBasico: normalizeHistory(inst.historialBasico, inst.authorName, 'Institución registrada'),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, {
        nombre: payload.nombre,
        codigo: payload.codigo,
        ciudad: payload.ciudad,
        etapas: payload.etapas,
        anioAcademico: payload.anioAcademico,
        estado: payload.estado,
        historialBasico: payload.historialBasico,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `institutions/${id}`);
  }
}

export async function persistCourse(course: CourseEntry): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(course.id);
  const ref = doc(db, 'courses', id);
  const payload = {
    id,
    institutionId: sanitizeId(course.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(course.authorUid || auth.currentUser.uid),
    authorName: sanitizeStr(course.authorName, 100, 'Administración'),
    nombre: sanitizeStr(course.nombre, 80, 'Curso'),
    etapa: sanitizeStr(course.etapa, 80, 'ESO'),
    grupo: sanitizeStr(course.grupo, 60, 'Grupo A'),
    active: Boolean(course.active),
    estado: course.active ? 'Activo' : 'Inactivo',
    historialBasico: normalizeHistory(course.historialBasico, course.authorName, 'Curso creado'),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, {
        nombre: payload.nombre,
        etapa: payload.etapa,
        grupo: payload.grupo,
        active: payload.active,
        estado: payload.estado,
        historialBasico: payload.historialBasico,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `courses/${id}`);
  }
}

export async function persistSubject(subject: SubjectEntry): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(subject.id);
  const ref = doc(db, 'subjects', id);
  const payload = {
    id,
    institutionId: sanitizeId(subject.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(subject.authorUid || auth.currentUser.uid),
    authorName: sanitizeStr(subject.authorName, 100, 'Administración'),
    codigo: sanitizeStr(subject.codigo, 30, 'ASIG'),
    nombre: sanitizeStr(subject.nombre, 100, 'Asignatura'),
    departamento: sanitizeStr(subject.departamento, 80, 'Departamento'),
    etapa: sanitizeStr(subject.etapa, 80, 'ESO'),
    active: Boolean(subject.active),
    estado: subject.active ? 'Activo' : 'Inactivo',
    historialBasico: normalizeHistory(subject.historialBasico, subject.authorName, 'Asignatura creada'),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, {
        codigo: payload.codigo,
        nombre: payload.nombre,
        departamento: payload.departamento,
        etapa: payload.etapa,
        active: payload.active,
        estado: payload.estado,
        historialBasico: payload.historialBasico,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjects/${id}`);
  }
}

export async function persistLessonPlan(plan: LessonPlan, isNew = false): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(plan.id);
  const ref = doc(db, 'lessonPlans', id);
  const ownerUid = sanitizeId(plan.ownerUid || plan.authorUid || auth.currentUser.uid);
  const details = stripUndefinedAndStudentPii({
    objetivos: plan.objetivos,
    competencias: plan.competencias,
    materiales: plan.materiales,
    introduccion: plan.introduccion,
    actividadesPrincipales: plan.actividadesPrincipales,
    actividadesDiferenciadas: plan.actividadesDiferenciadas,
    evaluacion: plan.evaluacion,
    criteriosEvaluacion: plan.criteriosEvaluacion,
    criteriosLogro: plan.criteriosLogro,
    tareas: plan.tareas,
    reglasConsideradas: plan.reglasConsideradas,
    requisitosRevision: plan.requisitosRevision,
  });

  const basePayload: Record<string, unknown> = {
    id,
    institutionId: sanitizeId(plan.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(plan.authorUid || ownerUid),
    authorName: sanitizeStr(plan.authorName || plan.autor, 100, 'Docente'),
    ownerUid,
    titulo: sanitizeStr(plan.titulo, 160, 'Planificación'),
    curso: sanitizeStr(plan.curso, 80, '2.º ESO'),
    asignatura: sanitizeStr(plan.asignatura, 100, 'General'),
    nivel: sanitizeStr(plan.nivel, 100, 'Educación Secundaria Obligatoria'),
    plantilla: sanitizeStr(plan.plantilla, 60, 'PL-ESO-2026'),
    tiempoEstimado: sanitizeStr(plan.tiempoEstimado, 60, '55 minutos'),
    cumplimiento: Math.min(100, Math.max(0, Number(plan.cumplimiento || 100))),
    estado: plan.estado,
    seccionesPorCorregir: sanitizeSectionFlags(plan.seccionesPorCorregir, plan.reviewedBy || plan.autor, plan.actualizado),
    actualizadoLabel: sanitizeStr(plan.actualizado, 60, 'Ahora mismo'),
    details,
    historialBasico: normalizeHistory(plan.historialBasico, plan.autor, 'Planificación guardada'),
    updatedAt: serverTimestamp(),
  };
  if (plan.reviewComment) basePayload.reviewComment = sanitizeStr(plan.reviewComment, 1000);
  if (plan.reviewedBy) basePayload.reviewedBy = sanitizeStr(plan.reviewedBy, 100);

  try {
    const snap = isNew ? null : await getDoc(ref);
    if (!snap || !snap.exists()) {
      await setDoc(ref, { ...basePayload, createdAt: serverTimestamp() });
    } else {
      const updatePayload: Record<string, unknown> = { ...basePayload };
      delete updatePayload.id;
      delete updatePayload.institutionId;
      delete updatePayload.authorUid;
      delete updatePayload.authorName;
      delete updatePayload.ownerUid;
      await updateDoc(ref, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `lessonPlans/${id}`);
  }
}

export async function persistEvaluation(evaluation: Evaluation, isNew = false): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(evaluation.id);
  const ref = doc(db, 'evaluations', id);
  const ownerUid = sanitizeId(evaluation.ownerUid || evaluation.authorUid || auth.currentUser.uid);
  const details = stripUndefinedAndStudentPii({
    objetivoAprendizaje: evaluation.objetivoAprendizaje,
    instruccionesEstudiantes: evaluation.instruccionesEstudiantes,
    criteriosCorreccion: evaluation.criteriosCorreccion,
    preguntas: evaluation.preguntas,
    rubrica: evaluation.rubrica,
    reglasConsideradas: evaluation.reglasConsideradas,
    requisitosRevision: evaluation.requisitosRevision,
  });

  const basePayload: Record<string, unknown> = {
    id,
    institutionId: sanitizeId(evaluation.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(evaluation.authorUid || ownerUid),
    authorName: sanitizeStr(evaluation.authorName || evaluation.autor, 100, 'Docente'),
    ownerUid,
    titulo: sanitizeStr(evaluation.titulo, 160, 'Evaluación'),
    tipo: sanitizeStr(evaluation.tipo, 60, 'Formativa'),
    asignatura: sanitizeStr(evaluation.asignatura, 100, 'General'),
    curso: sanitizeStr(evaluation.curso, 80, '2.º ESO'),
    tema: sanitizeStr(evaluation.tema, 160, evaluation.titulo),
    dificultad: sanitizeStr(evaluation.dificultad, 80, 'Dificultad media'),
    tiempoEstimado: sanitizeStr(evaluation.tiempoEstimado, 60, '30 min'),
    nivelesCognitivos: sanitizeStr(evaluation.nivelesCognitivos, 160, 'Comprensión y Análisis'),
    estado: evaluation.estado,
    seccionesPorCorregir: sanitizeSectionFlags(evaluation.seccionesPorCorregir, evaluation.reviewedBy || evaluation.autor, evaluation.actualizado),
    actualizadoLabel: sanitizeStr(evaluation.actualizado, 60, 'Ahora mismo'),
    details,
    historialBasico: normalizeHistory(evaluation.historialBasico, evaluation.autor, 'Evaluación guardada'),
    updatedAt: serverTimestamp(),
  };
  if (evaluation.rubricId) basePayload.rubricId = sanitizeId(evaluation.rubricId);
  if (evaluation.reviewComment) basePayload.reviewComment = sanitizeStr(evaluation.reviewComment, 1000);
  if (evaluation.reviewedBy) basePayload.reviewedBy = sanitizeStr(evaluation.reviewedBy, 100);

  try {
    const snap = isNew ? null : await getDoc(ref);
    if (!snap || !snap.exists()) {
      await setDoc(ref, { ...basePayload, createdAt: serverTimestamp() });
    } else {
      const updatePayload: Record<string, unknown> = { ...basePayload };
      delete updatePayload.id;
      delete updatePayload.institutionId;
      delete updatePayload.authorUid;
      delete updatePayload.authorName;
      delete updatePayload.ownerUid;
      await updateDoc(ref, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `evaluations/${id}`);
  }
}

export async function persistRubric(rubric: RubricEntity, isNew = false): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(rubric.id);
  const ref = doc(db, 'rubrics', id);
  const ownerUid = sanitizeId(rubric.ownerUid || rubric.authorUid || auth.currentUser.uid);
  const criterios = (rubric.criterios.length > 0
    ? rubric.criterios
    : [
        {
          criterio: 'Criterio general',
          excelente: 'Desempeño sobresaliente',
          adecuado: 'Desempeño adecuado',
          enProceso: 'Requiere refuerzo',
        },
      ]
  )
    .slice(0, 20)
    .map((c) => ({
      criterio: sanitizeStr(c.criterio, 160, 'Criterio'),
      excelente: sanitizeStr(c.excelente, 400, 'Excelente'),
      adecuado: sanitizeStr(c.adecuado, 400, 'Adecuado'),
      enProceso: sanitizeStr(c.enProceso, 400, 'En proceso'),
    }));

  const payload: Record<string, unknown> = {
    id,
    institutionId: sanitizeId(rubric.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(rubric.authorUid || ownerUid),
    authorName: sanitizeStr(rubric.authorName, 100, 'Docente'),
    ownerUid,
    titulo: sanitizeStr(rubric.titulo, 160, 'Rúbrica'),
    asignatura: sanitizeStr(rubric.asignatura, 100, 'General'),
    curso: sanitizeStr(rubric.curso, 80, '2.º ESO'),
    criterios,
    estado: rubric.estado,
    historialBasico: normalizeHistory(rubric.historialBasico, rubric.authorName, 'Rúbrica guardada'),
    updatedAt: serverTimestamp(),
  };
  if (rubric.evaluationId) payload.evaluationId = sanitizeId(rubric.evaluationId);

  try {
    const snap = isNew ? null : await getDoc(ref);
    if (!snap || !snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      const updatePayload: Record<string, unknown> = { ...payload };
      delete updatePayload.id;
      delete updatePayload.institutionId;
      delete updatePayload.authorUid;
      delete updatePayload.authorName;
      delete updatePayload.ownerUid;
      await updateDoc(ref, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rubrics/${id}`);
  }
}

export async function persistMaterial(params: {
  id: string;
  institutionId?: string;
  tipo: 'Material adaptado' | 'Documento curricular' | 'Recurso didáctico';
  titulo: string;
  codigo?: string;
  curso: string;
  asignatura: string;
  authorUid: string;
  authorName: string;
  ownerUid: string;
  estado: ResourceStatus;
  reviewComment?: string;
  reviewedBy?: string;
  seccionesPorCorregir?: import('../types').SectionCorrectionFlag[];
  actualizadoLabel: string;
  details: Record<string, unknown>;
  historialBasico?: BasicHistoryItem[];
  isNew?: boolean;
}): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(params.id);
  const ref = doc(db, 'materials', id);
  const payload: Record<string, unknown> = {
    id,
    institutionId: sanitizeId(params.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(params.authorUid || params.ownerUid || auth.currentUser.uid),
    authorName: sanitizeStr(params.authorName, 100, 'Docente'),
    ownerUid: sanitizeId(params.ownerUid || auth.currentUser.uid),
    tipo: params.tipo,
    titulo: sanitizeStr(params.titulo, 160, 'Material'),
    curso: sanitizeStr(params.curso, 80, '2.º ESO'),
    asignatura: sanitizeStr(params.asignatura, 100, 'General'),
    estado: params.estado,
    seccionesPorCorregir: sanitizeSectionFlags(params.seccionesPorCorregir, params.reviewedBy || params.authorName, params.actualizadoLabel),
    actualizadoLabel: sanitizeStr(params.actualizadoLabel, 60, 'Hoy'),
    details: stripUndefinedAndStudentPii(params.details),
    historialBasico: normalizeHistory(params.historialBasico, params.authorName, 'Material guardado'),
    updatedAt: serverTimestamp(),
  };
  if (params.codigo) payload.codigo = sanitizeStr(params.codigo, 40);
  if (params.reviewComment) payload.reviewComment = sanitizeStr(params.reviewComment, 1000);
  if (params.reviewedBy) payload.reviewedBy = sanitizeStr(params.reviewedBy, 100);

  try {
    const snap = params.isNew ? null : await getDoc(ref);
    if (!snap || !snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      const updatePayload: Record<string, unknown> = { ...payload };
      delete updatePayload.id;
      delete updatePayload.institutionId;
      delete updatePayload.authorUid;
      delete updatePayload.authorName;
      delete updatePayload.ownerUid;
      delete updatePayload.tipo;
      await updateDoc(ref, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `materials/${id}`);
  }
}

export async function persistInstitutionalRule(rule: InstitutionalRuleEntry): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(rule.id);
  const ref = doc(db, 'institutionalRules', id);
  const payload = {
    id,
    institutionId: sanitizeId(rule.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(rule.authorUid || auth.currentUser.uid),
    authorName: sanitizeStr(rule.authorName, 100, 'Coordinación'),
    clave: sanitizeStr(rule.clave, 60, id),
    nombre: sanitizeStr(rule.nombre, 120, 'Regla institucional'),
    descripcion: sanitizeStr(rule.descripcion, 400, 'Regla del centro'),
    ambito: rule.ambito || 'general',
    requiereRevision: Boolean(rule.requiereRevision),
    activa: Boolean(rule.activa),
    estado: rule.activa ? 'Activo' : 'Inactivo',
    historialBasico: normalizeHistory(rule.historialBasico, rule.authorName, 'Regla configurada'),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, {
        nombre: payload.nombre,
        descripcion: payload.descripcion,
        ambito: payload.ambito,
        requiereRevision: payload.requiereRevision,
        activa: payload.activa,
        estado: payload.estado,
        historialBasico: payload.historialBasico,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `institutionalRules/${id}`);
  }
}

export async function persistInstitutionalConfig(
  config: InstitutionalRulesConfig,
  uid?: string
): Promise<void> {
  if (!auth.currentUser) return;
  const updatedBy = sanitizeId(uid || auth.currentUser.uid);
  const ref = doc(db, 'institutionalConfig', 'default');
  const payload = {
    competenciasLomloe: Boolean(config.competenciasLomloe),
    actividadesDua: Boolean(config.actividadesDua),
    rubricaSumativas: Boolean(config.rubricaSumativas),
    plantillaActiva: sanitizeStr(config.plantillaActiva, 40, 'PL-ESO-2026'),
    camposObligatoriosPlanificacion: (config.camposObligatoriosPlanificacion || [])
      .slice(0, 20)
      .map((f) => sanitizeStr(f, 100, 'Campo'))
      .filter(Boolean),
    camposObligatoriosEvaluacion: (config.camposObligatoriosEvaluacion || [])
      .slice(0, 20)
      .map((f) => sanitizeStr(f, 100, 'Campo'))
      .filter(Boolean),
    formatoPlanificacion: sanitizeStr(config.formatoPlanificacion, 400, ''),
    formatoEvaluacion: sanitizeStr(config.formatoEvaluacion, 400, ''),
    updatedBy,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'institutionalConfig/default');
  }
}

export async function persistTemplate(tpl: TemplateEntry): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(tpl.id);
  const ref = doc(db, 'templates', id);
  const campos = (tpl.camposObligatorios.length > 0 ? tpl.camposObligatorios : ['Objetivos', 'Criterios'])
    .slice(0, 20)
    .map((f) => sanitizeStr(f, 80, 'Campo'));

  const payload = {
    id,
    institutionId: sanitizeId(tpl.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(tpl.authorUid || auth.currentUser.uid),
    authorName: sanitizeStr(tpl.authorName, 100, 'Coordinación'),
    codigo: sanitizeStr(tpl.codigo, 40, 'PL-2026'),
    titulo: sanitizeStr(tpl.titulo, 160, 'Plantilla institucional'),
    etapa: sanitizeStr(tpl.etapa, 80, 'Toda la ESO'),
    tipoRecurso: tpl.tipoRecurso || 'general',
    formato: sanitizeStr(tpl.formato, 300, ''),
    camposObligatorios: campos,
    activa: Boolean(tpl.activa),
    estado: tpl.estado,
    historialBasico: normalizeHistory(tpl.historialBasico, tpl.authorName, 'Plantilla registrada'),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, {
        codigo: payload.codigo,
        titulo: payload.titulo,
        etapa: payload.etapa,
        tipoRecurso: payload.tipoRecurso,
        formato: payload.formato,
        camposObligatorios: payload.camposObligatorios,
        activa: payload.activa,
        estado: payload.estado,
        historialBasico: payload.historialBasico,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `templates/${id}`);
  }
}

export async function persistReviewComment(comment: ReviewComment): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(comment.id);
  const ref = doc(db, 'reviewComments', id);
  const payload = {
    id,
    institutionId: sanitizeId(comment.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(comment.authorUid || auth.currentUser.uid),
    authorName: sanitizeStr(comment.autor, 100, 'Coordinación'),
    authorRole: comment.rol,
    targetCollection: comment.targetCollection,
    targetId: sanitizeId(comment.targetId),
    targetOwnerUid: sanitizeId(comment.targetOwnerUid || auth.currentUser.uid),
    targetTitle: sanitizeStr(comment.targetTitle, 160, 'Recurso'),
    accion: comment.accion,
    texto: sanitizeStr(comment.texto, 1000, 'Observación'),
    seccionesPorCorregir: sanitizeSectionFlags(comment.seccionesPorCorregir, comment.autor, comment.fecha),
    visibility: 'reviewers',
    estado: comment.estado,
    historialBasico: normalizeHistory(comment.historialBasico, comment.autor, 'Comentario registrado'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviewComments/${id}`);
  }
}

export async function persistTeacherNotification(notification: TeacherNotification): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(notification.id);
  const ref = doc(db, 'notifications', id);
  const payload = {
    id,
    institutionId: sanitizeId(notification.institutionId || DEFAULT_INSTITUTION_ID),
    recipientUid: sanitizeId(notification.recipientUid || auth.currentUser.uid),
    recipientName: sanitizeStr(notification.recipientName, 100, 'Docente'),
    actorUid: sanitizeId(notification.actorUid || auth.currentUser.uid),
    actorName: sanitizeStr(notification.actorName, 100, 'Coordinación Académica'),
    resourceId: sanitizeId(notification.resourceId),
    resourceType: notification.resourceType,
    resourceTitle: sanitizeStr(notification.resourceTitle, 160, 'Recurso pedagógico'),
    targetScreen: notification.targetScreen,
    decision: notification.decision,
    newStatus: notification.decision === 'aprobado' ? 'Aprobado' : 'Devuelto para cambios',
    message: sanitizeStr(notification.message, 1000, 'Revisión institucional registrada.'),
    flaggedSectionsCount: Math.min(20, Math.max(0, Number(notification.flaggedSectionsCount || 0))),
    leida: false,
    createdAtLabel: sanitizeStr(notification.createdAtLabel, 60, nowTimeLabel()),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markTeacherNotificationReadInFirestore(
  notificationId: string,
  readAtLabel: string
): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(notificationId);
  const ref = doc(db, 'notifications', id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      leida: true,
      readAtLabel: sanitizeStr(readAtLabel, 60, nowTimeLabel()),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function persistVersionHistory(entry: VersionHistoryEntry): Promise<void> {
  if (!auth.currentUser) return;
  const id = sanitizeId(entry.id);
  const ref = doc(db, 'versionHistory', id);
  const payload = {
    id,
    institutionId: sanitizeId(entry.institutionId || DEFAULT_INSTITUTION_ID),
    authorUid: sanitizeId(entry.authorUid || auth.currentUser.uid),
    authorName: sanitizeStr(entry.authorName, 100, 'Usuario'),
    entityType: entry.entityType,
    entityId: sanitizeId(entry.entityId),
    entityTitle: sanitizeStr(entry.entityTitle, 160, 'Registro'),
    targetOwnerUid: sanitizeId(entry.targetOwnerUid || auth.currentUser.uid),
    versionNumber: Math.max(1, Number(entry.versionNumber || 1)),
    changeSummary: sanitizeStr(entry.changeSummary, 300, 'Actualización de versión'),
    estado: entry.estado,
    snapshot: stripUndefinedAndStudentPii(entry.snapshot || {}),
    historialBasico: normalizeHistory(entry.historialBasico, entry.authorName, entry.changeSummary),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `versionHistory/${id}`);
  }
}

/**
 * Seeds test data across all 12 MVP Firestore entities idempotently on first admin session.
 * Never stores any sensitive student PII.
 */
export async function seedFirestoreDemoData(adminUid: string, adminName: string): Promise<void> {
  if (!auth.currentUser) return;
  const instRef = doc(db, 'institutions', DEFAULT_INSTITUTION_ID);
  const instSnap = await getDoc(instRef).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `institutions/${DEFAULT_INSTITUTION_ID}`)
  );
  if (instSnap.exists()) {
    return;
  }

  // 1. Institution
  for (const inst of INITIAL_INSTITUTIONS) {
    await persistInstitution({ ...inst, authorUid: adminUid, authorName: adminName });
  }

  // 2. Institutional Config + Rules
  await setDoc(doc(db, 'institutionalConfig', 'default'), {
    ...INITIAL_RULES_CONFIG,
    updatedBy: adminUid,
    updatedAt: serverTimestamp(),
  }).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'institutionalConfig/default'));

  for (const rule of INITIAL_INSTITUTIONAL_RULES) {
    await persistInstitutionalRule({ ...rule, authorUid: adminUid, authorName: adminName });
  }

  // 3. Courses & Subjects
  for (const c of INITIAL_COURSES) {
    await persistCourse({ ...c, authorUid: adminUid, authorName: adminName });
  }
  for (const s of INITIAL_SUBJECTS) {
    await persistSubject({ ...s, authorUid: adminUid, authorName: adminName });
  }

  // 4. Official Templates
  for (const tpl of INITIAL_TEMPLATES) {
    await persistTemplate({ ...tpl, authorUid: adminUid, authorName: adminName });
  }

  // 5. Lesson Plans
  for (const plan of INITIAL_PLANS) {
    await persistLessonPlan(
      { ...plan, authorUid: adminUid, ownerUid: adminUid },
      true
    );
  }

  // 6. Rubrics & Evaluations
  for (const rub of INITIAL_RUBRICS) {
    await persistRubric(
      { ...rub, authorUid: adminUid, ownerUid: adminUid },
      true
    );
  }
  for (const ev of INITIAL_EVALUATIONS) {
    await persistEvaluation(
      { ...ev, authorUid: adminUid, ownerUid: adminUid },
      true
    );
  }

  // 7. Adapted Materials & Curricular Docs
  for (const mat of INITIAL_ADAPTATIONS) {
    const ad: AdaptedMaterial = { ...mat, authorUid: adminUid, ownerUid: adminUid };
    await persistMaterial({
      id: ad.id,
      institutionId: ad.institutionId,
      tipo: 'Material adaptado',
      titulo: ad.titulo,
      curso: ad.curso,
      asignatura: ad.asignatura,
      authorUid: adminUid,
      authorName: ad.autor,
      ownerUid: adminUid,
      estado: ad.estado,
      reviewComment: ad.reviewComment,
      reviewedBy: ad.reviewedBy,
      seccionesPorCorregir: ad.seccionesPorCorregir,
      actualizadoLabel: ad.actualizado,
      details: {
        archivoNombre: ad.archivoNombre,
        tipoAdaptacion: ad.tipoAdaptacion,
        edadONivelLectura: ad.edadONivelLectura,
        instruccionesPersonalizadas: ad.instruccionesPersonalizadas,
        etiquetaCorta: ad.etiquetaCorta,
        textoOriginal: ad.textoOriginal,
        textoAdaptado: ad.textoAdaptado,
        seccionesAdaptadas: ad.seccionesAdaptadas,
        notaDocente: ad.notaDocente,
        reglasConsideradas: ad.reglasConsideradas || [],
        requisitosRevision: ad.requisitosRevision || [],
      },
      historialBasico: ad.historialBasico,
      isNew: true,
    });
  }

  await persistMaterial({
    id: 'doc-orientaciones-2026',
    institutionId: DEFAULT_INSTITUTION_ID,
    tipo: 'Documento curricular',
    titulo: 'Orientaciones pedagógicas y diseño universal 2026-2027',
    curso: 'Centro completo',
    asignatura: 'Todas',
    authorUid: adminUid,
    authorName: 'Dr. Carlos Vega',
    ownerUid: adminUid,
    estado: 'Aprobado',
    actualizadoLabel: '10 oct 2026',
    details: {
      ambito: 'Centro completo',
      archivoNombre: 'orientaciones_dua_2026_2027.pdf',
      resumen:
        'Guía interna para diseñar actividades multinivel, pautas de lectura clara y evaluación competencial.',
      activo: true,
    },
    historialBasico: [
      {
        fecha: '10 oct 2026',
        autor: 'Dr. Carlos Vega',
        accion: 'Documento de referencia publicado para curso 2026-2027',
      },
    ],
    isNew: true,
  });

  await persistMaterial({
    id: 'doc-normativa-2025',
    institutionId: DEFAULT_INSTITUTION_ID,
    tipo: 'Documento curricular',
    titulo: 'Normativa curricular y rúbricas 2025',
    curso: 'Centro completo',
    asignatura: 'Todas',
    authorUid: adminUid,
    authorName: 'Dirección Académica',
    ownerUid: adminUid,
    estado: 'Archivado',
    actualizadoLabel: '02 sep 2025',
    details: {
      ambito: 'Centro completo',
      archivoNombre: 'normativa_curricular_2025.pdf',
      resumen: 'Histórico del curso anterior sobre criterios de evaluación y rúbricas.',
      activo: false,
    },
    historialBasico: [{ fecha: '02 sep 2025', autor: 'Dirección Académica', accion: 'Documento archivado al cierre del curso' }],
    isNew: true,
  });

  // 8. Review Comments, Version History & Notifications
  for (const cmt of INITIAL_REVIEW_COMMENTS) {
    await persistReviewComment({
      ...cmt,
      authorUid: adminUid,
      targetOwnerUid: adminUid,
    });
  }

  for (const ver of INITIAL_VERSION_HISTORY) {
    await persistVersionHistory({
      ...ver,
      authorUid: adminUid,
      targetOwnerUid: adminUid,
    });
  }

  for (const notif of INITIAL_TEACHER_NOTIFICATIONS) {
    await persistTeacherNotification({
      ...notif,
      recipientUid: adminUid,
      actorUid: adminUid,
    });
  }
}
