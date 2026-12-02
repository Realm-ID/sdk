package dev.realmid.sdk.tenants;

/**
 * Why a contact is being delinked. A REQUIRED argument of
 * {@link UsersClient#delinkContact}; there is no default (SPEC 16.1).
 */
public enum DelinkReason {
    /** The login bound to this contact is not the person the contact belongs to. */
    NOT_THIS_PERSON("not_this_person");

    private final String wire;

    DelinkReason(String wire) { this.wire = wire; }

    public String wire() { return wire; }
}
