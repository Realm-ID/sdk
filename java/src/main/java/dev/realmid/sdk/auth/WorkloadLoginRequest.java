package dev.realmid.sdk.auth;

/**
 * Input to {@link AuthClient#workloadLogin} (SPEC 17.4). {@code subjectToken} is the workload's
 * identity token and {@code bindingId} the link id, both required. {@code onBehalfOfIp} is the
 * workload's IP, optional. No organization: it comes from the link.
 * No released server has workload links yet.
 */
public record WorkloadLoginRequest(String subjectToken, String bindingId, String onBehalfOfIp) {

    /** Never prints the identity token. */
    @Override
    public String toString() {
        return "WorkloadLoginRequest[bindingId=" + bindingId + ", onBehalfOfIp=" + onBehalfOfIp + "]";
    }

    public static WorkloadLoginRequest of(String subjectToken, String bindingId) {
        return new WorkloadLoginRequest(subjectToken, bindingId, null);
    }
}
