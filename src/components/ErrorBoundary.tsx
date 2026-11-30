import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Ha ocurrido un error inesperado en la aplicación.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center p-6">
          <section className="max-w-lg w-full bg-light-surface-container-lowest rounded-lg border border-light-error/40 shadow-sm p-6 flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">error</span>
              </span>
              <div className="flex flex-col gap-1">
                <h1 className="font-title text-title-lg text-light-on-surface">
                  Error de acceso o permisos
                </h1>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  No se pudo completar la operación solicitada. Verifica tu sesión y los permisos de tu rol institucional.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="self-end px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
            >
              Reintentar
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
