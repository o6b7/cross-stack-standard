<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use InvalidArgumentException;
use PhpParser\Error;
use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\Expr\ArrowFunction;
use PhpParser\Node\Expr\Closure as ClosureNode;
use PhpParser\Node\Name;
use PhpParser\Node\NullableType;
use PhpParser\Node\Stmt\ClassMethod;
use PhpParser\NodeFinder;
use PhpParser\NodeTraverser;
use PhpParser\NodeVisitor\NameResolver;
use PhpParser\ParserFactory;
use PhpParser\PrettyPrinter\Standard;
use ReflectionException;
use ReflectionFunction;
use ReflectionFunctionAbstract;
use ReflectionMethod;
use ReflectionNamedType;
use ReflectionProperty;

/**
 * A function's source as nikic/php-parser reads it, with every name resolved: a method, a closure
 * or an arrow function, found from its reflection, with the class each parameter is typed with and
 * the expressions each variable is assigned anywhere in its body. Internal: the gates' readers
 * share it.
 */
final class PhpFunction
{
    /** @var array<string, array{string, list<Node>}> Each file's code and statements, names resolved, by path. */
    private static array $files = [];

    /**
     * @param  list<Node>  $body
     * @param  array<string, string>  $types
     * @param  array<string, list<Expr>>  $assigned
     */
    private function __construct(
        private readonly string $code,
        public readonly array $body,
        public readonly ?string $class,
        public readonly array $types,
        public readonly array $assigned,
    ) {}

    /** The source of `$function`, or null when its file does not hold it. */
    public static function of(ReflectionFunctionAbstract $function): ?self
    {
        $file = $function->getFileName();
        $node = $file === false ? null : self::node($function, $file);

        return $file === false || $node === null ? null : self::make($file, $node, match (true) {
            $function instanceof ReflectionMethod => $function->getDeclaringClass()->getName(),
            $function instanceof ReflectionFunction => $function->getClosureScopeClass()?->getName(),
            default => null,
        });
    }

    /** The source of the function `$node` in `$file`, declared in `$class`. */
    private static function make(string $file, ClassMethod|ClosureNode|ArrowFunction $node, ?string $class): self
    {
        $types = [];
        foreach ($node->params as $param) {
            $type = $param->type instanceof NullableType ? $param->type->type : $param->type;
            if ($param->var instanceof Expr\Variable && is_string($param->var->name) && $type instanceof Name) {
                $types[$param->var->name] = $type->toString();
            }
        }
        $body = array_values($node instanceof ArrowFunction ? [$node->expr] : ($node->stmts ?? []));
        $assigned = [];
        foreach ((new NodeFinder)->findInstanceOf($body, Expr\Assign::class) as $assign) {
            if ($assign->var instanceof Expr\Variable && is_string($assign->var->name)) {
                $assigned[$assign->var->name][] = $assign->expr;
            }
        }

        return new self(self::parse($file)[0], $body, $class, $types, $assigned);
    }

    /** Where a function is: `Class::method()`, or a closure with its file and line. */
    public static function site(Manifest $manifest, ReflectionFunctionAbstract $function): string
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

    /** The class a property of the function's class is typed with, or null when it has no class type. */
    public function propertyType(string $property): ?string
    {
        try {
            $type = $this->class === null || ! class_exists($this->class) ? null : (new ReflectionProperty($this->class, $property))->getType();
        } catch (ReflectionException) {
            return null;
        }

        return $type instanceof ReflectionNamedType && ! $type->isBuiltin() ? $type->getName() : null;
    }

    /** `$expr` as the source writes it, on one line. */
    public function print(Expr $expr): string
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
