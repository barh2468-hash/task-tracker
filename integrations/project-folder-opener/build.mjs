import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import process from 'node:process';
import console from 'node:console';
import { resolve, join, win32 } from 'node:path';
import { parseFolderList } from '../../src/features/projects/utils/networkFolders.js';
import { heNetworkFolders, enNetworkFolders, elNetworkFolders } from '../../src/features/projects/networkFolderTranslations.js';

// Packaging is local only. This script neither installs software nor edits the registry.
const [listFile, ordersFile, destination = 'tmp/project-folder-opener'] = process.argv.slice(2);
if (!listFile || !ordersFile) throw new Error('Usage: node integrations/project-folder-opener/build.mjs <folder-list.txt> <approved-order-numbers.json> [output-directory]');
const parsed = parseFolderList(await readFile(resolve(listFile), 'utf8'));
if (parsed.invalid.length || parsed.ambiguous.length) throw new Error('Folder list contains invalid or ambiguous paths.');
const approvedOrders = new Set(JSON.parse((await readFile(resolve(ordersFile), 'utf8')).replace(/^\uFEFF/, '')));
const folders = parsed.folders.filter((folder) => approvedOrders.has(folder.order_number));
if (!folders.length || folders.length !== approvedOrders.size) throw new Error('All approved orders must have exactly one matching folder.');
const roots = new Set(folders.map((folder) => win32.dirname(folder.folder_path)));
if (roots.size !== 1) throw new Error('Expected exactly one approved project folder root.');
const root = [...roots][0];
if (!root.startsWith(String.fromCharCode(92, 92))) throw new Error('Manager installers require full UNC network paths instead of a mapped drive letter.');
const directory = resolve(destination);
await mkdir(directory, { recursive: true });
await writeFile(join(directory, 'folders.tsv'), ['MAYA-FOLDER-LINKS/1', `ROOT\t${root}`, ...folders.map((folder) => `${folder.order_number}\t${folder.folder_path}`)].join('\r\n') + '\r\n', 'utf8');
const dictionaries = { he: heNetworkFolders, en: enNetworkFolders, el: elNetworkFolders };
const nativeKeys = Object.keys(enNetworkFolders).filter((key) => key.startsWith('projectFolder.native.') || key.startsWith('projectFolder.setup.'));
const cases = Object.entries(dictionaries).map(([language, dictionary]) =>
  `case ${JSON.stringify(language)}: switch(key) { ${nativeKeys.map((key) => `case ${JSON.stringify(key)}: return ${JSON.stringify(dictionary[key])};`).join('\n')} } break;`).join('\n');
await writeFile(join(directory, 'NativeMessages.generated.cs'), `namespace Maya.ProjectFolders { internal static class NativeMessages { internal static string Get(string key,string language) { switch(language) { ${cases} } if(language!="en") return Get(key,"en"); return key; } } }`, 'utf8');
for (const file of ['Install.ps1', 'Uninstall.ps1']) await copyFile(resolve('integrations/project-folder-opener', file), join(directory, file));
console.log(JSON.stringify({ directory, approvedFolders: folders.length, root, installed: false }));
