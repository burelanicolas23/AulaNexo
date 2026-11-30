import React, { useEffect, useMemo, useRef, useState } from 'react';
import { canEditOwnMaterial, canReviewMaterials } from '../auth/rbac';
import { AppShell } from '../components/AppShell';
import { CoordinatorReviewPanel } from '../components/CoordinatorReviewPanel';
import { InstitutionalRulesComplianceCard } from '../components/InstitutionalRulesComplianceCard';
import { RecordMetadataPanel } from '../components/RecordMetadataPanel';
import { SectionFlagBanner } from '../components/SectionFlagBanner';
import { StatusBadge } from '../components/StatusBadge';
import { useAulaNexo } from '../context/AulaNexoContext';
import { auth } from '../firebase';
import { AdaptedMaterial, AdaptedSection, SectionCorrectionFlag } from '../types';
import {
  buildActiveRulesSnapshot,
  evaluateMaterialCompliance,
  INSTITUTIONAL_RULES_DISCLAIMER,
} from '../utils/institutionalRulesCompliance';
import {
  formatSectionsAsPlainText,
  MATERIAL_ADAPTATION_TYPES,
  normalizeAdaptationType,
  parsePlainTextToSections,
  validateGeneratedAdaptationOutput,
  validateMaterialAdaptationInput,
} from '../utils/materialAdaptationValidation';
import { scanTextsForStudentPii } from '../utils/piiValidation';
import {
  getSectionFlag,
  isPendingReviewStatus,
  isReturnedForChangesStatus,
  MATERIAL_REVIEW_SECTIONS,
  sanitizeSectionFlags,
  toggleSectionFlag,
} from '../utils/reviewWorkflow';

const READING_LEVEL_PRESETS = [
  '8-10 años · Lectura inicial (Primaria)',
  '10-12 años · Primaria alta (5.º-6.º)',
  '12-13 años · 1.º ESO',
  '13-14 años · 2.º ESO (Nivel medio)',
  '14-16 años · 3.º-4.º ESO',
  '16-18 años · Bachillerato / Avanzado',
  'Lectura fácil · Comprensión guiada',
];

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export const MaterialAdapterScreen: React.FC = () => {
  const {
    user,
    effectiveRole,
    courses,
    subjects,
    institutionalRules,
    rulesConfig,
    templates,
    referenceDocuments,
    activeAdaptation,
    saveAdaptation,
    submitAdaptationForReview,
    archiveAdaptation,
    commentReview,
  } = useAulaNexo();

  const snapshot = useMemo(
    () =>
      buildActiveRulesSnapshot({
        institutionalRules,
        rulesConfig,
        templates,
        referenceDocuments,
        target: 'material',
      }),
    [institutionalRules, rulesConfig, templates, referenceDocuments]
  );

  const displayedCompliance = useMemo(() => {
    if (activeAdaptation.reglasConsideradas !== undefined) {
      return {
        reglasConsideradas: activeAdaptation.reglasConsideradas,
        requisitosRevision: activeAdaptation.requisitosRevision || [],
      };
    }
    return evaluateMaterialCompliance(activeAdaptation, snapshot);
  }, [activeAdaptation, snapshot]);

  const activeCourses = courses.filter((c) => c.active);
  const activeSubjects = subjects.filter((s) => s.active);

  const [archivoNombre, setArchivoNombre] = useState(activeAdaptation.archivoNombre);
  const [curso, setCurso] = useState(activeAdaptation.curso || activeCourses[0]?.nombre || '2.º ESO');
  const [asignatura, setAsignatura] = useState(
    activeAdaptation.asignatura || activeSubjects[0]?.nombre || 'Biología y Geología'
  );
  const [textoOriginal, setTextoOriginal] = useState(activeAdaptation.textoOriginal);
  const [tipoAdaptacion, setTipoAdaptacion] = useState(
    normalizeAdaptationType(activeAdaptation.tipoAdaptacion)
  );
  const [edadONivelLectura, setEdadONivelLectura] = useState(
    activeAdaptation.edadONivelLectura || '13-14 años · 2.º ESO (Nivel medio)'
  );
  const [instruccionesPersonalizadas, setInstruccionesPersonalizadas] = useState(
    activeAdaptation.instruccionesPersonalizadas || ''
  );

  const [seccionesAdaptadas, setSeccionesAdaptadas] = useState<AdaptedSection[]>(
    activeAdaptation.seccionesAdaptadas
  );
  const [textoAdaptado, setTextoAdaptado] = useState(
    activeAdaptation.textoAdaptado || formatSectionsAsPlainText(activeAdaptation.seccionesAdaptadas)
  );
  const [etiquetaCorta, setEtiquetaCorta] = useState(activeAdaptation.etiquetaCorta);
  const [tituloAdaptado, setTituloAdaptado] = useState(activeAdaptation.titulo);
  const [notaDocente, setNotaDocente] = useState(activeAdaptation.notaDocente);

  const [isEditingAdapted, setIsEditingAdapted] = useState(false);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [hasGeneratedOnce, setHasGeneratedOnce] = useState(
    activeAdaptation.seccionesAdaptadas.length > 0
  );
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const [draftFlags, setDraftFlags] = useState<SectionCorrectionFlag[]>(() =>
    sanitizeSectionFlags(activeAdaptation.seccionesPorCorregir)
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const archiveDialogRef = useRef<HTMLDialogElement>(null);
  const runLockRef = useRef(false);
  const actionLockRef = useRef(false);

  useEffect(() => {
    setArchivoNombre(activeAdaptation.archivoNombre);
    setCurso(activeAdaptation.curso || '2.º ESO');
    setAsignatura(activeAdaptation.asignatura || 'Biología y Geología');
    setTextoOriginal(activeAdaptation.textoOriginal);
    setTipoAdaptacion(normalizeAdaptationType(activeAdaptation.tipoAdaptacion));
    setEdadONivelLectura(
      activeAdaptation.edadONivelLectura || `${activeAdaptation.curso || '2.º ESO'} (Nivel medio)`
    );
    setInstruccionesPersonalizadas(activeAdaptation.instruccionesPersonalizadas || '');
    setSeccionesAdaptadas(activeAdaptation.seccionesAdaptadas);
    setTextoAdaptado(
      activeAdaptation.textoAdaptado || formatSectionsAsPlainText(activeAdaptation.seccionesAdaptadas)
    );
    setEtiquetaCorta(activeAdaptation.etiquetaCorta);
    setTituloAdaptado(activeAdaptation.titulo);
    setNotaDocente(activeAdaptation.notaDocente);
    setDraftFlags(sanitizeSectionFlags(activeAdaptation.seccionesPorCorregir));
    setIsEditingAdapted(false);
    setHasGeneratedOnce(activeAdaptation.seccionesAdaptadas.length > 0);
  }, [activeAdaptation]);

  const isTeacher = effectiveRole === 'docente';
  const isCoordinatorReviewer = canReviewMaterials(effectiveRole);
  const isEditable = canEditOwnMaterial(
    effectiveRole,
    user.uid,
    user.name,
    activeAdaptation.ownerUid,
    activeAdaptation.autor,
    activeAdaptation.estado
  );

  const isReadingSupportMode =
    tipoAdaptacion.toLowerCase().includes('dificultades de lectura') ||
    tipoAdaptacion.toLowerCase().includes('dislexia');

  const handleFileChange = async (file: File | undefined) => {
    if (!file || !isTeacher) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('El archivo supera el límite de 10 MB permitido.');
      setErrorDetails([]);
      return;
    }

    const lower = file.name.toLowerCase();
    const isPlainText =
      file.type.startsWith('text/plain') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md') ||
      lower.endsWith('.csv');
    const isHtml = file.type === 'text/html' || lower.endsWith('.html') || lower.endsWith('.htm');
    const isDocxOrPdf = lower.endsWith('.docx') || lower.endsWith('.pdf');

    if (!isPlainText && !isHtml && !isDocxOrPdf) {
      setErrorMsg(
        'Formato no compatible. Selecciona un archivo .txt, .md, .csv, .html, .docx o .pdf.'
      );
      setErrorDetails([]);
      return;
    }

    setErrorMsg(null);
    setErrorDetails([]);
    setSavedToast(null);
    setArchivoNombre(file.name);

    try {
      if (isPlainText) {
        const content = (await file.text()).trim();
        if (!content) {
          setErrorMsg('El archivo seleccionado está vacío. Pega el texto directamente.');
          return;
        }
        setTextoOriginal(content);
        setSavedToast(`Texto cargado desde "${file.name}".`);
        return;
      }

      if (isHtml) {
        const rawHtml = await file.text();
        const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
        const extracted = (doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
        if (!extracted) {
          setErrorMsg('No se encontró texto legible dentro del archivo HTML.');
          return;
        }
        setTextoOriginal(extracted);
        setSavedToast(`Texto extraído desde "${file.name}".`);
        return;
      }

      // Extract .docx or .pdf via authenticated server endpoint
      setIsExtractingFile(true);
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setErrorMsg('Tu sesión no está activa. Inicia sesión de nuevo para cargar el documento.');
        setIsExtractingFile(false);
        return;
      }

      const base64Data = arrayBufferToBase64(await file.arrayBuffer());
      const res = await fetch('/api/materials/extract-file', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          base64Data,
        }),
      });

      const payload = (await res.json().catch(() => null)) as {
        text?: string;
        error?: string;
      } | null;

      if (!res.ok || !payload?.text) {
        setErrorMsg(
          payload?.error ||
            'No se pudo extraer automáticamente el texto del documento. Puedes pegarlo manualmente en el cuadro de texto.'
        );
        setIsExtractingFile(false);
        return;
      }

      setTextoOriginal(payload.text);
      setSavedToast(`Documento "${file.name}" cargado y listo para adaptar.`);
      setIsExtractingFile(false);
    } catch {
      setErrorMsg(
        'Ocurrió un error al leer el archivo. Comprueba el archivo o pega el contenido directamente.'
      );
      setIsExtractingFile(false);
    }
  };

  const runAdaptation = async () => {
    if (!isTeacher || runLockRef.current || isGenerating) return;
    setSavedToast(null);
    setErrorMsg(null);
    setErrorDetails([]);

    const inputCheck = validateMaterialAdaptationInput({
      textoOriginal,
      tipoAdaptacion,
      edadONivelLectura,
      instruccionesPersonalizadas,
      curso,
      asignatura,
      archivoNombre,
      reglasInstitucionales: snapshot.reglasActivas.map((r) => `${r.nombre}: ${r.descripcion}`),
      documentosReferencia: snapshot.documentosReferencia.map((d) => ({
        titulo: d.titulo,
        curso: d.curso,
        resumen: d.resumen,
      })),
    });

    if (!inputCheck.valid) {
      setErrorMsg(inputCheck.error);
      return;
    }

    runLockRef.current = true;
    setIsGenerating(true);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setErrorMsg(
          'Tu sesión institucional no está activa. Vuelve a iniciar sesión para adaptar materiales.'
        );
        setIsGenerating(false);
        return;
      }

      const response = await fetch('/api/materials/adapt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(inputCheck.data),
      });

      const data = (await response.json().catch(() => null)) as {
        adaptation?: unknown;
        error?: string;
        missingFields?: string[];
        invalidFields?: string[];
      } | null;

      if (!response.ok) {
        const details: string[] = [];
        if (Array.isArray(data?.missingFields) && data.missingFields.length > 0) {
          details.push(`Secciones faltantes: ${data.missingFields.join(', ')}`);
        }
        if (Array.isArray(data?.invalidFields) && data.invalidFields.length > 0) {
          details.push(`Elementos incompletos: ${data.invalidFields.join(', ')}`);
        }
        setErrorDetails(details);
        setErrorMsg(
          data?.error ||
            'No se pudo generar la adaptación desde Gemini. Conservamos tu texto y parámetros para que puedas reintentar.'
        );
        setIsGenerating(false);
        return;
      }

      const validated = validateGeneratedAdaptationOutput(data?.adaptation);
      if (!validated.valid) {
        const details: string[] = [];
        if (validated.missingFields.length > 0) {
          details.push(`Secciones faltantes: ${validated.missingFields.join(', ')}`);
        }
        if (validated.invalidFields.length > 0) {
          details.push(`Elementos incompletos: ${validated.invalidFields.join(', ')}`);
        }
        setErrorDetails(details);
        setErrorMsg(validated.error);
        setIsGenerating(false);
        return;
      }

      const adapted = validated.data;
      const unifiedText = formatSectionsAsPlainText(adapted.secciones);

      setSeccionesAdaptadas(adapted.secciones);
      setTextoAdaptado(unifiedText);
      setEtiquetaCorta(adapted.etiquetaCorta);
      setTituloAdaptado(adapted.tituloSugerido);
      setNotaDocente(adapted.notaDocente);
      setIsEditingAdapted(false);
      setHasGeneratedOnce(true);

      const baseSaved: AdaptedMaterial = {
        id: `mat-${Date.now()}`,
        institutionId: user.institutionId || activeAdaptation.institutionId || 'inst-san-marcos',
        authorUid: user.uid,
        authorName: user.name,
        titulo: adapted.tituloSugerido,
        archivoNombre: archivoNombre || 'texto_pegado.txt',
        curso,
        asignatura,
        tipoAdaptacion: inputCheck.data.tipoAdaptacion,
        edadONivelLectura: inputCheck.data.edadONivelLectura,
        instruccionesPersonalizadas: inputCheck.data.instruccionesPersonalizadas,
        etiquetaCorta: adapted.etiquetaCorta,
        textoOriginal: inputCheck.data.textoOriginal,
        textoAdaptado: unifiedText,
        seccionesAdaptadas: adapted.secciones,
        notaDocente: adapted.notaDocente,
        estado: 'Borrador',
        autor: user.name,
        ownerUid: user.uid,
        createdAtLabel: 'Hoy',
        actualizado: 'Ahora mismo',
        historialBasico: [
          {
            fecha: 'Hoy',
            autor: user.name,
            accion: `Adaptación generada con Gemini (${inputCheck.data.tipoAdaptacion} · ${inputCheck.data.edadONivelLectura})`,
          },
        ],
      };

      const { reglasConsideradas, requisitosRevision } = evaluateMaterialCompliance(
        baseSaved,
        snapshot
      );
      const saved: AdaptedMaterial = {
        ...baseSaved,
        reglasConsideradas,
        requisitosRevision,
      };

      saveAdaptation(saved);
      setSavedToast('Adaptación generada con Gemini y guardada como borrador para tu revisión docente.');
    } catch {
      setErrorMsg(
        'No se pudo conectar con el servicio de adaptación. Comprueba tu conexión y vuelve a intentarlo.'
      );
    } finally {
      runLockRef.current = false;
      setIsGenerating(false);
    }
  };

  const syncEditedTextToSections = (rawText: string) => {
    setTextoAdaptado(rawText);
    const parsed = parsePlainTextToSections(rawText, tituloAdaptado || 'Sección adaptada');
    if (parsed.length > 0) {
      setSeccionesAdaptadas(parsed);
    }
  };

  const buildValidatedEditedMaterial = (): AdaptedMaterial | null => {
    if (textoOriginal.trim().length < 15) {
      setErrorMsg('El texto de origen debe tener al menos 15 caracteres antes de guardar o enviar.');
      return null;
    }
    const syncedSections =
      textoAdaptado.trim().length > 0
        ? parsePlainTextToSections(textoAdaptado, tituloAdaptado || 'Texto adaptado')
        : seccionesAdaptadas;
    const finalAdaptedText = textoAdaptado.trim() || formatSectionsAsPlainText(syncedSections);
    if (!finalAdaptedText.trim() || syncedSections.length === 0) {
      setErrorMsg('Debe haber un contenido adaptado antes de guardar o enviar a revisión.');
      return null;
    }
    const piiError = scanTextsForStudentPii([
      tituloAdaptado,
      textoOriginal,
      finalAdaptedText,
      notaDocente,
      instruccionesPersonalizadas,
    ]);
    if (piiError) {
      setErrorMsg(piiError);
      return null;
    }
    setErrorMsg(null);
    setSeccionesAdaptadas(syncedSections);
    setIsEditingAdapted(false);

    return {
      ...activeAdaptation,
      titulo: tituloAdaptado.trim() || activeAdaptation.titulo,
      archivoNombre: archivoNombre || 'texto_pegado.txt',
      curso,
      asignatura,
      tipoAdaptacion,
      edadONivelLectura,
      instruccionesPersonalizadas,
      etiquetaCorta,
      textoOriginal,
      textoAdaptado: finalAdaptedText,
      seccionesAdaptadas: syncedSections,
      notaDocente,
      seccionesPorCorregir: draftFlags,
      estado: isPendingReviewStatus(activeAdaptation.estado)
        ? 'Pendiente de revisión'
        : isReturnedForChangesStatus(activeAdaptation.estado)
        ? 'Devuelto para cambios'
        : 'Borrador',
      autor: activeAdaptation.autor || user.name,
      ownerUid: activeAdaptation.ownerUid || user.uid,
      actualizado: 'Ahora mismo',
    };
  };

  const handleSaveCurrent = () => {
    if (!isEditable || actionLockRef.current) return;
    const built = buildValidatedEditedMaterial();
    if (!built) return;
    actionLockRef.current = true;
    try {
      saveAdaptation(built);
      setSavedToast('Cambios guardados en tu biblioteca docente.');
    } finally {
      window.setTimeout(() => {
        actionLockRef.current = false;
      }, 300);
    }
  };

  const handleCopyAdapted = async () => {
    const bodyText = textoAdaptado.trim() || formatSectionsAsPlainText(seccionesAdaptadas);
    if (!bodyText) {
      setErrorMsg('Todavía no hay texto adaptado para copiar.');
      return;
    }
    const copyPayload = tituloAdaptado.trim()
      ? `${tituloAdaptado.trim()}\n\n${bodyText}`
      : bodyText;
    try {
      await navigator.clipboard.writeText(copyPayload);
      setErrorMsg(null);
      setSavedToast('Texto adaptado copiado al portapapeles.');
    } catch {
      setErrorMsg('El navegador bloqueó el acceso al portapapeles. Selecciona el texto manualmente para copiarlo.');
    }
  };

  const handleSubmitReview = () => {
    if (!isEditable || actionLockRef.current) return;
    const built = buildValidatedEditedMaterial();
    if (!built) return;
    actionLockRef.current = true;
    try {
      submitAdaptationForReview(activeAdaptation.id, built);
      setSavedToast('Material adaptado enviado a Coordinación para revisión.');
    } finally {
      window.setTimeout(() => {
        actionLockRef.current = false;
      }, 300);
    }
  };

  const handleQuickToggleSection = (seccion: string) => {
    if (!isCoordinatorReviewer) return;
    const next = toggleSectionFlag(draftFlags, seccion, undefined, user.name, 'Hoy');
    const added = next.some((f) => f.seccion.toLowerCase() === seccion.toLowerCase());
    setDraftFlags(next);
    commentReview(
      activeAdaptation.id,
      added ? `Sección marcada para corregir: ${seccion}.` : `Marca retirada de: ${seccion}.`,
      next
    );
    setSavedToast(
      added ? `Sección «${seccion}» marcada para corregir.` : `Marca retirada de «${seccion}».`
    );
  };

  const sourceWordCount = textoOriginal.trim()
    ? textoOriginal.trim().split(/\s+/).length
    : 0;

  return (
    <AppShell
      mobileTitle="Adaptación de materiales"
      mobileBackTo={isTeacher ? 'dashboard' : 'library'}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <StatusBadge status={activeAdaptation.estado} />
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Autor: {activeAdaptation.autor}
              </span>
            </div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              Adaptar material didáctico
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Pega un texto o carga un documento compatible, elige el tipo de adaptación, la edad o nivel lector y añade instrucciones personalizadas.
            </p>
          </div>
          {isEditable && (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => archiveDialogRef.current?.showModal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant text-light-error hover:bg-light-error-container/40 font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">archive</span>
                <span>Archivar</span>
              </button>
              {!isPendingReviewStatus(activeAdaptation.estado) && (
                <button
                  type="button"
                  onClick={handleSubmitReview}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">send</span>
                  <span>
                    {isReturnedForChangesStatus(activeAdaptation.estado)
                      ? 'Reenviar a revisión'
                      : 'Enviar a revisión'}
                  </span>
                </button>
              )}
            </div>
          )}
        </header>

        {(isReturnedForChangesStatus(activeAdaptation.estado) || draftFlags.length > 0) && (
          <div
            role="alert"
            className="p-4 rounded-md bg-error-container/75 border border-error/40 text-on-error-container flex flex-col gap-2"
          >
            <div className="flex items-center gap-2 font-title text-title-sm">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                assignment_return
              </span>
              <span>
                {isReturnedForChangesStatus(activeAdaptation.estado)
                  ? `Devuelto para cambios · ${draftFlags.length} ${
                      draftFlags.length === 1 ? 'sección marcada' : 'secciones marcadas'
                    }`
                  : `Secciones marcadas por Coordinación (${draftFlags.length})`}
              </span>
            </div>
            {draftFlags.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {draftFlags.map((flag) => (
                  <li
                    key={flag.seccion}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-light-surface-container-lowest border border-error/30 font-label text-label-sm text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[14px] text-error" aria-hidden="true">
                      flag
                    </span>
                    <span>{flag.seccion}</span>
                    {flag.nota ? (
                      <span className="text-light-on-surface-variant font-body">· {flag.nota}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeAdaptation.reviewComment && (
          <div
            role="status"
            className="p-4 rounded-md bg-info-container/70 border border-info/30 text-on-info-container flex flex-col gap-1"
          >
            <div className="flex items-center gap-2 font-label text-label-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">rate_review</span>
              <span>
                Observaciones de Coordinación ({activeAdaptation.reviewedBy || 'Coordinación Académica'}):
              </span>
            </div>
            <p className="font-body text-body-md">{activeAdaptation.reviewComment}</p>
          </div>
        )}

        {/* Advertencia visible obligatoria de revisión docente */}
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-md bg-warning-container border border-warning/40 text-on-warning-container"
        >
          <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5" aria-hidden="true">warning</span>
          <span className="font-body text-body-md">
            <strong>Revisión docente obligatoria:</strong> El material adaptado con apoyo automático es un borrador pedagógico y debe ser revisado, ajustado y validado por el docente antes de entregarlo al alumnado.
          </span>
        </div>

        {/* Panel de entrada y configuración (Docente) */}
        {isTeacher && (
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Columna izquierda: carga de archivo + texto pegado */}
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label htmlFor="adapter-source-text" className="font-label text-label-md text-light-on-surface">
                    1. Texto de origen o archivo compatible
                  </label>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {sourceWordCount} palabras · <span className="text-light-on-surface">{archivoNombre || 'texto_pegado.txt'}</span>
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.csv,.html,.htm,.docx,.pdf"
                  onChange={(e) => {
                    void handleFileChange(e.target.files?.[0]);
                    e.currentTarget.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isExtractingFile}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleFileChange(e.dataTransfer.files?.[0]);
                  }}
                  className="rounded-md border-2 border-dashed border-light-outline-variant bg-light-surface-container-low/50 p-4 flex flex-col items-center text-center gap-1.5 hover:border-light-primary transition-colors disabled:opacity-60"
                >
                  <span
                    className={`material-symbols-outlined text-[26px] text-light-primary ${
                      isExtractingFile ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {isExtractingFile ? 'progress_activity' : 'upload_file'}
                  </span>
                  <p className="font-body text-body-md text-light-on-surface">
                    {isExtractingFile
                      ? 'Extrayendo texto del documento...'
                      : 'Arrastra o selecciona un archivo compatible (.txt, .md, .csv, .html, .docx, .pdf)'}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Tamaño máximo: 10 MB · El contenido cargado aparecerá abajo para que puedas revisarlo antes de adaptar.
                  </p>
                </button>

                <textarea
                  id="adapter-source-text"
                  rows={6}
                  value={textoOriginal}
                  onChange={(e) => setTextoOriginal(e.target.value)}
                  placeholder="Pega aquí el texto didáctico que deseas adaptar..."
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
                />
              </div>

              {/* Columna derecha: parámetros de adaptación */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-md text-light-on-surface">Curso</span>
                      <select
                        value={curso}
                        onChange={(e) => setCurso(e.target.value)}
                        className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm text-light-on-surface"
                      >
                        {Array.from(
                          new Set([
                            ...activeCourses.map((c) => c.nombre),
                            '2.º ESO',
                            '3.º ESO',
                            '1.º Bachillerato',
                            '1.º FP Básica',
                          ])
                        ).map((cName) => (
                          <option key={cName} value={cName}>
                            {cName}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-md text-light-on-surface">Asignatura</span>
                      <select
                        value={asignatura}
                        onChange={(e) => setAsignatura(e.target.value)}
                        className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm text-light-on-surface"
                      >
                        {Array.from(
                          new Set([
                            ...activeSubjects.map((s) => s.nombre),
                            'Biología y Geología',
                            'Física y Química',
                            'Matemáticas',
                            'Lengua Castellana y Literatura',
                          ])
                        ).map((sName) => (
                          <option key={sName} value={sName}>
                            {sName}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      2. Tipo de adaptación
                    </span>
                    <select
                      value={tipoAdaptacion}
                      onChange={(e) => setTipoAdaptacion(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface"
                    >
                      {MATERIAL_ADAPTATION_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      3. Edad o nivel de lectura
                    </span>
                    <input
                      type="text"
                      list="reading-levels-list"
                      value={edadONivelLectura}
                      onChange={(e) => setEdadONivelLectura(e.target.value)}
                      placeholder="Ej. 12-13 años · 1.º ESO o Lectura inicial"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface"
                    />
                    <datalist id="reading-levels-list">
                      {READING_LEVEL_PRESETS.map((preset) => (
                        <option key={preset} value={preset} />
                      ))}
                    </datalist>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      4. Instrucciones personalizadas (opcional)
                    </span>
                    <textarea
                      rows={3}
                      value={instruccionesPersonalizadas}
                      onChange={(e) => setInstruccionesPersonalizadas(e.target.value)}
                      placeholder="Ej. Añade un glosario breve de 3 términos, usa ejemplos cotidianos o termina con 2 preguntas de comprensión..."
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-sm text-light-on-surface"
                    />
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      No incluyas nombres ni datos personales de estudiantes.
                    </span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={isGenerating || isExtractingFile}
                  onClick={() => void runAdaptation()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 disabled:opacity-70"
                >
                  <span
                    className={`material-symbols-outlined text-[18px] ${isGenerating ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  >
                    {isGenerating ? 'progress_activity' : 'tune'}
                  </span>
                  <span>
                    {isGenerating
                      ? 'Adaptando con Gemini...'
                      : hasGeneratedOnce
                      ? 'Volver a generar adaptación'
                      : 'Generar adaptación'}
                  </span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1.5 font-body text-body-sm text-light-on-surface-variant">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Criterios institucionales activos para materiales:
                </span>
                <span className="font-mono text-mono-sm">
                  {snapshot.reglasActivas.length} regla(s) · {snapshot.documentosReferencia.length} doc(s). referencia
                </span>
              </div>
              {snapshot.summaryLines.length > 0 ? (
                <p>{snapshot.summaryLines.join(' · ')}</p>
              ) : (
                <p>No hay reglas ni documentos de referencia activos para adaptación de materiales.</p>
              )}
              <p>{INSTITUTIONAL_RULES_DISCLAIMER}</p>
            </div>
          </section>
        )}

        {/* Panel de revisión para Coordinador */}
        {isCoordinatorReviewer && (
          <CoordinatorReviewPanel
            resourceId={activeAdaptation.id}
            entityType="material"
            resourceTitle={activeAdaptation.titulo}
            estado={activeAdaptation.estado}
            sectionOptions={MATERIAL_REVIEW_SECTIONS}
            initialFlags={draftFlags}
            reviewComment={activeAdaptation.reviewComment}
            reviewedBy={activeAdaptation.reviewedBy}
            onSyncDraftFlags={(flags) => setDraftFlags(flags)}
          />
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex flex-col gap-2 p-4 rounded-md bg-light-error-container border border-light-error/30 text-light-on-error-container"
          >
            <div className="flex items-start gap-3">
              <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5" aria-hidden="true">error</span>
              <div className="flex flex-col gap-1 flex-1">
                <span className="font-title text-title-sm">{errorMsg}</span>
                {errorDetails.length > 0 && (
                  <ul className="list-disc pl-5 font-body text-body-sm">
                    {errorDetails.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            {isTeacher && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void runAdaptation()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-error text-light-on-error font-label text-label-md hover:opacity-90 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
                  <span>Reintentar</span>
                </button>
              </div>
            )}
          </div>
        )}

        {savedToast && (
          <div
            role="status"
            className="flex items-center justify-between gap-2.5 p-3.5 rounded-md bg-success-container border border-success/30 text-on-success-container"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">check_circle</span>
              <span className="font-body text-body-md">{savedToast}</span>
            </div>
            <button type="button" onClick={() => setSavedToast(null)} aria-label="Cerrar aviso">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
            </button>
          </div>
        )}

        {/* Vista comparativa lado a lado: Texto original vs Texto adaptado */}
        <section
          aria-label="Comparación de texto original y texto adaptado"
          className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch"
        >
          {/* Izquierda: Texto original */}
          <article className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-3">
            <header className="flex items-center justify-between gap-2 pb-3 border-b border-light-outline-variant/40 flex-wrap">
              <div className="flex flex-col">
                <h2 className="font-title text-title-md text-light-on-surface">Texto original</h2>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {curso} · {asignatura}
                </span>
              </div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {sourceWordCount} palabras
              </span>
            </header>
            <div className="font-body text-body-md text-light-on-surface-variant flex flex-col gap-3 text-pretty whitespace-pre-line flex-1">
              {textoOriginal.trim()
                ? textoOriginal
                : 'Pega un texto o sube un documento arriba para ver aquí el contenido original.'}
            </div>
          </article>

          {/* Derecha: Texto adaptado con editar, copiar, guardar y volver a generar */}
          <article className="bg-light-surface-container-lowest rounded-md border border-light-secondary/50 shadow-sm p-6 flex flex-col gap-4">
            <header className="flex flex-col gap-2 pb-3 border-b border-light-outline-variant/40">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <h2 className="font-title text-title-md text-light-on-surface">Texto adaptado</h2>
                  <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
                    {etiquetaCorta}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {isEditable && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingAdapted) {
                          syncEditedTextToSections(textoAdaptado);
                          setIsEditingAdapted(false);
                        } else {
                          setIsEditingAdapted(true);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-low"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        {isEditingAdapted ? 'visibility' : 'edit'}
                      </span>
                      <span>{isEditingAdapted ? 'Vista previa' : 'Editar'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyAdapted()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-low"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">content_copy</span>
                    <span>Copiar</span>
                  </button>
                  {isEditable && (
                    <button
                      type="button"
                      onClick={handleSaveCurrent}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-primary/50 bg-light-primary-container/40 text-light-primary font-label text-label-sm hover:bg-light-primary-container/70"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">save</span>
                      <span>Guardar</span>
                    </button>
                  )}
                  {isTeacher && (
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => void runAdaptation()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant text-light-primary font-label text-label-sm hover:bg-light-surface-container-low disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">refresh</span>
                      <span>Volver a generar</span>
                    </button>
                  )}
                </div>
              </div>
              <div
                className={`flex items-center justify-between gap-2 flex-wrap font-body text-body-sm text-light-on-surface-variant ${
                  getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[2])
                    ? 'rounded border border-error/60 bg-error-container/15 p-2'
                    : ''
                }`}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span>Modo: {tipoAdaptacion}</span>
                  <span>·</span>
                  <span>Nivel: {edadONivelLectura}</span>
                </div>
                <SectionFlagBanner
                  flag={getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[2])}
                  isReviewer={isCoordinatorReviewer}
                  onQuickToggle={() => handleQuickToggleSection(MATERIAL_REVIEW_SECTIONS[2])}
                />
              </div>
            </header>

            {isEditingAdapted && isEditable ? (
              <div className="flex flex-col gap-3 flex-1">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Título del material adaptado
                  </span>
                  <input
                    type="text"
                    value={tituloAdaptado}
                    onChange={(e) => setTituloAdaptado(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 font-title text-title-sm text-light-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1 flex-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Contenido adaptado (separa secciones con una línea en blanco)
                  </span>
                  <textarea
                    rows={12}
                    value={textoAdaptado}
                    onChange={(e) => syncEditedTextToSections(e.target.value)}
                    className="w-full rounded border border-light-primary px-3 py-2.5 font-body text-body-md text-light-on-surface leading-relaxed"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Nota pedagógica docente
                  </span>
                  <textarea
                    rows={2}
                    value={notaDocente}
                    onChange={(e) => setNotaDocente(e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm text-light-on-surface-variant"
                  />
                </label>
              </div>
            ) : (
              <>
                <div
                  className={`flex flex-col gap-2 ${
                    getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[0])
                      ? 'rounded border border-error/60 bg-error-container/15 p-2.5'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="font-title text-title-md text-light-on-surface">{tituloAdaptado}</div>
                    <SectionFlagBanner
                      flag={getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[0])}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(MATERIAL_REVIEW_SECTIONS[0])}
                    />
                  </div>
                </div>
                <div
                  className={`flex flex-col gap-2 flex-1 ${
                    getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[1])
                      ? 'rounded border border-error/60 bg-error-container/15 p-2.5'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {MATERIAL_REVIEW_SECTIONS[1]}
                    </span>
                    <SectionFlagBanner
                      flag={getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[1])}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(MATERIAL_REVIEW_SECTIONS[1])}
                    />
                  </div>
                  <div
                    className={`font-body text-light-on-surface flex flex-col gap-3 text-pretty flex-1 ${
                      isReadingSupportMode
                        ? 'text-body-lg leading-relaxed tracking-wide'
                        : 'text-body-md leading-relaxed'
                    }`}
                  >
                    {seccionesAdaptadas.length > 0 ? (
                      seccionesAdaptadas.map((sec, idx) => (
                        <div key={idx} className="flex flex-col gap-1">
                          <strong className="font-semibold text-light-on-surface">{sec.encabezado}</strong>
                          <p className="whitespace-pre-line">{sec.contenido}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-light-on-surface-variant">
                        Genera una adaptación para visualizar aquí la versión adaptada junto al texto original.
                      </p>
                    )}
                  </div>
                </div>
                {(notaDocente || isCoordinatorReviewer) && (
                  <div
                    className={`mt-2 pt-3 border-t border-light-outline-variant/40 flex flex-col gap-2 ${
                      getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[3])
                        ? 'rounded border border-error/60 bg-error-container/15 p-2.5'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {MATERIAL_REVIEW_SECTIONS[3]}
                      </span>
                      <SectionFlagBanner
                        flag={getSectionFlag(draftFlags, MATERIAL_REVIEW_SECTIONS[3])}
                        isReviewer={isCoordinatorReviewer}
                        onQuickToggle={() => handleQuickToggleSection(MATERIAL_REVIEW_SECTIONS[3])}
                      />
                    </div>
                    {notaDocente && (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        <strong className="font-medium text-light-on-surface">Nota pedagógica:</strong>{' '}
                        {notaDocente}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </article>
        </section>

        <InstitutionalRulesComplianceCard
          reglasConsideradas={displayedCompliance.reglasConsideradas}
          requisitosRevision={displayedCompliance.requisitosRevision}
        />

        <RecordMetadataPanel
          id={activeAdaptation.id}
          institutionId={activeAdaptation.institutionId}
          autor={activeAdaptation.autor}
          createdAtLabel={activeAdaptation.createdAtLabel}
          updatedAtLabel={activeAdaptation.actualizado}
          estado={activeAdaptation.estado}
          historialBasico={activeAdaptation.historialBasico}
          entityType="material"
          defaultOpen={isReturnedForChangesStatus(activeAdaptation.estado)}
        />
      </div>

      {/* Diálogo de confirmación antes de archivar */}
      <dialog
        ref={archiveDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="mat-archive-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <header className="flex items-start gap-3 mb-4">
          <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">archive</span>
          </span>
          <div>
            <h2 id="mat-archive-dialog-title" className="font-title text-title-lg text-light-on-surface">
              ¿Archivar este material adaptado?
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              Se moverá al archivo de la biblioteca institucional conservando su historial de versiones.
            </p>
          </div>
        </header>
        <footer className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => archiveDialogRef.current?.close()}
            className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              archiveDialogRef.current?.close();
              archiveAdaptation(activeAdaptation.id);
            }}
            className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90"
          >
            Sí, archivar
          </button>
        </footer>
      </dialog>
    </AppShell>
  );
};
