import {
  AdaptedSection,
  Evaluation,
  EvaluationQuestion,
  LessonPlan,
  RubricRow,
} from '../types';

export function buildSimulatedPlan(input: {
  curso: string;
  asignatura: string;
  nivel: string;
  duracion: string;
  objetivos: string;
  competencias: string;
  tema: string;
  conocimientosPrevios: string;
  perfilGrupo: string;
  metodologia: string;
  recursos: string;
  incluirTicketSalida: boolean;
  incluirTarea: boolean;
  plantilla: string;
  autor: string;
  authorUid?: string;
  institutionId?: string;
}): LessonPlan {
  const planId = `plan-${Date.now()}`;
  const temaClean = input.tema.trim() || 'Sesión didáctica';
  const cursoClean = input.curso.replace(' de ', ' ');
  const tiempoClean = input.duracion.split('(')[0].trim() || '55 minutos';

  const competenciasText = input.competencias.trim()
    ? `• ${input.competencias.trim()}\n• Competencia personal, social y de aprender a aprender (CPSAA).`
    : `• Competencia matemática y en ciencia, tecnología e ingeniería (STEM).\n• Competencia ciudadana y conciencia ecosocial.`;

  const cierreExtra = input.incluirTicketSalida
    ? '\n4. Cierre (5 min): Ticket de salida individual con 1 idea clave aprendida y 1 duda pendiente.'
    : '';

  const tareaTexto = input.incluirTarea
    ? `Completar en casa la ficha breve de 3 preguntas de aplicación sobre «${temaClean}» y preparar 1 ejemplo del entorno cercano.`
    : `Revisión oral en los últimos 5 minutos mediante puesta en común y registro en el cuaderno de aula.`;

  return {
    id: planId,
    institutionId: input.institutionId || 'inst-san-marcos',
    authorUid: input.authorUid || 'demo-docente',
    authorName: input.autor,
    titulo: temaClean,
    curso: cursoClean,
    asignatura: input.asignatura,
    nivel: input.nivel,
    plantilla: input.plantilla,
    tiempoEstimado: tiempoClean,
    objetivos:
      input.objetivos.trim() ||
      `• Comprender los conceptos fundamentales de ${temaClean}.\n• Aplicar los conocimientos mediante actividades prácticas guiadas.`,
    competencias: competenciasText,
    materiales: input.recursos
      .split(',')
      .map((r) => `• ${r.trim()}`)
      .filter((r) => r !== '• ')
      .join('\n') || '• Pizarra digital y fichas de trabajo.',
    introduccion: `Activación inicial (10 min) conectando con «${
      input.conocimientosPrevios || 'saberes previos del bloque'
    }». Presentación visual sobre ${temaClean} y pregunta detonante en parejas para recoger ideas previas.`,
    actividadesPrincipales: `Desarrollo mediante ${input.metodologia.toLowerCase()} (30 min):\n1. Exploración guiada en equipos cooperativos sobre los conceptos centrales de «${temaClean}».\n2. Análisis de casos prácticos y construcción de un esquema compartido en el cuaderno.\n3. Puesta en común y contraste de conclusiones ante el grupo.${cierreExtra}`,
    actividadesDiferenciadas: `Adaptación DUA (${input.perfilGrupo || 'diversidad del aula'}):\n• Refuerzo y lectura fácil: Enunciados breves en voz activa, código de color y glosario visual de apoyo.\n• Ampliación: Reto de transferencia con problema abierto de análisis para alumnado que finalice antes.`,
    criteriosEvaluacion: `CE 2.1: Identifica y relaciona los elementos fundamentales de «${temaClean}» en ${input.asignatura} (${cursoClean}) con rigor terminológico y ejemplos observables.`,
    tareas: tareaTexto,
    estado: 'Borrador',
    cumplimiento: 100,
    autor: input.autor,
    createdAtLabel: 'Hoy',
    actualizado: 'Ahora mismo',
    historialBasico: [
      { fecha: 'Hoy', autor: input.autor, accion: `Planificación generada con plantilla ${input.plantilla}` },
    ],
  };
}

export function refineSimulatedPlan(
  plan: LessonPlan,
  action: 'mejorar' | 'simplificar' | 'adaptar_niveles' | 'agregar_actividad' | 'revisar_cumplimiento'
): { plan: LessonPlan; message: string } {
  if (action === 'mejorar') {
    return {
      plan: {
        ...plan,
        objetivos: plan.objetivos.includes('Justificar')
          ? plan.objetivos
          : `${plan.objetivos}\n• Justificar con vocabulario científico preciso las relaciones observadas en el aula.`,
        introduccion: `${plan.introduccion} Se incorpora comprobación rápida de comprensión inicial mediante tarjetas de respuesta.`,
        cumplimiento: 100,
      },
      message: 'Redacción mejorada con mayor precisión terminológica.',
    };
  }
  if (action === 'simplificar') {
    return {
      plan: {
        ...plan,
        introduccion:
          '1. Mostrar una imagen del tema.\n2. Preguntar en parejas qué observan.\n3. Anotar 3 palabras clave en la pizarra.',
        actividadesPrincipales:
          '1. Formar grupos de 4 personas.\n2. Ordenar las tarjetas del tema en 10 minutos.\n3. Explicar el resultado con una frase corta al grupo.',
        cumplimiento: 100,
      },
      message: 'Instrucciones simplificadas en frases cortas y directas.',
    };
  }
  if (action === 'adaptar_niveles') {
    return {
      plan: {
        ...plan,
        actividadesDiferenciadas:
          '• Nivel 1 (Refuerzo y dislexia): Fichas con pictogramas, frases de máximo 12 palabras y modelo resuelto.\n• Nivel 2 (Estándar): Análisis guiado por parejas con plantilla de preguntas.\n• Nivel 3 (Ampliación): Estudio de caso avanzado con cálculo cuantitativo e hipótesis propia.',
        cumplimiento: 100,
      },
      message: 'Actividades diferenciadas ampliadas para 3 niveles de dominio.',
    };
  }
  if (action === 'agregar_actividad') {
    return {
      plan: {
        ...plan,
        actividadesPrincipales: plan.actividadesPrincipales.includes('Ticket de salida')
          ? plan.actividadesPrincipales
          : `${plan.actividadesPrincipales}\n4. Ticket de salida (5 min): Cada estudiante escribe 2 conceptos clave y 1 pregunta abierta antes de finalizar.`,
        cumplimiento: 100,
      },
      message: 'Se añadió una dinámica de cierre de 5 minutos (ticket de salida).',
    };
  }
  const allFilled =
    Boolean(plan.objetivos.trim()) &&
    Boolean(plan.competencias.trim()) &&
    Boolean(plan.actividadesDiferenciadas.trim()) &&
    Boolean(plan.criteriosEvaluacion.trim());
  return {
    plan: {
      ...plan,
      cumplimiento: allFilled ? 100 : 85,
    },
    message: allFilled
      ? 'Cumplimiento verificado: todos los campos obligatorios están completos.'
      : 'Cumplimiento revisado: completa los campos vacíos para alcanzar el 100 %.',
  };
}

export function buildSimulatedEvaluation(input: {
  tipo: string;
  asignatura: string;
  curso: string;
  tema: string;
  dificultad: string;
  numPreguntas: number;
  formatos: string[];
  incluirRubrica: boolean;
  autor: string;
  authorUid?: string;
  institutionId?: string;
}): Evaluation {
  const evalId = `eval-${Date.now()}`;
  const temaClean = input.tema.trim() || 'Unidad didáctica';
  const cursoClean = input.curso.replace(' de ', ' ');
  const count = Math.min(Math.max(input.numPreguntas || 5, 3), 15);
  const allowed = input.formatos.length > 0 ? input.formatos : ['Opción múltiple', 'Respuesta abierta', 'Verdadero o falso'];

  const diffShort = input.dificultad.toLowerCase().includes('básica')
    ? 'Dificultad básica'
    : input.dificultad.toLowerCase().includes('avanzada')
    ? 'Dificultad avanzada'
    : 'Dificultad media';

  const preguntas: EvaluationQuestion[] = Array.from({ length: count }, (_, idx) => {
    const fmt = allowed[idx % allowed.length];
    const qNum = idx + 1;

    if (fmt === 'Opción múltiple') {
      return {
        tipo: 'Opción múltiple',
        nivelCognitivo: idx % 2 === 0 ? 'Comprensión' : 'Aplicación',
        dificultad: diffShort,
        enunciado: `En relación con ${temaClean} (${input.asignatura}), ¿cuál de las siguientes afirmaciones describe correctamente el concepto principal analizado en el bloque ${qNum}?`,
        opciones: [
          `A) Describe un proceso aislado sin relación con el entorno de ${temaClean}.`,
          `B) Integra los elementos clave de ${temaClean} siguiendo el principio funcional estudiado.`,
          'C) Ocurre únicamente en ausencia total de intercambio con el medio.',
          'D) No presenta evidencias observables en el nivel estudiado.',
        ],
        respuestaCorrecta: 'B) Integra los elementos clave siguiendo el principio funcional estudiado.',
        criterioAsociado: `CE ${qNum}.1`,
        explicacionDocente: `La opción B recoge con precisión el mecanismo central trabajado sobre ${temaClean}.`,
        puntos: 1,
      };
    }

    if (fmt === 'Verdadero o falso') {
      return {
        tipo: 'Verdadero o falso',
        nivelCognitivo: 'Comprensión',
        dificultad: diffShort,
        enunciado: `Los factores principales que regulan «${temaClean}» interactúan de forma coordinada y pueden comprobarse mediante observación o registro experimental.`,
        opciones: [],
        respuestaCorrecta: 'Verdadero',
        criterioAsociado: `CE ${qNum}.2`,
        explicacionDocente: `Afirmación correcta conforme a los saberes básicos de ${input.asignatura} en ${cursoClean}.`,
        puntos: 1,
      };
    }

    if (fmt === 'Actividad práctica') {
      return {
        tipo: 'Actividad práctica',
        nivelCognitivo: 'Aplicación',
        dificultad: diffShort,
        enunciado: `Elabora un esquema rotulado o tabla comparativa sobre «${temaClean}» señalando al menos tres elementos esenciales y su función en el sistema.`,
        opciones: [],
        respuestaCorrecta: 'Guía de corrección práctica (2 puntos)',
        criterioAsociado: `CE ${qNum}.3`,
        explicacionDocente: 'Valorar claridad visual, rotulación exacta de los 3 elementos y relación causa-efecto.',
        puntos: 2,
      };
    }

    return {
      tipo: 'Respuesta abierta',
      nivelCognitivo: 'Análisis',
      dificultad: diffShort,
      enunciado: `Explica con tus palabras qué ocurriría si se alterase uno de los componentes esenciales en «${temaClean}». Justifica tu respuesta en 3 o 4 líneas.`,
      opciones: [],
      respuestaCorrecta: 'Guía de corrección abierta (2 puntos)',
      criterioAsociado: `CE ${qNum}.4`,
      explicacionDocente: `Debe identificar el componente afectado, explicar la consecuencia directa y argumentar con terminología de ${input.asignatura}.`,
      puntos: 2,
    };
  });

  const rubrica: RubricRow[] = input.incluirRubrica
    ? [
        {
          criterio: 'Precisión conceptual',
          excelente: `Domina y aplica con rigor los conceptos de ${temaClean}.`,
          adecuado: `Identifica las ideas principales de ${temaClean} con alguna imprecisión menor.`,
          enProceso: 'Confunde conceptos clave o responde de manera incompleta.',
        },
        {
          criterio: 'Argumentación y transferencia',
          excelente: 'Justifica causas y consecuencias apoyándose en ejemplos coherentes.',
          adecuado: 'Aporta una justificación básica sin desarrollar ejemplos.',
          enProceso: 'No justifica la respuesta o se limita a repetir el enunciado.',
        },
      ]
    : [];

  return {
    id: evalId,
    institutionId: input.institutionId || 'inst-san-marcos',
    authorUid: input.authorUid || 'demo-docente',
    authorName: input.autor,
    titulo: temaClean,
    tipo: input.tipo,
    asignatura: input.asignatura,
    curso: cursoClean,
    tema: temaClean,
    dificultad: diffShort,
    tiempoEstimado: `${Math.max(15, count * 4)} min`,
    nivelesCognitivos: 'Comprensión, Aplicación y Análisis',
    preguntas,
    rubricId: rubrica.length > 0 ? `rub-${evalId}` : undefined,
    rubrica,
    estado: 'Borrador',
    autor: input.autor,
    createdAtLabel: 'Hoy',
    actualizado: 'Ahora mismo',
    historialBasico: [
      { fecha: 'Hoy', autor: input.autor, accion: `Evaluación ${input.tipo.toLowerCase()} generada (${count} preguntas)` },
    ],
  };
}

export function refineSimulatedEvaluation(
  evaluation: Evaluation,
  action: 'regenerar_pregunta' | 'cambiar_dificultad' | 'adaptar_lenguaje' | 'agregar_rubrica'
): { evaluation: Evaluation; message: string } {
  if (action === 'regenerar_pregunta') {
    const updatedPreguntas = evaluation.preguntas.map((q, idx) =>
      idx === evaluation.preguntas.length - 1
        ? {
            ...q,
            enunciado: `Nueva formulación: Analiza un ejemplo cotidiano vinculado con «${evaluation.tema}» e indica dos evidencias observables que respalden tu explicación.`,
            explicacionDocente: 'Se espera identificación precisa de dos evidencias coherentes con el criterio curricular.',
          }
        : q
    );
    return {
      evaluation: { ...evaluation, preguntas: updatedPreguntas },
      message: `Se ha regenerado la pregunta ${evaluation.preguntas.length} manteniendo el mismo criterio curricular.`,
    };
  }

  if (action === 'cambiar_dificultad') {
    const nextDiff =
      evaluation.dificultad === 'Dificultad avanzada' ? 'Dificultad media' : 'Dificultad avanzada';
    const updatedPreguntas = evaluation.preguntas.map((q) => ({
      ...q,
      dificultad: nextDiff,
      nivelCognitivo: nextDiff === 'Dificultad avanzada' ? 'Análisis' : 'Aplicación',
    }));
    return {
      evaluation: {
        ...evaluation,
        dificultad: nextDiff,
        nivelesCognitivos:
          nextDiff === 'Dificultad avanzada'
            ? 'Aplicación, Análisis y Síntesis'
            : 'Comprensión y Aplicación',
        preguntas: updatedPreguntas,
      },
      message: `Dificultad ajustada a ${nextDiff.toLowerCase()}.`,
    };
  }

  if (action === 'adaptar_lenguaje') {
    const updatedPreguntas = evaluation.preguntas.map((q) => ({
      ...q,
      enunciado: q.enunciado.includes('[Lectura fácil]')
        ? q.enunciado
        : `${q.enunciado.split('.')[0]}. Responde de forma breve y clara.`,
    }));
    return {
      evaluation: { ...evaluation, preguntas: updatedPreguntas },
      message: 'Enunciados adaptados a lectura fácil para todo el grupo.',
    };
  }

  const rubricaBase: RubricRow[] =
    evaluation.rubrica.length > 0
      ? evaluation.rubrica
      : [
          {
            criterio: 'Precisión científica',
            excelente: 'Relaciona todos los conceptos con exactitud y claridad.',
            adecuado: 'Identifica el concepto central pero omite consecuencias.',
            enProceso: 'Presenta errores conceptuales o respuesta incompleta.',
          },
          {
            criterio: 'Expresión escrita',
            excelente: 'Redacción ordenada, clara y con vocabulario adecuado al nivel.',
            adecuado: 'Idea comprensible con estructura mejorable.',
            enProceso: 'Ideas desconectadas que dificultan la comprensión.',
          },
        ];

  return {
    evaluation: { ...evaluation, rubrica: rubricaBase },
    message: 'Rúbrica oficial añadida y lista para editar.',
  };
}

export function buildSimulatedAdaptation(
  textoOriginal: string,
  tipoAdaptacion: string
): {
  titulo: string;
  etiquetaCorta: string;
  secciones: AdaptedSection[];
  notaDocente: string;
} {
  const sentences = textoOriginal
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const s1 = sentences[0] || 'Contenido principal del tema trabajado en clase.';
  const s2 = sentences[1] || 'Relación entre los distintos elementos del proceso.';
  const s3 = sentences[2] || 'Ejemplo o aplicación práctica en la vida cotidiana.';

  switch (tipoAdaptacion) {
    case 'Simplificar lenguaje':
      return {
        titulo: 'Versión en lenguaje claro',
        etiquetaCorta: 'Lenguaje claro',
        secciones: [
          { encabezado: 'Idea principal', contenido: s1.slice(0, 140) },
          { encabezado: 'Cómo funciona', contenido: s2.slice(0, 140) },
          { encabezado: 'Resumen sencillo', contenido: s3.slice(0, 140) },
        ],
        notaDocente: 'Oraciones acortadas y vocabulario técnico explicado con términos cotidianos.',
      };
    case 'Resumir':
      return {
        titulo: 'Síntesis en 3 puntos clave',
        etiquetaCorta: 'Resumen',
        secciones: [
          { encabezado: '• Punto 1 — Definición', contenido: s1 },
          { encabezado: '• Punto 2 — Proceso', contenido: s2 },
          { encabezado: '• Punto 3 — Conclusión', contenido: 'Comprender este proceso permite explicar fenómenos del entorno cercano.' },
        ],
        notaDocente: 'Resumen estructurado para repaso rápido antes de la evaluación.',
      };
    case 'Ampliar explicación':
      return {
        titulo: 'Explicación ampliada con ejemplos',
        etiquetaCorta: 'Ampliado',
        secciones: [
          { encabezado: '1. Concepto detallado', contenido: `${s1} En otras palabras, se trata de un sistema dinámico en constante transformación.` },
          { encabezado: '2. Ejemplo cercano', contenido: `${s2} Puedes observar un fenómeno similar al hervir agua en casa y ver el vapor condensarse en la tapa.` },
        ],
        notaDocente: 'Se añaden aclaraciones paso a paso y ejemplos cotidianos.',
      };
    case 'Adaptar para estudiantes con menor nivel de lectura':
      return {
        titulo: 'Lectura guiada (nivel inicial)',
        etiquetaCorta: 'Lectura guiada',
        secciones: [
          { encabezado: '1. Qué ocurre', contenido: 'El agua cambia de forma una y otra vez en la naturaleza.' },
          { encabezado: '2. Por qué ocurre', contenido: 'El calor del Sol la convierte en vapor y el frío de lo alto forma las nubes.' },
          { encabezado: '3. Glosario breve', contenido: 'Vapor: agua en forma de gas invisible. Condensación: paso de gas a gotitas líquidas.' },
        ],
        notaDocente: 'Frases cortas con apoyo léxico al final.',
      };
    case 'Crear versión avanzada':
      return {
        titulo: 'Lectura de profundización y transferencia',
        etiquetaCorta: 'Avanzado',
        secciones: [
          { encabezado: 'Análisis sistémico', contenido: `${s1} ${s2}` },
          {
            encabezado: 'Reto de transferencia científica',
            contenido: 'Formula una hipótesis sobre cómo alteraría el calentamiento global las tasas de evapotranspiración y precipitación regional.',
          },
        ],
        notaDocente: 'Mantiene rigor terminológico e incorpora pregunta de transferencia.',
      };
    case 'Convertir en actividad':
      return {
        titulo: 'Actividad práctica a partir del texto',
        etiquetaCorta: 'Actividad',
        secciones: [
          { encabezado: 'Paso 1 · Subraya', contenido: 'Marca en el texto dos cambios de estado físico y subraya qué fuente de energía los impulsa.' },
          { encabezado: 'Paso 2 · Ordena', contenido: 'Dibuja en tu cuaderno 3 viñetas ordenando el proceso de principio a fin.' },
          { encabezado: 'Paso 3 · Explica', contenido: 'Redacta en dos líneas por qué este proceso es esencial para los seres vivos.' },
        ],
        notaDocente: 'Secuencia activa lista para entregar como ficha de aula.',
      };
    default:
      // Adaptar para dislexia
      return {
        titulo: 'Lectura adaptada para dislexia',
        etiquetaCorta: 'Dislexia',
        secciones: [
          {
            encabezado: '1. ¿Qué es este proceso?',
            contenido:
              'Es el viaje continuo del agua por la Tierra. El agua cambia de líquido a gas o hielo gracias al calor del Sol y a la gravedad.',
          },
          {
            encabezado: '2. ¿Cómo se forman las nubes?',
            contenido:
              'El Sol calienta el agua de mares y ríos. El agua sube en forma de vapor. En lo alto hace frío, el vapor se enfría y forma las nubes.',
          },
          {
            encabezado: '3. ¿Cuándo llueve?',
            contenido:
              'Cuando las gotas de la nube pesan mucho, caen en forma de lluvia o nieve.',
          },
        ],
        notaDocente:
          'Texto segmentado en bloques cortos con preguntas guía y espaciado ampliado para facilitar la decodificación.',
      };
  }
}
