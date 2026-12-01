# Inspect a DB user's parsing cache

Use this workflow to let an ordinary DB account inspect its own parsing-cache subset without receiving direct access to the shared `SYS.V_$SQL` view. It adds one ADMIN-owned restricted view and grants only that view's `SELECT` privilege to the chosen account.

## Prepare as ADMIN

1. Connect as `ADMIN` to the same database used by the ordinary account. Open **Account setup → Grant privileges**.
2. Choose the existing target account and **Prepare schema-user SQL cache scoped view**. Full set covers schema development and feature execution; it does not prepare global SQL, mapping, AWR or audit access.
3. Preview the SQL. The only object is `ADMIN.DBC_OWN_SQL_CACHE`; its explicit columns and both DB-login filters must be present:

   ```sql
   PARSING_USER_ID = TO_NUMBER(SYS_CONTEXT('USERENV','SESSION_USERID'))
   AND PARSING_SCHEMA_NAME = SYS_CONTEXT('USERENV','SESSION_USER')
   ```

4. Review the target, consent to this scope, enter the displayed `OWN SQL CACHE / target` confirmation exactly, and apply once. The preview expires after five minutes and belongs to the current login session.
5. Sign in as the ordinary account. Open **AI execution history → Select AI SQL / GENERATE**, refresh available sources, and query **My DB user's parsing cache**. The ADMIN handoff keeps the target and database for review; it never applies privileges automatically.

ADMIN must have `CREATE VIEW`, direct `SELECT WITH GRANT OPTION` on the source, and access to the required metadata. The application checks those prerequisites, the target's `USER_ID`, and any existing view before applying. It never replaces an incompatible object. It verifies the view definition, validity and delegated privilege afterward. `ORA-01720` can prevent delegation. After any uncertain failure, inspect the database state before obtaining another preview; DDL may have partially applied. There is no automatic retry.

## Understand the result

The view filters by the authenticated DB session user, even if `CURRENT_SCHEMA` changes. Ordinary-account list and detail queries use the owner-qualified ADMIN view and do not fall back to `SYS.V_$SQL`. An invisible or missing view remains unavailable; `ORA-00942` alone does not tell those cases apart.

This is a parsing-cache subset: cursor statistics such as `EXECUTIONS` are cumulative and are not a complete ledger of the user's executions. Shared DB accounts do not distinguish application end users here. DDS end-user policies remain separate. Mapping candidates, AWR, audit records and cache archival are outside this preparation workflow.

Existing direct grants or roles are not revoked. A direct-grant warning does not audit every inherited privilege: review existing broad access separately. Installing a restricted view cannot reduce access already held elsewhere.

## Verification boundary

Source and automated checks exercise the fixed filters, owner qualification, confirmation and token controls, state-change rejection and uncertain-failure behavior. Database metadata was inspected read-only during development. The application feature being built does not mean its DDL or grants have been executed on your database. Verify both an intended account's results and exclusion of another account's rows after an authorized installation.
