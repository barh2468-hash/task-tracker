import { supabase } from '../../services/supabase.js';
export async function financeAction(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('finance-microsoft', {
    body: { action, ...payload },
  });
  if (error) {
    let code = 'service_unavailable';
    try {
      code = (await error.context?.json())?.error || code;
    } catch {
      /* provider internals stay private */
    }
    throw Object.assign(new Error(code), { code });
  }
  if (data?.error) throw Object.assign(new Error(data.error), { code: data.error });
  return data;
}
