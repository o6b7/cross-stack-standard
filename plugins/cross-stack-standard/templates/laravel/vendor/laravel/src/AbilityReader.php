<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use BackedEnum;
use PhpParser\Error;
use PhpParser\Node;
use PhpParser\Node\Arg;
use PhpParser\Node\Expr;
use PhpParser\Node\Expr\ArrowFunction;
use PhpParser\Node\Expr\Closure as ClosureNode;
use PhpParser\Node\Identifier;
use PhpParser\Node\Name;
use PhpParser\Node\NullableType;
use PhpParser\Node\Scalar\String_;
use PhpParser\Node\Stmt\ClassMethod;
use PhpParser\NodeFinder;
use PhpParser\NodeTraverser;
use PhpParser\NodeVisitor\NameResolver;
use PhpParser\ParserFactory;
use PhpParser\PrettyPrinter\Standard;
use ReflectionClass;
use ReflectionException;
use ReflectionFunction;
use ReflectionFunctionAbstract;
use ReflectionMethod;
use ReflectionNamedType;
use ReflectionProperty;
use UnitEnum;

/**
 * Reads the policy abilities that a function's source checks, with nikic/php-parser: calls of the
 * framework's Gate (`authorize`, `allows`, `denies`, `check`, `any`, `none` and `inspect`, on the
 * `Gate` facade, `Gate::forUser()`, an injected `Gate` contract and `app(Gate::class)`), a
 * controller's `$this->authorize()` and `$this->authorizeForUser()`, and a user's `can()`,
 * `cannot()`, `cant()` and `canAny()`, anywhere in the function, closures inside it included.
 *
 * For each check it resolves the model whose policy decides the ability, as far as the source
 * states it: a class constant, a parameter or property typed with a class that can be
 * instantiated, a model that a finder such as `Order::findOrFail()` returns, a variable assigned
 * once from one of these, the authenticated user and, in a form request, a route parameter. Any
 * other model is unknown. The reader runs nothing, so it cannot tell a check whose result decides
 * the request from one whose result is ignored or that sits on a branch that never runs.
 */
final class AbilityReader
{
    private const GATE = 'Illuminate\Support\Facades\Gate';

    private const GATE_CONTRACT = 'Illuminate\Contracts\Auth\Access\Gate';

    private const AUTH = 'Illuminate\Support\Facades\Auth';

    private const AUTHENTICATABLE = 'Illuminate\Contracts\Auth\Authenticatable';

    private const REQUEST = 'Illuminate\Http\Request';

    private const MODEL = 'Illuminate\Database\Eloquent\Model';

    /** The methods of the Gate that check abilities: the ability first, then the arguments. */
    private const GATE_METHODS = ['authorize', 'allows', 'denies', 'check', 'any', 'none', 'inspect'];

    /** The methods of a user that check abilities, in lower case. */
    private const USER_METHODS = ['can', 'cannot', 'cant', 'canany'];

    /** The methods of a model or its query that return one record of the model, in lower case. */
    private const FINDERS = [
        'find', 'findorfail', 'findornew', 'findsole', 'first', 'firstorfail', 'firstornew',
        'firstorcreate', 'firstwhere', 'sole', 'create', 'forcecreate', 'make', 'updateorcreate',
    ];

    /** How many assignments the reader follows from a variable to the expression it holds. */
    private const DEPTH = 3;

    /** @var array<string, array{string, list<Node>}> Each file's code and statements, names resolved, by path. */
    private static array $files = [];

    /** @var array<string, string> The class each parameter of the function is typed with. */
    private array $types = [];

    /** @var array<string, list<Expr>> The expressions each variable is assigned in the function. */
    private array $assigned = [];

    /** @param  list<Node>  $body */
    private function __construct(
        private readonly string $code,
        private readonly array $body,
        private readonly ?string $class,
        private readonly string $site,
        private readonly bool $inRequest,
    ) {}

    /**
     * The abilities `$function` checks, each with `$site` as where it is. In a form request's
     * `authorize()` (`$inRequest`), `$this->order` and `$this->route('order')` name the route
     * parameter `order`, and `$this->user()` the authenticated user.
     *
     * @return list<Ability>
     */
    public static function read(ReflectionFunctionAbstract $function, string $site, bool $inRequest = false): array
    {
        $file = $function->getFileName();
        $node = $file === false ? null : self::node($function, $file);
        if ($file === false || $node === null) {
            return [];
        }
        $class = match (true) {
            $function instanceof ReflectionMethod => $function->getDeclaringClass()->getName(),
            $function instanceof ReflectionFunction => $function->getClosureScopeClass()?->getName(),
            default => null,
        };
        $body = $node instanceof ArrowFunction ? [$node->expr] : ($node->stmts ?? []);
        $reader = new self(self::parse($file)[0], array_values($body), $class, $site, $inRequest);
        foreach ($node->params as $param) {
            $type = $param->type instanceof NullableType ? $param->type->type : $param->type;
            if ($param->var instanceof Expr\Variable && is_string($param->var->name) && $type instanceof Name) {
                $reader->types[$param->var->name] = $type->toString();
            }
        }
        foreach ((new NodeFinder)->findInstanceOf($reader->body, Expr\Assign::class) as $assign) {
            if ($assign->var instanceof Expr\Variable && is_string($assign->var->name)) {
                $reader->assigned[$assign->var->name][] = $assign->expr;
            }
        }

        return $reader->abilities();
    }

    /** @return list<Ability> */
    private function abilities(): array
    {
        $abilities = [];
        $calls = (new NodeFinder)->find($this->body, fn (Node $node): bool => $node instanceof Expr\StaticCall
            || $node instanceof Expr\MethodCall
            || $node instanceof Expr\NullsafeMethodCall);
        foreach ($calls as $call) {
            if (! $call instanceof Expr\CallLike || $call->isFirstClassCallable()) {
                continue;
            }
            $positions = $this->positions($call);
            if ($positions === null) {
                continue;
            }
            $args = $call->getArgs();
            $ability = $args[$positions[0]] ?? null;
            if ($ability === null) {
                continue;
            }
            $model = $args[$positions[1]] ?? null;
            [$kind, $target] = $model === null ? [Ability::NONE, ''] : $this->model($model->value, 0);
            foreach ($this->written($ability) as $written) {
                $abilities[] = new Ability(
                    $written instanceof Expr ? $this->name($written) : null,
                    $this->print($written instanceof Expr ? $written : $ability->value),
                    $kind,
                    $target,
                    $this->site,
                );
            }
        }

        return $abilities;
    }

    /**
     * The positions of the ability and its arguments in `$call` when it checks an ability.
     *
     * @return array{int, int}|null
     */
    private function positions(Expr\CallLike $call): ?array
    {
        if (! ($call instanceof Expr\StaticCall || $call instanceof Expr\MethodCall || $call instanceof Expr\NullsafeMethodCall)
            || ! $call->name instanceof Identifier) {
            return null;
        }
        $method = $call->name->toLowerString();
        if ($call instanceof Expr\StaticCall) {
            return self::isClass($call->class, self::GATE) && in_array($method, self::GATE_METHODS, true) ? [0, 1] : null;
        }
        if (in_array($method, self::GATE_METHODS, true) && $this->isGate($call->var)) {
            return [0, 1];
        }
        if (! $this->inRequest && self::isThis($call->var)) {
            if ($method === 'authorize') {
                return [0, 1];
            }
            if ($method === 'authorizeforuser') {
                return [1, 2];
            }
        }

        return in_array($method, self::USER_METHODS, true) ? [0, 1] : null;
    }

    /**
     * The abilities an argument names: each item of a list of abilities, or the argument itself;
     * an unpacked argument names abilities only at runtime.
     *
     * @return list<Expr|null>
     */
    private function written(Arg $ability): array
    {
        if ($ability->unpack) {
            return [null];
        }
        if ($ability->value instanceof Expr\Array_) {
            return array_values(array_map(
                fn (Node\ArrayItem $item): ?Expr => $item->unpack ? null : $item->value,
                $ability->value->items,
            ));
        }

        return [$ability->value];
    }

    /** The ability `$expr` names, or null when its name is computed at runtime. */
    private function name(Expr $expr): ?string
    {
        if ($expr instanceof String_) {
            return $expr->value;
        }
        if ($expr instanceof Expr\ClassConstFetch && $expr->class instanceof Name && $expr->name instanceof Identifier) {
            $constant = $expr->class->toString().'::'.$expr->name->toString();
            $value = defined($constant) ? constant($constant) : null;
            // As the framework's enum_value() reads an enum ability.
            if ($value instanceof BackedEnum) {
                return (string) $value->value;
            }
            if ($value instanceof UnitEnum) {
                return $value->name;
            }

            return is_string($value) ? $value : null;
        }

        return null;
    }

    /**
     * What the model argument `$expr` is, and its class, route parameter or text.
     *
     * @return array{Ability::*, string}
     */
    private function model(Expr $expr, int $depth): array
    {
        $unknown = [Ability::UNKNOWN, $this->print($expr)];
        if ($depth > self::DEPTH) {
            return $unknown;
        }
        if ($expr instanceof Expr\ClassConstFetch && $expr->class instanceof Name
            && $expr->name instanceof Identifier && $expr->name->toLowerString() === 'class') {
            return $expr->class->isSpecialClassName() ? $unknown : $this->typed($expr->class->toString(), $unknown);
        }
        if ($expr instanceof String_) {
            return $this->typed(ltrim($expr->value, '\\'), $unknown);
        }
        if ($expr instanceof Expr\Array_) {
            // The framework finds the policy by the first of the arguments.
            $first = $expr->items[0] ?? null;

            return $first === null ? [Ability::NONE, ''] : $this->model($first->value, $depth + 1);
        }
        if ($expr instanceof Expr\New_ && $expr->class instanceof Name && ! $expr->class->isSpecialClassName()) {
            return $this->typed($expr->class->toString(), $unknown);
        }
        if ($expr instanceof Expr\Variable && is_string($expr->name) && $expr->name !== 'this') {
            $assigned = $this->assigned[$expr->name] ?? [];
            if (count($assigned) === 1) {
                return $this->model($assigned[0], $depth + 1);
            }
            if ($assigned === [] && isset($this->types[$expr->name])) {
                return $this->typed($this->types[$expr->name], $unknown);
            }

            return $unknown;
        }
        if ($expr instanceof Expr\PropertyFetch && self::isThis($expr->var) && $expr->name instanceof Identifier) {
            if ($this->inRequest) {
                return [Ability::ROUTE, $expr->name->toString()];
            }
            $type = self::propertyType($this->class, $expr->name->toString());

            return $type === null ? $unknown : $this->typed($type, $unknown);
        }
        if (($expr instanceof Expr\MethodCall || $expr instanceof Expr\NullsafeMethodCall) && $expr->name instanceof Identifier) {
            $method = $expr->name->toLowerString();
            if ($method === 'user' && $this->isUserSource($expr->var)) {
                return [Ability::USER, ''];
            }
            $parameter = $expr->getArgs()[0]->value ?? null;
            if ($method === 'route' && $this->isRequest($expr->var) && $parameter instanceof String_) {
                return [Ability::ROUTE, $parameter->value];
            }
        }
        if ($expr instanceof Expr\StaticCall && self::isClass($expr->class, self::AUTH)
            && $expr->name instanceof Identifier && $expr->name->toLowerString() === 'user') {
            return [Ability::USER, ''];
        }
        $found = self::finder($expr);

        return $found === null ? $unknown : $this->typed($found, $unknown);
    }

    /**
     * The model a value of declared type `$class` is: the authenticated user for the framework's
     * `Authenticatable` contract, which the container resolves to that user; the class itself when
     * it can be instantiated; otherwise unknown, since an interface or an abstract class, Eloquent's
     * base model among them, names no policy of the value it holds.
     *
     * @param  array{Ability::*, string}  $unknown
     * @return array{Ability::*, string}
     */
    private function typed(string $class, array $unknown): array
    {
        $class = ltrim($class, '\\');
        if (strcasecmp($class, self::AUTHENTICATABLE) === 0) {
            return [Ability::USER, ''];
        }

        return self::concrete($class) ? [Ability::CLASS_NAME, $class] : $unknown;
    }

    /**
     * The model of `$expr` when it finds one record of a model: `Order::findOrFail($id)`,
     * `Order::query()->where(...)->firstOrFail()` and the like.
     */
    private static function finder(Expr $expr): ?string
    {
        if (! ($expr instanceof Expr\StaticCall || $expr instanceof Expr\MethodCall || $expr instanceof Expr\NullsafeMethodCall)
            || ! $expr->name instanceof Identifier || ! in_array($expr->name->toLowerString(), self::FINDERS, true)) {
            return null;
        }
        $root = $expr;
        while ($root instanceof Expr\MethodCall || $root instanceof Expr\NullsafeMethodCall) {
            $root = $root->var;
        }
        if (! $root instanceof Expr\StaticCall || ! $root->class instanceof Name || $root->class->isSpecialClassName()) {
            return null;
        }
        $class = $root->class->toString();

        return self::inherits($class, self::MODEL) ? $class : null;
    }

    /** Whether `$expr` is the Gate: the facade's `forUser()`, an injected contract or `app(Gate::class)`. */
    private function isGate(Expr $expr): bool
    {
        if ($expr instanceof Expr\StaticCall) {
            return self::isClass($expr->class, self::GATE);
        }
        if ($expr instanceof Expr\MethodCall && $expr->name instanceof Identifier && $expr->name->toLowerString() === 'foruser') {
            return $this->isGate($expr->var);
        }
        if ($expr instanceof Expr\FuncCall && $expr->name instanceof Name
            && in_array(strtolower($expr->name->getLast()), ['app', 'resolve'], true)) {
            $class = $expr->getArgs()[0]->value ?? null;

            return $class instanceof Expr\ClassConstFetch && $class->class instanceof Name
                && self::inherits($class->class->toString(), self::GATE_CONTRACT);
        }
        $type = match (true) {
            $expr instanceof Expr\Variable && is_string($expr->name) => $this->types[$expr->name] ?? null,
            $expr instanceof Expr\PropertyFetch && self::isThis($expr->var) && $expr->name instanceof Identifier => self::propertyType($this->class, $expr->name->toString()),
            default => null,
        };

        return $type !== null && self::inherits($type, self::GATE_CONTRACT);
    }

    /** Whether `$expr` is the request: `$this` in a form request, a request parameter or `request()`. */
    private function isRequest(Expr $expr): bool
    {
        if (self::isThis($expr)) {
            return $this->inRequest;
        }
        if ($expr instanceof Expr\Variable && is_string($expr->name) && isset($this->types[$expr->name])) {
            return self::inherits($this->types[$expr->name], self::REQUEST);
        }

        return self::isFunction($expr, 'request');
    }

    /** Whether `user()` on `$expr` is the authenticated user: on the request, `auth()` or a guard. */
    private function isUserSource(Expr $expr): bool
    {
        if ($this->isRequest($expr) || self::isFunction($expr, 'auth')) {
            return true;
        }
        $guard = ($expr instanceof Expr\StaticCall || $expr instanceof Expr\MethodCall)
            && $expr->name instanceof Identifier && $expr->name->toLowerString() === 'guard';

        return $guard && ($expr instanceof Expr\StaticCall
            ? self::isClass($expr->class, self::AUTH)
            : self::isFunction($expr->var, 'auth'));
    }

    /** Whether `$class` exists and can be instantiated: not an interface, trait or abstract class. */
    private static function concrete(string $class): bool
    {
        try {
            return class_exists($class) && (new ReflectionClass($class))->isInstantiable();
        } catch (ReflectionException) {
            return false;
        }
    }

    /** Whether `$class` is `$base`, extends it or implements it. */
    private static function inherits(string $class, string $base): bool
    {
        return is_a(ltrim($class, '\\'), $base, true);
    }

    /** The class a property of `$class` is typed with, or null when it has no class type. */
    private static function propertyType(?string $class, string $property): ?string
    {
        try {
            $type = $class === null || ! class_exists($class) ? null : (new ReflectionProperty($class, $property))->getType();
        } catch (ReflectionException) {
            return null;
        }

        return $type instanceof ReflectionNamedType && ! $type->isBuiltin() ? $type->getName() : null;
    }

    private static function isThis(Expr $expr): bool
    {
        return $expr instanceof Expr\Variable && $expr->name === 'this';
    }

    private static function isClass(Node $name, string $class): bool
    {
        return $name instanceof Name && strcasecmp($name->toString(), $class) === 0;
    }

    /** Whether `$expr` calls the global function `$name` with no argument. */
    private static function isFunction(Expr $expr, string $name): bool
    {
        return $expr instanceof Expr\FuncCall && $expr->name instanceof Name
            && strcasecmp($expr->name->getLast(), $name) === 0 && $expr->getArgs() === [];
    }

    /** `$expr` as the source writes it, on one line. */
    private function print(Expr $expr): string
    {
        $start = $expr->getStartFilePos();
        $end = $expr->getEndFilePos();
        $text = $start >= 0 && $end >= $start
            ? substr($this->code, $start, $end - $start + 1)
            : (new Standard)->prettyPrintExpr($expr);

        return (string) preg_replace('/\s+/', ' ', $text);
    }

    /** The node of `$function` in `$file`: a class method, a closure or an arrow function. */
    private static function node(ReflectionFunctionAbstract $function, string $file): ClassMethod|ClosureNode|ArrowFunction|null
    {
        $start = $function->getStartLine();
        $end = $function->getEndLine();
        if ($start === false || $end === false) {
            return null;
        }
        // The parser's lines of a function include its attributes, which reflection's leave out.
        $nodes = (new NodeFinder)->find(self::parse($file)[1], $function instanceof ReflectionMethod
            ? fn (Node $node): bool => $node instanceof ClassMethod
                && $node->name->toLowerString() === strtolower($function->getName())
                && $node->getStartLine() <= $start && $node->getEndLine() === $end
            : fn (Node $node): bool => ($node instanceof ClosureNode || $node instanceof ArrowFunction)
                && $node->getStartLine() <= $start && $node->getEndLine() === $end);
        // The innermost of nested closures that end on the same line is the last one found.
        $node = $nodes === [] ? null : $nodes[array_key_last($nodes)];

        return $node instanceof ClassMethod || $node instanceof ClosureNode || $node instanceof ArrowFunction ? $node : null;
    }

    /**
     * The code of `$file` and its statements with every name resolved, or none when it does not
     * parse.
     *
     * @return array{string, list<Node>}
     */
    private static function parse(string $file): array
    {
        if (! isset(self::$files[$file])) {
            $code = is_file($file) ? (string) file_get_contents($file) : '';
            try {
                $statements = (new ParserFactory)->createForHostVersion()->parse($code) ?? [];
            } catch (Error) {
                $statements = [];
            }
            self::$files[$file] = [$code, array_values((new NodeTraverser(new NameResolver))->traverse($statements))];
        }

        return self::$files[$file];
    }
}
