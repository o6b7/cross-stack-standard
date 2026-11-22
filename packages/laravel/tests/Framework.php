<?php

declare(strict_types=1);

/*
 * Stand-ins for the framework types that the route gates test middleware against. The package
 * does not depend on Laravel, so its tests declare the two types under their framework names,
 * with middleware of each kind an app has: the framework's, a subclass of it and the app's own.
 */

namespace Illuminate\Contracts\Auth\Middleware {
    interface AuthenticatesRequests {}
}

namespace Illuminate\Auth\Middleware {
    use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;

    class Authenticate implements AuthenticatesRequests {}
}

namespace Illuminate\Routing\Middleware {
    class ThrottleRequests {}

    class ThrottleRequestsWithRedis extends ThrottleRequests {}

    class SubstituteBindings {}
}

namespace App\Http\Middleware {
    class ApiKey {}

    final class PartnerKey extends ApiKey {}

    final class TrimStrings {}
}
