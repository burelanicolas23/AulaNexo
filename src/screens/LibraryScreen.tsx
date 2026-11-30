import React, { useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { StatusBadge } from '../components/StatusBadge';
import { useAulaNexo } from '../context/AulaNexoContext';
import { LibraryResource } from '../types';

export const LibraryScreen: React.FC = () => {
  const { user, effectiveRole, library, rubrics, courses, subjects, navigate, openLibraryItem, archiveLibraryItem } = useAulaNexo();
  const [search, setSearch] = useState('');
  const [filterCurso, setFilterCurso] = useState('Todos');
  const [filterAsignatura, setFilterAsignatura] = useState('Todas');
  const [filterTipo, setFilterTipo] = useState('Todos');
  const [filterAutor, setFilterAutor] = useState('Todos');
  const [filterEstado, setFilterEstado] = useState('Todos');

  const [itemToArchive, setItemToArchive] = useState<LibraryResource | null>(null);
  const archiveDialogRef = useRef<HTMLDialogElement>(null);

  const combinedLibrary = useMemo(() => {
    const rubricEntries: LibraryResource[] = rubrics.map((r) => ({
      id: `lib-${r.id}`,
      institutionId: r.institutionId,
      titulo: r.titulo,
      tipo: 'Rúbrica',
      curso: r.curso,
      asignatura: r.asignatura,
      autor: r.authorName,
      ownerUid: r.ownerUid,
      estado: r.estado,
      createdAtLabel: r.createdAtLabel,
      actualizado: r.updatedAtLabel,
      linkedId: r.evaluationId || r.id,
      historialBasico: r.historialBasico,
    }));
    const existingIds = new Set(library.map((l) => l.id));
    return [...library, ...rubricEntries.filter((r) => !existingIds.has(r.id))];
  }, [library, rubrics]);

  const courseOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...courses.map((c) => c.nombre),
          ...combinedLibrary.map((i) => i.curso).filter(Boolean),
        ])
      ),
    [courses, combinedLibrary]
  );

  const subjectOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...subjects.map((s) => s.nombre),
          ...combinedLibrary.map((i) => i.asignatura).filter((a) => Boolean(a) && a !== 'Todas'),
        ])
      ),
    [subjects, combinedLibrary]
  );

  const authorOptions = useMemo(
    () => Array.from(new Set(combinedLibrary.map((i) => i.autor).filter(Boolean))),
    [combinedLibrary]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedLibrary.filter((item) => {
      if (q) {
        const hay = `${item.titulo} ${item.codigo || ''} ${item.asignatura} ${item.curso} ${item.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterCurso !== 'Todos' && !item.curso.includes(filterCurso)) return false;
      if (filterAsignatura !== 'Todas' && !item.asignatura.includes(filterAsignatura)) return false;
      if (filterTipo !== 'Todos' && item.tipo !== filterTipo) return false;
      if (filterAutor !== 'Todos' && item.autor !== filterAutor) return false;
      if (filterEstado !== 'Todos' && item.estado !== filterEstado) return false;
      return true;
    });
  }, [combinedLibrary, search, filterCurso, filterAsignatura, filterTipo, filterAutor, filterEstado]);

  const confirmArchive = (item: LibraryResource) => {
    setItemToArchive(item);
    archiveDialogRef.current?.showModal();
  };

  return (
    <AppShell mobileTitle="Biblioteca institucional" mobileBackTo="dashboard">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg text-light-on-surface">Biblioteca institucional</h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Plantillas oficiales, documentos curriculares, planificaciones, evaluaciones y materiales adaptados.
            </p>
          </div>
          {effectiveRole === 'docente' ? (
            <button
              type="button"
              onClick={() => navigate('planner-wizard')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary self-start sm:self-auto"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              <span>Crear recurso</span>
            </button>
          ) : effectiveRole === 'coordinador' ? (
            <button
              type="button"
              onClick={() => navigate('coordination')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg shadow-sm hover:opacity-90 self-start sm:self-auto"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">rate_review</span>
              <span>Ir a revisiones</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('coordination', { anchor: 'configuracion' })}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary self-start sm:self-auto"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">settings</span>
              <span>Plantillas y reglas</span>
            </button>
          )}
        </header>

        {/* Barra de búsqueda y 5 filtros */}
        <section
          aria-label="Filtros de biblioteca"
          className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-4 flex flex-col gap-4"
        >
          <div className="relative flex items-center">
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-[20px] text-light-outline absolute left-3.5 pointer-events-none"
            >
              search
            </span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por título, palabra clave o código curricular..."
              className="w-full rounded border border-light-outline-variant pl-10 pr-4 py-2.5 font-body text-body-md"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select
              aria-label="Filtrar por curso"
              value={filterCurso}
              onChange={(e) => setFilterCurso(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
            >
              <option value="Todos">Curso: Todos</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar por asignatura"
              value={filterAsignatura}
              onChange={(e) => setFilterAsignatura(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
            >
              <option value="Todas">Asignatura: Todas</option>
              {subjectOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar por tipo de recurso"
              value={filterTipo}
              onChange={(e) => setFilterTipo(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
            >
              <option value="Todos">Tipo de recurso: Todos</option>
              <option value="Plantilla">Plantilla oficial</option>
              <option value="Documento curricular">Documento curricular</option>
              <option value="Planificación">Planificación</option>
              <option value="Evaluación">Evaluación</option>
              <option value="Rúbrica">Rúbrica</option>
              <option value="Material adaptado">Material adaptado</option>
            </select>
            <select
              aria-label="Filtrar por autor"
              value={filterAutor}
              onChange={(e) => setFilterAutor(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
            >
              <option value="Todos">Autor: Todos</option>
              {authorOptions.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            <select
              aria-label="Filtrar por estado de aprobación"
              value={filterEstado}
              onChange={(e) => setFilterEstado(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
            >
              <option value="Todos">Estado: Todos</option>
              <option value="Borrador">Borrador</option>
              <option value="Pendiente de revisión">Pendiente de revisión</option>
              <option value="Devuelto para cambios">Devuelto para cambios</option>
              <option value="Aprobado">Aprobado</option>
              <option value="Archivado">Archivado</option>
            </select>
          </div>
        </section>

        {/* Tabla institucional */}
        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="p-10 flex flex-col items-center justify-center text-center gap-3">
              <span className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">folder_off</span>
              </span>
              <h2 className="font-title text-title-lg text-light-on-surface">No hay recursos con esos filtros</h2>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-sm">
                Prueba a limpiar los filtros o crea una nueva planificación o evaluación para tu departamento.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilterCurso('Todos');
                  setFilterAsignatura('Todas');
                  setFilterTipo('Todos');
                  setFilterAutor('Todos');
                  setFilterEstado('Todos');
                }}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
              >
                Restablecer filtros
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant/60">
                <tr>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">Recurso</th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">Tipo</th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                    Curso y asignatura
                  </th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">Autor</th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">Estado</th>
                  <th scope="col" className="px-4 py-3 font-label text-label-md text-light-on-surface-variant text-right">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/40 font-body text-body-md">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-light-surface-container-low/50">
                    <td className="px-4 py-3.5 font-medium text-light-on-surface">
                      <button
                        type="button"
                        onClick={() => openLibraryItem(item)}
                        className="text-left hover:text-light-primary hover:underline"
                      >
                        {item.titulo}
                        {item.codigo && (
                          <span className="ml-2 font-mono text-mono-sm text-light-on-surface-variant">
                            {item.codigo}
                          </span>
                        )}
                      </button>
                      <p className="font-mono text-mono-sm text-light-on-surface-variant mt-0.5">
                        {item.linkedId || item.id} · Act.: {item.actualizado}
                      </p>
                      {item.reviewComment && (
                        <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5 truncate max-w-md">
                          Comentario: {item.reviewComment}
                        </p>
                      )}
                      {item.seccionesPorCorregir && item.seccionesPorCorregir.length > 0 && (
                        <p className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-error-container/70 text-on-error-container font-label text-label-sm">
                          <span className="material-symbols-outlined text-[13px]" aria-hidden="true">flag</span>
                          <span>
                            {item.seccionesPorCorregir.length}{' '}
                            {item.seccionesPorCorregir.length === 1
                              ? 'sección por corregir'
                              : 'secciones por corregir'}
                          </span>
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-light-on-surface-variant">{item.tipo}</td>
                    <td className="px-4 py-3.5 text-light-on-surface-variant">
                      {item.curso}
                      {item.asignatura && item.asignatura !== 'Todas' ? ` · ${item.asignatura.split(' ')[0]}` : ''}
                    </td>
                    <td className="px-4 py-3.5 text-light-on-surface-variant">{item.autor}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={item.estado} />
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {item.estado === 'Archivado' ? (
                        <span className="text-light-outline font-label text-label-md">Histórico</span>
                      ) : item.tipo === 'Plantilla' ? (
                        <button
                          type="button"
                          onClick={() => openLibraryItem(item)}
                          className="text-light-primary font-label text-label-md hover:underline"
                        >
                          {effectiveRole === 'docente' ? 'Usar' : 'Ver'}
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openLibraryItem(item)}
                            className="text-light-primary font-label text-label-md hover:underline"
                          >
                            {effectiveRole === 'coordinador'
                              ? 'Revisar'
                              : item.tipo === 'Material adaptado' &&
                                (item.ownerUid ? item.ownerUid === user.uid : item.autor === user.name)
                              ? 'Editar'
                              : 'Abrir'}
                          </button>
                          {(effectiveRole === 'administrador' ||
                            (effectiveRole === 'docente' &&
                              (item.ownerUid ? item.ownerUid === user.uid : item.autor === user.name) &&
                              item.estado !== 'Aprobado')) && (
                            <button
                              type="button"
                              onClick={() => confirmArchive(item)}
                              className="text-light-on-surface-variant hover:text-light-error font-label text-label-md"
                            >
                              Archivar
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {/* Modal confirmar archivar */}
      <dialog
        ref={archiveDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="library-archive-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <header className="flex items-start gap-3 mb-4">
          <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">archive</span>
          </span>
          <div>
            <h2 id="library-archive-title" className="font-title text-title-lg text-light-on-surface">
              ¿Archivar recurso de la biblioteca?
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              «{itemToArchive?.titulo}» pasará al estado «Archivado» y dejará de aparecer en las búsquedas activas.
            </p>
          </div>
        </header>
        <footer className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => archiveDialogRef.current?.close()}
            className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              if (itemToArchive) archiveLibraryItem(itemToArchive.id);
              archiveDialogRef.current?.close();
            }}
            className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg"
          >
            Sí, archivar
          </button>
        </footer>
      </dialog>
    </AppShell>
  );
};
