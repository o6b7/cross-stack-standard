<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use Closure;
use InvalidArgumentException;
use ReflectionClass;
use ReflectionFunction;
use ReflectionFunctionAbstract;
use ReflectionMethod;
use ReflectionNamedType;

/**
 * The SEC-004 gate: every API route that is not public by design resolves to a policy ability
 * that the policy of its model defines, as decision record 0043 decides. The abilities of a route
 * are those its middleware checks (the `can` middleware, `->can()` and the `#[Authorize]`
 * attribute all resolve to the framework's Authorize middleware), those its action checks, and
 * those the `authorize()` of a form request its action takes checks, as {@see AbilityReader}
 * reads them. Each must name the ability in the source, and an ability with no model, such as one
 * `Gate::define()` declares, has no policy and fails. When the model is a class, the authenticated
 * user or a route parameter its action or an explicit binding binds to a model class, that class
 * must have a policy with the ability's method; a model the source does not state, such as one a
 * repository returns, cannot be checked and passes. A route parameter that the can middleware
 * names must be one the route has and binds.
 *
 * The routes are those SEC-005 checks: API routes that are not the framework's own public routes
 * and that `rules.SEC-005.publicRoutes` does not list. A route whose action a Composer package
 * defines is left out, and so is the fallback route, which answers the requests no other route
 * matches.
 */
final class PolicyAbilities
{
    public const RULE = 'SEC-004';

    /** The framework's middleware behind `can`, `->can()` and the `#[Authorize]` attribute. */
    private const AUTHORIZE = 'Illuminate\Auth\Middleware\Authorize';

    /** Where an ability of the Authorize middleware is checked. */
    private const MIDDLEWARE = 'its can middleware';

    private const FORM_REQUEST = 'Illuminate\Foundation\Http\FormRequest';

    /** The contract of what a route parameter can be bound to, models included. */
    private const ROUTABLE = 'Illuminate\Contracts\Routing\UrlRoutable';

    /** The framework's class whose `forModel()` makes the binder of `Route::model()`. */
    private const ROUTE_BINDING = 'Illuminate\Routing\RouteBinding';

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}). An
     * allowlist entry names an endpoint as {@see RouteEntry::endpoints()} does.
     *
     * @template TRoute of object
     *
     * @param  list<RouteEntry<TRoute>>  $routes  The app's route table.
     * @param  callable(string): ?object  $policyFor  The policy the framework resolves for a class
     *                                                (`Gate::getPolicyFor()`), or null.
     * @param  string|null  $userModel  The class of the authenticated user, as the provider of the
     *                                  default guard configures it.
     * @param  (callable(string): ?string)|null  $bindingFor  The model class that an explicit
     *                                                        binding (`Route::model()`) binds a
     *                                                        route parameter to, an empty string
     *                                                        when a callback (`Route::bind()`)
     *                                                        binds it, or null when nothing does.
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     * @return list<string>
     */
    public static function problems(
        string $appPath,
        array $routes,
        callable $policyFor,
        ?string $userModel = null,
        ?callable $bindingFor = null,
        ?string $today = null,
    ): array {
        $manifest = Manifest::find($appPath);
        $public = Authentication::publicRoutes($manifest);
        $findings = [];
        foreach ($routes as $route) {
            if (! $route->isApi() || $route->isFrameworkPublic() || $route->inPackage() || $route->fallback) {
                continue;
            }
            $endpoints = array_values(array_diff($route->endpoints(), $public));
            if ($endpoints === []) {
                continue;
            }
            $messages = self::messages($manifest, $route, $policyFor, $userModel, $bindingFor ?? fn (string $parameter): ?string => null);
            foreach ($endpoints as $endpoint) {
                foreach ($messages as $message) {
                    $findings[] = new Finding($endpoint, "{$endpoint} {$message}");
                }
            }
        }

        return $manifest->allowlist(self::RULE, $today)->problems($findings);
    }

    /**
     * The model class that the router's binder of a route parameter (`Router::getBindingCallback()`)
     * binds it to, as `$bindingFor` of {@see problems()} takes it: the class that `Route::model()`
     * names, an empty string for a binder that `Route::bind()` registers, or null for no binder.
     */
    public static function explicitBinding(mixed $binder): ?string
    {
        if (! $binder instanceof Closure) {
            return $binder === null ? null : '';
        }
        $function = new ReflectionFunction($binder);
        $class = $function->getClosureUsedVariables()['class'] ?? null;

        return $function->getClosureScopeClass()?->getName() === self::ROUTE_BINDING && is_string($class) ? $class : '';
    }

    /**
     * What is wrong with the abilities of `$route`, each to follow its endpoint.
     *
     * @param  RouteEntry<object>  $route
     * @param  callable(string): ?object  $policyFor
     * @param  callable(string): ?string  $bindingFor
     * @return list<string>
     */
    private static function messages(
        Manifest $manifest,
        RouteEntry $route,
        callable $policyFor,
        ?string $userModel,
        callable $bindingFor,
    ): array {
        $abilities = self::abilities($manifest, $route);
        if ($abilities === []) {
            return ['checks no policy ability: none in its middleware, in '.self::actionName($route)
                .' or in the authorize() of a form request it takes'];
        }
        $bound = self::bound($route);
        $parameters = self::parameters($route);
        $messages = [];
        foreach ($abilities as $ability) {
            $name = $ability->name;
            if ($name === null) {
                $messages[] = "checks an ability named at runtime, {$ability->written}, in {$ability->site}";

                continue;
            }
            $route = $ability->target;
            $class = match ($ability->model) {
                Ability::CLASS_NAME => $ability->target,
                Ability::ROUTE => in_array($route, $parameters, true) ? ($bound[$route] ?? $bindingFor($route)) : null,
                Ability::USER => $userModel,
                default => null,
            };
            if ($ability->model === Ability::UNKNOWN || $class === '') {
                // The source does not state the model, so its policy cannot be checked.
                continue;
            }
            if ($ability->model === Ability::ROUTE && ! in_array($route, $parameters, true)) {
                if ($ability->site === self::MIDDLEWARE) {
                    $messages[] = "checks {$name} on the route parameter {$route} in {$ability->site}, which the route does not have";
                }

                continue;
            }
            if ($class === null) {
                $messages[] = "checks {$name} ".match ($ability->model) {
                    Ability::NONE => "with no model in {$ability->site}, so no policy decides it",
                    Ability::ROUTE => "on the route parameter {$route} in {$ability->site}, which its action does not bind to a model",
                    default => "on the authenticated user in {$ability->site}, but the app configures no user model",
                };

                continue;
            }
            $class = ltrim($class, '\\');
            $policy = $policyFor($class);
            $method = self::method($name);
            if ($policy === null) {
                $messages[] = "checks {$name} on {$class} in {$ability->site}, which has no policy";
            } elseif (! is_callable([$policy, $method])) {
                $messages[] = "checks {$name} on {$class} in {$ability->site}, but ".$policy::class." has no {$method}() method";
            }
        }

        return array_values(array_unique($messages));
    }

    /**
     * The abilities that the route's middleware, its action and the `authorize()` of each form
     * request its action takes check.
     *
     * @param  RouteEntry<object>  $route
     * @return list<Ability>
     */
    private static function abilities(Manifest $manifest, RouteEntry $route): array
    {
        $abilities = [];
        foreach ($route->middleware() as ['class' => $class, 'parameters' => $parameters]) {
            if (! is_a($class, self::AUTHORIZE, true) || $parameters === []) {
                continue;
            }
            $ability = $parameters[0];
            [$kind, $target] = self::middlewareModel($parameters[1] ?? null);
            $abilities[] = new Ability($ability, $ability, $kind, $target, self::MIDDLEWARE);
        }
        $function = $route->actionFunction();
        if ($function === null) {
            return $abilities;
        }
        $abilities = [...$abilities, ...AbilityReader::read($function, self::site($manifest, $function))];
        foreach ($function->getParameters() as $parameter) {
            $type = $parameter->getType();
            if ($type instanceof ReflectionNamedType && ! $type->isBuiltin()
                && is_subclass_of($type->getName(), self::FORM_REQUEST) && method_exists($type->getName(), 'authorize')) {
                $authorize = new ReflectionMethod($type->getName(), 'authorize');
                $abilities = [...$abilities, ...AbilityReader::read($authorize, self::site($manifest, $authorize), true)];
            }
        }

        return $abilities;
    }

    /**
     * The model the Authorize middleware's first model parameter names, as the middleware reads it:
     * a class when it holds a backslash, a quoted string, or else a route parameter.
     *
     * @return array{Ability::*, string}
     */
    private static function middlewareModel(?string $parameter): array
    {
        if ($parameter === null) {
            return [Ability::NONE, ''];
        }
        $parameter = trim($parameter);
        if (str_contains($parameter, '\\')) {
            return [Ability::CLASS_NAME, ltrim($parameter, '\\')];
        }

        return preg_match('/^[\'"].*[\'"]$/', $parameter) === 1
            ? [Ability::UNKNOWN, $parameter]
            : [Ability::ROUTE, $parameter];
    }

    /**
     * The model class each route parameter is bound to by the route's action, as the framework's
     * implicit binding matches them: an action parameter typed with a routable class, by its name
     * or its name in snake case. A parameter typed with a class that cannot be instantiated, such
     * as Eloquent's base model, is bound to a model the gate cannot name: an empty string.
     *
     * @param  RouteEntry<object>  $route
     * @return array<string, string>
     */
    private static function bound(RouteEntry $route): array
    {
        $bound = [];
        foreach ($route->actionFunction()?->getParameters() ?? [] as $parameter) {
            $type = $parameter->getType();
            if ($type instanceof ReflectionNamedType && ! $type->isBuiltin() && is_a($type->getName(), self::ROUTABLE, true)) {
                $class = (new ReflectionClass($type->getName()))->isInstantiable() ? $type->getName() : '';
                $name = $parameter->getName();
                $bound[$name] = $class;
                $bound[strtolower((string) preg_replace('/(.)(?=[A-Z])/u', '$1_', $name))] ??= $class;
            }
        }

        return $bound;
    }

    /**
     * The names of the route's parameters, in its domain and its URI, as in `{order}`, `{order?}`
     * or `{order:slug}`.
     *
     * @param  RouteEntry<object>  $route
     * @return list<string>
     */
    private static function parameters(RouteEntry $route): array
    {
        preg_match_all('/\{(\w+)(?::\w+)?\??\}/', implode(' ', $route->endpoints()), $matches);

        return array_values(array_unique($matches[1]));
    }

    /**
     * The policy method of an ability, as the framework's Gate names it: an ability with a hyphen
     * in camel case (`view-any` is `viewAny`), any other as it is. The package does not load the
     * framework, so this repeats `Gate::formatAbilityToMethod()`.
     */
    private static function method(string $ability): string
    {
        return str_contains($ability, '-')
            ? lcfirst(str_replace(' ', '', ucwords(str_replace(['-', '_'], ' ', $ability))))
            : $ability;
    }

    /** Where a function is: `Class::method()`, or a closure with its file and line. */
    private static function site(Manifest $manifest, ReflectionFunctionAbstract $function): string
    {
        if ($function instanceof ReflectionMethod) {
            return $function->getDeclaringClass()->getName().'::'.$function->getName().'()';
        }
        $file = $function->getFileName();
        try {
            $file = $file === false ? 'an unknown file' : $manifest->relativePath($file);
        } catch (InvalidArgumentException) {
            // A closure outside the project keeps its full path.
        }

        return "the closure at {$file}:{$function->getStartLine()}";
    }

    /** @param  RouteEntry<object>  $route */
    private static function actionName(RouteEntry $route): string
    {
        $action = $route->action();

        return $action === 'Closure' ? 'its closure' : $action;
    }
}
