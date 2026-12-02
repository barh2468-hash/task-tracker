import {
  monthRange,
  parseAmount,
  RECEIPT_BUCKET,
  RECEIPT_TYPES,
  validateReceipt,
} from './model.js';

// Page every result; Supabase's response cap must never truncate a monthly reimbursement export.
export function createPettyCashApi(client) {
  return {
    async viewAllAccess(userId) {
      const { data, error } = await client
        .from('petty_cash_viewers')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },
    async list(month, { userId, receiptId } = {}) {
      const { from, to } = monthRange(month);
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        let query = client
          .from('petty_cash_receipts')
          .select('*')
          .order('expense_date')
          .order('id')
          .range(offset, offset + 499);
        query = receiptId
          ? query.eq('id', receiptId)
          : query.gte('expense_date', from).lt('expense_date', to);
        if (userId) query = query.eq('user_id', userId);
        const { data, error } = await query;
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    },
    async save(form, userId, existing) {
      const validation = validateReceipt(form, !existing);
      if (validation) throw new Error(validation);
      const values = {
        expense_date: form.expense_date,
        amount_agorot: parseAmount(form.amount),
        description: form.description,
        category: form.category,
      };
      if (existing) {
        const { data, error } = await client
          .from('petty_cash_receipts')
          .update(values)
          .eq('id', existing.id)
          .eq('user_id', userId)
          .eq('status', 'pending')
          .select()
          .single();
        if (error) throw error;
        return data;
      }
      const id = form.id || crypto.randomUUID();
      // Recover a successful write whose response was lost, without creating a duplicate claim.
      const { data: saved, error: lookupError } = await client
        .from('petty_cash_receipts')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (saved) return saved;
      const filePath = `${userId}/${id}/receipt.${RECEIPT_TYPES[form.file.type]}`;
      const storage = client.storage.from(RECEIPT_BUCKET);
      const { error: uploadError } = await storage.upload(filePath, form.file, {
        contentType: form.file.type,
        upsert: false,
      });
      if (uploadError && String(uploadError.statusCode) !== '409') throw uploadError;
      const { data, error } = await client
        .from('petty_cash_receipts')
        .insert({
          ...values,
          id,
          user_id: userId,
          file_path: filePath,
          original_name: form.file.name.slice(0, 255),
          content_type: form.file.type,
        })
        .select()
        .single();
      if (error) {
        // The restrictive storage policy only removes an upload when no saved receipt references it.
        await storage.remove([filePath]).catch(() => {});
        throw error;
      }
      return data;
    },
    async remove(row) {
      const { error } = await client
        .from('petty_cash_receipts')
        .delete()
        .eq('id', row.id)
        .eq('status', 'pending')
        .select('id')
        .single();
      if (error) throw error;
      // A failed cleanup leaves an inaccessible-to-other-employees orphan, never a broken saved receipt.
      await client.storage
        .from(RECEIPT_BUCKET)
        .remove([row.file_path])
        .catch(() => {});
    },
    async download(row) {
      const { data, error } = await client.storage.from(RECEIPT_BUCKET).download(row.file_path);
      if (error) throw error;
      return data;
    },
  };
}
