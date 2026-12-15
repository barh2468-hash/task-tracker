import { supabase } from '../supabase.js';
import { readProjectPages } from './readProjectPages.js';

export const PERMITS_BUCKET = 'project-permits';

export async function loadProjectPermits(projectId) {
  const [companies, files] = await Promise.all([
    readProjectPages(() => supabase.from('project_permit_companies').select('id,name')
      .eq('project_id', projectId).order('id')),
    readProjectPages(() => supabase.from('project_permit_files')
      .select('id,company,source_path,file_name,file_path,file_size').eq('project_id', projectId).order('id')),
  ]);
  if (companies.error || files.error) throw companies.error || files.error;
  return { companies: companies.data.map(({ name }) => name), files: files.data };
}
