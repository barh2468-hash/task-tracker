import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth.js';
import { canUsePettyCash, isAccountingRole } from '../features/petty-cash/model.js';
import { t } from '../features/language/LanguageContext.jsx';
import { createPettyCashApi } from '../features/petty-cash/api.js';
import { supabase } from '../services/supabase.js';
import PettyCashWorkspace from '../features/petty-cash/PettyCashWorkspace.jsx';

const pettyCashApi = createPettyCashApi(supabase);

export default function PettyCashPage() {
  const { profile } = useAuth();
  const [search] = useSearchParams();
  if (!canUsePettyCash(profile?.role)) return <Navigate to="/app" replace />;
  return (
    <AuthorizedPettyCash
      key={`${profile.id}:${profile.role}`}
      profile={profile}
      receiptId={search.get('receipt')}
    />
  );
}

function AuthorizedPettyCash({ profile, receiptId }) {
  useTranslation();
  const [access, setAccess] = useState(isAccountingRole(profile.role) ? true : null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (isAccountingRole(profile.role)) return;
    let active = true;
    setError(false);
    pettyCashApi
      .viewAllAccess(profile.id)
      .then((allowed) => {
        if (active) setAccess(allowed);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [profile.id, profile.role, attempt]);
  if (error)
    return (
      <div className="pettyCashWorkspace" role="alert">
        <p>{t('pettyCash.error.load')}</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          {t('pettyCash.retry')}
        </button>
      </div>
    );
  if (access === null)
    return (
      <p className="pettyCashWorkspace" role="status">
        {t('pettyCash.loading')}
      </p>
    );
  return (
    <PettyCashWorkspace
      profile={profile}
      api={pettyCashApi}
      receiptId={receiptId}
      canViewAll={access}
    />
  );
}
