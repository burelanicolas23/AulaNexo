import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  validateGeneratedLessonPlanOutput,
  validateLessonPlanInput,
} from './src/utils/lessonPlanValidation.ts';
import {
  validateEvaluationInput,
  validateGeneratedEvaluationOutput,
} from './src/utils/evaluationValidation.ts';
import {
  validateGeneratedAdaptationOutput,
  validateMaterialAdaptationInput,
} from './src/utils/materialAdaptationValidation.ts';
import {
  containsForbiddenPiiKey,
  detectSensitiveStudentPii,
  scanObjectStringsForStudentPii,
} from './src/utils/piiValidation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'gemini-4-hydrogen';

function loadFirebaseApiKey(): string {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { apiKey?: string };
      return parsed.apiKey || '';
    }
  } catch (err) {
    console.warn('Unable to read firebase-applet-config.json:', err);
  }
  return '';
}

const FIREBASE_API_KEY = loadFirebaseApiKey();

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email?: string;
  };
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const idToken = match?.[1]?.trim();

  if (!idToken) {
    return res.status(401).json({
      error: 'Se requiere iniciar sesión institucional para generar contenidos con Gemini.',
      recoverable: true,
    });
  }

  if (!FIREBASE_API_KEY) {
    return res.status(500).json({
      error: 'La configuración de verificación de identidad no está disponible en el servidor.',
      recoverable: false,
    });
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!verifyRes.ok) {
      return res.status(401).json({
        error: 'Tu sesión expiró o no pudo verificarse. Vuelve a iniciar sesión e inténtalo de nuevo.',
        recoverable: true,
      });
    }

    const payload = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; disabled?: boolean; emailVerified?: boolean }>;
    };
    const fbUser = payload.users?.[0];
    if (!fbUser?.localId || fbUser.disabled || fbUser.emailVerified === false) {
      return res.status(401).json({
        error: 'Cuenta institucional no válida, deshabilitada o sin correo verificado.',
        recoverable: true,
      });
    }

    req.authUser = { uid: fbUser.localId, email: fbUser.email };
    return next();
  } catch (err) {
    console.error('Firebase token lookup failed:', err);
    return res.status(503).json({
      error: 'No se pudo verificar tu sesión en este momento. Comprueba tu conexión e inténtalo de nuevo.',
      recoverable: true,
    });
  }
}

class MissingGeminiKeyError extends Error {
  constructor() {
    super('GEMINI_API_KEY is not configured in the server environment.');
    this.name = 'MissingGeminiKeyError';
  }
}

function resolveGeminiApiKey(): string {
  const raw = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return '';
  }
  return raw;
}

function getAiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new MissingGeminiKeyError();
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('fetch failed')
  );
}

function formatGeminiError(err: unknown): { status: number; error: string; recoverable: boolean } {
  if (err instanceof MissingGeminiKeyError) {
    return {
      status: 503,
      error:
        'La clave GEMINI_API_KEY no está configurada en el servidor. Añádela en el panel Settings > Secrets de AI Studio para habilitar las funciones con Gemini.',
      recoverable: true,
    };
  }
  const message = err instanceof Error ? err.message : 'Error inesperado al consultar Gemini.';
  if (message.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      error:
        'La clave GEMINI_API_KEY no está configurada en el servidor. Añádela en el panel Settings > Secrets de AI Studio para habilitar las funciones con Gemini.',
      recoverable: true,
    };
  }
  if (message.includes('API_KEY_INVALID') || message.includes('400')) {
    return {
      status: 400,
      error:
        'La solicitud o clave de Gemini no es válida. Verifica la clave en Settings > Secrets o revisa los parámetros e inténtalo de nuevo.',
      recoverable: true,
    };
  }
  if (message.includes('403') || message.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      error:
        'Permiso denegado por la API de Gemini. Comprueba tu clave en el panel Settings > Secrets.',
      recoverable: false,
    };
  }
  if (message.includes('404') || message.includes('NOT_FOUND')) {
    return {
      status: 502,
      error: 'El modelo de generación configurado no está disponible temporalmente. Inténtalo de nuevo.',
      recoverable: true,
    };
  }
  if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      error: 'Se alcanzó el límite temporal de solicitudes de Gemini. Espera unos segundos y vuelve a intentarlo.',
      recoverable: true,
    };
  }
  return {
    status: 502,
    error: 'No se pudo obtener una respuesta válida desde Gemini. Puedes reintentar sin perder tus datos.',
    recoverable: true,
  };
}

function logGeminiRouteError(context: string, err: unknown): void {
  if (err instanceof MissingGeminiKeyError) {
    console.warn(`${context}: GEMINI_API_KEY not configured in Settings > Secrets.`);
    return;
  }
  console.error(`${context}:`, err);
}

async function generateValidatedLessonPlanHandler(req: Request, res: Response) {
  const inputCheck = validateLessonPlanInput(req.body);
  if (!inputCheck.valid) {
    return res.status(400).json({
      error: inputCheck.error,
      recoverable: true,
    });
  }

  const input = inputCheck.data;

  try {
    const ai = getAiClient();

    const systemInstruction = `Eres un asesor pedagógico experto en diseño curricular y Diseño Universal para el Aprendizaje (DUA) en el Colegio San Marcos.
Generas planificaciones de aula en español de España, prácticas, concretas y listas para impartir.
Reglas estrictas:
1. Completa TODOS los campos solicitados con contenido pedagógico específico al tema, curso, asignatura y nivel de los estudiantes.
2. Nunca uses marcadores de posición ("N/A", "TODO", "pendiente", "...") ni devuelvas campos vacíos.
3. No incluyas ningún dato personal sensible de estudiantes (ni nombres reales, DNI/NIE, correos, teléfonos o diagnósticos médicos). Describe las adaptaciones DUA únicamente en términos de apoyo pedagógico.
4. Respeta ÚNICAMENTE las reglas institucionales, campos obligatorios, formato y documentos de referencia proporcionados en la solicitud. NO inventes ni asumas requisitos institucionales que no hayan sido indicados.
5. Nunca presentes las reglas institucionales como asesoría legal ni normativa jurídica oficial; trátalas exclusivamente como criterios pedagógicos y organizativos internos del centro.`;

    const rulesText =
      input.reglasInstitucionales.length > 0
        ? input.reglasInstitucionales.map((r, i) => `${i + 1}) ${r}`).join(' | ')
        : 'Ninguna regla adicional activa';

    const requiredFieldsText =
      input.camposObligatorios && input.camposObligatorios.length > 0
        ? input.camposObligatorios.join(', ')
        : 'Sin campos obligatorios adicionales configurados';

    const refDocsText =
      input.documentosReferencia && input.documentosReferencia.length > 0
        ? input.documentosReferencia
            .map(
              (d, i) =>
                `${i + 1}) ${d.titulo} [${d.curso}]${d.resumen ? `: ${d.resumen}` : ''}`
            )
            .join(' | ')
        : 'Sin documentos de referencia activos';

    const prompt = `Genera una planificación docente completa para el profesorado con los siguientes datos de entrada:
- Curso: ${input.curso}
- Asignatura: ${input.asignatura}
- Tema: ${input.tema}
- Duración: ${input.duracion}
- Objetivo de aprendizaje: ${input.objetivoAprendizaje}
- Nivel de los estudiantes: ${input.nivelEstudiantes}
- Metodología: ${input.metodologia}
- Reglas institucionales activas (${input.plantilla || 'PL-ESO-2026'}): ${rulesText}
- Campos obligatorios configurados por Coordinación: ${requiredFieldsText}
${input.formatoInstitucional ? `- Formato institucional de planificación indicado: ${input.formatoInstitucional}` : '- Formato institucional de planificación indicado: Estándar del centro'}
- Documentos de referencia activos: ${refDocsText}
${input.competenciasOpcionales ? `- Competencias o criterios prioritarios indicados: ${input.competenciasOpcionales}` : ''}
${input.conocimientosPrevios ? `- Conocimientos previos del grupo: ${input.conocimientosPrevios}` : ''}
${input.recursos ? `- Recursos disponibles en el aula: ${input.recursos}` : ''}
- Incluir ticket de salida en la evaluación/cierre: ${input.incluirTicketSalida ? 'Sí' : 'Opcional'}
- Incluir tarea de seguimiento para casa o cierre: ${input.incluirTarea ? 'Sí, tarea breve para casa' : 'Sí, actividad breve de seguimiento o consolidación'}

Devuelve exclusivamente un objeto JSON válido con estas 11 claves exactas:
- titulo (máx. 150 caracteres)
- objetivos (lista clara de objetivos observables)
- competencias (competencias clave y descriptores operativos alineados con el curso)
- materiales (recursos concretos necesarios)
- introduccion (activación inicial y motivación con tiempos)
- actividadesPrincipales (secuencia paso a paso con tiempos y dinámica de aula)
- actividadesDiferenciadas (medidas DUA diferenciadas: refuerzo/lectura fácil, nivel base y ampliación)
- evaluacion (instrumentos y dinámica de evaluación formativa de la sesión)
- criteriosLogro (criterios de logro observables y medibles alineados con los objetivos)
- tareaSeguimiento (actividad de seguimiento o consolidación posterior)
- tiempoEstimado (duración total legible, máx. 50 caracteres)`;

    const callModel = () =>
      ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              titulo: { type: Type.STRING },
              objetivos: { type: Type.STRING },
              competencias: { type: Type.STRING },
              materiales: { type: Type.STRING },
              introduccion: { type: Type.STRING },
              actividadesPrincipales: { type: Type.STRING },
              actividadesDiferenciadas: { type: Type.STRING },
              evaluacion: { type: Type.STRING },
              criteriosLogro: { type: Type.STRING },
              tareaSeguimiento: { type: Type.STRING },
              tiempoEstimado: { type: Type.STRING },
            },
            required: [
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
            ],
            propertyOrdering: [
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
            ],
          },
        },
      });

    let response;
    try {
      response = await callModel();
    } catch (firstErr) {
      if (isTransientError(firstErr)) {
        await new Promise((r) => setTimeout(r, 800));
        response = await callModel();
      } else {
        throw firstErr;
      }
    }

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
      return res.status(422).json({
        error:
          'Gemini detuvo la generación por restricciones de seguridad sobre el contenido. Ajusta el tema u objetivo e inténtalo de nuevo.',
        recoverable: true,
      });
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return res.status(422).json({
        error: 'Gemini devolvió una respuesta vacía. Puedes reintentar la generación.',
        recoverable: true,
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return res.status(422).json({
        error:
          'Gemini devolvió una estructura JSON incompleta o mal formada. Puedes volver a intentarlo sin perder tus datos.',
        recoverable: true,
      });
    }

    const outputValidation = validateGeneratedLessonPlanOutput(parsed);
    if (!outputValidation.valid) {
      return res.status(422).json({
        error: outputValidation.error,
        recoverable: true,
        missingFields: outputValidation.missingFields,
        invalidFields: outputValidation.invalidFields,
      });
    }

    return res.json({
      plan: outputValidation.data,
      estadoInicial: 'Pendiente de revisión',
      meta: {
        curso: input.curso,
        asignatura: input.asignatura,
        nivelEstudiantes: input.nivelEstudiantes,
        plantilla: input.plantilla || 'PL-ESO-2026',
      },
    });
  } catch (err) {
    logGeminiRouteError('Gemini lesson-plan generation error', err);
    const { status, error, recoverable } = formatGeminiError(err);
    return res.status(status).json({ error, recoverable });
  }
}

function extractDocxTextFromBuffer(zipBuf: Buffer): string {
  // Locate End of Central Directory record (0x06054b50) in trailing 64KB
  const minOffset = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minOffset; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('INVALID_DOCX');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  let offset = zipBuf.readUInt32LE(eocdOffset + 16);

  for (let entryIdx = 0; entryIdx < totalEntries && offset + 46 <= zipBuf.length; entryIdx++) {
    if (zipBuf.readUInt32LE(offset) !== 0x02014b50) break;
    const compressionMethod = zipBuf.readUInt16LE(offset + 10);
    const compressedSize = zipBuf.readUInt32LE(offset + 20);
    const nameLen = zipBuf.readUInt16LE(offset + 28);
    const extraLen = zipBuf.readUInt16LE(offset + 30);
    const commentLen = zipBuf.readUInt16LE(offset + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(offset + 42);
    const entryName = zipBuf.toString('utf-8', offset + 46, offset + 46 + nameLen);

    if (entryName === 'word/document.xml') {
      if (localHeaderOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
        throw new Error('INVALID_DOCX');
      }
      const lfhNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
      const lfhExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const compressedData = zipBuf.subarray(dataStart, dataStart + compressedSize);

      let xmlBytes: Buffer;
      if (compressionMethod === 0) {
        xmlBytes = compressedData;
      } else if (compressionMethod === 8) {
        xmlBytes = zlib.inflateRawSync(compressedData);
      } else {
        throw new Error('UNSUPPORTED_DOCX_COMPRESSION');
      }

      const xml = xmlBytes.toString('utf-8');
      return xml
        .replace(/<\/w:p>/g, '\n\n')
        .replace(/<\/w:tr>/g, '\n')
        .replace(/<w:br[^>]*\/>/g, '\n')
        .replace(/<w:tab[^>]*\/>/g, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    offset += 46 + nameLen + extraLen + commentLen;
  }

  throw new Error('MISSING_DOCUMENT_XML');
}

async function startServer() {
  const app = express();

  // Route with explicit higher JSON limit for base64 PDF/DOCX extraction (verified auth before body parse)
  app.post(
    '/api/materials/extract-file',
    requireFirebaseAuth,
    express.json({ limit: '15mb' }),
    async (req, res) => {
      try {
        const { fileName, base64Data } = req.body ?? {};
        const cleanName = typeof fileName === 'string' ? fileName.trim().slice(0, 160) : '';
        const cleanBase64 =
          typeof base64Data === 'string' ? base64Data.replace(/\s+/g, '') : '';

        if (!cleanName || !cleanBase64) {
          return res.status(400).json({
            error: 'Falta el archivo o su contenido para extraer el texto.',
            recoverable: true,
          });
        }

        if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64) || cleanBase64.length % 4 !== 0) {
          return res.status(400).json({
            error: 'El contenido codificado del archivo no tiene un formato válido.',
            recoverable: true,
          });
        }

        const ext = path.extname(cleanName).toLowerCase();
        if (!['.pdf', '.docx', '.txt', '.md', '.csv'].includes(ext)) {
          return res.status(400).json({
            error: 'Formato no compatible. Usa archivos .txt, .md, .csv, .docx o .pdf.',
            recoverable: true,
          });
        }

        const fileBuf = Buffer.from(cleanBase64, 'base64');
        if (fileBuf.length === 0 || fileBuf.length > 10 * 1024 * 1024) {
          return res.status(400).json({
            error: 'El archivo está vacío o supera el límite de 10 MB para extracción automática.',
            recoverable: true,
          });
        }

        if (ext === '.txt' || ext === '.md' || ext === '.csv') {
          const text = fileBuf.toString('utf-8').trim();
          if (!text) {
            return res.status(422).json({
              error: 'El archivo de texto no contiene contenido legible.',
              recoverable: true,
            });
          }
          const piiHit = detectSensitiveStudentPii(text);
          if (piiHit) {
            return res.status(422).json({
              error: `El archivo contiene posible información personal (${piiHit}). Evita subir datos personales de estudiantes.`,
              recoverable: true,
            });
          }
          return res.json({ text, fileName: cleanName });
        }

        if (ext === '.docx') {
          try {
            const text = extractDocxTextFromBuffer(fileBuf);
            if (!text) {
              return res.status(422).json({
                error: 'No se encontró texto legible dentro del documento DOCX. Puedes pegarlo manualmente.',
                recoverable: true,
              });
            }
            const piiHit = detectSensitiveStudentPii(text);
            if (piiHit) {
              return res.status(422).json({
                error: `El documento contiene posible información personal (${piiHit}). Evita subir datos personales de estudiantes.`,
                recoverable: true,
              });
            }
            return res.json({ text, fileName: cleanName });
          } catch {
            return res.status(422).json({
              error: 'No se pudo leer el contenido del archivo DOCX. Comprueba que no esté dañado o pega el texto directamente.',
              recoverable: true,
            });
          }
        }

        // PDF extraction via Gemini multimodal
        const ai = getAiClient();
        const callPdfModel = () =>
          ai.models.generateContent({
            model: MODEL,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: cleanBase64,
                  },
                },
                {
                  text: 'Extrae literalmente el texto educativo contenido en este PDF respetando los párrafos y títulos principales. No resumas, no adaptes ni añadas comentarios propios.',
                },
              ],
            },
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });

        let response;
        try {
          response = await callPdfModel();
        } catch (firstErr) {
          if (isTransientError(firstErr)) {
            await new Promise((r) => setTimeout(r, 800));
            response = await callPdfModel();
          } else {
            throw firstErr;
          }
        }

        const finishReason = response.candidates?.[0]?.finishReason;
        if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
          return res.status(422).json({
            error: 'No se pudo extraer automáticamente este PDF por restricciones de contenido. Pega el texto manualmente.',
            recoverable: true,
          });
        }

        const extracted = (response.text ?? '').trim();
        if (!extracted) {
          return res.status(422).json({
            error: 'El PDF no devolvió texto legible (puede ser una imagen escaneada sin texto). Pega el texto manualmente.',
            recoverable: true,
          });
        }

        const piiHit = detectSensitiveStudentPii(extracted);
        if (piiHit) {
          return res.status(422).json({
            error: `El PDF extraído contiene posible información personal (${piiHit}). Evita subir documentos con datos personales de estudiantes.`,
            recoverable: true,
          });
        }

        return res.json({ text: extracted, fileName: cleanName });
      } catch (err) {
        logGeminiRouteError('Material file extraction error', err);
        const { status, error, recoverable } = formatGeminiError(err);
        return res.status(status).json({ error, recoverable });
      }
    }
  );

  app.use(express.json({ limit: '2mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Generar planificación estructurada con Gemini (autenticada y validada)
  app.post('/api/gemini/lesson-plan', requireFirebaseAuth, generateValidatedLessonPlanHandler);
  app.post('/api/plans/generate', requireFirebaseAuth, generateValidatedLessonPlanHandler);

  // 2. Refinar planificación o revisar cumplimiento
  app.post('/api/plans/refine', requireFirebaseAuth, async (req, res) => {
    try {
      const { plan, action } = req.body ?? {};
      if (!plan || typeof plan !== 'object' || Array.isArray(plan) || typeof action !== 'string') {
        return res.status(400).json({
          error: 'Faltan datos válidos de la planificación o la acción solicitada.',
          recoverable: true,
        });
      }

      const instructionMap: Record<string, string> = {
        mejorar:
          'Mejora la precisión terminológica, la claridad didáctica y la coherencia entre objetivos, actividades y criterios manteniendo la estructura oficial.',
        simplificar:
          'Simplifica las instrucciones y enunciados de actividades con frases más cortas, directas y fáciles de seguir en el aula.',
        adaptar_niveles:
          'Amplía la sección de actividades diferenciadas (DUA) detallando 3 niveles claros: apoyo lector, nivel base y ampliación.',
        agregar_actividad:
          'Agrega una actividad de cierre o dinámica práctica breve (p. ej. ticket de salida de 5 minutos) bien integrada con el resto de la sesión.',
        revisar_cumplimiento:
          'Audita si todos los campos obligatorios (competencias, actividades diferenciadas DUA, criterios medibles, tiempos y materiales) están completos y corrige cualquier carencia menor.',
      };

      if (!Object.prototype.hasOwnProperty.call(instructionMap, action)) {
        return res.status(400).json({
          error: 'La acción de ajuste curricular solicitada no es válida.',
          recoverable: true,
        });
      }

      if (containsForbiddenPiiKey(plan)) {
        return res.status(400).json({
          error: 'No se permite enviar información personal sensible de estudiantes en la planificación.',
          recoverable: true,
        });
      }

      const planObj = plan as Record<string, unknown>;
      const inputTitulo = typeof planObj.titulo === 'string' ? planObj.titulo.trim() : '';
      if (inputTitulo.length < 3) {
        return res.status(400).json({
          error: 'La planificación debe incluir un título válido antes de solicitar ajustes.',
          recoverable: true,
        });
      }

      const inputPii = scanObjectStringsForStudentPii({
        titulo: planObj.titulo,
        objetivos: planObj.objetivos,
        competencias: planObj.competencias,
        materiales: planObj.materiales,
        introduccion: planObj.introduccion,
        actividadesPrincipales: planObj.actividadesPrincipales,
        actividadesDiferenciadas: planObj.actividadesDiferenciadas,
        criteriosEvaluacion: planObj.criteriosEvaluacion,
        tareas: planObj.tareas,
      });
      if (inputPii) {
        return res.status(400).json({
          error: `Se detectó posible información personal (${inputPii}). Retira los datos personales antes de continuar.`,
          recoverable: true,
        });
      }

      const ai = getAiClient();
      const systemInstruction = `Eres asesor pedagógico de AulaNexo (Colegio San Marcos).
Mantienes el rigor curricular en español de España, completas todos los apartados sin marcadores de posición ni valores vacíos y nunca incluyes datos personales de estudiantes.`;

      const prompt = `Acción solicitada: ${instructionMap[action]}

Planificación actual (JSON):
${JSON.stringify({
  titulo: inputTitulo.slice(0, 160),
  tiempoEstimado: String(planObj.tiempoEstimado ?? '').slice(0, 60),
  objetivos: String(planObj.objetivos ?? '').slice(0, 3000),
  competencias: String(planObj.competencias ?? '').slice(0, 2000),
  materiales: String(planObj.materiales ?? '').slice(0, 2000),
  introduccion: String(planObj.introduccion ?? '').slice(0, 2500),
  actividadesPrincipales: String(planObj.actividadesPrincipales ?? '').slice(0, 4000),
  actividadesDiferenciadas: String(planObj.actividadesDiferenciadas ?? '').slice(0, 3000),
  criteriosEvaluacion: String(planObj.criteriosEvaluacion ?? planObj.criteriosLogro ?? '').slice(0, 2500),
  tareas: String(planObj.tareas ?? '').slice(0, 2000),
})}

Devuelve el objeto JSON actualizado y un mensaje breve en español (máximo 1 frase) explicando el ajuste realizado.`;

      const callModel = () =>
        ai.models.generateContent({
          model: MODEL,
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                mensajeConfirmacion: { type: Type.STRING },
                cumplimiento: { type: Type.INTEGER },
                titulo: { type: Type.STRING },
                tiempoEstimado: { type: Type.STRING },
                objetivos: { type: Type.STRING },
                competencias: { type: Type.STRING },
                materiales: { type: Type.STRING },
                introduccion: { type: Type.STRING },
                actividadesPrincipales: { type: Type.STRING },
                actividadesDiferenciadas: { type: Type.STRING },
                criteriosEvaluacion: { type: Type.STRING },
                tareas: { type: Type.STRING },
              },
              required: [
                'mensajeConfirmacion',
                'cumplimiento',
                'titulo',
                'tiempoEstimado',
                'objetivos',
                'competencias',
                'materiales',
                'introduccion',
                'actividadesPrincipales',
                'actividadesDiferenciadas',
                'criteriosEvaluacion',
                'tareas',
              ],
            },
          },
        });

      let response;
      try {
        response = await callModel();
      } catch (firstErr) {
        if (isTransientError(firstErr)) {
          await new Promise((r) => setTimeout(r, 800));
          response = await callModel();
        } else {
          throw firstErr;
        }
      }

      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
        return res.status(422).json({
          error: 'Gemini detuvo el ajuste por restricciones de seguridad sobre el contenido. Revisa el texto e inténtalo de nuevo.',
          recoverable: true,
        });
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(422).json({
          error: 'Gemini devolvió una respuesta vacía al ajustar la planificación. Inténtalo de nuevo.',
          recoverable: true,
        });
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return res.status(422).json({
          error: 'Gemini devolvió un formato JSON incompleto al ajustar la planificación. Conservamos tu borrador actual.',
          recoverable: true,
        });
      }

      if (containsForbiddenPiiKey(parsed) || scanObjectStringsForStudentPii(parsed)) {
        return res.status(422).json({
          error: 'La actualización generada incluía posibles datos personales y fue descartada.',
          recoverable: true,
        });
      }

      const fieldSpecs: Array<{ key: string; max: number; min: number; label: string }> = [
        { key: 'titulo', min: 4, max: 160, label: 'Título' },
        { key: 'tiempoEstimado', min: 2, max: 60, label: 'Tiempo estimado' },
        { key: 'objetivos', min: 10, max: 3000, label: 'Objetivos' },
        { key: 'competencias', min: 8, max: 2000, label: 'Competencias' },
        { key: 'materiales', min: 6, max: 2000, label: 'Materiales' },
        { key: 'introduccion', min: 10, max: 2500, label: 'Introducción' },
        { key: 'actividadesPrincipales', min: 15, max: 4000, label: 'Actividades principales' },
        { key: 'actividadesDiferenciadas', min: 10, max: 3000, label: 'Actividades diferenciadas' },
        { key: 'criteriosEvaluacion', min: 10, max: 2500, label: 'Criterios de logro' },
        { key: 'tareas', min: 6, max: 2000, label: 'Tarea de seguimiento' },
      ];

      const placeholders = new Set(['n/a', 'na', 'none', 'null', 'undefined', 'tbd', 'todo', 'pendiente', '...', '-']);
      const sanitizedFields: Record<string, string | number> = {};
      const invalidSections: string[] = [];

      for (const spec of fieldSpecs) {
        const val = typeof parsed[spec.key] === 'string' ? (parsed[spec.key] as string).trim() : '';
        if (!val || val.length < spec.min || placeholders.has(val.toLowerCase())) {
          invalidSections.push(spec.label);
        } else {
          sanitizedFields[spec.key] = val.slice(0, spec.max);
        }
      }

      if (invalidSections.length > 0) {
        return res.status(422).json({
          error: `Gemini devolvió campos incompletos (${invalidSections.join(', ')}). Se conservó tu borrador actual.`,
          recoverable: true,
        });
      }

      const rawCumplimiento = Number(parsed.cumplimiento);
      const cumplimiento = Number.isFinite(rawCumplimiento)
        ? Math.max(0, Math.min(100, Math.round(rawCumplimiento)))
        : typeof planObj.cumplimiento === 'number'
        ? planObj.cumplimiento
        : 95;

      const mensajeConfirmacion =
        typeof parsed.mensajeConfirmacion === 'string' && parsed.mensajeConfirmacion.trim()
          ? parsed.mensajeConfirmacion.trim().slice(0, 260)
          : 'Ajuste curricular aplicado con Gemini.';

      return res.json({
        plan: {
          ...planObj,
          ...sanitizedFields,
          criteriosLogro: sanitizedFields.criteriosEvaluacion,
          cumplimiento,
        },
        message: mensajeConfirmacion,
      });
    } catch (err) {
      logGeminiRouteError('Gemini lesson-plan refine error', err);
      const { status, error, recoverable } = formatGeminiError(err);
      return res.status(status).json({ error, recoverable });
    }
  });

  // 3. Generar evaluación estructurada con clave docente, criterios y rúbrica
  async function generateValidatedEvaluationHandler(req: Request, res: Response) {
    const inputCheck = validateEvaluationInput(req.body);
    if (!inputCheck.valid) {
      return res.status(400).json({
        error: inputCheck.error,
        recoverable: true,
      });
    }

    const input = inputCheck.data;

    try {
      const ai = getAiClient();

      const systemInstruction = `Eres especialista en evaluación educativa en el Colegio San Marcos.
Generas pruebas escolares completas en español de España, separando con claridad la hoja visible para el alumnado de la clave de respuestas y criterios de corrección para el profesorado.
Reglas estrictas:
1. Completa TODOS los campos solicitados con rigor pedagógico y alineación directa con el objetivo de aprendizaje.
2. Nunca uses marcadores de posición ("N/A", "TODO", "pendiente", "...") ni dejes campos vacíos.
3. No incluyas ningún dato personal sensible de estudiantes (ni nombres reales, DNI/NIE, correos, teléfonos o diagnósticos médicos).
4. En "instruccionesEstudiantes" escribe únicamente indicaciones claras para el alumnado (tiempo, formato, puntuación, entrega), sin revelar ninguna respuesta correcta ni criterio interno del docente.
5. Para preguntas de "Opción múltiple", incluye exactamente 4 opciones en "opciones" comenzando con "A) ", "B) ", "C) ", "D) ". Para los demás formatos, deja "opciones" como arreglo vacío [].
6. En "criteriosCorreccion", "respuestaCorrecta" y "explicacionDocente" detalla la clave esperada y pautas objetivas de puntuación para el docente.
7. Respeta ÚNICAMENTE las reglas institucionales, campos obligatorios, formato y documentos de referencia configurados en la solicitud. NO inventes requisitos institucionales adicionales ni presentes las reglas como asesoría legal.`;

      const evalRulesText =
        input.reglasInstitucionales && input.reglasInstitucionales.length > 0
          ? input.reglasInstitucionales.map((r, i) => `${i + 1}) ${r}`).join(' | ')
          : 'Ninguna regla adicional activa';

      const evalFieldsText =
        input.camposObligatorios && input.camposObligatorios.length > 0
          ? input.camposObligatorios.join(', ')
          : 'Sin campos obligatorios adicionales configurados';

      const evalDocsText =
        input.documentosReferencia && input.documentosReferencia.length > 0
          ? input.documentosReferencia
              .map(
                (d, i) =>
                  `${i + 1}) ${d.titulo} [${d.curso}]${d.resumen ? `: ${d.resumen}` : ''}`
              )
              .join(' | ')
          : 'Sin documentos de referencia activos';

      const prompt = `Genera una evaluación educativa completa con los siguientes parámetros:
- Asignatura: ${input.asignatura}
- Curso: ${input.curso}
- Tema: ${input.tema}
- Tipo de evaluación: ${input.tipoEvaluacion}
- Dificultad: ${input.dificultad}
- Cantidad exacta de preguntas: ${input.cantidadPreguntas}
- Tipos de preguntas a combinar: ${input.tiposPreguntas.join(', ')}
- Objetivo de aprendizaje: ${input.objetivoAprendizaje}
- Incluir rúbrica editable (escala 1-4): ${input.incluirRubrica ? 'Sí, al menos 3 criterios detallados' : 'Sí, incluye al menos 2 criterios base editables para revisión docente'}
- Reglas institucionales activas: ${evalRulesText}
- Campos obligatorios configurados por Coordinación: ${evalFieldsText}
${input.formatoInstitucional ? `- Formato de evaluación indicado: ${input.formatoInstitucional}` : '- Formato de evaluación indicado: Estándar del centro'}
- Documentos de referencia activos: ${evalDocsText}

Devuelve exclusivamente un objeto JSON válido con las claves exactas:
- titulo (máx. 150 caracteres)
- instruccionesEstudiantes (instrucciones claras visibles para estudiantes, sin respuestas)
- tiempoEstimado (duración total legible, máx. 50 caracteres)
- nivelesCognitivos (resumen breve de niveles Bloom evaluados)
- criteriosCorreccion (criterios generales de corrección, reparto de puntos y orientaciones de evaluación para el docente)
- preguntas (arreglo de exactamente ${input.cantidadPreguntas} preguntas con tipo, nivelCognitivo, dificultad, enunciado, opciones, respuestaCorrecta, criterioAsociado, explicacionDocente y puntos positivos)
- rubrica (arreglo de al menos ${input.incluirRubrica ? 3 : 2} criterios evaluables con criterio, excelente, adecuado y enProceso)`;

      const callModel = () =>
        ai.models.generateContent({
          model: MODEL,
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                titulo: { type: Type.STRING },
                instruccionesEstudiantes: { type: Type.STRING },
                tiempoEstimado: { type: Type.STRING },
                nivelesCognitivos: { type: Type.STRING },
                criteriosCorreccion: { type: Type.STRING },
                preguntas: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tipo: { type: Type.STRING },
                      nivelCognitivo: { type: Type.STRING },
                      dificultad: { type: Type.STRING },
                      enunciado: { type: Type.STRING },
                      opciones: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      respuestaCorrecta: { type: Type.STRING },
                      criterioAsociado: { type: Type.STRING },
                      explicacionDocente: { type: Type.STRING },
                      puntos: { type: Type.NUMBER },
                    },
                    required: [
                      'tipo',
                      'nivelCognitivo',
                      'dificultad',
                      'enunciado',
                      'opciones',
                      'respuestaCorrecta',
                      'criterioAsociado',
                      'explicacionDocente',
                      'puntos',
                    ],
                  },
                },
                rubrica: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      criterio: { type: Type.STRING },
                      excelente: { type: Type.STRING },
                      adecuado: { type: Type.STRING },
                      enProceso: { type: Type.STRING },
                    },
                    required: ['criterio', 'excelente', 'adecuado', 'enProceso'],
                  },
                },
              },
              required: [
                'titulo',
                'instruccionesEstudiantes',
                'tiempoEstimado',
                'nivelesCognitivos',
                'criteriosCorreccion',
                'preguntas',
                'rubrica',
              ],
            },
          },
        });

      let response;
      try {
        response = await callModel();
      } catch (firstErr) {
        if (isTransientError(firstErr)) {
          await new Promise((r) => setTimeout(r, 800));
          response = await callModel();
        } else {
          throw firstErr;
        }
      }

      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
        return res.status(422).json({
          error:
            'Gemini detuvo la generación por restricciones de seguridad sobre el contenido. Ajusta el tema u objetivo e inténtalo de nuevo.',
          recoverable: true,
        });
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(422).json({
          error: 'Gemini devolvió una respuesta vacía al generar la evaluación. Puedes reintentar.',
          recoverable: true,
        });
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(422).json({
          error:
            'Gemini devolvió una estructura JSON incompleta o mal formada. Puedes reintentar sin perder tus datos.',
          recoverable: true,
        });
      }

      const outputValidation = validateGeneratedEvaluationOutput(parsed, input.cantidadPreguntas);
      if (!outputValidation.valid) {
        return res.status(422).json({
          error: outputValidation.error,
          recoverable: true,
          missingFields: outputValidation.missingFields,
          invalidFields: outputValidation.invalidFields,
        });
      }

      return res.json({
        evaluation: {
          ...outputValidation.data,
          tipo: input.tipoEvaluacion,
          asignatura: input.asignatura,
          curso: input.curso,
          tema: input.tema,
          dificultad: input.dificultad,
          objetivoAprendizaje: input.objetivoAprendizaje,
        },
        estadoInicial: 'Pendiente de revisión',
      });
    } catch (err) {
      logGeminiRouteError('Gemini evaluation generation error', err);
      const { status, error, recoverable } = formatGeminiError(err);
      return res.status(status).json({ error, recoverable });
    }
  }

  app.post('/api/evaluations/generate', requireFirebaseAuth, generateValidatedEvaluationHandler);
  app.post('/api/gemini/evaluation', requireFirebaseAuth, generateValidatedEvaluationHandler);

  // 4. Ajustes sobre una evaluación existente
  app.post('/api/evaluations/refine', requireFirebaseAuth, async (req, res) => {
    try {
      const { evaluation, action } = req.body ?? {};
      if (
        !evaluation ||
        typeof evaluation !== 'object' ||
        Array.isArray(evaluation) ||
        typeof action !== 'string'
      ) {
        return res.status(400).json({
          error: 'Faltan datos válidos de la evaluación o la acción solicitada.',
          recoverable: true,
        });
      }

      const instructionMap: Record<string, string> = {
        regenerar_pregunta:
          'Sustituye la última pregunta por una nueva pregunta original del mismo tema, objetivo y criterio curricular, manteniendo las demás intactas.',
        cambiar_dificultad:
          'Eleva o ajusta la dificultad de las preguntas hacia análisis y aplicación práctica, actualizando la etiqueta de dificultad y criterios de corrección si corresponde.',
        adaptar_lenguaje:
          'Adapta los enunciados y las instrucciones para estudiantes a lectura fácil (frases cortas, vocabulario claro, sin ambigüedades) manteniendo el rigor científico.',
        agregar_rubrica:
          'Genera o amplía la rúbrica institucional (escala 1-4) con al menos 3 criterios evaluables alineados con las preguntas y el objetivo de aprendizaje.',
      };

      if (!Object.prototype.hasOwnProperty.call(instructionMap, action)) {
        return res.status(400).json({
          error: 'La acción de ajuste de evaluación solicitada no es válida.',
          recoverable: true,
        });
      }

      if (containsForbiddenPiiKey(evaluation) || scanObjectStringsForStudentPii(evaluation)) {
        return res.status(400).json({
          error: 'Se detectó información personal sensible de estudiantes en la evaluación. Retírala antes de continuar.',
          recoverable: true,
        });
      }

      const evalObj = evaluation as Record<string, unknown>;
      if (!Array.isArray(evalObj.preguntas) || evalObj.preguntas.length === 0) {
        return res.status(400).json({
          error: 'La evaluación debe contener al menos una pregunta para poder ajustarse.',
          recoverable: true,
        });
      }

      const ai = getAiClient();
      const systemInstruction = `Eres especialista en evaluación educativa del Colegio San Marcos.
Mantén estrictamente separadas las instrucciones y preguntas visibles para estudiantes de las respuestas esperadas y criterios de corrección del docente.
Nunca devuelvas campos vacíos ni datos personales de estudiantes.`;

      const prompt = `Acción solicitada: ${instructionMap[action]}

Evaluación actual (JSON):
${JSON.stringify({
  titulo: String(evalObj.titulo ?? '').slice(0, 160),
  objetivoAprendizaje: String(evalObj.objetivoAprendizaje ?? '').slice(0, 1500),
  instruccionesEstudiantes: String(evalObj.instruccionesEstudiantes ?? '').slice(0, 2000),
  dificultad: String(evalObj.dificultad ?? '').slice(0, 80),
  nivelesCognitivos: String(evalObj.nivelesCognitivos ?? '').slice(0, 160),
  criteriosCorreccion: String(evalObj.criteriosCorreccion ?? '').slice(0, 2500),
  preguntas: evalObj.preguntas,
  rubrica: evalObj.rubrica,
})}

Devuelve el objeto JSON actualizado y un mensaje breve en español (máximo 1 frase) explicando el cambio realizado.`;

      const callModel = () =>
        ai.models.generateContent({
          model: MODEL,
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                mensajeConfirmacion: { type: Type.STRING },
                instruccionesEstudiantes: { type: Type.STRING },
                dificultad: { type: Type.STRING },
                nivelesCognitivos: { type: Type.STRING },
                criteriosCorreccion: { type: Type.STRING },
                preguntas: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tipo: { type: Type.STRING },
                      nivelCognitivo: { type: Type.STRING },
                      dificultad: { type: Type.STRING },
                      enunciado: { type: Type.STRING },
                      opciones: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      respuestaCorrecta: { type: Type.STRING },
                      criterioAsociado: { type: Type.STRING },
                      explicacionDocente: { type: Type.STRING },
                      puntos: { type: Type.NUMBER },
                    },
                    required: [
                      'tipo',
                      'nivelCognitivo',
                      'dificultad',
                      'enunciado',
                      'opciones',
                      'respuestaCorrecta',
                      'criterioAsociado',
                      'explicacionDocente',
                      'puntos',
                    ],
                  },
                },
                rubrica: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      criterio: { type: Type.STRING },
                      excelente: { type: Type.STRING },
                      adecuado: { type: Type.STRING },
                      enProceso: { type: Type.STRING },
                    },
                    required: ['criterio', 'excelente', 'adecuado', 'enProceso'],
                  },
                },
              },
              required: [
                'mensajeConfirmacion',
                'instruccionesEstudiantes',
                'dificultad',
                'nivelesCognitivos',
                'criteriosCorreccion',
                'preguntas',
                'rubrica',
              ],
            },
          },
        });

      let response;
      try {
        response = await callModel();
      } catch (firstErr) {
        if (isTransientError(firstErr)) {
          await new Promise((r) => setTimeout(r, 800));
          response = await callModel();
        } else {
          throw firstErr;
        }
      }

      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
        return res.status(422).json({
          error: 'Gemini detuvo el ajuste por restricciones de seguridad. Inténtalo con otra acción.',
          recoverable: true,
        });
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(422).json({
          error: 'Gemini devolvió una respuesta vacía al ajustar la evaluación. Inténtalo de nuevo.',
          recoverable: true,
        });
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return res.status(422).json({
          error: 'La respuesta de ajuste no tuvo formato JSON válido. Puedes volver a intentarlo.',
          recoverable: true,
        });
      }

      if (containsForbiddenPiiKey(parsed) || scanObjectStringsForStudentPii(parsed)) {
        return res.status(422).json({
          error: 'La evaluación ajustada contenía posibles datos personales y fue rechazada.',
          recoverable: true,
        });
      }

      const validationCandidate = {
        titulo:
          typeof evalObj.titulo === 'string' && evalObj.titulo.trim().length >= 4
            ? evalObj.titulo.trim()
            : 'Evaluación ajustada',
        instruccionesEstudiantes: parsed.instruccionesEstudiantes,
        tiempoEstimado:
          typeof evalObj.tiempoEstimado === 'string' && evalObj.tiempoEstimado.trim().length >= 2
            ? evalObj.tiempoEstimado.trim()
            : '45 min',
        nivelesCognitivos: parsed.nivelesCognitivos,
        criteriosCorreccion: parsed.criteriosCorreccion,
        preguntas: parsed.preguntas,
        rubrica: parsed.rubrica,
      };

      const outputValidation = validateGeneratedEvaluationOutput(validationCandidate);
      if (!outputValidation.valid) {
        return res.status(422).json({
          error: `Gemini devolvió una actualización incompleta (${outputValidation.error}). Se conservó la versión actual.`,
          recoverable: true,
        });
      }

      const sanitized = outputValidation.data;
      return res.json({
        evaluation: {
          ...evalObj,
          instruccionesEstudiantes: sanitized.instruccionesEstudiantes,
          dificultad:
            typeof parsed.dificultad === 'string' && parsed.dificultad.trim().length >= 2
              ? parsed.dificultad.trim().slice(0, 80)
              : evalObj.dificultad,
          nivelesCognitivos: sanitized.nivelesCognitivos,
          criteriosCorreccion: sanitized.criteriosCorreccion,
          preguntas: sanitized.preguntas,
          rubrica: sanitized.rubrica,
        },
        message:
          typeof parsed.mensajeConfirmacion === 'string' && parsed.mensajeConfirmacion.trim()
            ? parsed.mensajeConfirmacion.trim().slice(0, 260)
            : 'Evaluación actualizada con Gemini.',
      });
    } catch (err) {
      logGeminiRouteError('Gemini evaluation refine error', err);
      const { status, error, recoverable } = formatGeminiError(err);
      return res.status(status).json({ error, recoverable });
    }
  });

  // 5. Adaptar material didáctico
  async function adaptMaterialHandler(req: Request, res: Response) {
    const inputCheck = validateMaterialAdaptationInput(req.body);
    if (!inputCheck.valid) {
      return res.status(400).json({
        error: inputCheck.error,
        recoverable: true,
      });
    }

    const input = inputCheck.data;

    try {
      const ai = getAiClient();

      const systemInstruction = `Eres especialista en accesibilidad educativa, lectura fácil, atención a la diversidad y Diseño Universal para el Aprendizaje (DUA) en el Colegio San Marcos.
Adaptas textos escolares reales en español de España conservando el rigor pedagógico y ajustándote a la edad o nivel de lectura indicado.
Reglas estrictas:
1. Completa todos los campos del esquema JSON con contenido útil y fiel al texto original.
2. Nunca uses marcadores de posición ("N/A", "TODO", "pendiente", "...") ni inventes datos personales de estudiantes.
3. Si el docente incluye instrucciones personalizadas pedagógicas válidas, intégralas con precisión en la adaptación.
4. En "notaDocente" incluye una breve observación pedagógica sobre los ajustes realizados y recuerda que el docente debe revisar el resultado antes de usarlo con el alumnado.
5. Ten en cuenta ÚNICAMENTE las reglas institucionales y documentos de referencia activos listados en la solicitud. No inventes requisitos no configurados ni presentes las reglas como asesoría legal.`;

      const modeRules: Record<string, string> = {
        'Simplificar lenguaje':
          'Simplifica la sintaxis usando frases cortas, voz activa y vocabulario cotidiano. Explica los términos técnicos indispensables de forma clara.',
        Resumir:
          'Sintetiza únicamente las ideas fundamentales en bloques breves, ordenados y fáciles de repasar sin perder precisión conceptual.',
        'Ampliar explicación':
          'Amplía el texto paso a paso incorporando explicaciones claras, ejemplos cercanos a la vida cotidiana y analogías didácticas.',
        'Crear versión avanzada':
          'Elabora una versión de profundización con terminología disciplinar rigurosa, conexiones entre conceptos y una cuestión final de transferencia o análisis crítico.',
        'Crear actividad':
          'Transforma el contenido del texto en una secuencia de actividad práctica guiada para el aula (objetivo breve, pasos o preguntas de comprensión/aplicación y cierre).',
        'Adaptar para estudiantes con dificultades de lectura':
          'Aplica pautas de lectura fácil y accesibilidad: bloques numerados cortos, una idea por oración, vocabulario accesible, preguntas guía claras y un breve glosario si aparecen términos clave.',
      };

      const matRulesText =
        input.reglasInstitucionales && input.reglasInstitucionales.length > 0
          ? input.reglasInstitucionales.map((r, i) => `${i + 1}) ${r}`).join(' | ')
          : 'Ninguna regla adicional activa';

      const matDocsText =
        input.documentosReferencia && input.documentosReferencia.length > 0
          ? input.documentosReferencia
              .map(
                (d, i) =>
                  `${i + 1}) ${d.titulo} [${d.curso}]${d.resumen ? `: ${d.resumen}` : ''}`
              )
              .join(' | ')
          : 'Sin documentos de referencia activos';

      const prompt = `Adapta el siguiente material educativo con estos parámetros:
- Curso de referencia: ${input.curso}
- Asignatura: ${input.asignatura}
- Tipo de adaptación: ${input.tipoAdaptacion}
- Edad o nivel de lectura objetivo: ${input.edadONivelLectura}
- Pauta específica del modo seleccionado: ${modeRules[input.tipoAdaptacion] || modeRules['Simplificar lenguaje']}
- Reglas institucionales activas: ${matRulesText}
- Documentos de referencia activos: ${matDocsText}
${input.instruccionesPersonalizadas ? `- Instrucciones personalizadas del docente: ${input.instruccionesPersonalizadas}` : '- Instrucciones personalizadas del docente: Ninguna adicional'}

Devuelve exclusivamente un objeto JSON válido con:
- tituloSugerido: título claro reflejando el tema y la adaptación (máx. 150 caracteres)
- etiquetaCorta: etiqueta breve de 1-3 palabras (ej. "Lectura fácil", "Versión avanzada", "Actividad", "Resumen")
- secciones: arreglo de 2 a 6 bloques ordenados, cada uno con "encabezado" y "contenido"
- notaDocente: nota breve con el criterio didáctico aplicado y recordatorio de revisión docente

Texto original:
"""
${input.textoOriginal}
"""`;

      const callModel = () =>
        ai.models.generateContent({
          model: MODEL,
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                tituloSugerido: { type: Type.STRING },
                secciones: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      encabezado: { type: Type.STRING },
                      contenido: { type: Type.STRING },
                    },
                    required: ['encabezado', 'contenido'],
                  },
                },
                etiquetaCorta: { type: Type.STRING },
                notaDocente: { type: Type.STRING },
              },
              required: ['tituloSugerido', 'secciones', 'etiquetaCorta', 'notaDocente'],
            },
          },
        });

      let response;
      try {
        response = await callModel();
      } catch (firstErr) {
        if (isTransientError(firstErr)) {
          await new Promise((r) => setTimeout(r, 800));
          response = await callModel();
        } else {
          throw firstErr;
        }
      }

      const finishReason = response.candidates?.[0]?.finishReason;
      if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
        return res.status(422).json({
          error:
            'Gemini detuvo la adaptación por restricciones de seguridad sobre el contenido. Revisa el texto o las instrucciones e inténtalo de nuevo.',
          recoverable: true,
        });
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(422).json({
          error: 'Gemini devolvió una respuesta vacía al adaptar el material. Puedes volver a intentarlo.',
          recoverable: true,
        });
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(422).json({
          error:
            'Gemini devolvió una respuesta con formato JSON incompleto. Puedes volver a intentarlo sin perder tu texto.',
          recoverable: true,
        });
      }

      const outputValidation = validateGeneratedAdaptationOutput(parsed);
      if (!outputValidation.valid) {
        return res.status(422).json({
          error: outputValidation.error,
          recoverable: true,
          missingFields: outputValidation.missingFields,
          invalidFields: outputValidation.invalidFields,
        });
      }

      return res.json({ adaptation: outputValidation.data });
    } catch (err) {
      logGeminiRouteError('Gemini material adaptation error', err);
      const { status, error, recoverable } = formatGeminiError(err);
      return res.status(status).json({ error, recoverable });
    }
  }

  app.post('/api/materials/adapt', requireFirebaseAuth, adaptMaterialHandler);
  app.post('/api/gemini/adapt-material', requireFirebaseAuth, adaptMaterialHandler);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AulaNexo server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
