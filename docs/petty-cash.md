# Petty cash

Employees open **Petty cash** from the dashboard tools (also under **More** on mobile). Accounting and main accounting open the same page from their accounting navigation.

Each receipt has an expense date, ILS amount, employee-provided description, an expense type from the supplied accounting workbook, and one JPG/PNG/WebP/PDF attachment up to 10 MB. The expense date determines the reporting month. Employees can edit the amount, date, description and expense type or delete their own pending receipts. To replace an attachment, delete the pending receipt and add the corrected receipt.

Both accounting roles and Bar's explicitly authorized account can view all employees and filter by employee and month. Bar's additional access is read-only; employees' receipts cannot be changed through it. The workspace and exports show receipt counts and total expenses, without reimbursement statuses, status filters or payment actions. Historical reimbursement locks remain enforced by the database. Other managers and administrators see only their personal receipts. Demo and viewer accounts have no access.

Excel exports follow the supplied accounting layout: one monthly worksheet, columns for employees who submitted receipts, the same 15 expense-type rows, and a yellow total row. Employee columns are sorted by name and grouped by account ID, keeping identical names separate. The detail worksheet retains each receipt's type, amount, date, description and file link. Summary formulas reference the detail worksheet and recalculate when its amounts change. Existing receipts without a type appear under Uncategorized rather than being guessed or omitted. Receipt links lead to the authenticated app, without embedding expiring storage tokens. **Excel and all receipts** downloads a ZIP containing that workbook and the original attachments; each detail row identifies its file path within the ZIP. Keep the exported files within accounting's normal access controls.

## Rollout

For the accounting-template export, also apply `supabase/migrations/20261202121652_petty_cash_expense_categories.sql`. The category column remains nullable for historical receipts and older clients. The current form requires one of the 15 expense types; existing unclassified receipts remain included in exports. Run `supabase/tests/petty_cash_categories_test.sql` in a transaction with `ROLLBACK` to verify category ownership and validation.

Apply `supabase/migrations/20261202105028_petty_cash_receipts.sql` and `supabase/migrations/20261202105035_petty_cash_view_all_access.sql` before deploying the application. They add the receipt table, private storage bucket, authorization policies, mutation guard, and an explicit read-only grant for the verified requesting account. They do not change employee roles or existing data. Both existing accounting roles already have access. These migrations are required in addition to the initial `schema.sql` setup.

For database verification, run the migration and `supabase/tests/petty_cash_receipts_test.sql` in a transaction with `ROLLBACK`. Tests require two field worker profiles and both accounting roles. They use temporary receipt/storage metadata fixtures and do not upload or delete live file bytes.

Local UI preview: `npm run dev -- --host 127.0.0.1`, then `/local/petty-cash`. The preview has a language switch and employee/accounting views. Its sample data and uploads exist only in memory and never call the live database.

Validation: `node --test src/features/petty-cash/*.test.js src/features/auth/viewerRoutes.test.js`, followed by `npm run build`.
