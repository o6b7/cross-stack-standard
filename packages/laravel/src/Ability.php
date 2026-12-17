<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

/**
 * A policy ability that a route's middleware or code checks, as {@see AbilityReader} reads it:
 * the ability's name and the model whose policy decides it, each as far as the source states it.
 */
final class Ability
{
    /** No model is passed, so no policy decides the ability. */
    public const NONE = 'none';

    /** A class, named in `$target`. */
    public const CLASS_NAME = 'class';

    /** A route parameter, named in `$target`, which the route binds to a model or does not. */
    public const ROUTE = 'route';

    /** The authenticated user. */
    public const USER = 'user';

    /** An expression the reader cannot resolve to a class, written in `$target`. */
    public const UNKNOWN = 'unknown';

    /**
     * @param  string|null  $name  The ability, or null when its name is computed at runtime.
     * @param  string  $written  The ability as the source writes it.
     * @param  self::NONE|self::CLASS_NAME|self::ROUTE|self::USER|self::UNKNOWN  $model  What
     *                                                                                   the model is.
     * @param  string  $target  The model's class, the route parameter, or the argument as written.
     * @param  string  $site  Where the check is, such as `App\Http\Requests\UpdateOrder::authorize()`.
     */
    public function __construct(
        public readonly ?string $name,
        public readonly string $written,
        public readonly string $model,
        public readonly string $target,
        public readonly string $site,
    ) {}
}
