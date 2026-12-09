// Directory names and project names are user data; preserve their spelling.
export function parseFolderList(text) {
  const byOrder = new Map();
  const invalid = [];
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const path = line.trim();
    if (!path) continue;
    const name = path.split('\\').at(-1);
    const orderNumber = name.match(/^(\d{7})(?=\s|[-–—]|$)/)?.[1];
    if (!orderNumber || !folderFileUrl(path)) {
      invalid.push(path);
      continue;
    }
    const paths = byOrder.get(orderNumber) || new Set();
    paths.add(path);
    byOrder.set(orderNumber, paths);
  }
  const folders = [];
  const ambiguous = [];
  for (const [order_number, paths] of byOrder) {
    if (paths.size !== 1) ambiguous.push(order_number);
    else folders.push({ order_number, folder_path: [...paths][0] });
  }
  return { folders, invalid, ambiguous };
}

export function folderFileUrl(path) {
  if (typeof path !== 'string' || /[<>"|?*]/.test(path) || [...path].some((char) => char.charCodeAt(0) < 32)) return null;
  const drive = path.match(/^([a-z]):\\(.+)$/i);
  const unc = path.match(/^\\\\([^\\/:]+)\\(.+)$/);
  if (!drive && !unc) return null;
  const parts = (drive || unc)[2].split('\\');
  if (parts.some((part) => !part || part === '.' || part === '..' || /[:/]/.test(part))) return null;
  const encoded = parts.map(encodeURIComponent).join('/');
  return drive ? `file:///${drive[1].toUpperCase()}:/${encoded}/` : `file://${encodeURIComponent(unc[1])}/${encoded}/`;
}

// The Windows companion searches only its locally configured network roots.
// Never send a filesystem path, executable or shell command in a URI.
export function folderOpenUrl(orderNumber, language = 'he', action = 'open') {
  if (String(orderNumber).length !== 7 || !/^[0-9]{7}$/.test(String(orderNumber))) return null;
  if (!['open', 'copy'].includes(action)) return null;
  const folderLanguage = ['he', 'en', 'el'].includes(language) ? language : 'en';
  return `maya-project-folder://${action}/${orderNumber}?lang=${folderLanguage}`;
}
