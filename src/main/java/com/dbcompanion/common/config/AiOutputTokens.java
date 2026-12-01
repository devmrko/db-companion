package com.dbcompanion.common.config;

import java.util.Locale;

/** Defaults for models whose output capacity is verified; never guesses an unknown model's limit. */
public final class AiOutputTokens {
    public static final int DEFAULT_TOKENS = 100_000;
    private AiOutputTokens() {}

    public static Integer defaultFor(String provider, String model) {
        if (provider == null || model == null) return null;
        String p = provider.toLowerCase(Locale.ROOT), m = model.toLowerCase(Locale.ROOT);
        if (!p.equals("oci") && !p.equals("openai")) return null;
        if (m.startsWith("openai.")) m = m.substring(7);
        // https://developers.openai.com/api/docs/models/gpt-5-mini (2026-12-01):
        // 128,000 maximum output tokens. OCI discovery confirms these exact model IDs.
        return m.equals("gpt-5-mini") || m.equals("gpt-5-mini-2025-08-07")
                ? Math.min(DEFAULT_TOKENS, 128_000) : null;
    }
}
