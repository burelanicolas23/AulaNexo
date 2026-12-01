import React from 'react';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AulaNexoProvider, useAulaNexo } from './context/AulaNexoContext';
import { CoordinationScreen } from './screens/CoordinationScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { EvaluationCreatorScreen } from './screens/EvaluationCreatorScreen';
import { EvaluationViewerScreen } from './screens/EvaluationViewerScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { LoginScreen } from './screens/LoginScreen';
import { MaterialAdapterScreen } from './screens/MaterialAdapterScreen';
import { PlanEditorScreen } from './screens/PlanEditorScreen';
import { PlannerWizardScreen } from './screens/PlannerWizardScreen';
import { PrivacyPolicyScreen } from './screens/PrivacyPolicyScreen';
import { SystemStatesScreen } from './screens/SystemStatesScreen';

const ScreenRouter: React.FC = () => {
  const { currentScreen } = useAulaNexo();

  if (currentScreen === 'login') {
    return <LoginScreen />;
  }

  if (currentScreen === 'privacy') {
    return <PrivacyPolicyScreen />;
  }

  return (
    <ProtectedRoute>
      {currentScreen === 'dashboard' && <DashboardScreen />}
      {currentScreen === 'planner-wizard' && <PlannerWizardScreen />}
      {currentScreen === 'plan-editor' && <PlanEditorScreen />}
      {currentScreen === 'evaluation-creator' && <EvaluationCreatorScreen />}
      {currentScreen === 'evaluation-viewer' && <EvaluationViewerScreen />}
      {currentScreen === 'material-adapter' && <MaterialAdapterScreen />}
      {currentScreen === 'library' && <LibraryScreen />}
      {currentScreen === 'coordination' && <CoordinationScreen />}
      {currentScreen === 'system-states' && <SystemStatesScreen />}
    </ProtectedRoute>
  );
};

export default function App() {
  return (
    <AulaNexoProvider>
      <ScreenRouter />
    </AulaNexoProvider>
  );
}
