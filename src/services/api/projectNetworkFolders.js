import { supabase } from '../supabase.js';

export function getProjectNetworkFolder(projectId, orderNumber) {
  return supabase.from('project_network_folders')
    .select('order_number,folder_path')
    .eq('project_id', projectId)
    .eq('order_number', orderNumber)
    .maybeSingle();
}
