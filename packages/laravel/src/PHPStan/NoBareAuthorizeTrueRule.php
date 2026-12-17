<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel\PHPStan;

use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\Identifier;
use PHPStan\Analyser\Scope;
use PHPStan\Node\MethodReturnStatementsNode;
use PHPStan\Rules\IdentifierRuleError;
use PHPStan\Rules\Rule;
use PHPStan\Rules\RuleErrorBuilder;

/**
 * SEC-003: no form request's `authorize()` always grants, that is, every value it returns is the
 * constant `true` as PHPStan infers it (`return true`, `return !false`, a helper whose return type
 * is `true`) or `Response::allow()`. A helper that returns `bool` passes; the policy-ability test
 * (SEC-004) is the backstop that checks what the request authorizes. {@see MissingAuthorizeRule}
 * reports a form request with no `authorize()` under the same identifier.
 *
 * @implements Rule<MethodReturnStatementsNode>
 */
final class NoBareAuthorizeTrueRule implements Rule
{
    public const IDENTIFIER = 'crossStack.noBareAuthorizeTrue';

    public const FORM_REQUEST = 'Illuminate\Foundation\Http\FormRequest';

    private const RESPONSE = 'Illuminate\Auth\Access\Response';

    public function getNodeType(): string
    {
        return MethodReturnStatementsNode::class;
    }

    /** @return list<IdentifierRuleError> */
    public function processNode(Node $node, Scope $scope): array
    {
        $class = $node->getClassReflection();
        if (strtolower($node->getMethodName()) !== 'authorize' || ! $class->isSubclassOf(self::FORM_REQUEST)) {
            return [];
        }
        $returns = $node->getReturnStatements();
        foreach ($returns as $return) {
            $expr = $return->getReturnNode()->expr;
            $scope = $return->getScope();
            if ($expr === null || ! ($scope->getType($expr)->isTrue()->yes() || self::isAllow($expr, $scope))) {
                return [];
            }
        }
        // With no return statement, authorize() returns null, which denies.
        if ($returns === []) {
            return [];
        }

        // The node carries the method's own position. getClassMethod() would read the same line,
        // but PHPStan releases before 2.2 do not have it, and an existing project may hold one.
        return [self::error(
            "{$class->getDisplayName()}::authorize() always returns true, so it authorizes every caller.",
            $node->getStartLine(),
        )];
    }

    /** The rule's error, at `$line`, under its identifier. */
    public static function error(string $message, int $line): IdentifierRuleError
    {
        return RuleErrorBuilder::message("[SEC-003] {$message}")
            ->identifier(self::IDENTIFIER)
            ->line($line)
            ->tip("Check one policy ability, as in return \$this->user()->can('update', \$this->order).")
            ->build();
    }

    /** Whether `$expr` is `Response::allow()`, the framework's answer that grants. */
    private static function isAllow(Expr $expr, Scope $scope): bool
    {
        return $expr instanceof Expr\StaticCall && $expr->class instanceof Node\Name && $expr->name instanceof Identifier
            && strcasecmp($scope->resolveName($expr->class), self::RESPONSE) === 0 && $expr->name->toLowerString() === 'allow';
    }
}
