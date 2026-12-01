# Generate synthetic data with a local agent

The default workflow is **business criteria → review/copy prompt → Codex user/schema setup → tables and synthetic data → verification**. Asking chat to prepare practice data opens this menu. [Bounded in-app generation](how-to/synthetic-data.en.md) is optional. No-execution statements below apply to prompt creation.

Engineers can hand a chosen industry, date range and approximate size to a local agent
to prepare fictional tables and data. The app generates a prompt and password-free
configuration only. Your local Claude Code or Codex and SQLcl perform the execution;
this app feature makes no AI calls or database writes.

[한국어](scenario-data.md) · [First-use guide](GETTING-STARTED.md)

## Generate the files

1. Sign in, select the login owner's schema and open **Start → Generate synthetic data** (`/db/demo-data`). ADMIN can also prepare a prompt naming a new ordinary practice account before it exists. Old `/db/scenario-data` bookmarks redirect here.
2. Select a wallet registered through `ORACLE_WALLET_PATH` or `ORACLE_WALLET_PATHS`
   and an alias from its `tnsnames.ora`. This reuses the login wallet catalog.
3. Select e-commerce, logistics, hospital, school, public sector or a custom description.
   Enter the business scenario, questions, rules/edge cases, synthetic fact rows (1–10,000),
   inclusive dates (1900–2100) and a table prefix. Ordinary users target their own account;
   ADMIN must name a separate ordinary target. SYS, SYSTEM, ADMIN and PUBLIC cannot own the practice data.
   Prefixes are 2–16 letters/digits/underscores, beginning with a
   letter and ending with an underscore; identifiers are converted to uppercase.
4. Create the prompt, review and copy/download both files. Use **Edit criteria** to return;
   changing input invalidates the output. Stop on existing object names, even for the same
   prefix; never alter/delete them. Use a new prefix or a separate empty practice schema.
   Never put passwords, customer data or real identities in the description.

Save `scenario-prompt.md` and `scenario-config.json` in the checkout root. The configuration
includes the selected absolute wallet path, but no password or wallet contents. Generated
files and `scenario-results/` are Git-ignored; do not share local configuration publicly.

## Prepare and run locally

Python 3 and SQLcl must be available. Run `sql -V`; if missing, the agent must explain
installation for the current OS and obtain confirmation first. See the
[Oracle SQLcl guide](https://docs.oracle.com/en/database/oracle/sql-developer-command-line/25.4/sqcug/startup-sqlcl-settings.html).
Do not let the agent install software automatically.

The helper creates private inputs under `~/.dbcompanion/scenarios/<connection-identity>/`, scoped by wallet, TNS alias and target username. It fills non-secret fields from the JSON, uses directory mode 700/file mode 600 and preserves existing files. It never reads the old global ordinary-user scenario.env.

```sh
# NEW account: generate its password locally, never print it
python3 scripts/scenario/prepare.py scenario-config.json --new-account
# EXISTING account: user enters only the password in the returned ownerFile
python3 scripts/scenario/prepare.py scenario-config.json
```

Choose one command according to account status. Inspect the returned adminFile/ownerFile paths and password-entry requirements. Repeated preparation preserves existing files and passwords. Values use literal
`KEY=value` syntax without surrounding quotes or shell expansion. Double quotes/control
characters in passwords are unsupported. Use an uppercase, unquoted scenario username;
SYS, SYSTEM, ADMIN and PUBLIC are refused. Account, wallet path and alias must match the JSON.
The file must be a regular file owned by you with mode 600 or 400; symbolic/hard links and
files inside the repository and macOS extended ACLs are refused. Do not give the agent permission to read the
file or wallet contents, and never provide the password in chat.

Ask Claude Code or Codex:

> Read scenario-prompt.md and scenario-config.json and prepare the scenario data.
> Do not read secrets or wallet contents; use only the prescribed connection wrapper.
> Ask before installing software; stop on existing objects without altering/deleting them.

After reviewing the SQL, the agent runs it in this form (replace `DEMO_` with your prefix):

```sh
sh scripts/scenario/sqlcl.sh scenario-config.json scenario-results/DEMO_/run.sql
```

The wrapper validates the target, passes credentials through standard input (never process
arguments), checks the connected schema and redacts the password from captured output.
SQLcl `-R 3` restricts HOST, SPOOL and external script commands.
It writes `sqlcl-output.log`, overwritten on each invocation. The agent saves SQL scripts,
business terms, answer key and summary separately. SQLcl nonzero exit codes and recognized
ORA-/SP2- errors fail the invocation; the wrapper does not automatically retry.

macOS/Linux are supported. On Windows use SQLcl/Python and private Linux files inside WSL.
There is no native Windows/PowerShell wrapper. The Python wrapper also refuses native
Windows execution because Windows ACL validation is not implemented.

## Administrator preparation

The prompt includes new account setup. Creating an Oracle user also establishes its same-named schema. Preview the fixed setup without reading credentials or connecting:

```sh
python3 scripts/scenario/bootstrap.py scenario-config.json
```

Review the new username, CREATE SESSION, CREATE TABLE, CREATE SEQUENCE (identity numbering for app history/result tables) and 100 MB DATA quota. Enter only the ADMIN password in the returned adminFile when required. If the user already prepared `~/.dbcompanion/scenario-admin.env` for this same connection, add `--reuse-admin` to the preparation command. Only the helper reads it, validates ADMIN/wallet/alias, and copies it into a missing scoped file; originals remain unchanged. A different connection is refused. The agent must not read or print secret contents.

After review and authorization:

```sh
python3 scripts/scenario/bootstrap.py scenario-config.json --apply
```

The helper creates new users only. Existing users stop execution unchanged; ask the administrator to verify their privileges/quota. Partial DDL may remain after failure: inspect it instead of rerunning blindly. Retain the password-free preview as `00-account.sql` and the redacted `bootstrap-output.log`. Continue tables/data/validation as the ordinary target account through `sqlcl.sh`. Do not grant DBA, ANY, UNLIMITED TABLESPACE or privileges to PUBLIC.

ADMIN handles account/security administration. For DDS exercises, separate the data owner, security administrator and end-user access tests. Administrator results do not prove end-user restrictions. See [Oracle DDS guidance](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/deep-data-security.html).

## Results and limits

The prompt requires 1–3 tables, PK/FK relationships, business definitions,
database-generated fictional data, counts, orphan/uniqueness/date checks and around ten
validation questions with reference SQL and calculated answers. The answer key consists
of reference values calculated by SQL, not independently verified business truth.

Review `01-schema.sql`, `02-data.sql`, `03-verify.sql` and `04-business-rules.md` in order.
Draft table/column comments in the business-rules file; leave business-answer COMMENT and
Annotation values unset until the metadata exercise. Include reproducible normal, duplicate,
excluded, date-boundary and A/B-scope examples, and independently calculated expected values.
After partial failure inspect current state; never automatically rerun the entire script.

The wrapper is credential transport, not a SQL sandbox. Review SQL and new object names,
use a least-privilege account and trust the SQLcl installation and its global startup
scripts. Execution clears SQLPATH and uses a fresh working directory, but does not guarantee
isolation from installation-wide SQLcl settings. DDL commits implicitly and cannot be undone
by rollback. Stop for administrator help when permissions/quota are missing.

Tests cover synthetic Wallet/TNS inputs, generation, validation, translations, private-file
permissions and fake SQLcl stdin/output. Actual SQLcl connections, Oracle DDL/DML and business
correctness are outside the validation scope of this change.
