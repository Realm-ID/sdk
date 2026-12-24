package dev.realmid.sdk.tenants;

import com.fasterxml.jackson.databind.JsonNode;
import dev.realmid.sdk.ErrorCode;
import dev.realmid.sdk.RealmException;
import dev.realmid.sdk.http.HttpTransport;
import dev.realmid.sdk.pagination.PageReader;
import dev.realmid.sdk.pagination.Paginated;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Which directory opens an organization (SPEC 18), over {@code /tenants/{id}/sign-in}.
 * Every call needs an actor ({@code Realm.withUserToken}).
 *
 * <p>No server has these routes yet: a call answers {@code not_found} until an issuer that has them
 * is released.
 *
 * <p>Adding and removing a directory or an exception, including a domain, and clearing the owner's link, needs a signed-in person and a fresh second
 * factor: the first call answers {@code 412 mfa_required}; verify, take the new token and send the
 * same request again.
 */
public final class TenantSignInClient {
    private final HttpTransport http;

    TenantSignInClient(HttpTransport http) {
        this.http = http;
    }

    public SignInDirectories directories(String tenantId) {
        return state(HttpTransport.Request.of("GET", base(tenantId, "directories")));
    }

    /** Turns the rule on with the directory of the caller's own session. */
    public SignInDirectories addDirectory(String tenantId, String provider, String directoryId) {
        return addDirectory(tenantId, provider, directoryId, List.of());
    }

    /** As above, with the further checked domains the page showed. */
    public SignInDirectories addDirectory(String tenantId, String provider, String directoryId,
            List<String> includeDomains) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("provider", provider);
        body.put("directory_id", directoryId);
        if (includeDomains != null && !includeDomains.isEmpty()) body.put("include_domains", includeDomains);
        return state(HttpTransport.Request.of("POST", base(tenantId, "directories")).body(body));
    }

    /**
     * Brings one checked domain under the rule that is on (SPEC §18). {@code 409
     * domain_not_includable} carries {@code domain} and {@code reason} in the details.
     */
    public SignInDirectories includeDomain(String tenantId, String directoryId, String domain) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("domain", domain);
        return state(HttpTransport.Request.of("POST", base(tenantId, "directories/" + enc(directoryId) + "/domains"))
                .body(body));
    }

    /** Turns the rule off. {@code directoryId} is {@link SignInDirectory#id()}. */
    public SignInDirectories removeDirectory(String tenantId, String directoryId) {
        return state(HttpTransport.Request.of("DELETE", base(tenantId, "directories/" + enc(directoryId))));
    }

    /**
     * The platform's way back for an owner whose directory itself is new (SPEC §18): clears the
     * owner's old link after the platform turned the rule off. It names nobody. Needs a signed-in
     * person of the platform and a fresh second factor; {@code 409 owner_link_not_clearable}
     * carries a {@code reason} in the details.
     */
    public SignInOwnerLinkCleared clearOwnerLink(String tenantId) {
        return one(HttpTransport.Request.of("POST", base(tenantId, "owner-link/clear")), SignInOwnerLinkCleared.class);
    }

    public Paginated<SignInExemption> exceptions(String tenantId) {
        return pager(base(tenantId, "exceptions"), Map.of(), SignInExemption.class);
    }

    public SignInExemption addException(String tenantId, String userId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("user_id", userId);
        return one(HttpTransport.Request.of("POST", base(tenantId, "exceptions")).body(body), SignInExemption.class);
    }

    public SignInRemovedExemption removeException(String tenantId, String userId) {
        return one(HttpTransport.Request.of("DELETE", base(tenantId, "exceptions/" + enc(userId))),
                SignInRemovedExemption.class);
    }

    public Paginated<SignInMemberToClear> membersToClear(String tenantId) {
        return pager(base(tenantId, "directory-members"), Map.of("show", "to_clear"), SignInMemberToClear.class);
    }

    public Paginated<SignInMemberOtherWay> membersWithOtherWays(String tenantId) {
        return pager(base(tenantId, "directory-members"), Map.of("show", "other_ways"), SignInMemberOtherWay.class);
    }

    /** Where one person stands; empty when the answer holds no item. */
    public Optional<SignInMemberStanding> member(String tenantId, String userId) {
        return pager(base(tenantId, "directory-members"), Map.of("user_id", userId), SignInMemberStanding.class)
                .stream().findFirst();
    }

    /** A state without {@code items} is a broken answer, never "the rule is off". */
    private SignInDirectories state(HttpTransport.Request request) {
        SignInDirectories out = one(request, SignInDirectories.class);
        if (out == null || out.items() == null) {
            throw new RealmException(ErrorCode.SERVER_ERROR, "sign-in directory answer without items", 0, null);
        }
        return out;
    }

    private <T> Paginated<T> pager(String path, Map<String, Object> fixed, Class<T> type) {
        return Paginated.of(opts -> {
            Map<String, Object> q = new LinkedHashMap<>(fixed);
            if (opts.cursor() != null) q.put("cursor", opts.cursor());
            if (opts.limit() != null) q.put("limit", opts.limit());
            JsonNode raw = http.request(HttpTransport.Request.of("GET", path).query(q));
            return PageReader.read(http.mapper(), raw, type);
        });
    }

    /** One object: bare JSON, never under {@code {"data": ...}}. */
    private <T> T one(HttpTransport.Request request, Class<T> type) {
        return http.mapper().convertValue(http.request(request), type);
    }

    private static String base(String tenantId, String rest) {
        return "/tenants/" + enc(tenantId) + "/sign-in/" + rest;
    }

    private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }
}
