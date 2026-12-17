<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# Mobile rules

Rules for the mobile track (Expo and React Native).

52 rules: 0 FORCED, 0 GUARDED, 52 REVIEW; 45 awaiting promotion to a gated level. Target levels: 13 FORCED, 32 GUARDED, 7 REVIEW. Back to the [rule index](README.md).

One page per rule, `mobile/<ID>.md`, holds its summary, gate, adoption note and known evasions.

| ID | Title | Tier | Enforcement | Target |
| --- | --- | --- | --- | --- |
| [MOB-001](mobile/MOB-001.md) | Keep top-level source folders within the configured folder contract | 2 | REVIEW | FORCED |
| [MOB-002](mobile/MOB-002.md) | Default-export the screen or layout from every route file | 2 | REVIEW | FORCED |
| [MOB-003](mobile/MOB-003.md) | Create React contexts only inside the contexts folder | 2 | REVIEW | FORCED |
| [MOB-004](mobile/MOB-004.md) | Keep only .ts files, never .tsx, in the utils, constants and types folders | 2 | REVIEW | FORCED |
| [MOB-005](mobile/MOB-005.md) | Define hooks only in the hooks and contexts folders | 2 | REVIEW | GUARDED |
| [MOB-006](mobile/MOB-006.md) | Keep the types folder free of runtime code | 2 | REVIEW | FORCED |
| [MOB-007](mobile/MOB-007.md) | Place domain hooks and components in per-domain subfolders, with only cross-cutting ones at the root | 2 | REVIEW | GUARDED |
| [MOB-008](mobile/MOB-008.md) | Import no server-state library in route files | 2 | REVIEW | FORCED |
| [MOB-009](mobile/MOB-009.md) | Consume contexts only through their exported provider hook, which throws outside the provider | 2 | REVIEW | GUARDED |
| [MOB-010](mobile/MOB-010.md) | Keep tracked file names identical in case to the files on disk | 2 | REVIEW | FORCED |
| [MOB-011](mobile/MOB-011.md) | Import through the root path alias; no parent-relative imports | 2 | REVIEW | FORCED |
| [MOB-012](mobile/MOB-012.md) | Keep list page, filters and sort in navigation params and forward them to the API | 2 | REVIEW | REVIEW |
| [MOB-013](mobile/MOB-013.md) | Keep server data only in the server-state cache: API access flows through query hooks | 2 | REVIEW | GUARDED |
| [MOB-014](mobile/MOB-014.md) | Create exactly one query client, in the query provider module | 2 | REVIEW | FORCED |
| [MOB-015](mobile/MOB-015.md) | Show mutation feedback once, from the central mutation cache; opt out only with silent meta | 2 | REVIEW | GUARDED |
| [MOB-016](mobile/MOB-016.md) | Normalize API failures in one module; screens never read raw HTTP statuses or bodies | 2 | REVIEW | GUARDED |
| [MOB-017](mobile/MOB-017.md) | Map every error response to a typed app-error kind per the configured format and statuses | 2 | REVIEW | GUARDED |
| [MOB-018](mobile/MOB-018.md) | Unwrap API responses in one typed function inside the API client; no .data.data downstream | 2 | REVIEW | GUARDED |
| [MOB-019](mobile/MOB-019.md) | Take backend resource and enum types from the generated, committed API contract | 1 | REVIEW | GUARDED |
| [MOB-020](mobile/MOB-020.md) | Never narrow a value with a type assertion; rely on the generated types or a runtime parser | 2 | REVIEW | GUARDED |
| [MOB-021](mobile/MOB-021.md) | Switch mock and live transport only inside the API client module | 2 | REVIEW | FORCED |
| [MOB-022](mobile/MOB-022.md) | Reference public build-time variables statically; never read process.env with a computed key | 2 | REVIEW | GUARDED |
| [MOB-023](mobile/MOB-023.md) | Render the Redirect component only in route-group layouts and the entry route | 2 | REVIEW | GUARDED |
| [MOB-024](mobile/MOB-024.md) | Validate form fields on the client and map server field errors onto their fields | 2 | REVIEW | REVIEW |
| [MOB-025](mobile/MOB-025.md) | Never send, filter by or reason about the tenant id on the client | 2 | REVIEW | GUARDED |
| [MOB-028](mobile/MOB-028.md) | Let the HTTP client set the multipart content type and boundary; never set them by hand | 2 | REVIEW | GUARDED |
| [MOB-029](mobile/MOB-029.md) | Re-register the device push token when the active tenant changes | 2 | REVIEW | REVIEW |
| [MOB-030](mobile/MOB-030.md) | Enable noUncheckedIndexedAccess in the mobile tsconfig | 2 | REVIEW | FORCED |
| [MOB-031](mobile/MOB-031.md) | Meet the configured mobile unit-test coverage floors | 1 | REVIEW | GUARDED |
| [MOB-032](mobile/MOB-032.md) | Leave no unused files, exports or dependencies on the mobile track | 2 | REVIEW | GUARDED |
| [MOB-033](mobile/MOB-033.md) | Introduce no mobile copy-paste clones beyond the committed duplication baseline | 2 | REVIEW | GUARDED |
| [SEC-049](mobile/SEC-049.md) | Keep auth tokens only in the OS secure store and credentials out of the storage module | 1 | REVIEW | REVIEW |
| [SEC-050](mobile/SEC-050.md) | Import unencrypted key-value stores only from the storage module | 1 | REVIEW | FORCED |
| [SEC-051](mobile/SEC-051.md) | Take device-storage keys only from the declared, app-namespaced keys module | 2 | REVIEW | GUARDED |
| [SEC-052](mobile/SEC-052.md) | Import the secure store only in the credential wrapper, used only by the API client and auth | 1 | REVIEW | GUARDED |
| [SEC-053](mobile/SEC-053.md) | Send the secure-store bearer token and JSON Accept and locale headers on every API request | 1 | REVIEW | GUARDED |
| [SEC-054](mobile/SEC-054.md) | Clear the token and call the unauthorized handler on a 401 from any call except login | 2 | REVIEW | GUARDED |
| [SEC-055](mobile/SEC-055.md) | Record the native token strategy in a project ADR that the manifest references | 2 | REVIEW | GUARDED |
| [SEC-056](mobile/SEC-056.md) | Clear the token, the server-state cache and the push registration when the session ends | 2 | REVIEW | REVIEW |
| [SEC-057](mobile/SEC-057.md) | Gitignore platform service-credential files and commit only placeholder examples | 2 | REVIEW | GUARDED |
| [I18N-029](mobile/I18N-029.md) | Change layout direction and reload for a language only in the setAppLanguage() utility | 2 | REVIEW | GUARDED |
| [I18N-030](mobile/I18N-030.md) | Declare every configured locale in supportedLocales and never set supportsRTL or forcesRTL | 2 | REVIEW | FORCED |
| [I18N-031](mobile/I18N-031.md) | Reference only translation keys that exist in the source locale's typed mobile resources | 1 | REVIEW | GUARDED |
| [UI-014](mobile/UI-014.md) | Reference the platform Text and TextInput components only inside the text primitives | 2 | REVIEW | GUARDED |
| [UI-015](mobile/UI-015.md) | Take spacing, sizes, radii and font sizes from tokens, not numeric literals | 2 | REVIEW | GUARDED |
| [UI-016](mobile/UI-016.md) | Define styles through the theme style factory | 2 | REVIEW | GUARDED |
| [UI-017](mobile/UI-017.md) | Type light and dark palettes with one shared interface so their keys cannot drift | 2 | REVIEW | GUARDED |
| [UI-018](mobile/UI-018.md) | Map domain states to color tokens in one per-domain module, never inline | 2 | REVIEW | REVIEW |
| [UI-019](mobile/UI-019.md) | Declare an accessibility role on every touchable | 2 | REVIEW | GUARDED |
| [UI-020](mobile/UI-020.md) | Label icon-only controls, expose selected and disabled state, and meet the minimum touch target | 2 | REVIEW | REVIEW |
| [CI-004](mobile/CI-004.md) | Run typecheck, lint, structure, format, boundaries, dead code and covered tests in the mobile chain | 1 | REVIEW | GUARDED |
| [CI-005](mobile/CI-005.md) | Bundle the app with expo export in the mobile quality job | 1 | REVIEW | GUARDED |
