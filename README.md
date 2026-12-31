# DB Companion

**Version: 0.1.0-alpha.28** · Java 21+ · Spring Boot · MIT

DB Companion helps AI developers and database administrators configure Oracle
Database for an AI application and check what each user can retrieve. Prepare
test data, inspect Select AI settings and compare query results against expected
answers. Your application can use the configured services after you close DB Companion.

To check how a business definition affects SQL, select a profile in **Select AI Test**,
enter a question and enable the business glossary. If Oracle Text returns no
matches, choose **Retry with exact terms and aliases**. Review the definitions,
then open the A/B comparison and compare the selected terms. Check both prompts
before approving the two model calls. A uses the existing profile, and B adds the
matched definitions and SQL criteria. Both retain the profile's semantic sources
and feedback. Check query results against an independent answer before drawing
conclusions about accuracy.

For a comparison without model calls, open a saved problem question and choose
two archived results. Enable comparison across profile versions only when the
model, data and access scope are comparable. A profile version alone cannot
identify which catalog or glossary change affected a result.

For an external MCP integration, your client handles authentication and tool calls.
Import a redacted summary to compare expected and observed access. The comparison
does not sign users in, call the MCP server or verify the database identity on its own.

Choose **Custom criteria** in the MCP access comparison.
Set the route and tool, then enter the expected row counts by scope, masked
counts by column or denial code for each user alias. Import a version 2
summary to compare those expectations with the external client's results.
If your server defines JSON-RPC `-32001` as an authentication denial, select
**MCP denial (JSON-RPC -32001)** and record `"rpcCode": -32001` in the
denied result. Use `http` only for HTTP 401 or 403. Mark other failures
as `ERROR` so they stay unverified.
The Northwind example and its converters still use version 1.
See the [inventory example](src/main/resources/static/examples/access/stock-summary.json)
and [field mapping in Korean](docs/explanation/natural-language-coverage.md#업무별-mcp-접근-결과-비교하기).

This is an independent personal project by Joungmin Ko. It is not an official Oracle
product, is not affiliated with or endorsed by Oracle or any customer, and carries no
vendor support commitment. Product names identify the systems with which it works.

## Download and run

Download the executable JAR and `.env.example` from
[v0.1.0-alpha.28](https://github.com/devmrko/db-companion/releases/tag/v0.1.0-alpha.28),
or use the ZIP containing both files and the startup instructions. Running the
release requires Java 21+; Maven and Node.js are only needed for source builds
and development checks.

Place the files in a new directory. Copy `.env.example` to `.env` (GitHub names
the individually downloaded asset `default.env.example`) and set
`ORACLE_WALLET_PATH` to your extracted Wallet directory. Then run:

```sh
java -jar db-manage-companion-0.1.0-alpha.28.jar
```

Open `http://127.0.0.1:8080/login`. The server binds to loopback by default.
Choose your Wallet and TNS alias, then sign in with your DB account.
For your first query, follow the guide in [English](docs/GETTING-STARTED.md), [한국어](docs/GETTING-STARTED.ko.md), [日本語](docs/GETTING-STARTED.ja.md) or [简体中文](docs/GETTING-STARTED.zh-CN.md).
Database permissions and Select AI configuration remain prerequisites for the
features that use them; downloading the app does not change your database.

## Retest saved questions

1. In Select AI, save a problem question with an expected result and explicitly
   retain the query result. Keep the same test data, permissions and column order.
2. Open **Failure and recovery**, select up to 20 questions and choose **Batch retest**.
   Select a profile and enter a test dataset version. Expand a question to check its baseline.
3. Choose **Start retesting**. Review each request before sending it to the model,
   then review the generated SQL before running it. Model calls may incur charges.
4. Compare the earlier and current results. The improvement rate counts previously
   incorrect answers that now match, divided by all comparable previous mismatches.
   Regressions count previously correct answers that now fail.

**Comparison baseline** defaults to **Retest the same version**.
To compare settings, choose an earlier saved version of the same query profile.
The first preview fixes the current version for the batch. The table compares
accuracy, SQL generation time and execution time using paired results. Expand
a question to review aggregation errors and unnecessary joins on both sides.
These figures do not verify external Agent calls or isolate a preset's effect
when other settings also changed.

The retest sends the question without the saved answer or previous SQL. Missing,
truncated or incompatible results stay out of both counts. The comparison lasts
only while the page is open. See the [natural-language and retest guide in Korean](docs/explanation/natural-language-coverage.md).

## Features

- [Generate synthetic data](docs/scenario-data.en.md) (`/db/demo-data`): describe a scenario in chat to open the preparation menu. Review and copy a prompt for Codex to prepare a dedicated user/schema, minimal grants and quota, tables, synthetic data and verification. Prompt creation exports text and password-free configuration only. [Bounded generation within the app](docs/how-to/synthetic-data.en.md) is optional.
- Wallet selection at login and database connections scoped to the login session.
- [Schema permission sets](docs/how-to/schema-permission-sets.md): ADMIN can preview and apply a Basic subset, feature subsets, or a Full set for schema development and operations to new or existing accounts. DDS administration and OCI setup have separate workflows.
- [DB-user parsing cache](docs/how-to/schema-user-sql-cache.md): prepare an ADMIN-owned restricted view for one existing DB account without granting the shared SYS SQL cache directly.
- Button-triggered server requests share a bottom-center waiting timer with concurrent request counts. Navigation and background loading do not start it. Select AI keeps its separate server-stage history.
- Table/view filtering by schema, name, or Select AI profile object list.
- Table/view/column comments, annotations, constraints, and optional change-history controls.
- Select AI profile and Agent/Team/Task/Tool inspection and supported editing workflows.
- Feedback search, details, supported authoring, and optional history tracking.
- SQL generation and review with profile settings, related metadata, feedback, and
  generated-SQL table references shown together.
- DB-authorized query execution after explicit review, with a read-only transaction, timeout and result-size limits. Oracle, not an application SQL/function allowlist, validates syntax and privileges.
- [Explicit query-result retention](docs/select-ai-result-history.md): save displayed rows with their question, SQL and execution time, then reopen them from execution history after signing in again. Unsaved historical rows cannot be reconstructed from generated SQL.
- [Native Select AI and Agent history](docs/native-select-ai-history.md): inspect saved conversations, tool inputs/outputs and audit details. The optional [Ask Oracle DDS history patch](docs/ask-oracle-dds-history.md) restores conversation navigation and prompt search in an existing compatible app copy.
- [Fresh-database rehearsal](docs/fresh-environment-rehearsal.md): prepare a new account and synthetic data, verify administrator prerequisites, create a profile through chat, attach governed definitions, execute and retain a checked result. APEX/DDS prerequisites are tracked separately.
- External setup guides (Korean): [APEX Ask Oracle installation and DDS sign-in](docs/how-to/apex-ask-oracle-setup.md) and [OCI Database Tools remote MCP setup](docs/how-to/oci-database-tools-mcp-setup.md). These cover external administration and validation; they do not install those services. Local SQLcl MCP validation is separate from the OCI remote service.
- Live activity indicator and per-stage server timings for single-profile Select AI
  requests and query execution. The last eight timing records remain in the login
  session, including the failed stage; status polling makes no database or AI calls.
- Ontology definitions, versions, reviewed relationships, and scoped AI suggestions.
- Ontology relationship search using explicit question-analysis languages and Oracle Text
  tokens, including partially matching paths with matched/unmatched concepts displayed.
- Problem-question registration, selected attempt snapshots, and profile A/B comparisons
  of SQL, options, metadata, Feedback and separately requested SHOWPROMPT output.
- Batch SQL generation stops at review. Batch retests request separate approval for each query execution.
- Profile readiness checks and per-operation SQL/PLSQL help, including credential setup
  guidance and the distinction between saved ontology evidence and live data queries.
- Deep Data Security setup with separate ADMIN and data-owner actions, IAM group
  mappings, local test identities and login-role links. Data Grants support a
  selected identity column compared with `ORA_END_USER_CONTEXT.username`, or a
  directly entered single predicate expression, followed by SQL preview and consent.
- Read-only scheduler, credential metadata, and infrastructure views.
- ORDS module/template/handler management and explicit REST endpoint testing with
  connection-specific trusted destinations and separate HTTP authentication.
- VPD policy inspection, supported changes, table/view permission filters, and policy-function source viewing.
- Explicit SQL-cache and DDS audit archiving with Oracle Scheduler, source/archive
  queries and separately authorized setup and privilege workflows.
- Callable glossary/optional-ontology query package setup and testing for external callers.
- Metadata import filters, profile-scoped refresh, persistent relationship discovery,
  native Oracle RDF collection, and metadata property graph creation.
- Profile/object-scoped metadata history setup and separate history access management.
- Optional post-execution AI explanation/review of captured question, SQL and evidence.
  Result cell values are not sent; the review does not certify numerical correctness.
- Korean, English, Japanese, and Simplified Chinese interfaces.
- Business glossary app saves retain before/after snapshots, actor and time in
  `DBC_APP_RECORD` and expose per-term change history. Saving a term and its history
  is atomic. Prepare the shared storage explicitly when missing; existing ready
  storage is reused. Earlier changes and direct SQL edits are not retroactively
  captured, and version numbers alone do not imply historical snapshots exist.

## Glossary transfer and document enrichment

In **Business glossary**, JSON export/import moves terms, aliases, definitions,
criteria and enabled state, not database-specific row IDs or revisions. Imports
show new, changed, unchanged and conflicting entries before saving selected rows.
Limits are 4 MB / 500 terms; export refuses an oversized dictionary rather than
silently exporting only part of it. Existing glossary and history storage is required
for writes. The destination is always the login owner's glossary.

**Enrich glossary from a document** supports UTF-8 TXT/Markdown, DOCX body/table
text and text PDFs (4 MB, 40,000 extracted characters, at most 80 PDF pages).
Scans/OCR, encrypted PDFs, legacy Office files and spreadsheets are not supported.
Review extracted text: images, layout and DOCX headers/footnotes are not extracted.

Document enrichment and JSON transfer have separate tabs. Document work shows one
step at a time: upload, review AI input, review candidates, and compare/save. Source
chunks, search and embedding are optional advanced settings; an unavailable local
embedding model does not prevent the default AI extraction workflow. AI consent
appears only after payload preparation, and save consent only after comparison.

1. Upload a document. The app keeps source chunks, locations and a text hash in the
   login session and builds a keyword index. No AI call or database write occurs.
2. Optionally select an accessible DB-local ONNX embedding model and consent to
   DB resource use. Vectors remain in session memory; no DB vector table/index is
   created. Semantic search uses cosine similarity; keyword search remains available
   without an embedding model. No models are installed and no external embedding
   provider is called by this feature.
3. Select source chunks and review the AI payload. The current **AI Assistant**
   profile receives those chunks only after consent. One `chat` generation produces
   a summary and up to 30 business-concept / detailed-rule proposals. There is no
   automatic retry or summary-only substitution for the underlying source.
4. Inspect definitions, rules and source quotes; select candidates and compare them
   with existing glossary entries. New candidates are inactive by default. Select
   the final rows and consent to save; source quotes are retained in the criteria
   and changes are recorded atomically with the existing glossary history.

Document work expires after 30 minutes or session termination. Clear the document
to remove pending source/index/candidates; previously saved terms are not deleted.
AI profile changes invalidate a prepared request, and unknown or fabricated source
citations are rejected. An exact quotation match is **not** a business-correctness
check. No SQL embedded in a document or glossary criterion is executed.

## Requirements

- Java 21 or later to run the release; JDK 21+ and Maven 3.9+ to build from source.
- Node.js 22+ for JavaScript tests and translation-bundle maintenance.
- A reachable, appropriately configured Oracle database and an extracted Wallet.
- Database permissions for each feature you use. Feature availability depends on the
  database version, installed packages, grants, and enabled services.
- Select AI credentials/profiles and an authorized provider for AI features. AI calls
  may send approved context to an external provider and may incur charges.

No database credentials, Wallet, customer dataset, or private documentation are included.

### Release validation scope

Alpha.28 supports comparisons using the internal business glossary and saved query results. See the [validation notes](docs/validation.md#010-alpha28) for the checks performed and their limits.

Earlier scenario counts apply to their original builds. Check your own user identities, data and access policies before relying on a result.

### Before you start

- **Database:** use an Oracle database reachable through Wallet-based JDBC/mTLS.
  Select AI additionally requires `DBMS_CLOUD_AI`, supported provider/model settings
  and grants. Version alone does not establish feature support; non-Oracle databases
  and password-only connections are not this app's login path. See the
  [tested scope and limits](docs/validation.md).
- **Wallet:** for Autonomous Database, open the database in OCI Console and select
  **Database connection → Download wallet**, or request it from your DB administrator.
  See Oracle's [Wallet download instructions](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/connect-download-wallet.html).
  Extract the ZIP into a private directory outside the repository. Configure the
  directory, not the ZIP. Keep the supplied files together, including `tnsnames.ora`,
  `sqlnet.ora`, `cwallet.sso` and `ewallet.p12`; this app checks that `tnsnames.ora`
  and `cwallet.sso` are readable. The Wallet password is not your DB password.
- **Network:** from the app host, confirm DNS and TCP access to the host and port
  of the selected service in `tnsnames.ora`. Check VPN/private endpoint routing and
  source-IP allowlisting with your administrator. A reachable login page or successful
  ping does not establish DB connectivity.
- **Account:** obtain a named DB account with `CREATE SESSION` and access only to
  required objects. Metadata browsing, AI setup and history installation are separate.

### Request to the DB administrator

Fill in this request. Deliver passwords and Wallet files through your approved
private channel, never an issue or pull request.

```text
Purpose: metadata browsing, then reviewed read-only Select AI queries in DB Companion.
Database/environment and target schemas/objects: <fill in>
Account: <named user>; CREATE SESSION and SELECT only on approved query objects.
Wallet: client Wallet for this DB, intended TNS alias and renewal/contact details.
Network: app host/source IP <fill in>; DB host/port, VPN/private route and allowlist.
If using Select AI: DBMS_CLOUD_AI availability, required package access,
  owner-managed profile/credential, approved provider/model and outbound access.
Optional history/collection: not needed for first use; request separately by feature.
Verify: reconnect, browse approved metadata, check readiness, then review payload,
  cost and generated SQL before any execution.
```

Do not request DBA, `SELECT ANY TABLE`, broad dictionary grants or `PUBLIC` grants
just to enable unavailable screens. Follow [least-privilege guidance](#safety-and-limitations)
and the app's **DB administrator instructions** (`/db/admin-help`) for feature-specific access.

First-use guide: [English](docs/GETTING-STARTED.md) · [한국어](docs/GETTING-STARTED.ko.md) · [简体中文](docs/GETTING-STARTED.zh-CN.md) · [日本語](docs/GETTING-STARTED.ja.md).

The [changelog](CHANGELOG.md) lists the glossary and archived-result comparisons in alpha.28. The optional [semantic-query Agent example](demos/semantic-query-agent/README.md)
provides APEX result-recovery components; it requires explicit installation and app
integration. [Reporting and threshold alerts](docs/explanation/reporting-and-alerts.md)
describes a deployment-neutral integration pattern, not an installed scheduler job.

Interface contributors: follow the [shared UI review and component criteria](docs/explanation/ui-design-principles.md), based on Carbon Design System and WCAG 2.2.

## Build and run

```sh
cp .env.example .env
# Edit .env with your own extracted Wallet path(s).
mvn clean verify
node --test src/test/js/*.test.mjs
./startup.sh
```

Open `http://127.0.0.1:8080/login`, select a Wallet and TNS service, and log in with a
database account. Enter the database password in the login form, not in Git or the
example configuration. Do not source `.env` in your shell; the application reads it.

First success: **sign in → check readiness → browse metadata → generate, review and
run SQL**. The dashboard links to [readiness details](docs/setup-readiness.md).
Follow the [first-use steps](docs/GETTING-STARTED.md); history installation is optional.

Example configuration:

```properties
ORACLE_WALLET_PATHS=["/absolute/path/to/Wallet_DB1","/absolute/path/to/Wallet_DB2"]
```

`ORACLE_WALLET_PATH=/absolute/path/to/Wallet_DB1` is also supported. Set one form.
Restart the app after changing the configured Wallet list. Session state is not
persistent, so a restart requires a new database login.

Select AI test queries default to a 180-second SQL execution timeout. Set
`SELECT_AI_SQL_TIMEOUT_SECONDS` in `.env` or the process environment (1–3600 seconds)
and restart to change it. The SQL review dialog shows the effective value. Invalid
values fail startup rather than silently enabling unlimited queries. The execution
network wait allowance is SQL timeout + 30 seconds and its transaction budget is
SQL timeout + 60 seconds; the connection's previous network timeout is restored
after execution. These are different JDBC limits, not one end-to-end deadline.
Select AI test generation (SQL, chat, SHOWPROMPT, AI review and A/B comparison)
has a separate 180-second limit configured by `SELECT_AI_GENERATE_TIMEOUT_SECONDS`
(1–3600 seconds, restart required). Its network wait allowance is generation
timeout + 30 seconds and its transaction budget is generation timeout + 60 seconds.
The previous network timeout is restored on success or failure; failed AI requests
are not retried automatically. Document-to-glossary analysis and function explanations
use the same generation setting. The connection's normal socket read allowance is
210 seconds, so it cannot cut a default AI request off after 15 seconds.
These are JDBC budgets, not a strict end-to-end wall-clock deadline: cancellation
and transaction cleanup can take longer than the 180-second statement budget.

For `gpt-5-mini` and `gpt-5-mini-2025-08-07` (including their OCI `openai.` names),
app AI requests default to an output ceiling of 100,000 tokens when the profile
does not set `max_tokens`. This is below the model vendor's documented 128,000-token
output capacity. Explicit profile limits and session overrides are preserved.
Unknown models retain their provider/profile default; the app does not guess that
they support a 100,000-token request. OCI deployment-specific limits can still differ.
The output ceiling does not guarantee that all those tokens can be generated within
three minutes. Response transport accepts up to 2,000,000 characters; individual
workflows still validate their own response structure and size. None of these app
defaults writes or changes an existing database profile.

Document import is upload → AI preview → consented candidate generation → candidate
review → explicit dictionary save. Uploading a file alone does not save terms or
connect them to a profile. Preparation, AI response and uncertain-save errors are
reported separately, with a safe reference code; paid requests are never retried
automatically. Longer budgets do not guarantee a provider response or rule out
DB-side cancellation.

```sh
./shutdown.sh
./restart.sh
```

The scripts select the built `target/db-manage-companion-*.jar`, copy it to `.run/app.jar`,
record the PID and process identity, and use graceful shutdown. They do not kill an
unrelated process occupying the port. Logs are written to `logs/app.log`; protect these
files as potentially sensitive. Set `JAVA_HOME` to choose a JDK and `PORT` for another port.

## Business dictionary

The **Business dictionary** menu manages definitions independently of ontology approval and Select AI profiles. Nothing is installed automatically. If the owner-local `DBC_BUSINESS_TERM` table is missing, review the displayed DDL and confirm its creation. Oracle Text setup is a separate, explicit operation; partial or incompatible installations are reported rather than overwritten.

Register a canonical term, aliases, definition and optional aggregation/filter criteria. SQL criteria are reference text and are never executed. Terms can be edited or disabled, with optimistic revision checks. `SEARCH_TEXT` combines the term, aliases and definition; its optional CONTEXT index and `KOREAN_MORPH_LEXER` policy support Korean morphological search.

In **Select AI test**, enable **Use business dictionary** and search the current question/profile. Matched definitions are attached automatically (up to 30); inspect the registered expressions, morphological tokens, actual Text query and matched definitions before generation. The transmission preview includes the definitions, which are also recorded with the result. An oversized result is blocked rather than silently attaching only part of it. The original question and profile object restrictions are preserved; this does not enable profile annotations or alter profile settings. Search alone makes no LLM call. A/B comparison does not yet accept dictionary or ontology evidence.

Exact/alias search works without Oracle Text. Morphological search supplements original-phrase matching because tokenization may split proper names or retain request words; it is not an intent parser. The initial implementation supports up to 2,000 active terms, 64 distinct query tokens and 30 displayed candidates. Search failures are distinguished from no matches; oversized scopes are not silently truncated into purportedly complete results.

Oracle Text phrase matching accepts inflected forms of registered terms and aliases, while preserving punctuation boundaries and preferring the longest overlapping phrase. A shared word in a definition is not sufficient for attachment. The original question, including negation, is retained: retrieving a definition does not decide whether its SQL condition should be applied or negated.

## Quality checks

```sh
mvn -Pquality verify
node --test src/test/js/*.test.mjs
node scripts/publication-check.cjs
```

The quality profile runs Maven PMD 3.28.0 with its default Java rules and the PMD security
ruleset against production Java sources. Violations fail the check. PMD does not prove
that SQL, access-control policies, AI output, or database-specific behavior is correct.
See [validation notes](docs/validation.md) for the release's actual results and limits.

An optional runtime integration suite starts and stops isolated app instances on test
ports (never your already running app):

```sh
RUNTIME_TEST_JAR=target/db-manage-companion-0.1.0-alpha.28.jar node --test src/test/js/app-runtime.test.mjs
```

Translation sources are public development assets under `tools/i18n`, not private
project documentation. Regenerate the bundled resources with `node scripts/i18n-bundles.cjs`.

## Safety and limitations

- Start locally. The default address is `127.0.0.1`; internet deployment requires a
  separate security and deployment review, including HTTPS and access controls.
- Use least-privilege database accounts. Do not grant broad administrator privileges
  merely to enable a screen. Unsupported/unauthorized features can remain unavailable.
- Query execution is not a SQL sandbox. A read-only transaction does not prevent a
  called function from using an independent transaction or making external calls;
  database grants and review of the SQL remain necessary.
- Metadata edits, profile edits, and history installation can change database objects.
  Review the exact target, generated SQL, and required grants before confirming.
- Deep Data Security pages support inspection and selected configuration changes. Verify effective row access with the intended end-user identity. Application identity propagation requires
  separate configuration and verification.
- A reconstructed SHOWPROMPT is not a historical copy of the actual transmitted request.
  A SQL table reference is not evidence of which context an LLM internally used.
- Generated SQL and AI explanations require review. A syntax-valid query can still be
  semantically incorrect. No benchmark score or business-result guarantee is provided.
- Customer-specific diagnostic routes are not part of the public distribution.
- This is an alpha release, not a production-readiness certification. Review
  [security guidance](SECURITY.md) before connecting a database.

## License

Original project code is licensed under the [MIT License](LICENSE).
Dependencies retain their own licenses; see [third-party notices](THIRD_PARTY_NOTICES.md).
Private project records and customer material are not distributed or relicensed here.
