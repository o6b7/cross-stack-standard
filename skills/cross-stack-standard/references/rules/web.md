<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# Web rules

Rules for the web track (Next.js App Router). A rule that applies to one profile only says so.

88 rules: 0 FORCED, 0 GUARDED, 88 REVIEW; 75 awaiting promotion to a gated level. Target levels: 19 FORCED, 56 GUARDED, 13 REVIEW. Back to the [rule index](README.md).

One page per rule, `web/<ID>.md`, holds its summary, gate, adoption note and known evasions.

| ID | Title | Tier | Enforcement | Target |
| --- | --- | --- | --- | --- |
| [WEB-001](web/WEB-001.md) | Name files and directories under the source root in kebab-case | 2 | REVIEW | FORCED |
| [WEB-002](web/WEB-002.md) | Colocate every test file beside the source file it tests; no aggregate test folders | 2 | REVIEW | FORCED |
| [WEB-003](web/WEB-003.md) | Give feature folders only hooks/, components/ and lib/, always hooks/, with use-\* hook files | 2 | REVIEW | FORCED |
| [WEB-004](web/WEB-004.md) | Put no barrel or re-export modules inside feature folders | 2 | REVIEW | FORCED |
| [WEB-005](web/WEB-005.md) | Import another feature only through its hooks/ or lib/, never its components/ | 2 | REVIEW | FORCED |
| [WEB-006](web/WEB-006.md) | Never import a feature from a shared lib module, directly or transitively | 2 | REVIEW | FORCED |
| [WEB-007](web/WEB-007.md) | Keep the import graph free of cycles | 2 | REVIEW | FORCED |
| [WEB-008](web/WEB-008.md) | Never import app routes from below the route layer | 2 | REVIEW | FORCED |
| [WEB-009](web/WEB-009.md) | Import no React, framework or server-state library in feature lib/ modules | 2 | REVIEW | FORCED |
| [WEB-010](web/WEB-010.md) | Document every key of the typed env schema in the example env file | 2 | REVIEW | FORCED |
| [WEB-014](web/WEB-014.md) | Keep server data only in the server-state cache, never in a client store | 2 | REVIEW | REVIEW |
| [WEB-015](web/WEB-015.md) | Keep list filters in the URL and UI state in components; add a store only for a shared consumer | 2 | REVIEW | REVIEW |
| [WEB-016](web/WEB-016.md) | Keep route pages to composition and layout, and put business logic in features | 2 | REVIEW | REVIEW |
| [WEB-017](web/WEB-017.md) | Declare no TypeScript enums | 2 | REVIEW | GUARDED |
| [WEB-018](web/WEB-018.md) | Use the generated contract types for every wire shape; never redeclare one by hand | 1 | REVIEW | GUARDED |
| [WEB-019](web/WEB-019.md) | Render contract types directly; let a view-model only add display fields and keep the raw row | 2 | REVIEW | REVIEW |
| [WEB-020](web/WEB-020.md) | Keep every recommended jsx-a11y rule at error severity | 2 | REVIEW | FORCED |
| [WEB-028](web/WEB-028.md) | Leave no unused files, exports or dependencies on the web track | 2 | REVIEW | GUARDED |
| [WEB-029](web/WEB-029.md) | Introduce no copy-paste clones beyond the committed duplication baseline | 2 | REVIEW | GUARDED |
| [WEB-030](web/WEB-030.md) | Meet the configured unit-test coverage floors | 1 | REVIEW | GUARDED |
| [WEB-031](web/WEB-031.md) | Unit-test security-contract code to the higher security coverage floor | 2 | REVIEW | GUARDED |
| [WEB-032](web/WEB-032.md) | Run one end-to-end journey (sign-in, CRUD, sign-out) against a seeded backend in the web workflow | 2 | REVIEW | GUARDED |
| [WEB-034](web/WEB-034.md) | Invalidate the resource root key after every mutation | 2 | REVIEW | REVIEW |
| [WEB-035](web/WEB-035.md) | Show mutation feedback once, from the central mutation cache; opt out only with silent meta | 2 | REVIEW | REVIEW |
| [WEB-036](web/WEB-036.md) | Build autosave editors on local state that leads the server copy, invalidating keys on unmount | 2 | REVIEW | REVIEW |
| [WEB-037](web/WEB-037.md) | Create the HTTP client once and send every request through the shared fetcher | 2 | REVIEW | GUARDED |
| [WEB-038](web/WEB-038.md) | Keep the API version segment only in the upstream base URL | 2 | REVIEW | GUARDED |
| [WEB-041](web/WEB-041.md) | Mint a request id when absent and forward it on every upstream call | 2 | REVIEW | GUARDED |
| [WEB-042](web/WEB-042.md) | Validate each field on the client in forms above the configured field count | 2 | REVIEW | REVIEW |
| [WEB-043](web/WEB-043.md) | Map server validation errors onto their fields and wire aria-invalid and aria-describedby | 2 | REVIEW | REVIEW |
| [WEB-044](web/WEB-044.md) | List every private route segment in the protected-segments declaration the proxy reads | 2 | REVIEW | GUARDED |
| [WEB-045](web/WEB-045.md) | Reconcile the session hint with the token cookie in the proxy on every navigation | 2 | REVIEW | GUARDED |
| [WEB-046](web/WEB-046.md) | Clear the profile cache and hard-navigate to the locale's login page on a non-login 401 | 2 | REVIEW | GUARDED |
| [WEB-047](web/WEB-047.md) | Compare auth endpoint paths as exact shared constants, never by substring | 2 | REVIEW | GUARDED |
| [WEB-048](web/WEB-048.md) | Return RFC 9457 problem details for every error the BFF creates itself | 2 | REVIEW | GUARDED |
| [WEB-049](web/WEB-049.md) | Reject request bodies above the shared upload limit with 413 in the BFF, before buffering | 2 | REVIEW | GUARDED |
| [WEB-052](web/WEB-052.md) | Send credentials and the XSRF token from the SPA client, and fetch the CSRF cookie first | 2 | REVIEW | GUARDED |
| [SEC-031](web/SEC-031.md) | Import server-only in every module under the configured server paths | 2 | REVIEW | FORCED |
| [SEC-032](web/SEC-032.md) | Keep the upstream API base URL in server-side env, never in a public-prefixed variable | 2 | REVIEW | GUARDED |
| [SEC-033](web/SEC-033.md) | Limit the proxy session redirect to a cookie-presence check that never authorizes | 2 | REVIEW | REVIEW |
| [SEC-034](web/SEC-034.md) | Re-verify the session in every Route Handler and Server Action, and authorize in the backend | 1 | REVIEW | GUARDED |
| [SEC-035](web/SEC-035.md) | Refuse cross-site, missing and null origins on mutating requests in the same-origin check | 1 | REVIEW | FORCED |
| [SEC-036](web/SEC-036.md) | Write session cookies per the cookie contract: \_\_Host- prefix, HttpOnly, Secure, explicit SameSite | 1 | REVIEW | GUARDED |
| [SEC-037](web/SEC-037.md) | Write and clear session cookies only in the session module | 2 | REVIEW | GUARDED |
| [SEC-038](web/SEC-038.md) | Never hand the token to page JavaScript in the login response | 1 | REVIEW | GUARDED |
| [SEC-039](web/SEC-039.md) | Expire every session cookie on sign-out, a failed upstream logout and a relayed 401 included | 2 | REVIEW | GUARDED |
| [SEC-040](web/SEC-040.md) | Keep the session-presence predicates in agreement, treating an empty cookie as signed out | 2 | REVIEW | GUARDED |
| [SEC-041](web/SEC-041.md) | Forward only allow-listed headers through the BFF, never Cookie, Host or a client Authorization | 2 | REVIEW | GUARDED |
| [SEC-042](web/SEC-042.md) | Keep BFF path forwarding inside the configured API base path | 2 | REVIEW | GUARDED |
| [SEC-043](web/SEC-043.md) | Give route files only to the catch-all, the auth routes and allowlisted handlers | 2 | REVIEW | FORCED |
| [SEC-044](web/SEC-044.md) | Call only the same-origin BFF from the browser, never the API origin | 2 | REVIEW | GUARDED |
| [SEC-045](web/SEC-045.md) | Resolve Next.js at or above the Standard's security floor | 1 | REVIEW | FORCED |
| [SEC-046](web/SEC-046.md) | Use browser storage only through the storage module, and sessionStorage never | 1 | REVIEW | GUARDED |
| [SEC-047](web/SEC-047.md) | Write no raw HTML sinks such as dangerouslySetInnerHTML, innerHTML or document.write | 1 | REVIEW | GUARDED |
| [SEC-048](web/SEC-048.md) | Point browser tooling only at local or dev test accounts, and copy nothing it observes | 2 | REVIEW | REVIEW |
| [SEC-059](web/SEC-059.md) | Expire the session cookie before the backend token | 2 | REVIEW | REVIEW |
| [SEC-060](web/SEC-060.md) | Choose cookie-session SPA auth without a BFF only through an ADR that confirms its constraints | 2 | REVIEW | GUARDED |
| [SEC-067](web/SEC-067.md) | Call the shared same-origin check in every mutating Route Handler | 1 | REVIEW | GUARDED |
| [SEC-068](web/SEC-068.md) | List only exact hosts as Server Action allowed origins, never null or a wildcard | 1 | REVIEW | GUARDED |
| [SEC-070](web/SEC-070.md) | Change nothing in GET and HEAD Route Handlers: no cookie writes, no mutating upstream calls | 2 | REVIEW | GUARDED |
| [SEC-072](web/SEC-072.md) | Export no runtime segment config from proxy.ts | 2 | REVIEW | FORCED |
| [SEC-073](web/SEC-073.md) | Run Chrome DevTools MCP only from the pinned companion plugin, unapproved in settings | 2 | REVIEW | GUARDED |
| [I18N-012](web/I18N-012.md) | Use logical-direction utility classes, never physical left and right | 1 | REVIEW | GUARDED |
| [I18N-015](web/I18N-015.md) | Reference only translation keys that exist in the source locale's typed web messages | 1 | REVIEW | GUARDED |
| [I18N-018](web/I18N-018.md) | Never choose user-facing copy by comparing the locale with a literal | 2 | REVIEW | GUARDED |
| [I18N-020](web/I18N-020.md) | Make the localized-field helper prefer the reader's locale and fall back through the chain | 2 | REVIEW | GUARDED |
| [I18N-021](web/I18N-021.md) | Prefix every locale route, never auto-detect, and use the configured locales and a project cookie | 2 | REVIEW | GUARDED |
| [I18N-022](web/I18N-022.md) | Pin the configured business time zone in the i18n request configuration | 2 | REVIEW | GUARDED |
| [I18N-023](web/I18N-023.md) | Navigate only through the locale-aware wrappers, never next/link or the replaced router APIs | 2 | REVIEW | GUARDED |
| [I18N-024](web/I18N-024.md) | Never hand-build locale-prefixed hrefs | 2 | REVIEW | GUARDED |
| [I18N-025](web/I18N-025.md) | Derive the current locale from the URL in one helper that accepts only configured locales | 2 | REVIEW | GUARDED |
| [I18N-026](web/I18N-026.md) | Place every page route under the locale segment | 2 | REVIEW | FORCED |
| [I18N-027](web/I18N-027.md) | Set lang and dir on the document root from the active locale | 1 | REVIEW | GUARDED |
| [I18N-039](web/I18N-039.md) | Send the active UI locale, not the browser's, as Accept-Language from the web client | 1 | REVIEW | GUARDED |
| [I18N-044](web/I18N-044.md) | Derive every configured locale's direction from the one hard-coded right-to-left locale list | 2 | REVIEW | GUARDED |
| [UI-001](web/UI-001.md) | Import no feature code or generated contract types in UI primitives | 2 | REVIEW | FORCED |
| [UI-002](web/UI-002.md) | Keep UI primitives from reaching the i18n library, directly or through other modules | 2 | REVIEW | FORCED |
| [UI-004](web/UI-004.md) | Use the z-index token ladder, never arbitrary z-index values | 2 | REVIEW | GUARDED |
| [UI-005](web/UI-005.md) | Style with one system: no preprocessor stylesheets, CSS-in-JS modules or &lt;style jsx> blocks | 1 | REVIEW | GUARDED |
| [UI-006](web/UI-006.md) | Hand-write CSS only where the utility system falls short, each block with a why-comment | 2 | REVIEW | GUARDED |
| [UI-007](web/UI-007.md) | Define design tokens in one source; other CSS may only alias them | 2 | REVIEW | GUARDED |
| [UI-008](web/UI-008.md) | Compose chart and SVG color token references only in the chart-token module | 2 | REVIEW | GUARDED |
| [UI-009](web/UI-009.md) | Reference color tokens without fallback values | 2 | REVIEW | GUARDED |
| [UI-010](web/UI-010.md) | Route overlays through the shared overlay utilities; no createPortal elsewhere | 2 | REVIEW | GUARDED |
| [UI-012](web/UI-012.md) | Pass an automated accessibility scan, target size included, on every journey page | 2 | REVIEW | GUARDED |
| [UI-013](web/UI-013.md) | Browser-check every changed screen before reporting UI work done | 2 | REVIEW | REVIEW |
| [CI-002](web/CI-002.md) | Run typecheck, lint, format, boundaries, dead code and tests with coverage in the web chain | 1 | REVIEW | GUARDED |
| [CI-003](web/CI-003.md) | Run the production build in the web quality job | 1 | REVIEW | GUARDED |
