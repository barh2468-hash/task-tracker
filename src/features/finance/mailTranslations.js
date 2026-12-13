import { localeForLanguage } from '../language/locale.js';
import { balance, localClock } from './model.js';
export const heFinanceMail = {
  'finance.mail.before':
    'שלום רב,\n\nתזכורת לקראת מועד התשלום של חשבון {{number}}, עבור {{project}}.\nיתרה לתשלום: {{amount}}.\nמועד הפירעון: {{due}}.\n\nנודה לאישור שהחשבון נקלט ושהתשלום מתוכנן למועדו. אם התשלום כבר בוצע, נשמח לקבל אסמכתה לבדיקה.\n\nתודה רבה,\nמחלקת כספים וגבייה — קבוצת מאיה',
  'finance.mail.after':
    'שלום רב,\n\nבהמשך לחשבון {{number}}, עבור {{project}}, נבקש עדכון בנוגע לתשלום.\nהיתרה הרשומה אצלנו: {{amount}}.\nמועד הפירעון המקורי: {{due}}.\n\nנודה לעדכון לגבי מועד התשלום הצפוי. אם התשלום כבר בוצע, נשמח לקבל אסמכתה לבדיקה.\n\nתודה רבה,\nמחלקת כספים וגבייה — קבוצת מאיה',
};
export const enFinanceMail = {
  'finance.mail.before':
    'Hello,\n\nThis is a reminder of the upcoming payment for account {{number}}, for {{project}}.\nOutstanding balance: {{amount}}.\nDue date: {{due}}.\n\nPlease confirm that the account has been received and payment is scheduled. If payment has already been made, please share the payment reference for verification.\n\nThank you,\nFinance and Collections — Maya Group',
  'finance.mail.after':
    'Hello,\n\nWe would appreciate an update on payment for account {{number}}, for {{project}}.\nOur recorded outstanding balance: {{amount}}.\nOriginal due date: {{due}}.\n\nPlease advise when payment is expected. If payment has already been made, please share the payment reference for verification.\n\nThank you,\nFinance and Collections — Maya Group',
};
export const elFinanceMail = {
  'finance.mail.before':
    'Καλημέρα σας,\n\nΥπενθύμιση για την επερχόμενη πληρωμή του λογαριασμού {{number}}, για {{project}}.\nΑνεξόφλητο υπόλοιπο: {{amount}}.\nΗμερομηνία λήξης: {{due}}.\n\nΠαρακαλούμε επιβεβαιώστε ότι παραλάβατε τον λογαριασμό και ότι η πληρωμή έχει προγραμματιστεί. Εάν έχει ήδη πραγματοποιηθεί, παρακαλούμε στείλτε το αποδεικτικό για έλεγχο.\n\nΕυχαριστούμε,\nΟικονομικά και εισπράξεις — Όμιλος Maya',
  'finance.mail.after':
    'Καλημέρα σας,\n\nΠαρακαλούμε ενημερώστε μας σχετικά με την πληρωμή του λογαριασμού {{number}}, για {{project}}.\nΤο ανεξόφλητο υπόλοιπο στα αρχεία μας: {{amount}}.\nΑρχική ημερομηνία λήξης: {{due}}.\n\nΠαρακαλούμε ενημερώστε μας για την αναμενόμενη ημερομηνία πληρωμής. Εάν έχει ήδη πραγματοποιηθεί, παρακαλούμε στείλτε το αποδεικτικό για έλεγχο.\n\nΕυχαριστούμε,\nΟικονομικά και εισπράξεις — Όμιλος Maya',
};
export function mailText(language, record, asOf = localClock().date) {
  const dictionary =
    { he: heFinanceMail, en: enFinanceMail, el: elFinanceMail }[language] || heFinanceMail;
  const locale = localeForLanguage(language),
    values = {
      number: record.number,
      project: record.project || record.client,
      amount: new Intl.NumberFormat(locale, { style: 'currency', currency: 'ILS' }).format(
        balance(record) / 100,
      ),
      due: new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Hebron', dateStyle: 'short' }).format(
        new Date(`${record.dueOn}T12:00:00Z`),
      ),
    };
  return dictionary[asOf > record.dueOn ? 'finance.mail.after' : 'finance.mail.before'].replace(
    /{{(\w+)}}/g,
    (_, key) => values[key],
  );
}
