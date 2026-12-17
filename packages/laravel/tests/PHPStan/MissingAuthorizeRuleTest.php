<?php

declare(strict_types=1);

namespace Tests\PHPStan;

use CrossStackStandard\Laravel\PHPStan\MissingAuthorizeRule;
use PHPStan\Rules\Rule;
use PHPStan\Testing\RuleTestCase;

/** @extends RuleTestCase<MissingAuthorizeRule> */
final class MissingAuthorizeRuleTest extends RuleTestCase
{
    private const TIP = "Check one policy ability, as in return \$this->user()->can('update', \$this->order).";

    public function test_it_reports_a_form_request_with_no_authorize(): void
    {
        $this->analyse([__DIR__.'/data/authorize.php'], [
            ['[SEC-003] App\Http\Requests\NoAuthorize declares no authorize(), so Laravel authorizes every request it validates.', 10, self::TIP],
            ['[SEC-003] App\Http\Requests\InheritsNothing declares no authorize(), so Laravel authorizes every request it validates.', 128, self::TIP],
        ]);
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
        return new MissingAuthorizeRule;
    }

    public static function getAdditionalConfigFiles(): array
    {
        return [__DIR__.'/framework.neon'];
    }
}
