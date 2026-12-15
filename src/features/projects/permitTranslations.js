const messages = {
  openTab: ['פתיחת לשונית ההיתרים', 'Open the permits tab', 'Άνοιγμα της καρτέλας αδειών', 'Abrir o separador de autorizações'],
  receivedTitle: ['מסמך היתר חדש בפרויקט {{project}}', 'New permit document for {{project}}', 'Νέο έγγραφο άδειας για το έργο {{project}}', 'Novo documento de autorização para {{project}}'],
  receivedBody: ['נוסף מסמך היתר בתיקייה של {{company}}.', 'A permit document was added to the folder for {{company}}.', 'Προστέθηκε έγγραφο άδειας στον φάκελο της εταιρείας {{company}}.', 'Foi adicionado um documento de autorização à pasta de {{company}}.'],
  linkError: ['פתיחת הקובץ נכשלה. נסו שוב.', 'Could not open the file. Try again.', 'Δεν ήταν δυνατό το άνοιγμα του αρχείου. Δοκιμάστε ξανά.', 'Não foi possível abrir o ficheiro. Tente novamente.'],
  title: ['היתרים', 'Permits', 'Άδειες', 'Autorizações'],
  localPilot: ['פיילוט מקומי', 'Local pilot', 'Τοπική δοκιμή', 'Piloto local'],
  source: ['קובצי PDF מתיקיית ההיתרים המקושרת לפרויקט.', 'PDFs from the permits folder linked to this project.', 'Αρχεία PDF από τον φάκελο αδειών του έργου.', 'PDF da pasta de autorizações associada ao projeto.'],
  shared: ['היתרים ותיאומי תשתיות ששותפו עם צוות הפרויקט.', 'Permits and utility coordination documents shared with the project team.', 'Άδειες και έγγραφα συντονισμού δικτύων που έχουν κοινοποιηθεί στην ομάδα του έργου.', 'Autorizações e documentos de coordenação de infraestruturas partilhados com a equipa do projeto.'],
  folders: ['תיקיות חברות', 'Company folders', 'Φάκελοι εταιρειών', 'Pastas de empresas'],
  count: ['{{amount}} קובצי PDF', '{{amount}} PDF files', '{{amount}} αρχεία PDF', '{{amount}} ficheiros PDF'],
  count_one: ['{{amount}} קובץ PDF', '{{amount}} PDF file', '{{amount}} αρχείο PDF', '{{amount}} ficheiro PDF'],
  empty: ['עדיין אין תיקיות היתרים בפרויקט.', 'There are no permit folders for this project yet.', 'Δεν υπάρχουν ακόμη φάκελοι αδειών για αυτό το έργο.', 'Ainda não existem pastas de autorizações para este projeto.'],
  noPdf: ['אין קובצי PDF בתיקייה הזאת.', 'This folder has no PDF files.', 'Αυτός ο φάκελος δεν περιέχει αρχεία PDF.', 'Esta pasta não contém ficheiros PDF.'],
  loading: ['טוען היתרים…', 'Loading permits…', 'Φόρτωση αδειών…', 'A carregar autorizações…'],
  loadError: ['לא הצלחנו לטעון את ההיתרים.', 'Could not load the permits.', 'Δεν ήταν δυνατή η φόρτωση των αδειών.', 'Não foi possível carregar as autorizações.'],
  refresh: ['רענון היתרים', 'Refresh permits', 'Ανανέωση αδειών', 'Atualizar autorizações'],
  openFile: ['צפייה ב־{{name}}', 'View {{name}}', 'Προβολή {{name}}', 'Ver {{name}}'],
  downloadFile: ['הורדת {{name}}', 'Download {{name}}', 'Λήψη του αρχείου {{name}}', 'Descarregar {{name}}'],
  view: ['צפייה', 'View', 'Προβολή', 'Ver'],
  download: ['הורדה', 'Download', 'Λήψη', 'Descarregar'],
  language: ['שפה', 'Language', 'Γλώσσα', 'Idioma'],
  discussion: ['דיון', 'Discussion', 'Συζήτηση', 'Discussão'],
  localDiscussion: ['דיון הפרויקט זמין אחרי כניסה לאפליקציה.', 'Sign in to view the project discussion.', 'Συνδεθείτε για να δείτε τη συζήτηση του έργου.', 'Inicie sessão para ver a discussão do projeto.'],
  scan: ['בחירת תיקיית הפרויקט', 'Select the project folder', 'Επιλογή φακέλου έργου', 'Selecionar a pasta do projeto'],
  scanLinked: ['סריקת התיקייה המקושרת', 'Scan the linked folder', 'Σάρωση του συνδεδεμένου φακέλου', 'Analisar a pasta associada'],
  scanHelp: ['בחרו את תיקיית הפרויקט המקושרת כדי לסרוק את תיקיית ההיתרים שבתוכה.', 'Select the linked project folder to scan its permits folder.', 'Επιλέξτε τον συνδεδεμένο φάκελο έργου για σάρωση του φακέλου αδειών του.', 'Selecione a pasta associada ao projeto para analisar a pasta de autorizações.'],
  scanning: ['סורק תיקייה…', 'Scanning folder…', 'Σάρωση φακέλου…', 'A analisar a pasta…'],
  wrongFolder: ['בחרו את תיקיית הפרויקט שמספר ההזמנה שלה {{order}}.', 'Select the project folder with order number {{order}}.', 'Επιλέξτε τον φάκελο έργου με αριθμό παραγγελίας {{order}}.', 'Selecione a pasta do projeto com o número de pedido {{order}}.'],
  missingFolder: ['בתיקיית הפרויקט צריכה להיות תיקיית היתרים אחת.', 'The project folder must contain one permits folder.', 'Ο φάκελος έργου πρέπει να περιέχει έναν φάκελο αδειών.', 'A pasta do projeto deve conter uma pasta de autorizações.'],
  scanError: ['לא הצלחנו לקרוא את התיקייה. בדקו שהמחשב מחובר לרשת ושיש לכם גישה לתיקייה.', 'Could not read the folder. Check your network connection and folder access.', 'Δεν ήταν δυνατή η ανάγνωση του φακέλου. Ελέγξτε τη σύνδεση στο δίκτυο και την πρόσβαση στον φάκελο.', 'Não foi possível ler a pasta. Verifique a ligação à rede e o acesso à pasta.'],
  browserError: ['כדי לבחור תיקייה, פתחו את האפליקציה ב־Chrome או ב־Edge במחשב.', 'Open the app in Chrome or Edge on a desktop computer to select a folder.', 'Για να επιλέξετε φάκελο, ανοίξτε την εφαρμογή σε Chrome ή Edge σε υπολογιστή.', 'Abra a aplicação no Chrome ou Edge num computador para selecionar uma pasta.'],
  share: ['שיתוף עם צוות הפרויקט', 'Share with the project team', 'Κοινοποίηση στην ομάδα του έργου', 'Partilhar com a equipa do projeto'],
  review: ['נמצאו {{folders}} תיקיות ו־{{files}} קובצי PDF לשיתוף עם צוות הפרויקט.', 'Found {{folders}} folders and {{files}} PDF files to share with the project team.', 'Βρέθηκαν {{folders}} φάκελοι και {{files}} αρχεία PDF για κοινοποίηση στην ομάδα του έργου.', 'Foram encontradas {{folders}} pastas e {{files}} ficheiros PDF para partilhar com a equipa do projeto.'],
  sharing: ['משתף קבצים…', 'Sharing files…', 'Κοινοποίηση αρχείων…', 'A partilhar ficheiros…'],
  success: ['תיקיות ההיתרים שותפו עם צוות הפרויקט.', 'The permit folders were shared with the project team.', 'Οι φάκελοι αδειών κοινοποιήθηκαν στην ομάδα του έργου.', 'As pastas de autorizações foram partilhadas com a equipa do projeto.'],
  saveError: ['עדכון תיקיות ההיתרים נכשל. אפשר לנסות שוב.', 'Could not update the permit folders. You can try again.', 'Δεν ήταν δυνατή η ενημέρωση των φακέλων αδειών. Μπορείτε να δοκιμάσετε ξανά.', 'Não foi possível atualizar as pastas de autorizações. Pode tentar novamente.'],
  fileError: ['לא הצלחנו לשתף את {{name}}. בדקו את החיבור ונסו שוב.', 'Could not share {{name}}. Check your connection and try again.', 'Δεν ήταν δυνατή η κοινοποίηση του αρχείου {{name}}. Ελέγξτε τη σύνδεση και δοκιμάστε ξανά.', 'Não foi possível partilhar {{name}}. Verifique a ligação e tente novamente.'],
  invalidPdf: ['{{name}} צריך להיות קובץ PDF תקין בגודל של עד 20 MB.', '{{name}} must be a valid PDF of up to 20 MB.', 'Το αρχείο {{name}} πρέπει να είναι έγκυρο PDF έως 20 MB.', '{{name}} tem de ser um PDF válido de até 20 MB.'],
};

function languageAt(index) {
  return Object.fromEntries(Object.entries(messages).map(([key, values]) => [`permits.${key}`, values[index]]));
}

export const hePermits = languageAt(0);
export const enPermits = languageAt(1);
export const elPermits = languageAt(2);
export const ptPermits = languageAt(3);
