# Laravel templates

The Laravel files of the Cross-Stack Standard kit. So far this directory holds only the Laravel gate
package; the templates that `/cross-stack-standard:adopt` copies or merges into a Laravel app
arrive with the Laravel gates. This README itself is not copied.

| Template          | Lands in the project as        | How it is applied                                                                                                               |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `vendor/laravel/` | `.cross-stack/vendor/laravel/` | not applied yet; once the Laravel kit ships, copied and installed from a Composer `path` repository pinned to the kit's version |

## `vendor/laravel/`

The Laravel gate package, `o6b7/cross-stack-standard-laravel`: the classes the Laravel Pest gates
use to read the project's manifest and allowlists, and the PHPStan extension that the Laravel
PHPStan rules register in. The plugin build copies it from `packages/laravel/` in the Standard's
repository, so it is never edited here
([ADR 0017](../../../../docs/decisions/0017-vendored-gate-packages.md)). Until the Laravel kit
ships, `adopt` and `upgrade` leave it out of the project.
