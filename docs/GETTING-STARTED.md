# First use of DB Companion

[한국어](GETTING-STARTED.ko.md) · [简体中文](GETTING-STARTED.zh-CN.md) · [日本語](GETTING-STARTED.ja.md) · [Screen guide](SCREEN-GUIDE.md)

Follow **sign in → check readiness → browse metadata → generate, review and run SQL**.
First obtain the [prerequisites and administrator request](../README.md#before-you-start).
History installation is not required for your first query.

## Start the release

Download the ZIP from [the alpha.24 release](https://github.com/devmrko/db-companion/releases/tag/v0.1.0-alpha.24) and extract it. With Java 21 or later installed, copy `.env.example` to `.env` and set `ORACLE_WALLET_PATH` to your extracted Wallet directory. Run this command in the same directory.

```sh
java -jar db-manage-companion-0.1.0-alpha.24.jar
```

Open `http://127.0.0.1:8080/login`. For features with external dependencies, check the [verified release scope](validation.md#010-alpha24).

## 1. Confirm your connection

Choose the correct Wallet and TNS service, then sign in with your Oracle account. On **Connection**, check the database, authenticated user and selected schema. The schema selector changes browsing context, not login or privileges. Give the installer the same database/Wallet and target schema/object, never your password.

## 2. Check readiness

For an empty dedicated training schema, open **Start → Prepare demo data** (`/db/demo-data`) as the ordinary data owner, not ADMIN. If the account is missing, use ADMIN's **Account creation & privileges**, select the required capabilities and review the code before creating it. Sign in again as the ordinary account and choose one path:

- **Create through the screen:** enter the scenario, dates and prefix; configure tables, columns and row counts; review the generated code and samples; then explicitly run the reviewed plan. This creates new database tables and data. Check the actual-value comparison and execution history. After partial failure, inspect the current state before retrying. This path does not require an LLM or SQLcl.
- **Generate a prompt:** enter the scenario, questions, rules, reference date and row limit, then download the prompt and configuration. Prompt generation itself does not call AI or change the database. Ask Codex to propose DDL, synthetic data, verification SQL and business-rule files. Review them and verify the actual database and owner before using SQLcl. Save SQL as UTF-8 and use `SET ENCODING UTF-8` before loading files.

Continue with the same objects after creating the data. Do not create the same names again through the other path.

**First run in an empty schema:** use the screen's history-storage preparation action, review its SQL, give consent and create the storage before generating data. This store (`DBC_APP_RECORD`) differs from the profile change-history store (`DBC_AI_HISTORY`). If profile creation reports missing history, use its history-table creation button and continue. Neither setup requires a SQLcl workaround.

The dashboard shows **Complete / Missing / Unknown** per item. Open **Readiness details** and select the intended profile; the summary prefers the first enabled profile. Complete means configuration checked, not successful execution. Follow setup links for missing items; check access, connectivity and feature support for unknown items. See the [readiness guide](setup-readiness.md) for the inspection scope.

## 3. Browse metadata

Open **Tables, views & columns**, choose an accessible schema and object, and inspect its columns and constraints. Seeing the expected object and columns confirms metadata browsing. For an empty list or access error, check the schema and permissions. Editing comments or installing history is unnecessary. Accessible metadata remains usable even when AI setup is incomplete.

## 4. Generate, review and run SQL

In **Select AI test**, select the profile checked in Readiness and enter a question. Review the external payload and possible cost before generating SQL. Inspect eligible objects, context and SQL before explicitly running an approved read query. Compare results with a trusted business answer: AI review or successful execution alone does not validate it. Business-data changes are not an onboarding step. See the [screen guide](SCREEN-GUIDE.md) and **SQL ?**.

If Semantic Release storage exists without a deployed version, execution can be blocked. For a development exercise, explicitly select development mode (current settings) in **Semantic releases**, or deploy a reviewed first version. Do not globally bypass production release protection.

## Optional features

The same **Generate synthetic data** screen also offers registered Wallet/TNS selection,
industry, dates and a prefix, plus prompt/configuration downloads for local Claude Code/Codex.
Generating these prompt/configuration downloads does not write to the DB; the separate reviewed screen-execution path does. Existing objects must never be altered or deleted by the data-generation workflow.
Follow [account preparation and local execution](scenario-data.en.md) before running them.

Request history and collection setup separately when needed. `ADMIN` is not universally required.

### Roles and order

| Who | First action |
| --- | --- |
| Ordinary user | Confirm connection, browse accessible definitions and use a prepared Select AI profile. Request missing history setup. |
| Recorded trigger owner or privileged installer | Inspect and install/update history code per table/view, enable collection, then grant object-specific history access. Existing installations use the recorded trigger owner. |
| App store or collector owner | Prepare that feature's storage, direct grants and job as needed. Profile owners manage profiles; SQL-cache and DDS archives have their own owners. `ADMIN` does not create every store. |

Installation and grants may commit separately. Review the preview and permissions before applying.

### Feature-specific administrator preparation

For a fresh ordinary ADB account, use **Account creation & privileges** and each feature's access help. Confirm the same database and target schema, then enable only the required capabilities.

| Feature | Administrator action | Ordinary-account verification |
| --- | --- | --- |
| Native Semantic Source | Preview and grant EXECUTE on the resolved DBMS_AI_SEM package through the Semantic Source access screen | Read/create a source, link semantic_source and make a real SQL-generation request |
| Business-term search | Grant CTXSYS.CTX_DDL through TEXT access help when Oracle Text is needed | Prepare term/history storage and Text index; verify search and edit history |
| SQL-cache archive | Review SYS.V_$SQL access through SQL_CACHE help; prepare CREATE TABLE/JOB and quota for the collector owner | Install, check recent job success, then inspect actual candidate rows and details |
| DDS Data Grants | Preview both DDS access and DDS own-schema Data Grant management | Create/read back owned policies; separately test real A/B access |
| Profile account audit | An authorized audit manager explicitly enables and collects the target account's audit | Distinguish app before/after edits from audited calls; do not infer edits from unclassified calls |

For Resource Principal, ADB ADMIN enables `DBMS_CLOUD_ADMIN.ENABLE_RESOURCE_PRINCIPAL` for the intended account, and the OCI administrator configures the ADB's model-call policy, region and compartment. A visible credential name does not verify OCI access or a successful model request. Do not paste API key contents into the app or documentation.

A global CUSTOM glossary callback must follow the global response contract. The generated callback returns `term`/`definition`. Older code returning `applies_to` globally can pass source creation yet fail actual SQL generation; inspect its state and reviewed update SQL under **Glossary search function**. **Configuration history** records source before/after settings and generated-callback deployment versions, hashes and outcomes. Profile links and terms retain their separate histories; full function code remains in Git. See [source configuration and deployment records](semantic-source-history.md).

### Set up metadata change history

This history covers table/view/column comments and supported annotations, not business rows:

1. Sign in to the **same database** as the recorded trigger owner, or a privileged installer for a new target. Select its schema under **Tables, views & columns**. Selecting a schema does not authorize setup.
2. Open the table/view, or use a profile's `object_list` in **Bulk history & access** to preview several. Profiles group targets, not history stores. Check each object; handle other schemas separately.
3. Open **Check installation**. Check the shared package, object triggers, validity and privileges. Update known old code when indicated; missing triggers need **Install & enable trigger**. Review unknown code manually. **Ready** code alone does not mean collection is on.
4. Turn on **Track changes**. In **Bulk history & access**, give named, existing users **Allow history read** or **Allow read and collection ON/OFF** for selected objects. ON/OFF cannot install or replace code. Review scope before applying; avoid default **All users (PUBLIC)** access.
5. Have the user reconnect or refresh and check **Change history**. Collection records actual DB changers; access controls viewing and ON/OFF, not whose changes are captured. Settings are shared across profiles.

For ownership, partial DDL and delegation, see [history access](metadata-history-access.md) and [code updates](metadata-history-upgrades.md).

### Know which history you are viewing

| Source | What to expect |
| --- | --- |
| Metadata change history | Database triggers record supported comments/annotations when installed and enabled. A missing collector differs from an enabled collector with no later changes. |
| App-saved histories | Explicitly saved execution/problem-question material and supported configuration edits have their own app storage and scope. Session-only state is not a persistent database record; external edits may not appear retroactively. |
| Native question / Agent history | The native views expose question/response records with a conversation ID and configured retention, and Team/Task inputs/results. Pass a prepared conversation_id in RUN_TEAM params. This does not automatically archive every result cell of ordinary SQL. |
| SQL-cache archive | The login owner explicitly registers a table and Oracle Scheduler job for selected Select AI call candidates. Polling `V$SQL` can miss evicted SQL; observed cursor statistics are not a complete execution audit. No automatic purge is promised. See [SQL-cache archive](sql-cache-archive.md). |
| Oracle audit / DDS archive | Source audit records and optional DDS archived records have separate coverage and setup. Archiving does not enable source auditing or recover expired records. Database Scheduler jobs continue after app logout. |

Retention depends on each source and its configured policy; do not infer a universal number of days from an empty screen.

For separate package execution, see [callable AI](callable-ai.md).

## If something looks wrong

| Symptom | Check |
| --- | --- |
| Disabled control / administrator setup required | Open **Setup instructions** and **Check installation**; ask the recorded installer to check privileges and target state. |
| **MISSING** | Confirm the selected object and inspect package/triggers; installation is a separate, privileged action. |
| **READY** but no history | Check **Track changes** is on, access for your login, and whether a supported change occurred after collection began. |
| `ORA-00942` / access check | The object or view may be absent, unsupported or inaccessible; ask an administrator to check direct grants and the original ORA code. |
| Unexpected records or controls | Recheck Wallet, TNS service, database, authenticated user and target schema. A schema selector does not change the login. |
