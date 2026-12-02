package dev.realmid.sdk.tenants;

/**
 * SPEC 6.3 admin email/phone change. At least one of email/phone must be
 * non-null. {@code reason} is OPTIONAL ("not_this_person" disowns the previous
 * holder, SPEC 16.1); the address edit takes no method.
 */
public record UpdateContactInput(String email, String phone, String reason) {
    public UpdateContactInput(String email, String phone) { this(email, phone, null); }
    public static UpdateContactInput of(String email, String phone) { return new UpdateContactInput(email, phone, null); }
    public static UpdateContactInput ofEmail(String email) { return new UpdateContactInput(email, null, null); }
    public static UpdateContactInput ofPhone(String phone) { return new UpdateContactInput(null, phone, null); }
    public UpdateContactInput withReason(String reason) { return new UpdateContactInput(email, phone, reason); }
}
