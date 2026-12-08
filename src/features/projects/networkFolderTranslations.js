const entries = [
  ['title', 'תיקיית הפרויקט ברשת', 'Project network folder', 'Φάκελος έργου στο δίκτυο'],
  ['loading', 'מחפש תיקייה לפי מספר ההזמנה…', 'Looking up the folder by order number…', 'Αναζήτηση φακέλου με βάση τον αριθμό παραγγελίας…'],
  ['error', 'לא ניתן לטעון את קישור התיקייה. נסה שוב.', 'Could not load the folder link. Please try again.', 'Δεν ήταν δυνατή η φόρτωση του συνδέσμου φακέλου. Δοκιμάστε ξανά.'],
  ['retry', 'נסה שוב', 'Try again', 'Δοκιμάστε ξανά'],
  ['noOrder', 'לא זוהה מספר הזמנה להתאמת תיקייה.', 'No order number was found to match a folder.', 'Δεν βρέθηκε αριθμός παραγγελίας για αντιστοίχιση φακέλου.'],
  ['notFound', 'לא נמצאה ברשימה תיקייה למספר הזמנה {{number}}.', 'No folder was found in the list for order {{number}}.', 'Δεν βρέθηκε φάκελος στη λίστα για την παραγγελία {{number}}.'],
  ['matched', 'הותאם לפי מספר הזמנה {{number}}', 'Matched by order number {{number}}', 'Αντιστοίχιση με αριθμό παραγγελίας {{number}}'],
  ['open', 'פתיחת תיקיית הפרויקט', 'Open project folder', 'Άνοιγμα φακέλου έργου'],
  ['copy', 'העתקת נתיב', 'Copy path', 'Αντιγραφή διαδρομής'],
  ['copying', 'מעתיק…', 'Copying…', 'Αντιγραφή…'],
  ['copied', 'הנתיב הועתק.', 'Path copied.', 'Η διαδρομή αντιγράφηκε.'],
  ['copyError', 'ההעתקה נכשלה. אפשר להעתיק ידנית מהשדה.', 'Copy failed. You can copy the path manually from the field.', 'Η αντιγραφή απέτυχε. Μπορείτε να αντιγράψετε τη διαδρομή χειροκίνητα από το πεδίο.'],
  ['path', 'נתיב תיקיית הפרויקט', 'Project folder path', 'Διαδρομή φακέλου έργου'],
  ['help', 'פתיחה ישירה דורשת התקנה חד־פעמית של MAYA Folder Opener במחשב Windows עם גישה לכונן הרשת. אם הדפדפן מבקש לפתוח את הרכיב, יש לאשר פתיחה.', 'Direct opening requires a one-time installation of MAYA Folder Opener on a Windows computer with access to the network drive. If the browser asks to open the application, allow it to open.', 'Το άμεσο άνοιγμα απαιτεί εφάπαξ εγκατάσταση του MAYA Folder Opener σε υπολογιστή Windows με πρόσβαση στη μονάδα δικτύου. Εάν το πρόγραμμα περιήγησης ζητήσει να ανοίξει την εφαρμογή, επιτρέψτε το άνοιγμα.'],
  ['native.invalidRequest', 'בקשת פתיחת התיקייה אינה תקינה. יש לפתוח את התיקייה מתוך הפרויקט באפליקציית MAYA.', 'The folder-opening request is invalid. Open the folder from its project in MAYA.', 'Το αίτημα ανοίγματος φακέλου δεν είναι έγκυρο. Ανοίξτε τον φάκελο από το έργο του στο MAYA.'],
  ['native.unknownOrder', 'מספר הזמנה {{number}} אינו ברשימת התיקיות המאושרת במחשב זה. יש לעדכן את רכיב פתיחת התיקיות.', 'Order {{number}} is not in the approved folder list on this computer. Update the folder opener.', 'Η παραγγελία {{number}} δεν περιλαμβάνεται στη λίστα εγκεκριμένων φακέλων σε αυτόν τον υπολογιστή. Ενημερώστε την εφαρμογή ανοίγματος φακέλων.'],
  ['native.unavailable', 'אין כרגע גישה לתיקייה של הזמנה {{number}}. יש לבדוק חיבור לכונן הרשת והרשאות לתיקייה.', 'The folder for order {{number}} is currently unavailable. Check the network drive connection and folder permissions.', 'Ο φάκελος της παραγγελίας {{number}} δεν είναι διαθέσιμος αυτή τη στιγμή. Ελέγξτε τη σύνδεση στη μονάδα δικτύου και τα δικαιώματα φακέλου.'],
  ['native.openError', 'Windows לא הצליח לפתוח את התיקייה של הזמנה {{number}}. יש לבדוק את הגישה לכונן הרשת.', 'Windows could not open the folder for order {{number}}. Check access to the network drive.', 'Τα Windows δεν μπόρεσαν να ανοίξουν τον φάκελο της παραγγελίας {{number}}. Ελέγξτε την πρόσβαση στη μονάδα δικτύου.'],
  ['native.installError', 'רכיב פתיחת התיקיות אינו מותקן כראוי במחשב זה. יש להתקין מחדש את MAYA Folder Opener.', 'The folder opener is not installed correctly on this computer. Reinstall MAYA Folder Opener.', 'Η εφαρμογή ανοίγματος φακέλων δεν έχει εγκατασταθεί σωστά σε αυτόν τον υπολογιστή. Επανεγκαταστήστε το MAYA Folder Opener.'],
];

export const heNetworkFolders = Object.fromEntries(entries.map(([key, he]) => [`projectFolder.${key}`, he]));
export const enNetworkFolders = Object.fromEntries(entries.map(([key, , en]) => [`projectFolder.${key}`, en]));
export const elNetworkFolders = Object.fromEntries(entries.map(([key, , , el]) => [`projectFolder.${key}`, el]));
