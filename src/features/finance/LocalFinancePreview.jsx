import { FinanceCollectionsWorkspace } from './FinanceWorkspace.jsx';
import { initialState, importRows, saveRecord, addPayment, linkDocument, fail } from './model.js';
let state = importRows(
  initialState(),
  [
    {
      client: 'Example customer',
      project: '',
      amount: 118000,
      expectedOn: '2026-12-20',
      importStatus: 'open',
      sourceKey: 'excel:2026:דצמבר:A2',
    },
    {
      client: 'Example paid customer',
      project: '',
      amount: 59000,
      expectedOn: '2026-12-10',
      importStatus: 'paid',
      sourceKey: 'excel:2026:דצמבר:A3',
    },
  ],
  'preview',
).state;
let revision = 0;
async function previewAction(action, input = {}) {
  if (action === 'load')
    return {
      state: structuredClone(state),
      revision,
      configured: false,
      connection: null,
      drafts: [],
    };
  if (input.revision !== revision) fail('conflict');
  if (action === 'import') state = importRows(state, input.rows, input.name).state;
  else if (action === 'save-record') state = saveRecord(state, input.record);
  else if (action === 'payment') state = addPayment(state, input.recordId, input.payment);
  else if (action === 'link-document') state = linkDocument(state, input.documentId, input.record);
  else fail('reconnect');
  revision++;
  return { state, revision };
}
export default function LocalFinancePreview() {
  return (
    <FinanceCollectionsWorkspace
      profile={{ full_name: 'Example' }}
      onLogout={() => {}}
      api={previewAction}
      preview
    />
  );
}
