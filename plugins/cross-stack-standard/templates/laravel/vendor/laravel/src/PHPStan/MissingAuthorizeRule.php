<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel\PHPStan;

use PhpParser\Node;
use PHPStan\Analyser\Scope;
use PHPStan\Node\InClassNode;
use PHPStan\Rules\IdentifierRuleError;
use PHPStan\Rules\Rule;

/**
 * SEC-003: every form request that can be instantiated has an `authorize()`, its own or one it
 * inherits from a request of the app. The framework calls `authorize()` only when the request has
 * one, and authorizes the request otherwise.
 *
 * @implements Rule<InClassNode>
 */
final class MissingAuthorizeRule implements Rule
{
    public function getNodeType(): string
    {
        return InClassNode::class;
    }

    /** @return list<IdentifierRuleError> */
    public function processNode(Node $node, Scope $scope): array
    {
        $class = $node->getClassReflection();
        if (! $class->isSubclassOf(NoBareAuthorizeTrueRule::FORM_REQUEST) || $class->isAbstract() || $class->hasNativeMethod('authorize')) {
            return [];
        }

        return [NoBareAuthorizeTrueRule::error(
            "{$class->getDisplayName()} declares no authorize(), so Laravel authorizes every request it validates.",
            $node->getOriginalNode()->getStartLine(),
        )];
    }
}
