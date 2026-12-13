import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { FinanceCollectionsWorkspace } from './FinanceWorkspace.jsx';
export { FinanceCollectionsWorkspace } from './FinanceWorkspace.jsx';

export default function FinanceCollectionsPage() {
  const { profile, logout, isFinanceCollections } = useAuth();
  if (!isFinanceCollections) return <Navigate to="/app" replace />;
  return <FinanceCollectionsWorkspace profile={profile} onLogout={logout} />;
}
