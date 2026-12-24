package dev.realmid.sdk;

import dev.realmid.sdk.auth.Session;

import java.util.Map;

/**
 * {@code 403 directory_sign_in_required} (SPEC 18.3): the organization accepts only company accounts
 * for this person's address. The session is not ended: take the organization off it and offer the others.
 *
 * <p>Needs an issuer that has this rule; none is released yet.
 */
public final class DirectorySignInRequiredException extends RealmException {

    private final transient Session session;

    public DirectorySignInRequiredException(String message, int httpStatus, Map<String, Object> details) {
        this(message, httpStatus, details, null);
    }

    public DirectorySignInRequiredException(String message, int httpStatus, Map<String, Object> details,
                                            Session session) {
        super(ErrorCode.DIRECTORY_SIGN_IN_REQUIRED, message, httpStatus, details);
        this.session = session;
    }

    /**
     * Set when a sign-in itself threw this (the person's only, or the pinned, organization): the
     * session the issuer created, so another organization of it can still be opened. Else null.
     */
    public Session session() { return session; }

    public String tenantId() { return str("tenant_id"); }

    /** Null when a Google or a Microsoft company account of {@link #domain()} will both do. */
    public String provider() { return getDetails().get("provider") instanceof String s && !s.isEmpty() ? s : null; }

    public String domain() { return str("domain"); }

    private String str(String key) { return getDetails().get(key) instanceof String s ? s : ""; }
}
