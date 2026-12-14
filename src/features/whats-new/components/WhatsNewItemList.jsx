import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { t, useLanguage } from '../../language/LanguageContext.jsx';
import { localizedText } from '../model.js';

export default function WhatsNewItemList({ items, onOpen }) {
  useTranslation();
  const { language } = useLanguage();
  const Arrow = language === 'he' ? ArrowLeft : ArrowRight;
  return (
    <ul className="whatsNewItems">
      {items.map((item) => (
        <li key={item.id} className="whatsNewItem">
          <div className="whatsNewItemText">
            <h3>{localizedText(item.title, language)}</h3>
            <p>{localizedText(item.description, language)}</p>
          </div>
          <button type="button" className="secondary whatsNewShowMe" onClick={() => onOpen(item.path)}>
            {t('whatsNew.showMe')}
            <Arrow size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
