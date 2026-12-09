# Bank statement review

### `apps/finance/pages/statement/[id].vue`

Statement review resolves `StatementBatch` ownership through `/api/organization/context` before loading bank choices or actions. Its Company / branch field is locked to the saved statement's owner. All statement bank/classification/execution routes resolve authorized request scope; head-office users can work on a branch statement while their login remains in head office. Moving a statement to another company is not offered.

Bank-statement review and execution page for a particular statement ID. Staff inspect extracted rows, assign or auto-find matching operations, review classification, and execute an individual row or the batch through the `/api/statement/find-operation`, `/api/statement/execute-row` and `/api/statement/execute` flows. Extraction and assignment do not by themselves post money movements; execution is the state-changing step. The statement-processing architecture and matching rules are in [CHAT.md](<../../../shared/ai/CHAT.md>).

