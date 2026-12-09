import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFolderList, folderFileUrl, folderOpenUrl } from './networkFolders.js';
import { heNetworkFolders, enNetworkFolders, elNetworkFolders } from '../networkFolderTranslations.js';
import { heTranslations, enTranslations, elTranslations } from '../../language/resources.js';

test('preserves complete directory names and handles BOM/CRLF exports', () => {
  const path = 'X:\\עבודות בפועל\\שוטף קטנים\\2260969 - מעלה אדומים, כיכר יהלום';
  const result = parseFolderList(`\uFEFF${path}\r\n${path}\r\n`);
  assert.deepEqual(result, { folders: [{ order_number: '2260969', folder_path: path }], invalid: [], ambiguous: [] });
});

test('ambiguous numbers and unsafe or partial numbers cannot produce guessed links', () => {
  const result = parseFolderList('X:\\2260969 - first\nX:\\2260969 - second\nX:\\22609690 - wrong\nX:\\2260000\\..\\2260000 - unsafe');
  assert.deepEqual(result.folders, []);
  assert.deepEqual(result.ambiguous, ['2260969']);
  assert.equal(result.invalid.length, 2);
});

test('file URLs encode names, hash and percent signs without allowing other protocols or traversal', () => {
  assert.equal(folderFileUrl('x:\\עבודות\\2260969 - A # 50%'), `file:///X:/${encodeURIComponent('עבודות')}/2260969%20-%20A%20%23%2050%25/`);
  assert.equal(folderFileUrl('\\\\server\\share\\2260969 - A'), 'file://server/share/2260969%20-%20A/');
  for (const path of ['javascript:alert(1)', 'https://example.com', 'X:\\a\\..\\b', 'X:\\a\nb', 'X:\\a?b', '\\\\server\\share\\a:b']) {
    assert.equal(folderFileUrl(path), null, path);
  }
});

test('all messages and accessibility labels are connected in Hebrew, English and Greek', () => {
  for (const [translations, resource] of [[heNetworkFolders, heTranslations], [enNetworkFolders, enTranslations], [elNetworkFolders, elTranslations]]) {
    assert.deepEqual(Object.keys(translations), Object.keys(heNetworkFolders));
    for (const [key, value] of Object.entries(translations)) {
      assert.ok(value);
      assert.equal(resource[key], value);
      if (key === 'projectFolder.matched' || key === 'projectFolder.notFound') assert.ok(value.includes('{{number}}'));
    }
  }
});

test('native folder links carry only an exact order number and an allowed display language', () => {
  assert.equal(folderOpenUrl('2260969', 'he'), 'maya-project-folder://open/2260969?lang=he');
  assert.equal(folderOpenUrl('2260969', 'en', 'copy'), 'maya-project-folder://copy/2260969?lang=en');
  assert.equal(folderOpenUrl('2260969', 'he', 'delete'), null);
  for (const value of ['22609690', '2260969\n', '2260969?path=C:/Windows', '../2260969', 'X:\\folder', 'javascript:alert(1)']) {
    assert.equal(folderOpenUrl(value, 'he'), null);
  }
  assert.equal(folderOpenUrl('2260969', 'he&path=C:/Windows'), 'maya-project-folder://open/2260969?lang=en');
});
