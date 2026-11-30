import React, { useEffect, useMemo, useRef, useState } from 'react';
import { canConfigureInstitutionalRules, ROLE_LABELS } from '../auth/rbac';
import { AppShell } from '../components/AppShell';
import { StatusBadge } from '../components/StatusBadge';
import { useAulaNexo } from '../context/AulaNexoContext';
import { auth } from '../firebase';
import {
  ResourceStatus,
  RuleScope,
  ScreenId,
  SectionCorrectionFlag,
  TemplateEntry,
  UserRole,
} from '../types';
import {
  EVAL_FORMAT_PRESETS,
  EVAL_REQUIRED_FIELD_OPTIONS,
  INSTITUTIONAL_RULES_DISCLAIMER,
  PLAN_FORMAT_PRESETS,
  PLAN_REQUIRED_FIELD_OPTIONS,
} from '../utils/institutionalRulesCompliance';
import {
  EVALUATION_REVIEW_SECTIONS,
  getSectionFlag,
  isPendingReviewStatus,
  isReturnedForChangesStatus,
  MATERIAL_REVIEW_SECTIONS,
  PLAN_REVIEW_SECTIONS,
  sanitizeSectionFlags,
  toggleSectionFlag,
} from '../utils/reviewWorkflow';
import { detectSensitiveStudentPii, scanTextsForStudentPii } from '../utils/piiValidation';

const SCOPE_LABELS: Record<RuleScope, string> = {
  general: 'General',
  planificacion: 'Planificación',
  evaluacion: 'Evaluación',
  material: 'Material adaptado',
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export const CoordinationScreen: React.FC = () => {
  const {
    effectiveRole,
    user,
    activeInstitution,
    pendingReviews,
    plans,
    evaluations,
    adaptations,
    managedUsers,
    courses,
    subjects,
    institutionalRules,
    templates,
    referenceDocuments,
    reviewComments: persistedReviewComments,
    versionHistory,
    auditLog,
    rulesConfig,
    approveReview,
    returnReview,
    commentReview,
    updateInstitution,
    updateRulesConfig,
    toggleInstitutionalRule,
    createInstitutionalRule,
    createOfficialTemplate,
    toggleTemplateActive,
    addManagedUser,
    updateManagedUserRole,
    toggleManagedUserActive,
    addCourse,
    toggleCourseActive,
    addSubject,
    toggleSubjectActive,
    addCurricularDocument,
    toggleCurricularDocumentActive,
    navigate,
  } = useAulaNexo();

  const isCoord = effectiveRole === 'coordinador';
  const isAdmin = effectiveRole === 'administrador';
  const canConfigure = canConfigureInstitutionalRules(effectiveRole);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [queueFilter, setQueueFilter] = useState<'pendientes' | 'devueltos' | 'aprobados' | 'todos'>(
    'pendientes'
  );
  const [flaggedSectionsDraft, setFlaggedSectionsDraft] = useState<
    Record<string, SectionCorrectionFlag[]>
  >({});
  const [openFlagsForId, setOpenFlagsForId] = useState<Record<string, boolean>>({});
  const [openVersionsForId, setOpenVersionsForId] = useState<Record<string, boolean>>({});
  const [historyTab, setHistoryTab] = useState<'auditoria' | 'comentarios' | 'versiones'>('auditoria');

  // Admin modals state
  const [instNombre, setInstNombre] = useState(activeInstitution.nombre);
  const [instCodigo, setInstCodigo] = useState(activeInstitution.codigo);
  const [instCiudad, setInstCiudad] = useState(activeInstitution.ciudad);
  const [instEtapas, setInstEtapas] = useState(activeInstitution.etapas);
  const [instAnio, setInstAnio] = useState(activeInstitution.anioAcademico);

  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserDept, setNewUserDept] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('docente');

  const [newCourseName, setNewCourseName] = useState('');
  const [newCourseStage, setNewCourseStage] = useState('Educación Secundaria Obligatoria');
  const [newCourseGroup, setNewCourseGroup] = useState('');

  const [newSubjCode, setNewSubjCode] = useState('');
  const [newSubjName, setNewSubjName] = useState('');
  const [newSubjDept, setNewSubjDept] = useState('');
  const [newSubjStage, setNewSubjStage] = useState('Educación Secundaria Obligatoria');

  // Reference document modal state
  const [docTitle, setDocTitle] = useState('');
  const [docCourse, setDocCourse] = useState('Toda la ESO');
  const [docFileName, setDocFileName] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [docExtractError, setDocExtractError] = useState<string | null>(null);
  const [isExtractingDoc, setIsExtractingDoc] = useState(false);

  // Written rule modal state
  const [ruleName, setRuleName] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [ruleScope, setRuleScope] = useState<RuleScope>('general');
  const [ruleRequiresReview, setRuleRequiresReview] = useState(true);

  // Template modal state
  const [tplCode, setTplCode] = useState('PL-ESO-2026-V2');
  const [tplTitle, setTplTitle] = useState('Plantilla oficial por proyectos');
  const [tplStage, setTplStage] = useState('Educación Secundaria Obligatoria');
  const [tplTipoRecurso, setTplTipoRecurso] = useState<TemplateEntry['tipoRecurso']>('planificacion');
  const [tplFormat, setTplFormat] = useState<string>(PLAN_FORMAT_PRESETS[0]);
  const [tplFieldsRaw, setTplFieldsRaw] = useState('Objetivos, Competencias, Evaluación, Criterios de logro');

  // Required fields & formats configuration state
  const [planFieldsDraft, setPlanFieldsDraft] = useState<string[]>(
    rulesConfig.camposObligatoriosPlanificacion || []
  );
  const [evalFieldsDraft, setEvalFieldsDraft] = useState<string[]>(
    rulesConfig.camposObligatoriosEvaluacion || []
  );
  const [customPlanField, setCustomPlanField] = useState('');
  const [customEvalField, setCustomEvalField] = useState('');
  const [planFormatDraft, setPlanFormatDraft] = useState(rulesConfig.formatoPlanificacion || '');
  const [evalFormatDraft, setEvalFormatDraft] = useState(rulesConfig.formatoEvaluacion || '');

  useEffect(() => {
    setPlanFieldsDraft(rulesConfig.camposObligatoriosPlanificacion || []);
    setEvalFieldsDraft(rulesConfig.camposObligatoriosEvaluacion || []);
    setPlanFormatDraft(rulesConfig.formatoPlanificacion || '');
    setEvalFormatDraft(rulesConfig.formatoEvaluacion || '');
  }, [rulesConfig]);

  const instDialogRef = useRef<HTMLDialogElement>(null);
  const userDialogRef = useRef<HTMLDialogElement>(null);
  const courseDialogRef = useRef<HTMLDialogElement>(null);
  const subjectDialogRef = useRef<HTMLDialogElement>(null);
  const docDialogRef = useRef<HTMLDialogElement>(null);
  const ruleDialogRef = useRef<HTMLDialogElement>(null);
  const templateDialogRef = useRef<HTMLDialogElement>(null);
  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const docFileInputRef = useRef<HTMLInputElement>(null);
  const actionLockRef = useRef(false);

  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  const showToast = (msg: string) => setToastMsg(msg);

  const runWithLock = (fn: () => void) => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    try {
      fn();
    } finally {
      window.setTimeout(() => {
        actionLockRef.current = false;
      }, 250);
    }
  };

  const openConfirm = (payload: {
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  }) => {
    setConfirmAction(payload);
    confirmDialogRef.current?.showModal();
  };

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const name = newUserName.trim();
    const email = newUserEmail.trim();
    const dept = newUserDept.trim() || 'Departamento por asignar';
    if (name.length < 2) {
      setModalError('El nombre del usuario debe tener al menos 2 caracteres.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setModalError('Introduce un correo institucional válido.');
      return;
    }
    const piiMatch = scanTextsForStudentPii([name, dept]);
    if (piiMatch) {
      setModalError(`No incluyas datos personales sensibles (${piiMatch}).`);
      return;
    }
    runWithLock(() => {
      addManagedUser(name, email, dept, newUserRole);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserDept('');
      setNewUserRole('docente');
      userDialogRef.current?.close();
      showToast('Usuario registrado y rol asignado correctamente.');
    });
  };

  const handleAddCourse = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const name = newCourseName.trim();
    const group = newCourseGroup.trim() || 'Grupo A';
    if (name.length < 2) {
      setModalError('El nombre del curso debe tener al menos 2 caracteres.');
      return;
    }
    const piiMatch = scanTextsForStudentPii([name, group]);
    if (piiMatch) {
      setModalError(`Evita incluir datos personales sensibles (${piiMatch}).`);
      return;
    }
    runWithLock(() => {
      addCourse(name, newCourseStage, group);
      setNewCourseName('');
      setNewCourseGroup('');
      courseDialogRef.current?.close();
      showToast('Curso institucional añadido al catálogo activo.');
    });
  };

  const handleDocFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setDocExtractError(null);
    if (file.size > 10 * 1024 * 1024) {
      setDocExtractError('El archivo supera el límite máximo de 10 MB.');
      return;
    }

    const lower = file.name.toLowerCase();
    const isPlain =
      file.type.startsWith('text/plain') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md') ||
      lower.endsWith('.csv');
    const isHtml = file.type === 'text/html' || lower.endsWith('.html') || lower.endsWith('.htm');
    const isDocxOrPdf = lower.endsWith('.docx') || lower.endsWith('.pdf');

    if (!isPlain && !isHtml && !isDocxOrPdf) {
      setDocExtractError('Formato no compatible. Usa .txt, .md, .csv, .html, .docx o .pdf.');
      return;
    }

    setDocFileName(file.name);
    if (!docTitle.trim()) {
      setDocTitle(file.name.replace(/\.[^.]+$/, ''));
    }

    try {
      if (isPlain) {
        const text = (await file.text()).trim();
        const pii = detectSensitiveStudentPii(text);
        if (pii) {
          setDocExtractError(
            `El archivo contiene posibles datos sensibles de estudiantes (${pii}) y no puede cargarse como referencia.`
          );
          return;
        }
        setDocSummary(text.slice(0, 600));
        return;
      }
      if (isHtml) {
        const rawHtml = await file.text();
        const parsed = new DOMParser().parseFromString(rawHtml, 'text/html');
        const text = (parsed.body?.textContent || '').replace(/\s+/g, ' ').trim();
        const pii = detectSensitiveStudentPii(text);
        if (pii) {
          setDocExtractError(
            `El archivo contiene posibles datos sensibles de estudiantes (${pii}) y no puede cargarse como referencia.`
          );
          return;
        }
        setDocSummary(text.slice(0, 600));
        return;
      }

      setIsExtractingDoc(true);
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setDocExtractError('Inicia sesión nuevamente para extraer el resumen automáticamente o escríbelo abajo.');
        setIsExtractingDoc(false);
        return;
      }

      const base64Data = arrayBufferToBase64(await file.arrayBuffer());
      const res = await fetch('/api/materials/extract-file', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const payload = (await res.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (!res.ok || !payload?.text) {
        setDocExtractError(
          payload?.error || 'No se pudo extraer automáticamente el texto. Añade un resumen manualmente.'
        );
        setIsExtractingDoc(false);
        return;
      }
      setDocSummary(payload.text.replace(/\s+/g, ' ').trim().slice(0, 600));
      setIsExtractingDoc(false);
    } catch {
      setDocExtractError('Error al leer el archivo. Puedes escribir el resumen manualmente.');
      setIsExtractingDoc(false);
    }
  };

  const handleUploadDoc = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const title = docTitle.trim();
    const summary = docSummary.trim();
    if (title.length < 3) {
      setModalError('El título del documento debe tener al menos 3 caracteres.');
      return;
    }
    const piiMatch = scanTextsForStudentPii([title, summary]);
    if (piiMatch) {
      setModalError(`El documento no puede incluir datos personales sensibles (${piiMatch}).`);
      return;
    }
    runWithLock(() => {
      addCurricularDocument(title, docCourse, {
        archivoNombre: docFileName.trim() || undefined,
        resumen: summary || undefined,
      });
      setDocTitle('');
      setDocFileName('');
      setDocSummary('');
      setDocExtractError(null);
      docDialogRef.current?.close();
      showToast('Documento de referencia cargado y activado para la generación docente.');
    });
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const name = ruleName.trim();
    const desc = ruleDesc.trim();
    if (name.length < 3 || desc.length < 5) {
      setModalError('Indica un nombre (mín. 3 caracteres) y una descripción clara (mín. 5 caracteres).');
      return;
    }
    const piiMatch = scanTextsForStudentPii([name, desc]);
    if (piiMatch) {
      setModalError(`La regla no debe contener datos personales sensibles (${piiMatch}).`);
      return;
    }
    runWithLock(() => {
      createInstitutionalRule({
        nombre: name,
        descripcion: desc,
        ambito: ruleScope,
        requiereRevision: ruleRequiresReview,
      });
      setRuleName('');
      setRuleDesc('');
      setRuleScope('general');
      setRuleRequiresReview(true);
      ruleDialogRef.current?.close();
      showToast('Regla escrita creada y activada en la configuración del centro.');
    });
  };

  const toggleRequiredField = (target: 'planificacion' | 'evaluacion', fieldName: string) => {
    if (target === 'planificacion') {
      const next = planFieldsDraft.includes(fieldName)
        ? planFieldsDraft.filter((f) => f !== fieldName)
        : [...planFieldsDraft, fieldName];
      setPlanFieldsDraft(next);
      updateRulesConfig({ camposObligatoriosPlanificacion: next });
      showToast('Campos obligatorios de planificación actualizados.');
    } else {
      const next = evalFieldsDraft.includes(fieldName)
        ? evalFieldsDraft.filter((f) => f !== fieldName)
        : [...evalFieldsDraft, fieldName];
      setEvalFieldsDraft(next);
      updateRulesConfig({ camposObligatoriosEvaluacion: next });
      showToast('Campos obligatorios de evaluación actualizados.');
    }
  };

  const handleAddCustomField = (target: 'planificacion' | 'evaluacion') => {
    const raw = target === 'planificacion' ? customPlanField.trim() : customEvalField.trim();
    if (raw.length < 2) {
      showToast('Escribe un nombre de campo de al menos 2 caracteres.');
      return;
    }
    const piiMatch = scanTextsForStudentPii([raw]);
    if (piiMatch) {
      showToast(`No se permiten datos sensibles (${piiMatch}) en los campos obligatorios.`);
      return;
    }
    if (target === 'planificacion') {
      if (!planFieldsDraft.includes(raw)) {
        const next = [...planFieldsDraft, raw];
        setPlanFieldsDraft(next);
        updateRulesConfig({ camposObligatoriosPlanificacion: next });
        showToast(`Campo obligatorio «${raw}» añadido a planificación.`);
      }
      setCustomPlanField('');
    } else {
      if (!evalFieldsDraft.includes(raw)) {
        const next = [...evalFieldsDraft, raw];
        setEvalFieldsDraft(next);
        updateRulesConfig({ camposObligatoriosEvaluacion: next });
        showToast(`Campo obligatorio «${raw}» añadido a evaluación.`);
      }
      setCustomEvalField('');
    }
  };

  const handleSaveFormats = (e: React.FormEvent) => {
    e.preventDefault();
    const pFormat = planFormatDraft.trim();
    const eFormat = evalFormatDraft.trim();
    const piiMatch = scanTextsForStudentPii([pFormat, eFormat]);
    if (piiMatch) {
      showToast(`No incluyas datos sensibles (${piiMatch}) en los formatos oficiales.`);
      return;
    }
    runWithLock(() => {
      updateRulesConfig({
        formatoPlanificacion: pFormat,
        formatoEvaluacion: eFormat,
      });
      showToast('Formatos oficiales de planificación y evaluación guardados.');
    });
  };

  const handleSaveInstitution = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const nombre = instNombre.trim();
    const codigo = instCodigo.trim();
    const anio = instAnio.trim();
    if (nombre.length < 3 || codigo.length < 2 || anio.length < 4) {
      setModalError('Completa el nombre, el código y el año académico de la institución.');
      return;
    }
    const piiMatch = scanTextsForStudentPii([nombre, codigo, instCiudad.trim(), instEtapas.trim(), anio]);
    if (piiMatch) {
      setModalError(`No incluyas datos personales sensibles (${piiMatch}).`);
      return;
    }
    runWithLock(() => {
      updateInstitution({
        nombre,
        codigo,
        ciudad: instCiudad.trim(),
        etapas: instEtapas.trim(),
        anioAcademico: anio,
      });
      instDialogRef.current?.close();
      showToast('Ficha institucional actualizada correctamente.');
    });
  };

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const code = newSubjCode.trim();
    const name = newSubjName.trim();
    const dept = newSubjDept.trim() || 'Departamento General';
    if (code.length < 2 || name.length < 2) {
      setModalError('El código y el nombre de la asignatura deben tener al menos 2 caracteres.');
      return;
    }
    const piiMatch = scanTextsForStudentPii([code, name, dept]);
    if (piiMatch) {
      setModalError(`No incluyas datos personales sensibles (${piiMatch}).`);
      return;
    }
    runWithLock(() => {
      addSubject(code, name, dept, newSubjStage);
      setNewSubjCode('');
      setNewSubjName('');
      setNewSubjDept('');
      subjectDialogRef.current?.close();
      showToast('Asignatura oficial añadida al catálogo.');
    });
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const code = tplCode.trim();
    const title = tplTitle.trim();
    const stage = tplStage.trim();
    if (code.length < 2 || title.length < 3 || stage.length < 2) {
      setModalError('Completa el código, el nombre y la etapa de la plantilla.');
      return;
    }
    const piiMatch = scanTextsForStudentPii([code, title, stage, tplFormat, tplFieldsRaw]);
    if (piiMatch) {
      setModalError(`La plantilla no debe contener datos personales sensibles (${piiMatch}).`);
      return;
    }
    const parsedFields = tplFieldsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    runWithLock(() => {
      createOfficialTemplate(code, title, stage, {
        tipoRecurso: tplTipoRecurso,
        formato: tplFormat.trim() || undefined,
        camposObligatorios: parsedFields.length > 0 ? parsedFields : undefined,
      });
      templateDialogRef.current?.close();
      showToast('Nueva plantilla oficial aprobada y activada en el catálogo del centro.');
    });
  };

  const workflowItems = useMemo(() => {
    interface WorkflowQueueItem {
      id: string;
      linkedId: string;
      titulo: string;
      detalle: string;
      autor: string;
      targetScreen: ScreenId;
      sectionOptions: readonly string[];
      estado: ResourceStatus;
      reviewComment?: string;
      seccionesPorCorregir: SectionCorrectionFlag[];
    }

    const byLinkedId = new Map<string, WorkflowQueueItem>();

    for (const p of plans) {
      byLinkedId.set(p.id, {
        id: `rev-${p.id}`,
        linkedId: p.id,
        titulo: p.titulo,
        detalle: `Planificación · ${p.curso} · ${p.asignatura} · ${p.autor}`,
        autor: p.autor,
        targetScreen: 'plan-editor',
        sectionOptions: PLAN_REVIEW_SECTIONS,
        estado: p.estado,
        reviewComment: p.reviewComment,
        seccionesPorCorregir: sanitizeSectionFlags(p.seccionesPorCorregir),
      });
    }

    for (const ev of evaluations) {
      byLinkedId.set(ev.id, {
        id: `rev-${ev.id}`,
        linkedId: ev.id,
        titulo: ev.titulo,
        detalle: `Evaluación · ${ev.curso} · ${ev.asignatura} · ${ev.autor}`,
        autor: ev.autor,
        targetScreen: 'evaluation-viewer',
        sectionOptions: EVALUATION_REVIEW_SECTIONS,
        estado: ev.estado,
        reviewComment: ev.reviewComment,
        seccionesPorCorregir: sanitizeSectionFlags(ev.seccionesPorCorregir),
      });
    }

    for (const mat of adaptations) {
      byLinkedId.set(mat.id, {
        id: `rev-${mat.id}`,
        linkedId: mat.id,
        titulo: mat.titulo,
        detalle: `Material adaptado · ${mat.curso} · ${mat.asignatura} · ${mat.autor}`,
        autor: mat.autor,
        targetScreen: 'material-adapter',
        sectionOptions: MATERIAL_REVIEW_SECTIONS,
        estado: mat.estado,
        reviewComment: mat.reviewComment,
        seccionesPorCorregir: sanitizeSectionFlags(mat.seccionesPorCorregir),
      });
    }

    for (const rev of pendingReviews) {
      const linkedId = rev.linkedId || rev.id.replace(/^rev-/, '');
      const existing = byLinkedId.get(linkedId);
      const sectionOptions =
        rev.targetScreen === 'plan-editor'
          ? PLAN_REVIEW_SECTIONS
          : rev.targetScreen === 'evaluation-viewer'
          ? EVALUATION_REVIEW_SECTIONS
          : MATERIAL_REVIEW_SECTIONS;

      byLinkedId.set(linkedId, {
        id: rev.id,
        linkedId,
        titulo: existing?.titulo || rev.titulo,
        detalle: existing?.detalle || rev.detalle,
        autor: existing?.autor || rev.autor,
        targetScreen: rev.targetScreen,
        sectionOptions,
        estado: existing?.estado || rev.estado || 'Pendiente de revisión',
        reviewComment: existing?.reviewComment || rev.reviewComment,
        seccionesPorCorregir:
          existing?.seccionesPorCorregir?.length
            ? existing.seccionesPorCorregir
            : sanitizeSectionFlags(rev.seccionesPorCorregir),
      });
    }

    return Array.from(byLinkedId.values());
  }, [plans, evaluations, adaptations, pendingReviews]);

  const pendingQueueCount = workflowItems.filter((item) => isPendingReviewStatus(item.estado)).length;
  const returnedQueueCount = workflowItems.filter((item) => isReturnedForChangesStatus(item.estado)).length;
  const approvedQueueCount = workflowItems.filter((item) => item.estado === 'Aprobado').length;

  const filteredWorkflowItems = useMemo(() => {
    if (queueFilter === 'pendientes') {
      return workflowItems.filter((i) => isPendingReviewStatus(i.estado));
    }
    if (queueFilter === 'devueltos') {
      return workflowItems.filter((i) => isReturnedForChangesStatus(i.estado));
    }
    if (queueFilter === 'aprobados') {
      return workflowItems.filter((i) => i.estado === 'Aprobado');
    }
    return workflowItems;
  }, [workflowItems, queueFilter]);

  const totalGenerated = plans.length + evaluations.length + adaptations.length;
  const activeUsersCount = managedUsers.filter((u) => u.active).length;
  const activeCoursesCount = courses.filter((c) => c.active).length;
  const activeRulesCount = institutionalRules.filter((r) => r.activa).length;

  return (
    <AppShell
      mobileTitle={isAdmin ? 'Administración institucional' : 'Coordinación y reglas'}
      mobileBackTo={isAdmin ? undefined : 'library'}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
                Rol: {ROLE_LABELS[effectiveRole]}
              </span>
            </div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              {isAdmin
                ? 'Administración y gobierno institucional'
                : 'Coordinación académica y reglas institucionales'}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {isAdmin
                ? 'Gestión de usuarios, roles, cursos, plantillas oficiales, reglas institucionales y auditoría.'
                : 'Revisa materiales docentes y configura documentos de referencia, reglas escritas, campos obligatorios, formatos y plantillas.'}
            </p>
          </div>
          {canConfigure && (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  ruleDialogRef.current?.showModal();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">post_add</span>
                <span>Nueva regla escrita</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setDocExtractError(null);
                  docDialogRef.current?.showModal();
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">upload_file</span>
                <span>Subir documento de referencia</span>
              </button>
            </div>
          )}
        </header>

        {toastMsg && (
          <div
            role="status"
            className="flex items-center justify-between gap-2.5 p-3.5 rounded-md bg-success-container border border-success/30 text-on-success-container"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">check_circle</span>
              <span className="font-body text-body-md">{toastMsg}</span>
            </div>
            <button type="button" onClick={() => setToastMsg(null)} aria-label="Cerrar aviso">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
            </button>
          </div>
        )}

        {/* Métricas institucionales */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          <article className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Usuarios activos</span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {activeUsersCount}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {managedUsers.length} registrados en el centro
            </span>
          </article>
          <article className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Recursos generados</span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {totalGenerated}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {plans.length} planificaciones · {evaluations.length} evaluaciones · {adaptations.length} adaptaciones
            </span>
          </article>
          <article className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">Pendientes de revisión</span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {pendingQueueCount}
            </span>
            <span className="font-body text-body-sm text-on-warning-container">Requieren validación académica</span>
          </article>
          <article className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant">
              {isAdmin ? 'Cursos activos' : 'Reglas activas'}
            </span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {isAdmin ? activeCoursesCount : activeRulesCount}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {isAdmin ? `Plantilla ${rulesConfig.plantillaActiva}` : `${referenceDocuments.filter((d) => d.activo).length} doc(s). referencia activo(s)`}
            </span>
          </article>
        </section>

        {/* Vista Coordinador: Cola de revisiones (aprobar, devolver, comentar, marcar secciones e historial) */}
        {isCoord && (
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-4">
            <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-light-outline-variant/40">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">
                  Flujo de revisión institucional
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Abre cualquier material, marca secciones para corregir, consulta su historial de versiones, devuelve para cambios o aprueba.
                </p>
              </div>
              <div role="tablist" aria-label="Filtrar materiales en revisión" className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  role="tab"
                  id="coord-queue-tab-pendientes"
                  aria-controls="coord-queue-tabpanel"
                  aria-selected={queueFilter === 'pendientes'}
                  onClick={() => setQueueFilter('pendientes')}
                  className={`px-3 py-1.5 rounded font-label text-label-md ${
                    queueFilter === 'pendientes'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  Pendientes ({pendingQueueCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  id="coord-queue-tab-devueltos"
                  aria-controls="coord-queue-tabpanel"
                  aria-selected={queueFilter === 'devueltos'}
                  onClick={() => setQueueFilter('devueltos')}
                  className={`px-3 py-1.5 rounded font-label text-label-md ${
                    queueFilter === 'devueltos'
                      ? 'bg-error-container text-on-error-container'
                      : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  Devueltos ({returnedQueueCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  id="coord-queue-tab-aprobados"
                  aria-controls="coord-queue-tabpanel"
                  aria-selected={queueFilter === 'aprobados'}
                  onClick={() => setQueueFilter('aprobados')}
                  className={`px-3 py-1.5 rounded font-label text-label-md ${
                    queueFilter === 'aprobados'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  Aprobados ({approvedQueueCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  id="coord-queue-tab-todos"
                  aria-controls="coord-queue-tabpanel"
                  aria-selected={queueFilter === 'todos'}
                  onClick={() => setQueueFilter('todos')}
                  className={`px-3 py-1.5 rounded font-label text-label-md ${
                    queueFilter === 'todos'
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  Todos ({workflowItems.length})
                </button>
              </div>
            </header>

            <div
              id="coord-queue-tabpanel"
              role="tabpanel"
              aria-labelledby={`coord-queue-tab-${queueFilter}`}
            >
            {filteredWorkflowItems.length === 0 ? (
              <div className="py-8 flex flex-col items-center text-center gap-2 text-light-on-surface-variant">
                <span className="material-symbols-outlined text-[28px] text-success" aria-hidden="true">verified</span>
                <p className="font-title text-title-md text-light-on-surface">Sin materiales en esta vista</p>
                <p className="font-body text-body-sm">
                  {queueFilter === 'pendientes'
                    ? 'No quedan planificaciones, evaluaciones ni adaptaciones pendientes de validación.'
                    : 'Cambia de filtro superior para consultar otros estados del flujo institucional.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-light-outline-variant/40">
                {filteredWorkflowItems.map((rev) => {
                  const commentText = reviewComments[rev.id] ?? '';
                  const activeFlags = flaggedSectionsDraft[rev.id] ?? rev.seccionesPorCorregir;
                  const showFlags = Boolean(openFlagsForId[rev.id]);
                  const showVersions = Boolean(openVersionsForId[rev.id]);
                  const itemVersions = versionHistory.filter((v) => v.entityId === rev.linkedId);

                  const openItemEditor = () =>
                    navigate(rev.targetScreen, {
                      planId: rev.targetScreen === 'plan-editor' ? rev.linkedId : undefined,
                      evalId: rev.targetScreen === 'evaluation-viewer' ? rev.linkedId : undefined,
                      adaptationId:
                        rev.targetScreen === 'material-adapter' ? rev.linkedId : undefined,
                    });

                  return (
                    <article key={rev.id} className="py-4 flex flex-col gap-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <StatusBadge status={rev.estado} />
                            {activeFlags.length > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-error-container/70 text-on-error-container font-label text-label-sm">
                                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                                  flag
                                </span>
                                <span>
                                  {activeFlags.length}{' '}
                                  {activeFlags.length === 1 ? 'sección marcada' : 'secciones marcadas'}
                                </span>
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={openItemEditor}
                            className="text-left font-title text-title-md text-light-primary hover:underline"
                          >
                            {rev.titulo}
                          </button>
                          <p className="font-body text-body-sm text-light-on-surface-variant">{rev.detalle}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenFlagsForId((prev) => ({ ...prev, [rev.id]: !prev[rev.id] }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              flag
                            </span>
                            <span>Marcar secciones ({activeFlags.length})</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenVersionsForId((prev) => ({
                                ...prev,
                                [rev.id]: !prev[rev.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                          >
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                              history
                            </span>
                            <span>Versiones ({itemVersions.length})</span>
                          </button>
                          <button
                            type="button"
                            onClick={openItemEditor}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-primary/40 bg-light-primary-container/30 font-label text-label-md text-light-primary hover:bg-light-primary-container/60"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              open_in_new
                            </span>
                            <span>Abrir material</span>
                          </button>
                        </div>
                      </div>

                      {showFlags && (
                        <div className="rounded border border-light-outline-variant/60 bg-light-surface-container-low/50 p-3 flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-label text-label-sm text-light-on-surface">
                              Selecciona secciones para corregir antes de comentar o devolver:
                            </span>
                            {activeFlags.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFlaggedSectionsDraft((prev) => ({ ...prev, [rev.id]: [] }))
                                }
                                className="font-label text-label-sm text-light-primary hover:underline"
                              >
                                Limpiar selección
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {rev.sectionOptions.map((sec) => {
                              const selected = Boolean(getSectionFlag(activeFlags, sec));
                              return (
                                <button
                                  key={sec}
                                  type="button"
                                  onClick={() => {
                                    const next = toggleSectionFlag(
                                      activeFlags,
                                      sec,
                                      undefined,
                                      user.name,
                                      'Hoy'
                                    );
                                    setFlaggedSectionsDraft((prev) => ({ ...prev, [rev.id]: next }));
                                  }}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-label text-label-sm transition-colors ${
                                    selected
                                      ? 'bg-error-container text-on-error-container border-error/50'
                                      : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:border-light-primary'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                    {selected ? 'check_box' : 'check_box_outline_blank'}
                                  </span>
                                  <span>{sec}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {showVersions && (
                        <div className="rounded border border-light-outline-variant/60 bg-light-surface-container-low/50 p-3 flex flex-col gap-2">
                          <span className="font-label text-label-sm text-light-on-surface">
                            Historial de versiones del recurso ({itemVersions.length})
                          </span>
                          {itemVersions.length === 0 ? (
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              Versión inicial v1 registrada al crear el material.
                            </p>
                          ) : (
                            <ul className="divide-y divide-light-outline-variant/40">
                              {itemVersions.map((v) => (
                                <li key={v.id} className="py-1.5 flex items-center justify-between gap-2 text-body-sm">
                                  <div className="min-w-0">
                                    <span className="font-mono text-mono-sm text-light-primary mr-1.5">
                                      v{v.versionNumber}
                                    </span>
                                    <span className="font-medium text-light-on-surface">{v.estado}</span>
                                    <span className="text-light-on-surface-variant"> — {v.changeSummary}</span>
                                  </div>
                                  <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0">
                                    {v.updatedAtLabel}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      {rev.reviewComment && (
                        <div className="p-2.5 rounded bg-light-surface-container-low border border-light-outline-variant/50 font-body text-body-sm text-light-on-surface">
                          <span className="font-label text-label-sm text-light-primary mr-1.5">
                            Último comentario:
                          </span>
                          {rev.reviewComment}
                        </div>
                      )}

                      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
                        <input
                          type="text"
                          value={commentText}
                          onChange={(e) =>
                            setReviewComments((prev) => ({ ...prev, [rev.id]: e.target.value }))
                          }
                          placeholder="Escribe un comentario o indicación para el docente..."
                          aria-label={`Comentario para ${rev.titulo}`}
                          className="flex-1 rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm bg-light-surface-container-lowest"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const text =
                                commentText.trim() ||
                                (activeFlags.length > 0
                                  ? `Secciones marcadas para corregir: ${activeFlags
                                      .map((f) => f.seccion)
                                      .join(', ')}.`
                                  : '');
                              if (!text) {
                                showToast('Escribe un comentario o marca alguna sección antes de guardar.');
                                return;
                              }
                              const piiMatch = scanTextsForStudentPii([
                                text,
                                ...activeFlags.map((f) => f.nota || ''),
                              ]);
                              if (piiMatch) {
                                showToast(`No incluyas datos personales sensibles (${piiMatch}) en los comentarios.`);
                                return;
                              }
                              runWithLock(() => {
                                commentReview(rev.linkedId, text, activeFlags);
                                setReviewComments((prev) => ({ ...prev, [rev.id]: '' }));
                                showToast('Comentario y marcas guardados en el material.');
                              });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">comment</span>
                            <span>Comentar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const reason =
                                commentText.trim() ||
                                (activeFlags.length > 0
                                  ? `Revisar secciones marcadas (${activeFlags
                                      .map((f) => f.seccion)
                                      .join(', ')}).`
                                  : 'Revisar los criterios de evaluación y actividades diferenciadas (DUA).');
                              const piiMatch = scanTextsForStudentPii([
                                reason,
                                ...activeFlags.map((f) => f.nota || ''),
                              ]);
                              if (piiMatch) {
                                showToast(`No incluyas datos personales sensibles (${piiMatch}) al devolver.`);
                                return;
                              }
                              runWithLock(() => {
                                returnReview(rev.linkedId, reason, activeFlags);
                                setReviewComments((prev) => ({ ...prev, [rev.id]: '' }));
                                showToast(
                                  `Material devuelto para cambios a ${rev.autor}. Notificación enviada.`
                                );
                              });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-error/40 bg-error-container text-on-error-container font-label text-label-md hover:opacity-90"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              assignment_return
                            </span>
                            <span>Devolver</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const note = commentText.trim();
                              if (note) {
                                const piiMatch = scanTextsForStudentPii([note]);
                                if (piiMatch) {
                                  showToast(`No incluyas datos personales sensibles (${piiMatch}) al aprobar.`);
                                  return;
                                }
                              }
                              runWithLock(() => {
                                approveReview(rev.linkedId, note || undefined);
                                setReviewComments((prev) => ({ ...prev, [rev.id]: '' }));
                                setFlaggedSectionsDraft((prev) => ({ ...prev, [rev.id]: [] }));
                                showToast('Recurso aprobado y publicado. Notificación enviada al docente.');
                              });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              check_circle
                            </span>
                            <span>Aprobar</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            </div>
          </section>
        )}

        {/* Configuración de reglas institucionales (Coordinador y Administrador) */}
        {canConfigure && (
          <section
            id="configuracion"
            className="scroll-mt-6 bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-6"
          >
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-light-outline-variant/40 pb-4">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">
                  Configuración de reglas institucionales
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Administra documentos de referencia, reglas escritas, campos obligatorios, formatos de planificación/evaluación y plantillas aprobadas.
                </p>
              </div>
              <div className="px-3 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant/50 flex items-center gap-2 self-start sm:self-auto">
                <span className="font-label text-label-sm text-light-on-surface-variant">Plantilla activa</span>
                <span className="font-mono text-mono-sm text-light-primary">{rulesConfig.plantillaActiva}</span>
              </div>
            </header>

            <div
              role="note"
              className="p-3.5 rounded-md bg-info-container/50 border border-info/30 text-on-info-container flex items-start gap-2.5 font-body text-body-sm"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">info</span>
              <span>{INSTITUTIONAL_RULES_DISCLAIMER}</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* 1. Reglas escritas */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-title text-title-md text-light-on-surface">
                    Reglas escritas ({institutionalRules.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      ruleDialogRef.current?.showModal();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                    <span>Crear regla escrita</span>
                  </button>
                </div>
                <div className="flex flex-col gap-2">
                  {institutionalRules.length === 0 ? (
                    <p className="p-3 rounded border border-light-outline-variant/50 font-body text-body-sm text-light-on-surface-variant">
                      No hay reglas escritas configuradas todavía.
                    </p>
                  ) : (
                    institutionalRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-start justify-between gap-3 p-3 rounded border border-light-outline-variant/50 bg-light-surface-container-low/50"
                      >
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-body text-body-sm font-medium text-light-on-surface">
                              {rule.nombre}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                              {SCOPE_LABELS[rule.ambito || 'general']}
                            </span>
                            {rule.requiereRevision && (
                              <span className="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm">
                                Requiere revisión
                              </span>
                            )}
                          </div>
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            {rule.descripcion}
                          </span>
                        </div>
                        <label className="inline-flex items-center gap-1.5 shrink-0 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label={`Activar o desactivar regla ${rule.nombre}`}
                            checked={rule.activa}
                            onChange={(e) => {
                              const nextActive = e.target.checked;
                              if (!nextActive) {
                                openConfirm({
                                  title: '¿Desactivar regla institucional?',
                                  description: `La regla «${rule.nombre}» dejará de aplicarse al generar nuevos materiales docentes.`,
                                  confirmLabel: 'Desactivar regla',
                                  onConfirm: () => {
                                    toggleInstitutionalRule(rule.id, false);
                                    showToast(`Regla «${rule.nombre}» desactivada.`);
                                  },
                                });
                                return;
                              }
                              toggleInstitutionalRule(rule.id, true);
                              showToast(`Regla «${rule.nombre}» activada.`);
                            }}
                            className="rounded text-light-primary focus:ring-light-primary"
                          />
                          <span className="font-label text-label-sm text-light-on-surface-variant">
                            {rule.activa ? 'Activa' : 'Inactiva'}
                          </span>
                        </label>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* 2. Documentos de referencia */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-title text-title-md text-light-on-surface">
                    Documentos de referencia ({referenceDocuments.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setDocExtractError(null);
                      docDialogRef.current?.showModal();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">upload_file</span>
                    <span>Cargar documento</span>
                  </button>
                </div>
                <div className="flex flex-col gap-2">
                  {referenceDocuments.length === 0 ? (
                    <p className="p-3 rounded border border-light-outline-variant/50 font-body text-body-sm text-light-on-surface-variant">
                      No hay documentos de referencia cargados todavía.
                    </p>
                  ) : (
                    referenceDocuments.map((docItem) => (
                      <div
                        key={docItem.id}
                        className="flex items-start justify-between gap-3 p-3 rounded border border-light-outline-variant/50 bg-light-surface-container-low/50"
                      >
                        <div className="flex flex-col gap-1 min-w-0">
                          <span className="font-body text-body-sm font-medium text-light-on-surface">
                            {docItem.titulo}
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">
                            Ámbito: {docItem.curso}
                            {docItem.archivoNombre ? ` · ${docItem.archivoNombre}` : ''}
                          </span>
                          {docItem.resumen && (
                            <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                              {docItem.resumen}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (docItem.activo) {
                              openConfirm({
                                title: '¿Desactivar documento de referencia?',
                                description: `El documento «${docItem.titulo}» dejará de considerarse en futuras generaciones docentes.`,
                                confirmLabel: 'Desactivar documento',
                                onConfirm: () => {
                                  toggleCurricularDocumentActive(docItem.id, false);
                                  showToast(`Documento «${docItem.titulo}» desactivado.`);
                                },
                              });
                              return;
                            }
                            toggleCurricularDocumentActive(docItem.id, true);
                            showToast(`Documento «${docItem.titulo}» activado.`);
                          }}
                          className={`px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                            docItem.activo
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-surface-container text-light-on-surface-variant'
                          }`}
                        >
                          {docItem.activo ? 'Activo' : 'Desactivado'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* 3. Campos obligatorios por tipo de recurso */}
            <div className="pt-4 border-t border-light-outline-variant/40 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="flex flex-col gap-2.5">
                <h3 className="font-title text-title-md text-light-on-surface">
                  Campos obligatorios en planificación ({planFieldsDraft.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Array.from(new Set([...PLAN_REQUIRED_FIELD_OPTIONS, ...planFieldsDraft])).map((field) => (
                    <label
                      key={field}
                      className="flex items-center gap-2 p-2 rounded border border-light-outline-variant/50 bg-light-surface-container-low/40 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={planFieldsDraft.includes(field)}
                        onChange={() => toggleRequiredField('planificacion', field)}
                        className="rounded text-light-primary focus:ring-light-primary"
                      />
                      <span className="font-body text-body-sm text-light-on-surface">{field}</span>
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customPlanField}
                    onChange={(e) => setCustomPlanField(e.target.value)}
                    placeholder="Añadir campo obligatorio personalizado..."
                    className="flex-1 rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCustomField('planificacion')}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                  >
                    Añadir
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <h3 className="font-title text-title-md text-light-on-surface">
                  Campos obligatorios en evaluación ({evalFieldsDraft.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Array.from(new Set([...EVAL_REQUIRED_FIELD_OPTIONS, ...evalFieldsDraft])).map((field) => (
                    <label
                      key={field}
                      className="flex items-center gap-2 p-2 rounded border border-light-outline-variant/50 bg-light-surface-container-low/40 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={evalFieldsDraft.includes(field)}
                        onChange={() => toggleRequiredField('evaluacion', field)}
                        className="rounded text-light-primary focus:ring-light-primary"
                      />
                      <span className="font-body text-body-sm text-light-on-surface">{field}</span>
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customEvalField}
                    onChange={(e) => setCustomEvalField(e.target.value)}
                    placeholder="Añadir campo obligatorio personalizado..."
                    className="flex-1 rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCustomField('evaluacion')}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                  >
                    Añadir
                  </button>
                </div>
              </div>
            </div>

            {/* 4. Formatos de planificación y evaluación */}
            <form
              onSubmit={handleSaveFormats}
              className="pt-4 border-t border-light-outline-variant/40 flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-title text-title-md text-light-on-surface">
                  Formatos de planificación y evaluación
                </h3>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-tertiary"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">save</span>
                  <span>Guardar formatos</span>
                </button>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <label className="font-label text-label-md text-light-on-surface">
                    Formato de planificación
                  </label>
                  <select
                    aria-label="Preselección de formato de planificación"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setPlanFormatDraft(e.target.value);
                    }}
                    className="w-full rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm bg-light-surface-container-low"
                  >
                    <option value="">Seleccionar formato sugerido (opcional)...</option>
                    {PLAN_FORMAT_PRESETS.map((preset) => (
                      <option key={preset} value={preset}>
                        {preset}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={planFormatDraft}
                    onChange={(e) => setPlanFormatDraft(e.target.value)}
                    placeholder="Indica la estructura esperada para las planificaciones..."
                    className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="font-label text-label-md text-light-on-surface">
                    Formato de evaluación
                  </label>
                  <select
                    aria-label="Preselección de formato de evaluación"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setEvalFormatDraft(e.target.value);
                    }}
                    className="w-full rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm bg-light-surface-container-low"
                  >
                    <option value="">Seleccionar formato sugerido (opcional)...</option>
                    {EVAL_FORMAT_PRESETS.map((preset) => (
                      <option key={preset} value={preset}>
                        {preset}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={evalFormatDraft}
                    onChange={(e) => setEvalFormatDraft(e.target.value)}
                    placeholder="Indica el formato esperado para evaluaciones y rúbricas..."
                    className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                  />
                </div>
              </div>
            </form>

            {/* 5. Plantillas aprobadas */}
            <div className="pt-4 border-t border-light-outline-variant/40 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-title text-title-md text-light-on-surface">
                  Plantillas aprobadas ({templates.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    templateDialogRef.current?.showModal();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                  <span>Crear plantilla aprobada</span>
                </button>
              </div>
              {templates.length === 0 ? (
                <p className="p-4 rounded border border-light-outline-variant/50 font-body text-body-sm text-light-on-surface-variant">
                  No hay plantillas institucionales registradas todavía.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex items-start justify-between gap-3 px-3.5 py-3 rounded border border-light-outline-variant/50 text-body-sm"
                    >
                      <div className="min-w-0 flex flex-col gap-1">
                        <p className="font-medium text-light-on-surface">{tpl.titulo}</p>
                        <p className="font-mono text-mono-sm text-light-on-surface-variant">
                          {tpl.codigo} · {tpl.etapa} · {tpl.tipoRecurso ? SCOPE_LABELS[tpl.tipoRecurso] : 'General'}
                        </p>
                        {tpl.formato && (
                          <p className="font-body text-body-sm text-light-on-surface-variant">{tpl.formato}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (tpl.activa) {
                            openConfirm({
                              title: '¿Archivar plantilla oficial?',
                              description: `La plantilla «${tpl.titulo}» (${tpl.codigo}) dejará de estar activa para nuevas generaciones.`,
                              confirmLabel: 'Archivar plantilla',
                              onConfirm: () => {
                                toggleTemplateActive(tpl.id, false);
                                showToast(`Plantilla ${tpl.codigo} archivada.`);
                              },
                            });
                            return;
                          }
                          toggleTemplateActive(tpl.id, true);
                          showToast(`Plantilla ${tpl.codigo} activada.`);
                        }}
                        className={`px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                          tpl.activa
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {tpl.activa ? 'Activa' : 'Archivada'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Vista Administrador: Institución, usuarios, cursos y asignaturas */}
        {isAdmin && (
          <>
            <section
              aria-label="Ficha de la institución"
              className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-mono-sm px-2 py-0.5 rounded bg-light-surface-container-low text-light-primary">
                    {activeInstitution.codigo}
                  </span>
                  <h2 className="font-title text-title-lg text-light-on-surface">{activeInstitution.nombre}</h2>
                  <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                    {activeInstitution.estado}
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {activeInstitution.ciudad} · {activeInstitution.etapas} · Curso {activeInstitution.anioAcademico} · ID: {activeInstitution.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setInstNombre(activeInstitution.nombre);
                  setInstCodigo(activeInstitution.codigo);
                  setInstCiudad(activeInstitution.ciudad);
                  setInstEtapas(activeInstitution.etapas);
                  setInstAnio(activeInstitution.anioAcademico);
                  instDialogRef.current?.showModal();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low self-start sm:self-auto"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span>
                <span>Editar institución</span>
              </button>
            </section>

            {/* Gestión de usuarios y roles */}
            <section
              id="usuarios"
              className="scroll-mt-6 bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-4"
            >
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-title text-title-lg text-light-on-surface">
                    Gestión de usuarios y roles
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Asigna permisos de Docente, Coordinador o Administrador y controla el estado de acceso.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    userDialogRef.current?.showModal();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-tertiary"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">person_add</span>
                  <span>Añadir usuario</span>
                </button>
              </header>

              {managedUsers.length === 0 ? (
                <p className="p-4 rounded border border-light-outline-variant/50 font-body text-body-sm text-light-on-surface-variant">
                  No hay usuarios registrados en la institución.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-body-sm">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant/60">
                      <tr>
                        <th className="px-3 py-2 font-label text-label-md text-light-on-surface-variant">Usuario</th>
                        <th className="px-3 py-2 font-label text-label-md text-light-on-surface-variant">Departamento</th>
                        <th className="px-3 py-2 font-label text-label-md text-light-on-surface-variant">Rol asignado</th>
                        <th className="px-3 py-2 font-label text-label-md text-light-on-surface-variant text-right">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/40">
                      {managedUsers.map((u) => {
                        const isSelf = u.uid === user.uid;
                        return (
                          <tr key={u.uid}>
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-light-on-surface">{u.displayName}</p>
                              {u.email && (
                                <p className="font-body text-body-sm text-light-on-surface-variant">{u.email}</p>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-light-on-surface-variant">{u.departmentOrRole}</td>
                            <td className="px-3 py-2.5">
                              <select
                                aria-label={`Rol de ${u.displayName}`}
                                value={u.role}
                                disabled={isSelf}
                                onChange={(e) => {
                                  const nextRole = e.target.value as UserRole;
                                  if (nextRole === u.role) return;
                                  openConfirm({
                                    title: '¿Cambiar rol de usuario?',
                                    description: `Se cambiará el rol de ${u.displayName} de ${ROLE_LABELS[u.role]} a ${ROLE_LABELS[nextRole]}.`,
                                    confirmLabel: 'Confirmar cambio de rol',
                                    onConfirm: () => {
                                      updateManagedUserRole(u.uid, nextRole);
                                      showToast(`Rol de ${u.displayName} actualizado a ${ROLE_LABELS[nextRole]}.`);
                                    },
                                  });
                                }}
                                className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1 font-label text-label-sm disabled:opacity-60"
                              >
                                <option value="docente">Docente</option>
                                <option value="coordinador">Coordinador</option>
                                <option value="administrador">Administrador</option>
                              </select>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => {
                                  if (u.active) {
                                    openConfirm({
                                      title: '¿Suspender acceso del usuario?',
                                      description: `${u.displayName} perderá el acceso activo en la plataforma institucional hasta que sea reactivado.`,
                                      confirmLabel: 'Suspender usuario',
                                      onConfirm: () => {
                                        toggleManagedUserActive(u.uid, false);
                                        showToast(`${u.displayName} suspendido.`);
                                      },
                                    });
                                    return;
                                  }
                                  toggleManagedUserActive(u.uid, true);
                                  showToast(`${u.displayName} activado.`);
                                }}
                                className={`px-2.5 py-1 rounded-full font-label text-label-sm disabled:opacity-60 ${
                                  u.active
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-light-error-container text-light-on-error-container'
                                }`}
                              >
                                {u.active ? 'Activo' : 'Suspendido'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Gestión de cursos y asignaturas */}
            <section
              id="cursos-admin"
              className="scroll-mt-6 bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-6"
            >
              <div className="flex flex-col gap-4">
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-title-lg text-light-on-surface">Gestión de cursos y grupos</h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Configura los cursos habilitados para planificaciones, evaluaciones y asignaciones docentes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      courseDialogRef.current?.showModal();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                    <span>Añadir curso</span>
                  </button>
                </header>

                {courses.length === 0 ? (
                  <p className="p-4 rounded border border-light-outline-variant/50 font-body text-body-sm text-light-on-surface-variant">
                    No hay cursos configurados en el catálogo.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {courses.map((c) => (
                      <article
                        key={c.id}
                        className="p-4 rounded-md border border-light-outline-variant/70 bg-light-surface-container-low/40 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-title text-title-md text-light-on-surface">{c.nombre}</h3>
                            <span
                              className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                                c.active
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-light-surface-container text-light-on-surface-variant'
                              }`}
                            >
                              {c.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">{c.etapa}</p>
                          <p className="font-body text-body-sm text-light-on-surface-variant">{c.grupo}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (c.active) {
                              openConfirm({
                                title: '¿Desactivar curso institucional?',
                                description: `El curso «${c.nombre}» dejará de aparecer como activo en los formularios de creación.`,
                                confirmLabel: 'Desactivar curso',
                                onConfirm: () => {
                                  toggleCourseActive(c.id, false);
                                  showToast(`Curso «${c.nombre}» desactivado.`);
                                },
                              });
                              return;
                            }
                            toggleCourseActive(c.id, true);
                            showToast(`Curso «${c.nombre}» habilitado.`);
                          }}
                          className="self-start font-label text-label-sm text-light-primary hover:underline"
                        >
                          {c.active ? 'Desactivar curso' : 'Reactivar curso'}
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-5 border-t border-light-outline-variant/40 flex flex-col gap-4">
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-title-lg text-light-on-surface">Catálogo de asignaturas</h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Materias curriculares activas asociadas a departamentos y etapas del centro.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      subjectDialogRef.current?.showModal();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                    <span>Añadir asignatura</span>
                  </button>
                </header>

                {subjects.length === 0 ? (
                  <p className="p-4 rounded border border-light-outline-variant/50 font-body text-body-sm text-light-on-surface-variant">
                    No hay asignaturas registradas en el catálogo.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {subjects.map((s) => (
                      <article
                        key={s.id}
                        className="p-4 rounded-md border border-light-outline-variant/70 bg-light-surface-container-low/40 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-mono-sm text-light-primary">{s.codigo}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                                s.active
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-light-surface-container text-light-on-surface-variant'
                              }`}
                            >
                              {s.estado}
                            </span>
                          </div>
                          <h3 className="font-title text-title-md text-light-on-surface mt-1">{s.nombre}</h3>
                          <p className="font-body text-body-sm text-light-on-surface-variant">{s.departamento}</p>
                          <p className="font-body text-body-sm text-light-on-surface-variant">{s.etapa}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (s.active) {
                              openConfirm({
                                title: '¿Desactivar asignatura?',
                                description: `La asignatura «${s.nombre}» (${s.codigo}) dejará de mostrarse como activa.`,
                                confirmLabel: 'Desactivar asignatura',
                                onConfirm: () => {
                                  toggleSubjectActive(s.id, false);
                                  showToast(`Asignatura «${s.nombre}» desactivada.`);
                                },
                              });
                              return;
                            }
                            toggleSubjectActive(s.id, true);
                            showToast(`Asignatura «${s.nombre}» activada.`);
                          }}
                          className="self-start font-label text-label-sm text-light-primary hover:underline"
                        >
                          {s.active ? 'Desactivar asignatura' : 'Reactivar asignatura'}
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {/* Registro de auditoría, comentarios de revisión e historial de versiones */}
        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant/60 pb-3">
            <h2 className="font-title text-title-lg text-light-on-surface">
              Trazabilidad institucional y control de versiones
            </h2>
            <div role="tablist" aria-label="Registros de trazabilidad" className="flex flex-wrap gap-1">
              <button
                type="button"
                role="tab"
                id="coord-history-tab-auditoria"
                aria-controls="coord-history-tabpanel"
                aria-selected={historyTab === 'auditoria'}
                onClick={() => setHistoryTab('auditoria')}
                className={`px-3 py-1.5 rounded font-label text-label-md ${
                  historyTab === 'auditoria'
                    ? 'bg-light-primary-container text-light-on-primary-container'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                Auditoría ({auditLog.length})
              </button>
              <button
                type="button"
                role="tab"
                id="coord-history-tab-comentarios"
                aria-controls="coord-history-tabpanel"
                aria-selected={historyTab === 'comentarios'}
                onClick={() => setHistoryTab('comentarios')}
                className={`px-3 py-1.5 rounded font-label text-label-md ${
                  historyTab === 'comentarios'
                    ? 'bg-light-primary-container text-light-on-primary-container'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                Comentarios de revisión ({persistedReviewComments.length})
              </button>
              <button
                type="button"
                role="tab"
                id="coord-history-tab-versiones"
                aria-controls="coord-history-tabpanel"
                aria-selected={historyTab === 'versiones'}
                onClick={() => setHistoryTab('versiones')}
                className={`px-3 py-1.5 rounded font-label text-label-md ${
                  historyTab === 'versiones'
                    ? 'bg-light-primary-container text-light-on-primary-container'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                Historial de versiones ({versionHistory.length})
              </button>
            </div>
          </div>

          <div
            id="coord-history-tabpanel"
            role="tabpanel"
            aria-labelledby={`coord-history-tab-${historyTab}`}
          >
            {historyTab === 'auditoria' && (
              auditLog.length === 0 ? (
                <p className="py-4 font-body text-body-sm text-light-on-surface-variant">
                  Sin eventos de auditoría registrados todavía.
                </p>
              ) : (
                <ul className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                  {auditLog.map((entry) => (
                    <li key={entry.id} className="py-2.5 flex items-start justify-between gap-3">
                      <span>
                        <strong>{entry.actor}</strong> {entry.accion}
                      </span>
                      <span className="text-light-on-surface-variant tabular-nums shrink-0">{entry.fecha}</span>
                    </li>
                  ))}
                </ul>
              )
            )}

            {historyTab === 'comentarios' && (
              persistedReviewComments.length === 0 ? (
                <p className="py-4 font-body text-body-sm text-light-on-surface-variant">
                  Sin comentarios de revisión registrados todavía.
                </p>
              ) : (
                <ul className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                  {persistedReviewComments.map((c) => (
                    <li key={c.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-light-on-surface">
                          <strong>{c.autor}</strong> en <span className="font-medium">{c.targetTitle}</span>:{' '}
                          «{c.texto}»
                        </p>
                        <p className="font-mono text-mono-sm text-light-on-surface-variant">
                          {c.id} · Acción: {c.accion} · Estado: {c.estado}
                        </p>
                      </div>
                      <span className="text-light-on-surface-variant tabular-nums shrink-0">{c.fecha}</span>
                    </li>
                  ))}
                </ul>
              )
            )}

            {historyTab === 'versiones' && (
              versionHistory.length === 0 ? (
                <p className="py-4 font-body text-body-sm text-light-on-surface-variant">
                  Sin versiones registradas en el historial todavía.
                </p>
              ) : (
                <ul className="divide-y divide-light-outline-variant/40 font-body text-body-sm">
                  {versionHistory.slice(0, 20).map((v) => (
                    <li key={v.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-light-on-surface">
                          <span className="font-mono text-mono-sm text-light-primary mr-1.5">v{v.versionNumber}</span>
                          <strong>{v.entityTitle}</strong> ({v.entityType}) — {v.changeSummary}
                        </p>
                        <p className="font-mono text-mono-sm text-light-on-surface-variant">
                          Autor: {v.authorName} · Estado: {v.estado} · ID: {v.entityId}
                        </p>
                      </div>
                      <span className="text-light-on-surface-variant tabular-nums shrink-0">{v.updatedAtLabel}</span>
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        </section>
      </div>

      {/* Modal Añadir usuario */}
      <dialog
        ref={userDialogRef}
        aria-modal="true"
        aria-labelledby="coord-user-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-user-dialog-title" className="font-title text-title-lg text-light-on-surface mb-3">
          Añadir usuario institucional
        </h2>
        <form onSubmit={handleAddUser} className="flex flex-col gap-4">
          {modalError && (
            <p role="alert" className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded">
              {modalError}
            </p>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Nombre completo</span>
            <input
              type="text"
              required
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Ej.: Prof. Marta Díaz"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Correo institucional</span>
            <input
              type="email"
              required
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="marta.diaz@colegiosanmarcos.edu.es"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Departamento / Cursos</span>
            <input
              type="text"
              required
              value={newUserDept}
              onChange={(e) => setNewUserDept(e.target.value)}
              placeholder="Ej.: Física y Química · 3.º y 4.º ESO"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Rol asignado</span>
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as UserRole)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            >
              <option value="docente">Docente</option>
              <option value="coordinador">Coordinador</option>
              <option value="administrador">Administrador</option>
            </select>
          </label>
          <footer className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => userDialogRef.current?.close()}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Guardar usuario
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Añadir curso */}
      <dialog
        ref={courseDialogRef}
        aria-modal="true"
        aria-labelledby="coord-course-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-course-dialog-title" className="font-title text-title-lg text-light-on-surface mb-3">
          Añadir curso institucional
        </h2>
        <form onSubmit={handleAddCourse} className="flex flex-col gap-4">
          {modalError && (
            <p role="alert" className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded">
              {modalError}
            </p>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Nombre del curso</span>
            <input
              type="text"
              required
              value={newCourseName}
              onChange={(e) => setNewCourseName(e.target.value)}
              placeholder="Ej.: 4.º ESO B"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Etapa educativa</span>
            <select
              value={newCourseStage}
              onChange={(e) => setNewCourseStage(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            >
              <option>Educación Secundaria Obligatoria</option>
              <option>Bachillerato</option>
              <option>Formación Profesional Básica</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Grupo / detalle</span>
            <input
              type="text"
              required
              value={newCourseGroup}
              onChange={(e) => setNewCourseGroup(e.target.value)}
              placeholder="Ej.: Grupo B · 25 alumnos"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <footer className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => courseDialogRef.current?.close()}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Crear curso
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Subir documento de referencia */}
      <dialog
        ref={docDialogRef}
        aria-modal="true"
        aria-labelledby="coord-doc-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-lg w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-doc-dialog-title" className="font-title text-title-lg text-light-on-surface mb-3">
          Cargar documento de referencia
        </h2>
        <form onSubmit={handleUploadDoc} className="flex flex-col gap-4">
          {modalError && (
            <p role="alert" className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded">
              {modalError}
            </p>
          )}
          <input
            ref={docFileInputRef}
            type="file"
            accept=".txt,.md,.csv,.html,.htm,.docx,.pdf"
            onChange={(e) => {
              void handleDocFileSelect(e.target.files?.[0]);
              e.currentTarget.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={isExtractingDoc}
            onClick={() => docFileInputRef.current?.click()}
            className="rounded-md border-2 border-dashed border-light-outline-variant bg-light-surface-container-low/60 p-4 flex flex-col items-center text-center gap-1 hover:border-light-primary disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[24px] text-light-primary ${
                isExtractingDoc ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            >
              {isExtractingDoc ? 'progress_activity' : 'upload_file'}
            </span>
            <span className="font-body text-body-sm text-light-on-surface">
              {isExtractingDoc
                ? 'Extrayendo resumen del archivo...'
                : docFileName
                ? `Archivo seleccionado: ${docFileName}`
                : 'Seleccionar archivo (.txt, .md, .csv, .html, .docx, .pdf) opcional'}
            </span>
          </button>

          {docExtractError && (
            <p className="font-body text-body-sm text-light-error">{docExtractError}</p>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Título del documento</span>
            <input
              type="text"
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Ej.: Orientaciones metodológicas del centro 2026-2027"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Ámbito / Etapa</span>
            <select
              value={docCourse}
              onChange={(e) => setDocCourse(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            >
              <option>Toda la ESO</option>
              <option>Bachillerato</option>
              <option>Formación Profesional Básica</option>
              <option>Centro completo</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Resumen de criterios de referencia
            </span>
            <textarea
              rows={3}
              value={docSummary}
              onChange={(e) => setDocSummary(e.target.value)}
              placeholder="Resumen breve de las pautas internas que deben considerarse al generar materiales..."
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-sm"
            />
          </label>
          <footer className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => docDialogRef.current?.close()}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Publicar documento
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Crear regla escrita */}
      <dialog
        ref={ruleDialogRef}
        aria-modal="true"
        aria-labelledby="coord-rule-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-rule-dialog-title" className="font-title text-title-lg text-light-on-surface mb-3">
          Crear regla escrita
        </h2>
        <form onSubmit={handleCreateRule} className="flex flex-col gap-4">
          {modalError && (
            <p role="alert" className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded">
              {modalError}
            </p>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Nombre de la regla</span>
            <input
              type="text"
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Ej.: Cierre reflexivo obligatorio en sesiones"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Descripción / requisito</span>
            <textarea
              rows={3}
              required
              value={ruleDesc}
              onChange={(e) => setRuleDesc(e.target.value)}
              placeholder="Describe el criterio pedagógico que debe aplicarse cuando esta regla esté activa..."
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Ámbito de aplicación</span>
            <select
              value={ruleScope}
              onChange={(e) => setRuleScope(e.target.value as RuleScope)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            >
              <option value="general">General (todos los recursos)</option>
              <option value="planificacion">Solo planificaciones</option>
              <option value="evaluacion">Solo evaluaciones</option>
              <option value="material">Solo adaptación de materiales</option>
            </select>
          </label>
          <label className="flex items-center gap-2.5 font-body text-body-sm text-light-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={ruleRequiresReview}
              onChange={(e) => setRuleRequiresReview(e.target.checked)}
              className="rounded text-light-primary focus:ring-light-primary"
            />
            <span>Marcar para revisión humana obligatoria al generar</span>
          </label>
          <footer className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => ruleDialogRef.current?.close()}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Guardar regla
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Editar institución */}
      <dialog
        ref={instDialogRef}
        aria-modal="true"
        aria-labelledby="coord-inst-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-inst-dialog-title" className="font-title text-title-lg text-light-on-surface mb-3">
          Editar ficha institucional
        </h2>
        <form onSubmit={handleSaveInstitution} className="flex flex-col gap-4">
          {modalError && (
            <p role="alert" className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded">
              {modalError}
            </p>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Nombre del centro</span>
            <input
              type="text"
              required
              value={instNombre}
              onChange={(e) => setInstNombre(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Código</span>
              <input
                type="text"
                required
                value={instCodigo}
                onChange={(e) => setInstCodigo(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Año académico</span>
              <input
                type="text"
                required
                value={instAnio}
                onChange={(e) => setInstAnio(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Ciudad</span>
            <input
              type="text"
              required
              value={instCiudad}
              onChange={(e) => setInstCiudad(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Etapas educativas</span>
            <input
              type="text"
              required
              value={instEtapas}
              onChange={(e) => setInstEtapas(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <footer className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => instDialogRef.current?.close()}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Guardar cambios
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Añadir asignatura */}
      <dialog
        ref={subjectDialogRef}
        aria-modal="true"
        aria-labelledby="coord-subject-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-subject-dialog-title" className="font-title text-title-lg text-light-on-surface mb-3">
          Añadir asignatura oficial
        </h2>
        <form onSubmit={handleAddSubject} className="flex flex-col gap-4">
          {modalError && (
            <p role="alert" className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded">
              {modalError}
            </p>
          )}
          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Código</span>
              <input
                type="text"
                required
                value={newSubjCode}
                onChange={(e) => setNewSubjCode(e.target.value)}
                placeholder="HIS-ESO"
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-sm"
              />
            </label>
            <label className="col-span-2 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Nombre</span>
              <input
                type="text"
                required
                value={newSubjName}
                onChange={(e) => setNewSubjName(e.target.value)}
                placeholder="Geografía e Historia"
                className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Departamento</span>
            <input
              type="text"
              required
              value={newSubjDept}
              onChange={(e) => setNewSubjDept(e.target.value)}
              placeholder="Ciencias Sociales"
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Etapa</span>
            <select
              value={newSubjStage}
              onChange={(e) => setNewSubjStage(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            >
              <option>Educación Secundaria Obligatoria</option>
              <option>Bachillerato</option>
              <option>Formación Profesional Básica</option>
            </select>
          </label>
          <footer className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => subjectDialogRef.current?.close()}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Guardar asignatura
            </button>
          </footer>
        </form>
      </dialog>

      {/* Modal Crear plantilla aprobada */}
      <dialog
        ref={templateDialogRef}
        aria-modal="true"
        aria-labelledby="coord-template-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-template-dialog-title" className="font-title text-title-lg text-light-on-surface mb-3">
          Crear plantilla aprobada
        </h2>
        <form onSubmit={handleCreateTemplate} className="flex flex-col gap-4">
          {modalError && (
            <p role="alert" className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded">
              {modalError}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Código</span>
              <input
                type="text"
                required
                value={tplCode}
                onChange={(e) => setTplCode(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">Tipo de recurso</span>
              <select
                value={tplTipoRecurso}
                onChange={(e) => setTplTipoRecurso(e.target.value as TemplateEntry['tipoRecurso'])}
                className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
              >
                <option value="planificacion">Planificación</option>
                <option value="evaluacion">Evaluación</option>
                <option value="general">General</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Nombre de la plantilla</span>
            <input
              type="text"
              required
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Etapa</span>
            <input
              type="text"
              required
              value={tplStage}
              onChange={(e) => setTplStage(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">Formato asociado</span>
            <textarea
              rows={2}
              value={tplFormat}
              onChange={(e) => setTplFormat(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface">
              Campos obligatorios (separados por comas)
            </span>
            <input
              type="text"
              value={tplFieldsRaw}
              onChange={(e) => setTplFieldsRaw(e.target.value)}
              className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-sm"
            />
          </label>
          <footer className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => templateDialogRef.current?.close()}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Aprobar y activar
            </button>
          </footer>
        </form>
      </dialog>

      {/* Confirmación antes de desactivar, archivar o cambiar rol */}
      <dialog
        ref={confirmDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="coord-confirm-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <h2 id="coord-confirm-title" className="font-title text-title-lg text-light-on-surface mb-2">
          {confirmAction?.title || 'Confirmar acción'}
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant mb-5">
          {confirmAction?.description}
        </p>
        <footer className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              confirmDialogRef.current?.close();
              setConfirmAction(null);
            }}
            className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              confirmAction?.onConfirm();
              confirmDialogRef.current?.close();
              setConfirmAction(null);
            }}
            className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg"
          >
            {confirmAction?.confirmLabel || 'Confirmar'}
          </button>
        </footer>
      </dialog>
    </AppShell>
  );
};
