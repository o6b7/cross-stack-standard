<?php

declare(strict_types=1);

/*
 * Stand-ins for the framework types that the route gates test middleware, requests and models
 * against. The package does not depend on Laravel, so its tests declare these types under their
 * framework names, with middleware of each kind an app has: the framework's, a subclass of it and
 * the app's own.
 */

namespace Illuminate\Contracts\Auth\Middleware {
    interface AuthenticatesRequests {}
}

namespace Illuminate\Auth\Middleware {
    use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;

    class Authenticate implements AuthenticatesRequests {}

    class Authorize {}
}

namespace Illuminate\Contracts\Routing {
    interface UrlRoutable {}
}

namespace Illuminate\Database\Eloquent {
    use Illuminate\Contracts\Routing\UrlRoutable;

    abstract class Model implements UrlRoutable {}
}

namespace Illuminate\Contracts\Auth\Access {
    interface Gate {}
}

namespace Illuminate\Http {
    use Illuminate\Foundation\Auth\User;

    /** The framework's request, with the public bags of Symfony's request. */
    class Request
    {
        public mixed $query = null;

        public mixed $request = null;

        public mixed $headers = null;

        public function user(): ?User
        {
            return null;
        }

        public function route(string $parameter): mixed
        {
            return $parameter;
        }
    }
}

namespace Illuminate\Foundation\Auth {
    /** The framework's base user, which checks a policy ability with can(). */
    class User
    {
        public function can(string $ability, mixed $arguments = []): bool
        {
            return $ability !== '' && $arguments !== null;
        }
    }
}

namespace Illuminate\Foundation\Http {
    use Illuminate\Http\Request;

    class FormRequest extends Request {}
}

namespace Illuminate\Auth\Access {
    final class Response
    {
        public static function allow(): self
        {
            return new self;
        }

        public static function deny(): self
        {
            return new self;
        }
    }
}

namespace Illuminate\Support\Facades {
    final class Request {}
}

namespace Illuminate\Routing {
    abstract class Controller {}

    /** As the framework's RouteBinding makes the binder of Route::model(). */
    final class RouteBinding
    {
        public static function forModel(mixed $container, string $class, mixed $callback = null): \Closure
        {
            return fn (mixed $value): mixed => [$container, $class, $callback, $value];
        }
    }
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

namespace {
    use Illuminate\Http\Request;

    /** As the framework's helper: the request, or with arguments its input. */
    function request(mixed ...$arguments): Request
    {
        return new Request;
    }
}
