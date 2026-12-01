# Create synthetic practice data through chat or menus

This is the **optional bounded in-app generation** workflow. General practice-data requests open the [default prompt-to-Codex workflow](../scenario-data.en.md). Explicitly request an in-app recipe or open the optional section to use this path.

Describe a business scenario, review new tables and their generated values, apply the plan explicitly, and compare the actual stored values. Chat and menus use the same service and DB execution history. The chat adapter uses the existing Spring AI `@Tool` mechanism; no separate MCP server is required.

[한국어 상세 안내](synthetic-data.md)

## Prepare access and a chat model

1. A DB administrator prepares a dedicated practice account using **DB accounts and permissions**. Creation needs owner-local CREATE TABLE and space quota. Chat additionally needs Select AI and authentication.
2. For OCI Resource Principal, ADMIN enables it for the database and grants its use to the practice user in **Credentials**. This does not grant OCI model inference permission.
3. An OCI IAM administrator follows **Select AI setup → OCI CLI · Resource Principal inference permissions**. Read the target ADB, existing dynamic-group rule and applicable compartment/ancestor policies first. Add a missing chat-inference policy only after reviewing its single-ADB condition and target compartment. Read it back and test an actual short chat after IAM propagation. The app generates CLI commands but does not apply OCI policies.
4. Sign in as the practice account and create an enabled AI profile with the intended credential, model, region and GenAI compartment. Metadata listing and runtime inference require different permissions. When listing is unavailable, request appropriate read permissions or enter verified values manually.
5. Open the floating assistant and select **Chat model and consent**. If no enabled profile exists, use the new-tab setup link and then refresh the list in the original window. The response-token override is an explicit session setting; empty means profile/provider settings. Check model limits and cost. A truncated Gemini 2.5 Flash response in the education rehearsal completed after a session override of 8192; this is not a universal recommended limit.

DB ADMIN and OCI IAM administration are different roles. Refer to [Oracle Resource Principal documentation](https://docs.oracle.com/en-us/iaas/autonomous-database-serverless/doc/resource-principal.html).

## Prepare, review and apply a recipe

Ask for fictional users, activity and payments, specifying representative questions, exceptions, dates, row counts, a table prefix and a reproducibility seed. The model can prepare a partial recipe and ask about missing conditions. It must not claim that rows exist before Apply.

1. Open **Generate synthetic data → Generate and verify within the app (optional)**, or continue in the assistant workspace. Review the scenario, questions, rules, dates, prefix and seed.
2. Continue to the table design. Use unprefixed base table names: the server adds the prefix once. Each table gets an automatic ID primary key. Review column generators and references.
3. If shared execution-history storage is missing, review its setup SQL and explicitly create it in your own schema.
4. Review the target database/schema, recipe, sample rows and generated SQL. SQL is built by the server from the bounded recipe; model-supplied arbitrary SQL is not executed. Values are inserted through binds.
5. Confirm the plan and apply it once. The preview expires after ten minutes. Edits require another review. Existing objects are never replaced or removed.
6. Inspect actual row counts and value comparisons. The DB history remains available after a new login. DDL commits implicitly; a failed load can leave created tables. Inspect CHECK_REQUIRED or REQUESTED runs and the failed stage before deciding how to recover. There is no automatic retry or cleanup.
7. Follow the profile link to preselect the generated tables in a new profile draft. The app checks their existence in the current owner schema before using URL handoff values. Review the draft before creating the profile. Generate and inspect a SELECT, run it explicitly, and retain displayed results if later access is needed.

## Limits

- One to three tables, at most 10,000 total rows and one to twelve custom columns per table.
- Integer/decimal ranges, text-prefix sequences, cyclic choice values, day-level date cycles and references to an earlier table's ID.
- No NULLs, timestamps, weighted distributions, self references, arbitrary SQL, appending to existing tables or automatic deletion.
- Value comparison confirms that stored rows match the recipe. It does not prove arbitrary business-rule correctness, semantic-source configuration, DDS enforcement or AI-answer accuracy. Check those separately.
- Drafts belong to the login session. Execution history stores the submitted recipe and results in the existing shared JSON record table. Requests are recorded before DDL; failure to record a request prevents creation.

The implementation reuses authenticated sessions, shared history storage, the JSON HTML viewer and common UI classes. Synthetic browser/JDBC regression tests are separate from actual Oracle/UI rehearsal evidence.
