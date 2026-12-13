// "What's new" entries shown to staff after each update. New features only —
// no bug fixes or internal changes.
//
// How to add a release:
// - Add a new object at the TOP of the list. Its `id` is the release date
//   (YYYY-MM-DD); users who have not seen that id get the popup once.
// - 2–5 items per release. Title = what was added, description = one sentence
//   on what it gives the employee, in plain words.
// - `path` is where the "Show me" button leads (an /app/* route).
// - `audience` lists the roles that see the item: field_worker, drafter,
//   manager, admin, viewer. Omit it to show the item to every role.
// - Every title/description needs he, en, el and pt.

export const releases = [
  {
    id: '2026-12-13',
    items: [
      {
        id: 'attendance-correction',
        audience: ['field_worker', 'manager', 'admin'],
        path: '/app/my-attendance',
        title: {
          he: 'תיקון שעות נוכחות',
          en: 'Correct your attendance times',
          el: 'Διόρθωση ωρών παρουσίας',
          pt: 'Corrigir as horas de presença',
        },
        description: {
          he: 'שכחת להחתים כניסה או יציאה? בדוח הנוכחות שלך אפשר עכשיו לתקן את השעות בעצמך, והסיכום מתעדכן מיד.',
          en: 'Forgot to clock in or out? You can now fix the times yourself in your attendance report, and the total updates right away.',
          el: 'Ξέχασες να χτυπήσεις κάρτα; Τώρα μπορείς να διορθώσεις μόνος σου τις ώρες στην αναφορά παρουσίας σου και το σύνολο ενημερώνεται αμέσως.',
          pt: 'Esqueceu-se de registar a entrada ou a saída? Agora pode corrigir as horas no seu relatório de presença e o total é atualizado de imediato.',
        },
      },
      {
        id: 'petty-cash',
        audience: ['field_worker', 'drafter', 'manager', 'admin'],
        path: '/app/petty-cash',
        title: {
          he: 'קופה קטנה – קבלות מהטלפון',
          en: 'Petty cash – receipts from your phone',
          el: 'Ταμείο μικροεξόδων – αποδείξεις από το κινητό',
          pt: 'Caixa pequena – recibos a partir do telemóvel',
        },
        description: {
          he: 'מצלמים את הקבלה, בוחרים סוג הוצאה ושולחים. הנהלת החשבונות מקבלת הכול מסודר לפי חודש, בלי ניירת.',
          en: 'Snap the receipt, pick the expense type and submit. Accounting gets everything sorted by month, no paperwork.',
          el: 'Φωτογράφισε την απόδειξη, διάλεξε τον τύπο εξόδου και υπόβαλέ την. Το λογιστήριο τα λαμβάνει όλα οργανωμένα ανά μήνα, χωρίς χαρτιά.',
          pt: 'Fotografe o recibo, escolha o tipo de despesa e envie. A contabilidade recebe tudo organizado por mês, sem papéis.',
        },
      },
      {
        id: 'work-diaries',
        audience: ['field_worker', 'drafter', 'manager', 'admin'],
        path: '/app/projects',
        title: {
          he: 'יומן עבודה בכל פרויקט',
          en: 'Work diary in every project',
          el: 'Ημερολόγιο εργασιών σε κάθε έργο',
          pt: 'Diário de obra em todos os projetos',
        },
        description: {
          he: 'לכל פרויקט יש עכשיו לשונית "יומני עבודה", כדי לתעד מה נעשה בשטח בכל יום.',
          en: 'Every project now has a "Work diaries" tab for recording what was done on site each day.',
          el: 'Κάθε έργο έχει πλέον καρτέλα «Ημερολόγια εργασιών» για να καταγράφεις τι έγινε στο πεδίο κάθε μέρα.',
          pt: 'Todos os projetos têm agora um separador "Diários de obra" para registar o que foi feito em obra todos os dias.',
        },
      },
      {
        id: 'chat-mark-all-read',
        audience: ['field_worker', 'drafter', 'manager', 'admin'],
        path: '/app/chat',
        title: {
          he: 'צ׳אט: סימון הכול כנקרא',
          en: 'Chat: mark all as read',
          el: 'Συνομιλία: σήμανση όλων ως αναγνωσμένων',
          pt: 'Conversa: marcar todas como lidas',
        },
        description: {
          he: 'רואים בתפריט כמה הודעות לא נקראו, ובלחיצה אחת אפשר לסמן את כולן כנקראו.',
          en: 'The menu shows how many messages are unread, and one tap marks them all as read.',
          el: 'Το μενού δείχνει πόσα μηνύματα δεν έχουν διαβαστεί και με ένα πάτημα τα σημαίνεις όλα ως αναγνωσμένα.',
          pt: 'O menu mostra quantas mensagens estão por ler e, com um toque, marca todas como lidas.',
        },
      },
      {
        id: 'project-network-folders',
        audience: ['drafter', 'manager', 'admin'],
        path: '/app/projects',
        title: {
          he: 'פתיחת תיקיית הפרויקט מהכרטיס',
          en: 'Open the project folder from its card',
          el: 'Άνοιγμα του φακέλου του έργου από την κάρτα του',
          pt: 'Abrir a pasta do projeto a partir do cartão',
        },
        description: {
          he: 'בכרטיס הפרויקט יש כפתור שפותח את תיקיית הפרויקט ברשת במחשב, בלי לחפש. דורש התקנה חד־פעמית של פותחן התיקיות.',
          en: 'A button on the project card opens its network folder on your computer, no searching. Requires a one-time install of the folder opener.',
          el: 'Ένα κουμπί στην κάρτα του έργου ανοίγει τον φάκελό του στο δίκτυο στον υπολογιστή σου, χωρίς αναζήτηση. Απαιτεί εφάπαξ εγκατάσταση του προγράμματος ανοίγματος φακέλων.',
          pt: 'Um botão no cartão do projeto abre a pasta de rede no seu computador, sem procurar. Requer uma instalação única do abridor de pastas.',
        },
      },
    ],
  },
];
