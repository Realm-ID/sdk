package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.databind.JsonNode;
import dev.realmid.sdk.federation.FederationBinding;
import dev.realmid.sdk.federation.FederationBindingRevokeResult;
import dev.realmid.sdk.http.HttpTransport;
import dev.realmid.sdk.pagination.PageReader;
import dev.realmid.sdk.pagination.Paginated;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * An organization's own workload links (SPEC 17.2), over {@code /tenants/{id}/federation-bindings}.
 * Both calls need an actor ({@code Realm.withUserToken}). There is no create here: a link is made
 * with {@code federationBindings().create} and a {@code service_account} target.
 * No released server has workload links yet.
 */
public final class TenantFederationBindingsClient {
    private final HttpTransport http;

    TenantFederationBindingsClient(HttpTransport http) {
        this.http = http;
    }

    private static String base(String tenantId) {
        return "/tenants/" + enc(tenantId) + "/federation-bindings";
    }

    /** The organization's links, oldest first, active and revoked. */
    public Paginated<FederationBinding> list(String tenantId) {
        return Paginated.of(opts -> {
            Map<String, Object> q = new LinkedHashMap<>();
            if (opts.cursor() != null) q.put("cursor", opts.cursor());
            if (opts.limit() != null) q.put("limit", opts.limit());
            JsonNode raw = http.request(HttpTransport.Request.of("GET", base(tenantId)).query(q));
            return PageReader.read(http.mapper(), raw, FederationBinding.class);
        });
    }

    /**
     * Revoke a link. Needs a fresh code for this exact request: the first call answers
     * {@code 412 mfa_required}; verify, take the new token and repeat.
     */
    public FederationBindingRevokeResult revoke(String tenantId, String bindingId) {
        JsonNode raw = http.request(HttpTransport.Request.of("DELETE", base(tenantId) + "/" + enc(bindingId)));
        return http.mapper().convertValue(raw, FederationBindingRevokeResult.class);
    }

    private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }
}
