<?php

declare(strict_types=1);

namespace Vendor\Package;

use Illuminate\Foundation\Http\FormRequest;

/**
 * A form request that a Composer package defines, whose authorize() grants every caller. The
 * rules' tests scan this file and do not analyse it, as PHPStan does not analyse vendor/.
 */
class OpenRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }
}
