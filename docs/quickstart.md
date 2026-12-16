# Quickstart

Pick a language. Each example is a complete, runnable program: it
verifies the access token on every request, protects a route, and mounts
the routes a browser app uses to log a user in. CI compiles every code
block on this page against this repository's source
(`make check-quickstart`), so a sample that stops compiling fails the
build.

## What you need

1. A **realm id** — find it in the RealmID console.
2. An **API key** for that realm — created from the console under
   *Realm › API keys*. Format `rk_live_...`. Treat as a secret.
3. A **sign-in provider**. A new realm has none, so no user can log in
   yet: add one in the console under *Settings → Login providers*
   (Firebase or Google) before you try the `/login` route.
4. A user **provider token** — for the Firebase or Google login
   methods, this is the upstream IdP's id-token.

The samples read the realm id from `REALM_ID` and the API key from
`REALMID_API_KEY`.

Every sample keeps its session state in a **memory session store**. That
is right for ONE replica only: with several replicas, pass a shared store
(for example the Redis one) so a refresh is serialized across them. A
store is required; the SDK refuses to start without one.

## TypeScript / Node

```bash
npm install @realm-id/sdk express
```

```ts
// server.ts
import express from "express";
import { createRealm, createMemorySessionStore } from "@realm-id/sdk";

const realm = createRealm({
  realmId: process.env.REALM_ID!,
  apiKey:  process.env.REALMID_API_KEY!,
  // Required. Memory is for ONE replica only; use a shared store otherwise.
  sessionStore: createMemorySessionStore(),
});

const app = express();
app.use(express.json());

// One line. Mounts /login, /logout, /token, /mfa/verify and verifies
// the bearer access token on every other route. It reads and sets the
// refresh cookie itself: no cookie middleware is needed.
app.use(realm.middleware({
  exemptPaths: ["/health", "/public/*"],
  mfaProtectedPaths: ["/admin/*"],
}));

app.get("/health", (_, res) => res.json({ ok: true }));

app.get("/me", (req, res) => {
  // Verified claims attached by the middleware.
  res.json({ claims: (req as any).realmid });
});

app.listen(3000);
```

A user-facing JS app POSTs to `/login` with
`{ method: "firebase", providerToken: idToken }` (`method` is `firebase`
or `google`, and defaults to `firebase`). The middleware makes the SDK's
`grant_type=provider_token` call to the issuer for you, sets the refresh
cookie, and returns the access token.

## Go

```bash
go get github.com/Realm-ID/sdk/go
```

```go
// main.go
package main

import (
    "encoding/json"
    "log"
    "log/slog"
    "net/http"
    "os"

    realmid "github.com/Realm-ID/sdk/go"
)

func main() {
    realm, err := realmid.NewRealm(realmid.Config{
        RealmID: os.Getenv("REALM_ID"),
        APIKey:  os.Getenv("REALMID_API_KEY"),
        // Required. Memory is for ONE replica only; use a shared store otherwise.
        SessionStore: realmid.NewMemorySessionStore(),
        Logger:       slog.Default(),
    })
    if err != nil {
        log.Fatal(err)
    }

    mux := http.NewServeMux()
    mux.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) {
        w.Write([]byte(`{"ok":true}`))
    })
    mux.HandleFunc("/me", func(w http.ResponseWriter, r *http.Request) {
        claims, ok := realmid.ClaimsFrom(r.Context())
        if !ok {
            http.Error(w, "no claims", http.StatusUnauthorized)
            return
        }
        w.Header().Set("Content-Type", "application/json")
        json.NewEncoder(w).Encode(map[string]any{"claims": claims})
    })

    handler := realm.Middleware(realmid.MiddlewareOptions{
        ExemptPaths:       []string{"/health", "/public/*"},
        MFAProtectedPaths: []realmid.MFARule{{Path: "/admin/*"}},
    })(mux)

    log.Fatal(http.ListenAndServe(":3000", handler))
}
```

## Java

```kotlin
// build.gradle.kts
dependencies {
    implementation("dev.realmid:sdk:0.66.0")   // pin the current release — see CHANGELOG.md
    implementation("org.eclipse.jetty:jetty-server:11.0.20")
    implementation("org.eclipse.jetty:jetty-servlet:11.0.20")
}
```

```java
// App.java
import dev.realmid.sdk.Claims;
import dev.realmid.sdk.Realm;
import dev.realmid.sdk.middleware.RealmFilter;
import dev.realmid.sdk.session.MemorySessionStore;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.eclipse.jetty.server.Server;
import org.eclipse.jetty.servlet.FilterHolder;
import org.eclipse.jetty.servlet.ServletContextHandler;
import org.eclipse.jetty.servlet.ServletHolder;

import java.io.IOException;
import java.util.List;

public class App {
    /** Returns the verified claims the filter attached to the request. */
    static class MeServlet extends HttpServlet {
        @Override
        protected void doGet(HttpServletRequest req, HttpServletResponse res) throws IOException {
            Claims claims = (Claims) req.getAttribute(RealmFilter.CLAIMS_ATTR);
            res.setContentType("application/json");
            res.getWriter().write("{\"sub\":\"" + claims.subject() + "\",\"tenant_id\":\""
                    + claims.tenantId() + "\",\"role\":\"" + claims.role() + "\"}");
        }
    }

    public static void main(String[] args) throws Exception {
        Realm realm = Realm.builder()
            .realmId(System.getenv("REALM_ID"))
            .apiKey(System.getenv("REALMID_API_KEY"))
            // Required. Memory is for ONE replica only; use a shared store otherwise.
            .sessionStore(new MemorySessionStore())
            .build();

        RealmFilter filter = realm.middleware()
            .exemptPaths(List.of("/health", "/public/*"))
            .mfaProtectedPaths("/admin/*")
            .buildFilter();

        ServletContextHandler ctx = new ServletContextHandler();
        ctx.setContextPath("/");
        ctx.addFilter(new FilterHolder(filter), "/*", null);
        ctx.addServlet(new ServletHolder(new MeServlet()), "/me");
        // ... register your other servlets

        Server server = new Server(3000);
        server.setHandler(ctx);
        server.start();
        server.join();
    }
}
```

## Verify-only mode

If you only need JWT verification (e.g. a downstream microservice
that trusts tokens minted by your edge), skip the full handle and use
the low-level verifier:

<!-- quickstart: fragment prelude: declare const token: string; -->
```ts
import { createVerifier } from "@realm-id/sdk";

const verifier = createVerifier({
  baseUrl: "https://auth.realmid.dev",
  // A token's `aud` is `realmid:<public_ref>` (ADR-064), never a domain.
  // Put your realm's own value here; a full handle learns it for itself
  // from `GET /platforms/mine`.
  audience: "realmid:<public_ref>",
  realmId: "your-realm-id",
});
// realmId is required: a verifier is bound to ONE realm (SPEC §5), and a
// token whose `iss` names another realm is refused before any JWKS fetch.

const claims = await verifier.verify(token);
```

(The Go and Java SDKs expose the same verify primitive, but there is no
standalone `NewVerifier` factory: in Go you construct the handle with
`realmid.NewRealm(realmid.Config{...})` and call
`realm.Verify(ctx, token, opts)`; in Java you build
`Realm.builder()...build()` and call `realm.verify(token)`. A
verifier-only handle needs no API key — set `baseUrl` + `realmId`
(+ the audience, via config or per-call `VerifyOptions`) and skip
`apiKey`; it still needs a session store.)

## Next steps

- [`dual-token.md`](./dual-token.md) — why login requires `apiKey`
- [`error-reference.md`](./error-reference.md) — every error code, when it fires, what to do
- [`middleware.md`](./middleware.md) — middleware behavior across all three languages
- [`../SPEC.md`](../SPEC.md) — the cross-language contract
