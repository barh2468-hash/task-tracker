import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import process from 'node:process';
import console from 'node:console';
import { resolve, join, win32 } from 'node:path';
import { folderFileUrl } from '../../src/features/projects/utils/networkFolders.js';
import { heNetworkFolders, enNetworkFolders, elNetworkFolders } from '../../src/features/projects/networkFolderTranslations.js';

// Local packaging only. Network roots are private input, never frontend assets.
const [rootsFile, destination = 'tmp/project-folder-opener-v1.3'] = process.argv.slice(2);
if (!rootsFile) throw new Error('Usage: node integrations/project-folder-opener/build.mjs <approved-network-roots.json> [output-directory]');
const roots = JSON.parse((await readFile(resolve(rootsFile), 'utf8')).replace(/^\uFEFF/, ''));
if (!Array.isArray(roots) || roots.length !== 2) throw new Error('Expected the two approved project roots.');
for (const root of roots) {
  if (typeof root !== 'string' || !root.startsWith('\\\\') || !folderFileUrl(root) || win32.normalize(root) !== root || root.split('\\').filter(Boolean).length < 3)
    throw new Error('Expected a full UNC project root, not a drive letter or share root.');
  if (roots.some(other => other !== root && (root.toLowerCase() + '\\').startsWith(other.toLowerCase() + '\\')))
    throw new Error('Project roots cannot overlap.');
}
if (new Set(roots.map(root => root.toLowerCase())).size !== roots.length) throw new Error('Duplicate project roots.');
const directory = resolve(destination);
await mkdir(directory, { recursive: true });
await writeFile(join(directory, 'folders.tsv'), ['MAYA-FOLDER-ROOTS/2', ...roots.map(root => `ROOT\t${root}`)].join('\r\n') + '\r\n', 'utf8');
const dictionaries = { he: heNetworkFolders, en: enNetworkFolders, el: elNetworkFolders };
const nativeKeys = Object.keys(enNetworkFolders).filter(key => key.startsWith('projectFolder.native.') || key.startsWith('projectFolder.setup.'));
const cases = Object.entries(dictionaries).map(([language, dictionary]) =>
  `case ${JSON.stringify(language)}: switch(key) { ${nativeKeys.map(key => `case ${JSON.stringify(key)}: return ${JSON.stringify(dictionary[key])};`).join('\n')} } break;`).join('\n');
await writeFile(join(directory, 'NativeMessages.generated.cs'), `namespace Maya.ProjectFolders { internal static class NativeMessages { internal static string Get(string key,string language) { switch(language) { ${cases} } if(language!="en") return Get(key,"en"); return key; } } }`, 'utf8');
for (const file of ['Install.ps1', 'Uninstall.ps1']) await copyFile(resolve('integrations/project-folder-opener', file), join(directory, file));
console.log(JSON.stringify({ directory, approvedRoots: roots.length, automaticDiscovery: true, installed: false }));
