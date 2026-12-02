package dev.realmid.sdk.tenants;

import java.util.List;

/**
 * Result of {@link UsersClient#updateContact} (SPEC 16.1). The issuer answers
 * FLAT: the user's fields beside {@code passkeys_revoked}, {@code sessions_revoked}
 * and {@code disowned}. {@code disowned} is an empty list, never null, when no
 * reason was sent.
 */
public record UpdateContactResult(
        User user,
        long passkeysRevoked,
        long sessionsRevoked,
        List<DisownedLogin> disowned
) {}
