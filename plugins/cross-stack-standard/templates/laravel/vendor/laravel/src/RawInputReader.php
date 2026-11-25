<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\Identifier;
use PhpParser\Node\Name;
use PhpParser\NodeFinder;
use ReflectionException;
use ReflectionFunctionAbstract;
use ReflectionProperty;

/**
 * Reads where a function reads raw request input, for the SEC-013 gate. A read is a call of one
 * of the request's input methods, such as `input()`, `all()`, `only()` or `string()`, on a
 * parameter or property typed with the framework's request or a form request, on `request()` or
 * on the Request facade; `request()` with an argument; a property of the request that is input,
 * such as `$request->name`, which the framework's magic getter reads from the input, or
 * `$request->request`, the bag of the body; and `$request['name']`. What `validated()`, `safe()`
 * and `validate()` return is validated input. The query string (`query()`), headers, cookies and
 * uploaded files are not read as input here. Closures inside the function are read with it; a
 * method or a service that it calls is not.
 */
final class RawInputReader
{
    private const REQUEST = 'Illuminate\Http\Request';

    /** The Request facade, and the alias the framework registers for it, in lower case. */
    private const FACADES = ['illuminate\support\facades\request', 'request'];

    /** The request's methods that return input, in lower case. */
    private const ACCESSORS = [
        'all', 'input', 'post', 'json', 'get', 'only', 'except', 'collect', 'fluent', 'toarray',
        'offsetget', 'str', 'string', 'boolean', 'integer', 'float', 'clamp', 'date', 'interval',
        'uuid', 'ulid', 'enum', 'enums', 'array', 'whenhas', 'whenfilled', 'whenenum',
    ];

    private function __construct(private readonly PhpFunction $function) {}

    /**
     * Each read of raw request input in `$function`, as the source writes it, in source order.
     *
     * @return list<string>
     */
    public static function read(ReflectionFunctionAbstract $function): array
    {
        $source = PhpFunction::of($function);

        return $source === null ? [] : (new self($source))->reads();
    }

    /** @return list<string> */
    private function reads(): array
    {
        $reads = array_filter(
            (new NodeFinder)->findInstanceOf($this->function->body, Expr::class),
            fn (Expr $expr): bool => $this->isRaw($expr),
        );

        return array_values(array_unique(array_map(fn (Expr $expr): string => $this->function->print($expr), $reads)));
    }

    private function isRaw(Expr $expr): bool
    {
        if ($expr instanceof Expr\MethodCall || $expr instanceof Expr\NullsafeMethodCall) {
            return self::isAccessor($expr->name) && $this->requestClass($expr->var) !== null;
        }
        if ($expr instanceof Expr\StaticCall) {
            return $expr->class instanceof Name && self::isAccessor($expr->name)
                && in_array($expr->class->toLowerString(), self::FACADES, true);
        }
        if (self::isRequestFunction($expr)) {
            return $expr->getArgs() !== [];
        }
        if ($expr instanceof Expr\PropertyFetch || $expr instanceof Expr\NullsafePropertyFetch) {
            $class = $this->requestClass($expr->var);

            return $class !== null && $expr->name instanceof Identifier && self::isInput($class, $expr->name->toString());
        }

        return $expr instanceof Expr\ArrayDimFetch && $this->requestClass($expr->var) !== null;
    }

    /**
     * The request class `$expr` holds: a variable or a property of `$this` typed with a request
     * class, a variable assigned only `request()`, or `request()`; null for anything else.
     */
    private function requestClass(Expr $expr): ?string
    {
        if ($expr instanceof Expr\Variable && is_string($expr->name)) {
            $type = $this->function->types[$expr->name] ?? null;
            if ($type !== null) {
                return self::inherits($type, self::REQUEST) ? $type : null;
            }
            $assigned = $this->function->assigned[$expr->name] ?? [];
            $requests = array_filter($assigned, fn (Expr $value): bool => self::isRequestFunction($value) && $value->getArgs() === []);

            return $assigned !== [] && count($requests) === count($assigned) ? self::REQUEST : null;
        }
        if (self::isRequestFunction($expr)) {
            return $expr->getArgs() === [] ? self::REQUEST : null;
        }
        if ($expr instanceof Expr\PropertyFetch && $expr->var instanceof Expr\Variable && $expr->var->name === 'this'
            && $expr->name instanceof Identifier) {
            $type = $this->function->propertyType($expr->name->toString());

            return $type !== null && self::inherits($type, self::REQUEST) ? $type : null;
        }

        return null;
    }

    /**
     * Whether `$property` of a request is input: `request`, the bag of the body, or a name that is
     * not a public property of the class, which the framework's magic getter reads from the input.
     */
    private static function isInput(string $class, string $property): bool
    {
        if ($property === 'request' || ! class_exists($class)) {
            return true;
        }
        try {
            $reflection = new ReflectionProperty($class, $property);
        } catch (ReflectionException) {
            return true;
        }

        return ! $reflection->isPublic() || $reflection->isStatic();
    }

    private static function isAccessor(Node $name): bool
    {
        return $name instanceof Identifier && in_array($name->toLowerString(), self::ACCESSORS, true);
    }

    /**
     * Whether `$expr` calls the global `request()` helper; a first-class callable does not.
     *
     * @phpstan-assert-if-true Expr\FuncCall $expr
     */
    private static function isRequestFunction(Expr $expr): bool
    {
        return $expr instanceof Expr\FuncCall && $expr->name instanceof Name
            && $expr->name->toLowerString() === 'request' && ! $expr->isFirstClassCallable();
    }

    /** Whether `$class` is `$base` or extends it. */
    private static function inherits(string $class, string $base): bool
    {
        return is_a(ltrim($class, '\\'), $base, true);
    }
}
