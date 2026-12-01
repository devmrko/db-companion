# Shared request elapsed indicator

Every application page should show one bottom-center indicator while it waits for a server response. This makes ordinary configuration requests visible as well as natural-language queries. Existing Select AI server-stage history stays available in its page card; it no longer creates a second floating panel.

## Implementation and completion criteria

- Install one common browser controller from the existing common entry point. Reuse the existing translated seconds formatter in a small shared utility.
- Track same-origin fetch and XMLHttpRequest without changing their responses, errors, request bodies, credentials or retry behavior. Fetch timing ends when its response promise settles; it is a browser-observed wait, not a DB/server-stage measurement.
- Show the oldest active start and concurrent request count. Idempotent completion handles success, HTTP failure, rejected requests, aborts and synchronous throws. No timer remains when the last tracked request ends.
- Native same-window form/link navigation is tracked until page exit; prevented AJAX forms are handled by their network request. Ignore hashes, downloads, external links, static resources and the known read-only progress/capability polling routes. Browser-driven resource loads are outside the module. Native navigation cancellation has no standard completion event; page exit/restore resets its state.
- Use text-only translated status, a non-live numeric timer and reduced-motion CSS. Center the panel at desktop and mobile widths, leave room for the existing assistant launcher and stop capturing interaction with page controls. Clear timers on pagehide and reset on pageshow, including back-forward cache restoration.
- Preserve Select AI stage details and publish its current stage only as context for an already-active server request. Progress polling cannot create or extend a foreground timer by itself.

Verify concurrent settlement, rejected/aborted/thrown requests, HTTP errors, unchanged returned objects, excluded routes, XHR loadend, native navigation filtering, one-time installation, lifecycle cleanup and mobile positioning. Build/package, Java/JS checks and publication checks remain required. No real AI or database write is needed for this change.
