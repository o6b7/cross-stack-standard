<?php

declare(strict_types=1);

namespace Tests\PHPStan;

use CrossStackStandard\Laravel\PHPStan\NoBareAuthorizeTrueRule;
use PHPStan\Rules\Rule;
use PHPStan\Testing\RuleTestCase;

/** @extends RuleTestCase<NoBareAuthorizeTrueRule> */
final class NoBareAuthorizeTrueRuleTest extends RuleTestCase
{
    private const TIP = "Check one policy ability, as in return \$this->user()->can('update', \$this->order).";

    public function test_it_reports_an_authorize_that_always_returns_true(): void
    {
        $this->analyse([__DIR__.'/data/authorize.php'], array_map(
            fn (array $error): array => [...$error, self::TIP],
            [
                ['[SEC-003] App\Http\Requests\ReturnsTrue::authorize() always returns true, so it authorizes every caller.', 14],
                ['[SEC-003] App\Http\Requests\ReturnsNotFalse::authorize() always returns true, so it authorizes every caller.', 22],
                ['[SEC-003] App\Http\Requests\ReturnsCast::authorize() always returns true, so it authorizes every caller.', 30],
                ['[SEC-003] App\Http\Requests\ReturnsAllow::authorize() always returns true, so it authorizes every caller.', 38],
                ['[SEC-003] App\Http\Requests\ReturnsTrueTwice::authorize() always returns true, so it authorizes every caller.', 48],
                ['[SEC-003] App\Http\Requests\ReturnsTrueHelper::authorize() always returns true, so it authorizes every caller.', 60],
                ['[SEC-003] App\Http\Requests\UsesTrait::authorize() always returns true, so it authorizes every caller.', 132],
            ],
        ));
    }

    public function test_its_errors_carry_the_gate_id(): void
    {
        $errors = $this->gatherAnalyserErrors([__DIR__.'/data/authorize.php']);
        self::assertNotSame([], $errors);
        foreach ($errors as $error) {
            self::assertSame('crossStack.noBareAuthorizeTrue', $error->getIdentifier());
        }
    }

    protected function getRule(): Rule
    {
        return new NoBareAuthorizeTrueRule;
    }

    public static function getAdditionalConfigFiles(): array
    {
        return [__DIR__.'/framework.neon'];
    }
}
