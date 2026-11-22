<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# Web and mobile rules

Rules for both JavaScript client tracks, web and mobile: lint, type-checking, formatting, locale files and client code shared by the two. They apply to a project that has either track and never to the Laravel track.

44 rules: 0 FORCED, 0 GUARDED, 44 REVIEW; 39 awaiting promotion to a gated level. Target levels: 18 FORCED, 21 GUARDED, 5 REVIEW. Back to the [rule index](README.md).

One page per rule, `client/<ID>.md`, holds its summary, gate, adoption note and known evasions.

| ID | Title | Tier | Enforcement | Target |
| --- | --- | --- | --- | --- |
| [WEB-011](client/WEB-011.md) | Read environment variables only through the typed, schema-validated env module | 2 | REVIEW | GUARDED |
| [WEB-012](client/WEB-012.md) | Never paginate a server page on the client | 2 | REVIEW | GUARDED |
| [WEB-013](client/WEB-013.md) | Drive lists from the server: send page, filters and sort to the API and render its total | 2 | REVIEW | REVIEW |
| [WEB-021](client/WEB-021.md) | Write no explicit any, form edit state and view-model bridges included | 1 | REVIEW | FORCED |
| [WEB-022](client/WEB-022.md) | Lint with the framework preset plus the strict and stylistic type-checked TypeScript configs | 1 | REVIEW | FORCED |
| [WEB-023](client/WEB-023.md) | Use named exports, and default-export only where the framework requires it | 2 | REVIEW | FORCED |
| [WEB-024](client/WEB-024.md) | Run the formatter in check mode in every JavaScript check chain | 1 | REVIEW | GUARDED |
| [WEB-025](client/WEB-025.md) | Cap file length at the configured line limit | 2 | REVIEW | FORCED |
| [WEB-026](client/WEB-026.md) | Cap the cyclomatic complexity of every function | 2 | REVIEW | FORCED |
| [WEB-027](client/WEB-027.md) | Commit no commented-out JavaScript or TypeScript code | 2 | REVIEW | GUARDED |
| [WEB-033](client/WEB-033.md) | Define query keys in per-domain queryOptions() factories, never as inline arrays outside hooks | 2 | REVIEW | GUARDED |
| [WEB-039](client/WEB-039.md) | Poll live data through the server-state cache; import a realtime client only with a recorded ADR | 2 | REVIEW | GUARDED |
| [WEB-040](client/WEB-040.md) | Log only through the logger module; no direct console calls | 2 | REVIEW | GUARDED |
| [WEB-050](client/WEB-050.md) | Cap block nesting depth | 2 | REVIEW | FORCED |
| [WEB-051](client/WEB-051.md) | Cap function length | 2 | REVIEW | FORCED |
| [WEB-053](client/WEB-053.md) | Leave no untracked TODO, FIXME, HACK or XXX marker in JavaScript or TypeScript | 2 | REVIEW | GUARDED |
| [MOB-026](client/MOB-026.md) | Type-check every JavaScript track in TypeScript strict mode | 1 | REVIEW | GUARDED |
| [MOB-027](client/MOB-027.md) | Ban TypeScript suppression comments except a described @ts-expect-error | 1 | REVIEW | FORCED |
| [SEC-058](client/SEC-058.md) | Use client permission checks only to hide or disable UI, and authorize every action on the server | 1 | REVIEW | REVIEW |
| [SEC-066](client/SEC-066.md) | Import the error-tracking SDK only in the logger module | 2 | REVIEW | FORCED |
| [I18N-013](client/I18N-013.md) | Use logical properties in style objects, never physical left and right | 1 | REVIEW | GUARDED |
| [I18N-014](client/I18N-014.md) | Pair every physical value with its right-to-left counterpart and mirror directional icons | 2 | REVIEW | REVIEW |
| [I18N-016](client/I18N-016.md) | Put user-facing copy in message files, not JSX literals | 1 | REVIEW | GUARDED |
| [I18N-017](client/I18N-017.md) | Write no source literal in a script used only by non-source locales | 2 | REVIEW | FORCED |
| [I18N-019](client/I18N-019.md) | Never render backend \*\_label fields as labels on a client | 1 | REVIEW | GUARDED |
| [I18N-033](client/I18N-033.md) | Give every configured locale the source locale's keys, grouping plural forms by base key | 1 | REVIEW | FORCED |
| [I18N-034](client/I18N-034.md) | Leave no locale value empty or whitespace-only | 1 | REVIEW | FORCED |
| [I18N-035](client/I18N-035.md) | Allow a value identical to the source locale's only for an allowlisted key | 1 | REVIEW | FORCED |
| [I18N-036](client/I18N-036.md) | Use the same placeholders for a key in every locale, parsed with the track's message syntax | 1 | REVIEW | FORCED |
| [I18N-037](client/I18N-037.md) | Read multilingual content only through the localized-field helper, never \*\_&lt;locale> keys | 1 | REVIEW | GUARDED |
| [I18N-038](client/I18N-038.md) | Show a screen's own copy for expected errors, keyed by problem type, with server detail as fallback | 2 | REVIEW | REVIEW |
| [I18N-040](client/I18N-040.md) | Read the browser or device locale only in the language module, and never switch it automatically | 1 | REVIEW | GUARDED |
| [I18N-042](client/I18N-042.md) | Match each locale's plural forms to the categories Intl.PluralRules reports for it | 1 | REVIEW | FORCED |
| [UI-003](client/UI-003.md) | Use design tokens, never raw color literals | 2 | REVIEW | GUARDED |
| [UI-011](client/UI-011.md) | Render loading, error and empty states through the shared state primitives | 2 | REVIEW | REVIEW |
| [PROC-008](client/PROC-008.md) | Import a deprecated library only inside its declared legacy paths, so new code uses the winner | 1 | REVIEW | GUARDED |
| [PROC-015](client/PROC-015.md) | Never let the ESLint bulk-suppressions file grow | 1 | REVIEW | GUARDED |
| [PROC-016](client/PROC-016.md) | Describe the reason in every ESLint disable directive | 1 | REVIEW | FORCED |
| [PROC-025](client/PROC-025.md) | Allow inline ESLint exceptions only as eslint-disable-next-line comments | 1 | REVIEW | FORCED |
| [PROC-027](client/PROC-027.md) | Never let the dependency-cruiser known-violations baseline grow | 1 | REVIEW | GUARDED |
| [PROC-031](client/PROC-031.md) | Name the disabled rules in every ESLint directive and fail unused directives | 1 | REVIEW | GUARDED |
| [PROC-032](client/PROC-032.md) | Keep ESLint, TypeScript, @types/node and Node inside the Standard's supported ranges | 1 | REVIEW | FORCED |
| [PROC-033](client/PROC-033.md) | Run dependency-cruiser only through the kit wrapper that fails when nothing was cruised | 1 | REVIEW | GUARDED |
| [CI-010](client/CI-010.md) | Run ESLint at zero warnings in every JavaScript check chain | 1 | REVIEW | GUARDED |
