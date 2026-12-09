# Shared clients and directory access

Client directory access is available from the shared seller user menu. The existing `/client` implementation is owned by `apps/crm/`, including use from the CRM workspace. Global access does not make a second copy of the page necessary.

Read [client directory behavior](<../../apps/crm/clients-and-leads/CLIENTS.md>) for directory/profile and CRM entry behavior, and [CRM](<../../apps/crm/README.md>) for pipelines and CRM operations. [ERP](<../../apps/erp/README.md>) and [Finance](<../../apps/finance/README.md>) consume client-related business data through their existing contracts. Shared company authorization is described in [Companies](<../companies/COMPANIES.md>); data definitions remain in [schema documentation](<../../database/SCHEMA.md>) and `schema.zmodel`.
