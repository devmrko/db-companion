# Annotation-based conversational services

Users should describe a task in their own words, supply missing information through conversation, and review the resulting workspace or database change. They should not need to know command phrases or internal Tool names.

## Entry requirements

A new database has no configured conversational model. Prepare the practice account and required privileges, configure provider authentication, create a conversation-capable Select AI profile, and select it as the assistant model before starting natural-language operations. Provider, model, region, and credential reference are user settings. OCI is a choice for one rehearsal, not an application constant. The assistant profile is separate from a subsequent NL2SQL profile with business tables.

## Existing foundation and chosen framework

The application already depends on `spring-ai-model` 2.1.0. Its existing services own metadata reads, profile creation, glossary operations, and scenario prompt export. Spring AI `@Tool`, `@ToolParam`, `ToolCallbacks`, and `ToolContext` will replace the conversation's manually assembled service catalogue and name-based service dispatch. No additional MCP server, model-provider SDK, or keyword intent router is needed. The existing Spring foundation sources were checked; no competing annotated AI-tool registry was found.

Each tool method has a role description, typed inputs, and a documented result. Spring generates the input schema from those method definitions. The LLM sees these contracts and the current conversation/workspace; it chooses a tool or asks a clarifying question. A registry resolves the selected callback by its declared name and invokes it through Spring AI. Business authorization and argument checks remain server-side. A fixed UI action type describes a rendering result; it must not interpret user intent or duplicate the Tool catalogue.

## Context and execution

The current authenticated session, ownership scope, and application services enter through `ToolContext`, which is not model input. The model cannot supply a JDBC connection, password, Wallet contents, administrator identity, or callback implementation. Secrets remain in dedicated credential/password inputs.

Read tools return actual service data to the model. Workspace tools return an actual local draft or panel operation directly to the client. LLM final text alone cannot authorize a workspace operation or database write. Database changes continue through the existing review, confirmation, and execution services rather than an unconstrained SQL Tool.

For synthetic-data requests, the LLM must distinguish an explanation from a preparation request and ask for absent business criteria. It should reuse the scenario validation/export service and preserve supplied values across turns. The current scenario service produces files for Codex/SQLcl; direct in-app database generation is a distinct executor capability whose scope is still being clarified. Do not label prompt export as executed data generation.

## Validation

- Derive the exposed catalogue from annotated callbacks, including optional/required inputs and descriptions.
- Execute actual annotated callbacks with server-only context in tests; reject unknown names, extra input fields, invalid values, and attempts to forge the session.
- Preserve current conversation isolation, profile-version checks, evidence records, and confirmation boundaries.
- Test paraphrases with a configured real LLM when paid-call authorization and model configuration are available. Scripted model replies prove callback/protocol behavior, not semantic intent recognition.
- Use an isolated local app for visual verification. Keep the live hands-on environment unchanged until the user requests deployment.

Reference: [Spring AI Tool Calling](https://docs.spring.io/spring-ai/reference/api/tools.html).
