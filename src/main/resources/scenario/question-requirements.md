## Required question and business-term artifacts

Generate the data and the following files together, in the language of the business inputs.
These are required deliverables, not suggestions for the user to write later.

- `QUESTION-EXAMPLES.txt`: 10–15 copyable natural-language questions, each with a stable
  question ID, difficulty, intended role and target objects. Include basic lookup,
  stage/time comparison and aggregation questions. Use actual generated shipment/tracking
  numbers or equivalent business identifiers, never invented placeholder records.
  Every question must be independently copyable: repeat the input startDate/endDate as
  absolute timestamp bounds, the population date field and the fixed reference timestamp
  with time zone in that question, including lookup and DDS questions. For shipments say
  "registered (REGISTERED_AT) during [start, end-exclusive)"; never silently filter by
  DELIVERED_AT instead. Use endDate plus one day for the exclusive bound, and endDate
  23:59:59 as the status reference for second-precision fixtures. Do not depend on a shared
  header or the current calendar. Relative terms such as today, this quarter, recent,
  오늘, 이번 분기 or 최근 are forbidden unless that same question includes absolute bounds
  and reference time. If a question legitimately needs a different business date, state
  that exception explicitly and align its reference SQL and expected result.
- At least 5 questions AND at least one third of all questions must require a business-term
  definition to have a determinate answer. For logistics, use terms such as on-time delivery
  rate, delay, long dwell, lead time and SLA. Keep the question short: do not embed its full
  definition or answer in the question. The exact same question must be usable before and
  after connecting the business definitions to compare behavior.
  Absolute population dates and reference timestamps are required context, not the business
  formula: keep term thresholds, numerator/denominator choices and answers in the definition
  and answer files, not in the copyable question.
- `04-business-rules.md`: label each definition as a proposed training assumption, not a
  verified company rule. For every term record its target population, numerator/denominator,
  period and fixed reference timestamp/time zone, inclusive/exclusive boundaries, NULL and
  exclusion handling, SQL column mapping, linked question IDs, reference SQL and expected
  result. Explain which result is unknown until the definition is agreed. Where two reasonable
  definitions differ, record both and show their different computed results.
- `QUESTION-ANSWERS.md`: expected result for every question ID, actual example identifiers,
  the definition/version used, fixed reference timestamp, role/user scope and the query ID in
  `03-verify.sql`. Separate data-owner/administrator full-population aggregates from runtime
  logged-in-user results. Do not use a data-owner result as evidence of end-user restrictions.
- `03-verify.sql`: independently calculate those answers from stored rows, separately from
  generation expressions. Use a fixed reference timestamp; do not make expected results
  depend on SYSDATE/CURRENT_TIMESTAMP. Record actual query results and compare with expected
  values. Do not invent answers or mark unavailable queries as verified.

Design deterministic data to exercise each definition: included, excluded, NULL and exact
boundary cases, with at least one nonempty example whose answer changes under the alternative
definitions. Preserve the requested fact-row count and period. Check these cases with SQL;
record any unsupported case rather than claiming coverage from the generator alone.

If the rule is “only data assigned to the logged-in user”, use a clearly named login-identity
column such as `ASSIGNED_USER` with consistent values such as `LOGI_USER1`–`LOGI_USER4`.
Distinguish the application runtime identity from a business assignee and from the shared
data-owner DB session. Document which trusted identity the later DDS policy must use; do not
assume SESSION_USER is the end user when all requests use the same owner connection.
For each runtime user provide allowed/excluded rows and reference-query results. Example
WHERE clauses and synthetic usernames do not enforce security. Until DDS policies and actual
user-identity access checks have been applied, label user results as expected policy scope
only and never claim “own rows only” is secured.

Leave definition-bearing COMMENT/Annotation values unset for the later metadata exercise.
Store the proposed terms in the file so the same questions can be compared before/after term
connection. Do not create AI profiles, run paid AI calls or install DDS policies as part of data
generation without separate authorization. Actual AI before/after behavior remains UNVERIFIED
until those calls are explicitly run. A generated file or a passing SQL check alone is not that
AI verification. Summarize produced files, SQL comparisons and unverified paths in the result.
