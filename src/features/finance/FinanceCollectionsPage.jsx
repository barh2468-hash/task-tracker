import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { FileSpreadsheet, LogOut } from 'lucide-react';
import { useAuth } from '../auth/useAuth.js';
import { t, useLanguage } from '../language/LanguageContext.jsx';
import { languageOptions } from '../language/languages.js';
import './finance.css';

export function FinanceCollectionsWorkspace({ profile, onLogout }) {
  useTranslation();
  const { language, setLanguage } = useLanguage();

  return (
    <div className="financeWorkspace">
      <header className="financeHeader">
        <div className="financeBrand">
          <img src="/logo.png" alt={t('finance.logo')} />
          <div>
            <h1>{t('finance.role')}</h1>
            <span dir="auto">{profile?.full_name}</span>
          </div>
        </div>
        <div className="financeActions">
          <label>
            {t('finance.language')}
            <select value={language} onChange={(event) => setLanguage(event.target.value)}>
              {languageOptions.map(({ code, labelKey }) => (
                <option key={code} value={code}>{t(labelKey)}</option>
              ))}
            </select>
          </label>
          <button type="button" className="secondary" onClick={onLogout}>
            <LogOut size={16} aria-hidden="true" /> {t('finance.signOut')}
          </button>
        </div>
      </header>
      <main className="financeMain">
        <p>{t('finance.subtitle')}</p>
        <section className="card financeEmpty" aria-labelledby="finance-aging-title">
          <FileSpreadsheet size={40} aria-hidden="true" />
          <h2 id="finance-aging-title">{t('finance.agingTitle')}</h2>
          <p>{t('finance.agingPending')}</p>
        </section>
      </main>
    </div>
  );
}

export default function FinanceCollectionsPage() {
  const { profile, logout, isFinanceCollections } = useAuth();
  if (!isFinanceCollections) return <Navigate to="/app" replace />;
  return <FinanceCollectionsWorkspace profile={profile} onLogout={logout} />;
}
