package dev.realmid.sdk.tenants;

/** Per-id outcome of a bulk status change. Unrecognised values resolve to {@link #UNKNOWN}. */
public enum BulkStatusOutcome {
    UPDATED("updated"),
    UNCHANGED("unchanged"),
    NOT_FOUND("not_found"),
    REFUSED_OWNER("refused_owner"),
    /** The realm's own service account; its status cannot be changed. */
    REFUSED_PLATFORM_BOT("refused_platform_bot"),
    /** A role that waits for the first sign-in (SPEC 18.5); revoke the invitation instead. */
    REFUSED_NOT_SIGNED_IN_YET("refused_not_signed_in_yet"),
    UNKNOWN("unknown");

    private final String wire;
    BulkStatusOutcome(String w) { this.wire = w; }
    public String wire() { return wire; }

    public static BulkStatusOutcome fromWire(String w) {
        if (w != null) for (BulkStatusOutcome v : values()) if (v.wire.equals(w)) return v;
        return UNKNOWN;
    }
}
