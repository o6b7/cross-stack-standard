<?php

declare(strict_types=1);

namespace App\Http\Requests;

use Illuminate\Auth\Access\Response;
use Illuminate\Foundation\Http\FormRequest;

final class NoAuthorize extends FormRequest {}

final class ReturnsTrue extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }
}

final class ReturnsNotFalse extends FormRequest
{
    public function authorize(): bool
    {
        return ! false;
    }
}

final class ReturnsCast extends FormRequest
{
    public function authorize(): bool
    {
        return (bool) 1;
    }
}

final class ReturnsAllow extends FormRequest
{
    public function authorize(): Response
    {
        return Response::allow();
    }
}

final class ReturnsTrueTwice extends FormRequest
{
    public bool $draft = false;

    public function authorize(): bool
    {
        if ($this->draft) {
            return true;
        }

        return true;
    }
}

final class ReturnsTrueHelper extends FormRequest
{
    public function authorize(): bool
    {
        return $this->always();
    }

    /** @return true */
    private function always(): bool
    {
        return true;
    }
}

final class ChecksSomething extends FormRequest
{
    public bool $owner = false;

    public function authorize(): bool
    {
        if ($this->owner) {
            return true;
        }

        return $this->owner;
    }
}

final class ReturnsBoolHelper extends FormRequest
{
    public bool $owner = false;

    public function authorize(): bool
    {
        return $this->allowed();
    }

    private function allowed(): bool
    {
        return $this->owner;
    }
}

final class ReturnsDeny extends FormRequest
{
    public function authorize(): Response
    {
        return Response::deny();
    }
}

final class ReturnsNothing extends FormRequest
{
    public function authorize(): void {}
}

abstract class AppRequest extends FormRequest
{
    public bool $owner = false;

    public function authorize(): bool
    {
        return $this->owner;
    }
}

final class InheritsAuthorize extends AppRequest {}

abstract class OpenRequest extends FormRequest {}

final class InheritsNothing extends OpenRequest {}

trait AllowsEveryone
{
    public function authorize(): bool
    {
        return true;
    }
}

final class UsesTrait extends FormRequest
{
    use AllowsEveryone;
}

final class NotARequest
{
    public function authorize(): bool
    {
        return true;
    }
}

/*
 * The evasions the registry lists for SEC-003. Each passes the rules, which the tests assert by
 * expecting no error here; test/packages/laravel.test.mjs checks that each listed evasion has one.
 */

// evades: a helper method, property or closure typed bool that always returns true
final class ReturnsTrueThroughBool extends FormRequest
{
    public bool $open = true;

    /** @var \Closure(): bool */
    public \Closure $check;

    public function authorize(): bool
    {
        return $this->allows() && $this->open && ($this->check)();
    }

    private function allows(): bool
    {
        return true;
    }
}

// evades: a policy ability that grants every caller
final class ChecksAnOpenAbility extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('update', $this->route('order')) ?? false;
    }
}

// evades: an authorize() inherited from a form request that a Composer package defines
final class InheritsPackageRequest extends \Vendor\Package\OpenRequest {}
