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
 * Which company accounts open an organization, per domain (SPEC 18), over
 * {@code /tenants/{id}/sign-in}. Every call needs an actor ({@code Realm.withUserToken}).
 *
 * <p>No released server has these routes yet: a call answers {@code not_found} until an issuer that
 * has them is released.
 *
 * <p>{@code setDomain} (except {@code company} for a domain without a choice), {@code removeChoice},
 * adding and removing an exception, and clearing the owner's link need a signed-in person and a
 * fresh second factor: the first call answers {@code 412 mfa_required}; verify, take the new token
 * and send the same request again.
 */
public final class TenantSignInClient {
    private final HttpTransport http;

    TenantSignInClient(HttpTransport http) {
        this.http = http;
    }

    /** The organization's domains, their choices and the numbers. */
    public SignInDomains domains(String tenantId) {
        return state(HttpTransport.Request.of("GET", base(tenantId, "domains")));
    }

    /**
     * What a choice would do, before the yes. {@code accounts} is {@code company}, {@code google},
     * {@code microsoft} or {@code none} (the choice taken away, or the domain removed).
     */
    public SignInPreview preview(String tenantId, String domain, String accounts) {
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("accounts", accounts);
        SignInPreview out = one(HttpTransport.Request.of("GET", domainPath(tenantId, domain) + "/preview").query(q),
                SignInPreview.class);
        if (out == null || out.domain() == null) {
            throw new RealmException(ErrorCode.SERVER_ERROR, "sign-in preview answer without a domain", 0, null);
        }
        return out;
    }

    /** Makes or changes the choice of a domain. */
    public SignInDomains setDomain(String tenantId, String domain, String accounts) {
        return setDomain(tenantId, domain, accounts, null);
    }

    /** As above; {@code directoryId}, for {@code microsoft}, is the ID the preview showed. */
    public SignInDomains setDomain(String tenantId, String domain, String accounts, String directoryId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("accounts", accounts);
        if (directoryId != null && !directoryId.isEmpty()) body.put("directory_id", directoryId);
        return state(HttpTransport.Request.of("PUT", domainPath(tenantId, domain)).body(body));
    }

    /** Takes the choice of a domain away. The domain itself stays. */
    public SignInDomains removeChoice(String tenantId, String domain) {
        return state(HttpTransport.Request.of("DELETE", domainPath(tenantId, domain)));
    }

    /**
     * The platform's way back for an owner whose directory itself is new (SPEC §18): clears the
     * owner's old link after the platform took the choice away. It names nobody. Needs a signed-in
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
        return membersToClear(tenantId, null);
    }

    /** As above, only the people of {@code domain}. */
    public Paginated<SignInMemberToClear> membersToClear(String tenantId, String domain) {
        return members(tenantId, "to_clear", domain, null, SignInMemberToClear.class);
    }

    /** As above, the list after the choice {@code accounts} for {@code domain}, not made yet. */
    public Paginated<SignInMemberToClear> membersToClear(String tenantId, String domain, String accounts) {
        return members(tenantId, "to_clear", domain, accounts, SignInMemberToClear.class);
    }

    /** The people of {@code domain} without a fitting account. */
    public Paginated<SignInMemberNotReady> membersNotReady(String tenantId, String domain) {
        return membersNotReady(tenantId, domain, null);
    }

    /** As above, after the choice {@code accounts} for {@code domain}, not made yet. */
    public Paginated<SignInMemberNotReady> membersNotReady(String tenantId, String domain, String accounts) {
        return members(tenantId, "not_ready", domain, accounts, SignInMemberNotReady.class);
    }

    public Paginated<SignInMemberOtherWay> membersWithOtherWays(String tenantId) {
        return membersWithOtherWays(tenantId, null);
    }

    /** As above, only the people of {@code domain}. */
    public Paginated<SignInMemberOtherWay> membersWithOtherWays(String tenantId, String domain) {
        return members(tenantId, "other_ways", domain, null, SignInMemberOtherWay.class);
    }

    /** Everybody who can still sign in another way after the choice {@code accounts} for {@code domain}. */
    public Paginated<SignInMemberOtherWay> membersWithOtherWays(String tenantId, String domain, String accounts) {
        return members(tenantId, "other_ways", domain, accounts, SignInMemberOtherWay.class);
    }

    /** The people behind {@code shutOutElsewhere}: {@code domain} and {@code accounts} are the preview's. */
    public Paginated<SignInMemberShutOut> membersShutOut(String tenantId, String domain, String accounts) {
        return members(tenantId, "shut_out", domain, accounts, SignInMemberShutOut.class);
    }

    private <T> Paginated<T> members(String tenantId, String show, String domain, String accounts, Class<T> type) {
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("show", show);
        if (domain != null && !domain.isEmpty()) q.put("domain", domain);
        if (accounts != null) q.put("accounts", accounts);
        return pager(base(tenantId, "directory-members"), q, type);
    }

    /** Where one person stands; empty when the answer holds no item. */
    public Optional<SignInMemberStanding> member(String tenantId, String userId) {
        return pager(base(tenantId, "directory-members"), Map.of("user_id", userId), SignInMemberStanding.class)
                .stream().findFirst();
    }

    /** An answer without its lists is broken, never "nothing is chosen". */
    private SignInDomains state(HttpTransport.Request request) {
        SignInDomains out = one(request, SignInDomains.class);
        if (out == null || out.available() == null || out.domains() == null) {
            throw new RealmException(ErrorCode.SERVER_ERROR, "sign-in domains answer without its lists", 0, null);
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

    private static String domainPath(String tenantId, String domain) {
        return base(tenantId, "domains/" + enc(domain));
    }

    private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }
}
