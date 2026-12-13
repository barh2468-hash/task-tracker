import {
  heFinanceWorkspace,
  enFinanceWorkspace,
  elFinanceWorkspace,
} from './workspaceTranslations.js';
import { heFinanceMail, enFinanceMail, elFinanceMail } from './mailTranslations.js';
export const heFinance = {
  ...heFinanceWorkspace,
  ...heFinanceMail,
  'finance.role': 'כספים וגבייה',
  'finance.subtitle': 'סביבת העבודה לכספים וגבייה',
  'finance.agingTitle': 'גיול חשבונות',
  'finance.agingPending': 'מודול גיול החשבונות יתווסף בהמשך.',
  'finance.language': 'בחירת שפה',
  'finance.signOut': 'יציאה',
  'finance.logo': 'לוגו מאיה',
  'finance.accessDenied': 'לתפקיד כספים וגבייה אין גישה לכלי התפעול.',
};

export const enFinance = {
  ...enFinanceWorkspace,
  ...enFinanceMail,
  'finance.role': 'Finance and Collections',
  'finance.subtitle': 'Finance and collections workspace',
  'finance.agingTitle': 'Accounts aging',
  'finance.agingPending': 'The accounts aging module will be added later.',
  'finance.language': 'Choose language',
  'finance.signOut': 'Sign out',
  'finance.logo': 'Maya logo',
  'finance.accessDenied': 'Finance and collections accounts cannot access operational tools.',
};

export const elFinance = {
  ...elFinanceWorkspace,
  ...elFinanceMail,
  'finance.role': 'Οικονομικά και εισπράξεις',
  'finance.subtitle': 'Χώρος εργασίας οικονομικών και εισπράξεων',
  'finance.agingTitle': 'Ανάλυση παλαιότητας υπολοίπων',
  'finance.agingPending': 'Η ενότητα ανάλυσης παλαιότητας υπολοίπων θα προστεθεί αργότερα.',
  'finance.language': 'Επιλογή γλώσσας',
  'finance.signOut': 'Αποσύνδεση',
  'finance.logo': 'Λογότυπο Maya',
  'finance.accessDenied':
    'Οι λογαριασμοί οικονομικών και εισπράξεων δεν έχουν πρόσβαση στα εργαλεία λειτουργίας.',
};
