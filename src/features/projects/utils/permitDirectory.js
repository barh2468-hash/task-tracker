export async function scanProjectPermits(directory, order) {
  const folderOrder = directory.name.match(/^(\d{7})(?=\s|[-–—]|$)/)?.[1];
  if (folderOrder !== order) return { error: 'permits.wrongFolder' };

  const permitFolders = [];
  for await (const entry of directory.values()) {
    if (entry.kind === 'directory' && /(?:^|[\s_–—-])היתרים(?:$|[\s_–—-])/.test(entry.name)) {
      permitFolders.push(entry);
    }
  }
  if (permitFolders.length !== 1) return { error: 'permits.missingFolder' };

  const companies = [];
  const files = [];
  async function scan(folder, parts) {
    for await (const entry of folder.values()) {
      if (entry.kind === 'directory') await scan(entry, [...parts, entry.name]);
      else if (/\.pdf$/i.test(entry.name)) {
        files.push({ handle: entry, company: parts[0], source_path: [...parts, entry.name].join('/') });
      }
    }
  }

  for await (const entry of permitFolders[0].values()) {
    if (entry.kind !== 'directory') continue;
    companies.push(entry.name);
    await scan(entry, [entry.name]);
  }
  return { companies, files };
}

export async function readLocalPermitCatalog(signal) {
  const response = await fetch('/__local-project-permits/', { signal });
  if (!response.ok) throw new Error('Permit catalog unavailable');
  return response.json();
}

export async function scanLinkedProjectPermits(order) {
  const catalog = await readLocalPermitCatalog();
  if (catalog.order !== order) return { error: 'permits.wrongFolder' };
  const files = catalog.files.map((file) => ({
    ...file,
    handle: {
      name: file.file_name,
      async getFile() {
        const response = await fetch(file.url);
        if (!response.ok) throw new Error('Permit file unavailable');
        return new File([await response.blob()], file.file_name, { type: 'application/pdf' });
      },
    },
  }));
  return { companies: catalog.companies, files };
}
