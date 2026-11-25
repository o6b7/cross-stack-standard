/**
 * The kit's Laravel Pest gates (templates/laravel/tests/) run in a work directory of the laravel
 * fixture host, in the state adopting the kit leaves a project in. Each case adds or replaces a
 * few files, runs Pest on the one test named after the rule's gate id, as the fixture runner does,
 * and restores the files. The fixture matrix proves one violation and one allowed case per rule;
 * these cases cover the rest of what the rule registry claims for each gate: the variants it
 * catches, its allowlist, the module switch and the scope it leaves out, and that each evasion it
 * lists still gets through, so that the list stays true. A case that shows an evasion quotes it
 * in `evades`, and every evasion the registry lists needs such a case.
 *
 * The cases need PHP and the host's installed dependencies (`composer install` in
 * test/harness/laravel). Without them they skip; CROSS_STACK_REQUIRE_LARAVEL_HOST=1, set in CI's
 * fixtures job, turns the skip into a failure.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { loadHost } from "../../../scripts/lib/fixtures/host.mjs";
import { buildWorkdir } from "../../../scripts/lib/fixtures/workdir.mjs";
import { REPO_ROOT, readJson } from "./helpers.mjs";

const HARNESS_DIR = path.join(REPO_ROOT, "test", "harness");
const HOST_DIR = path.join(HARNESS_DIR, "laravel");
const KIT_DIR = path.join(REPO_ROOT, "plugins", "cross-stack-standard", "templates", "laravel");
const REQUIRED = process.env.CROSS_STACK_REQUIRE_LARAVEL_HOST === "1";
const RULES = readJson(path.join(REPO_ROOT, "registry", "rules.json")).rules;

/** Why the host cannot run here, or null when it can. */
function unavailable() {
  const php = spawnSync("php", ["--version"], { encoding: "utf8" });
  if (php.error || php.status !== 0) return "php is not on PATH";
  if (!fs.existsSync(path.join(HOST_DIR, "vendor", "autoload.php"))) {
    return "the laravel host has no vendor/: run composer install in test/harness/laravel";
  }
  return null;
}

const MISSING = unavailable();
const SKIP = MISSING !== null && !REQUIRED ? MISSING : false;

/** A PHP file of `lines`, with strict types unless `loose`. */
function php(lines, { loose = false } = {}) {
  return ["<?php", "", ...(loose ? [] : ["declare(strict_types=1);", ""]), ...lines, ""].join("\n");
}

/** A class `name` in `namespace` whose one static method returns `expression`. */
function phpClass(namespace, name, expression, options) {
  return php(
    [
      `namespace ${namespace};`,
      "",
      `final class ${name}`,
      "{",
      "    public static function run(string $value): mixed",
      "    {",
      `        return ${expression};`,
      "    }",
      "}",
    ],
    options,
  );
}

/** An allowlist that excuses `matches` until a date far ahead. */
function allowlist(rule, ...matches) {
  const entries = matches.map((match) => ({
    match,
    reason: "A case of the gate tests.",
    expires: "2999-12-31",
    owner: "maintainers",
  }));
  return `${JSON.stringify({ rule, entries }, null, 2)}\n`;
}

/** A migration that creates `table` with string `columns`. */
function migration(table, columns) {
  return php([
    "use Illuminate\\Database\\Migrations\\Migration;",
    "use Illuminate\\Database\\Schema\\Blueprint;",
    "use Illuminate\\Support\\Facades\\Schema;",
    "",
    "return new class extends Migration",
    "{",
    "    public function up(): void",
    "    {",
    `        Schema::create('${table}', function (Blueprint $table) {`,
    "            $table->id();",
    ...columns.map((column) => `            $table->string('${column}');`),
    "        });",
    "    }",
    "};",
  ]);
}

const MIGRATION = "database/migrations/2026_11_22_100000_create_products_table.php";

/** bootstrap/app.php of the host with each `[from, to]` replacement made. */
function bootstrapApp(...replacements) {
  let file = fs.readFileSync(path.join(HOST_DIR, "bootstrap", "app.php"), "utf8");
  for (const [from, to] of replacements) {
    assert.ok(file.includes(from), `the host's bootstrap/app.php has ${from.trim()}`);
    file = file.replace(from, () => to);
  }
  return file;
}

/** bootstrap/app.php of the host with `line` added to its exception configuration. */
function withExceptions(line) {
  const anchor = "    ->withExceptions(function (Exceptions $exceptions): void {\n";
  return bootstrapApp([anchor, `${anchor}        ${line}\n`]);
}

/** bootstrap/app.php of the host with `line` added to its middleware configuration. */
function withMiddleware(line) {
  const anchor = "    ->withMiddleware(function (Middleware $middleware): void {\n";
  return bootstrapApp([anchor, `${anchor}        ${line}\n`]);
}

/** A route file of `lines` that imports the Route facade and `uses`. */
function routes(uses, lines) {
  const imports = [...uses, "Illuminate\\Support\\Facades\\Route"].sort();
  return php([...imports.map((name) => `use ${name};`), "", ...lines]);
}

/** The app's service provider, whose boot() runs `lines` and which imports `uses`. */
function provider(uses, lines) {
  const imports = [...uses, "Illuminate\\Support\\ServiceProvider"].sort();
  return php([
    "namespace App\\Providers;",
    "",
    ...imports.map((name) => `use ${name};`),
    "",
    "class AppServiceProvider extends ServiceProvider",
    "{",
    "    public function boot(): void",
    "    {",
    ...lines.map((line) => `        ${line}`),
    "    }",
    "}",
  ]);
}

/** A controller of the app whose `actions` answer with an empty list. */
function controller(name, ...actions) {
  return php([
    "namespace App\\Http\\Controllers;",
    "",
    "use Illuminate\\Http\\JsonResponse;",
    "",
    `final class ${name} extends Controller`,
    "{",
    ...actions.flatMap((action, index) => [
      ...(index === 0 ? [] : [""]),
      `    public function ${action}(): JsonResponse`,
      "    {",
      "        return response()->json(['data' => []]);",
      "    }",
    ]),
    "}",
  ]);
}

/** A middleware of the app whose handle() runs `lines`. */
function middleware(name, lines) {
  return php([
    "namespace App\\Http\\Middleware;",
    "",
    "use Closure;",
    "use Illuminate\\Http\\Request;",
    "use Symfony\\Component\\HttpFoundation\\Response;",
    "",
    `final class ${name}`,
    "{",
    "    public function handle(Request $request, Closure $next): Response",
    "    {",
    ...lines.map((line) => `        ${line}`),
    "    }",
    "}",
  ]);
}

/** The host's manifest with `settings` as the options of rule SEC-005. */
function withRouteSettings(settings) {
  const manifest = { version: "0.0.0", tracks: ["laravel"], rules: { "SEC-005": settings } };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

const API_KEY = "App\\Http\\Middleware\\RequireApiKey";

/** The app's Order model, whose policy the SEC-004 cases give or leave out. */
const ORDER_MODEL = php([
  "namespace App\\Models;",
  "",
  "use Illuminate\\Database\\Eloquent\\Model;",
  "",
  "final class Order extends Model",
  "{",
  "    //",
  "}",
]);

/** The app's OrderPolicy with a method for each of `abilities`, each returning `rule`. */
function orderPolicy(abilities, rule = "$order->getAttribute('user_id') === $user->getKey()") {
  return php([
    "namespace App\\Policies;",
    "",
    "use App\\Models\\Order;",
    "use App\\Models\\User;",
    "",
    "final class OrderPolicy",
    "{",
    ...abilities.flatMap((ability, index) => [
      ...(index === 0 ? [] : [""]),
      `    public function ${ability}(User $user, Order $order): bool`,
      "    {",
      `        return ${rule};`,
      "    }",
    ]),
    "}",
  ]);
}

/**
 * An invokable controller of the app that imports `uses` and whose __invoke() takes `parameters`,
 * runs `lines` and answers with an empty list; `attributes` go above __invoke().
 */
function invokable(name, uses, parameters, lines, attributes = []) {
  const imports = [...uses, "Illuminate\\Http\\JsonResponse"].sort();
  return php([
    "namespace App\\Http\\Controllers;",
    "",
    ...imports.map((imported) => `use ${imported};`),
    "",
    `final class ${name} extends Controller`,
    "{",
    ...attributes.map((attribute) => `    ${attribute}`),
    `    public function __invoke(${parameters}): JsonResponse`,
    "    {",
    ...lines.map((line) => (line === "" ? "" : `        ${line}`)),
    ...(lines.length > 0 ? [""] : []),
    "        return response()->json(['data' => []]);",
    "    }",
    "}",
  ]);
}

/** The files of the Order model and its policy with `abilities`, then `files`. */
function orders(abilities, files) {
  const policy =
    abilities === null ? {} : { "app/Policies/OrderPolicy.php": orderPolicy(abilities) };
  return { "app/Models/Order.php": ORDER_MODEL, ...policy, ...files };
}

/** A controller `name` whose __invoke(Order $order) runs `lines`, with the Order and Gate imported. */
function orderAction(name, lines, attributes = []) {
  return invokable(
    name,
    ["App\\Models\\Order", "Illuminate\\Support\\Facades\\Gate"],
    "Order $order",
    lines,
    attributes,
  );
}

/** The app's StoreOrderRequest, a form request that authorizes every caller and validates a reference. */
const STORE_ORDER_REQUEST = php([
  "namespace App\\Http\\Requests;",
  "",
  "use Illuminate\\Foundation\\Http\\FormRequest;",
  "",
  "final class StoreOrderRequest extends FormRequest",
  "{",
  "    public function authorize(): bool",
  "    {",
  "        return $this->user() !== null;",
  "    }",
  "",
  "    /** @return array<string, list<string>> */",
  "    public function rules(): array",
  "    {",
  "        return ['reference' => ['required', 'string']];",
  "    }",
  "}",
]);

/**
 * The files of an invokable StoreOrder action that takes `parameters` and runs `lines`, served by
 * POST orders, with StoreOrderRequest.
 */
function storeOrder(parameters, lines, uses = []) {
  return {
    "app/Http/Requests/StoreOrderRequest.php": STORE_ORDER_REQUEST,
    "app/Http/Controllers/StoreOrder.php": invokable(
      "StoreOrder",
      ["App\\Http\\Requests\\StoreOrderRequest", ...uses],
      parameters,
      lines,
    ),
    "routes/api.php": routes(
      ["App\\Http\\Controllers\\StoreOrder"],
      ["Route::post('orders', StoreOrder::class);"],
    ),
  };
}

/**
 * The app's model `name` (Note by default) with `attributes` above it; unless `hook` is false it
 * uses the kit's creating hook and names user_id, supplied by the user's id, as server owned.
 */
function ownedModel({
  name = "Note",
  attributes = ["#[Guarded(['id'])]"],
  hook = true,
  lines = [],
} = {}) {
  const body = hook
    ? [
        "    use StampsServerOwnedFields;",
        "",
        "    /** @return array<string, string> */",
        "    public function serverOwnedFields(): array",
        "    {",
        "        return ['user_id' => 'id'];",
        "    }",
      ]
    : [];
  return php([
    "namespace App\\Models;",
    "",
    ...(hook ? ["use App\\Models\\Concerns\\StampsServerOwnedFields;"] : []),
    "use Illuminate\\Database\\Eloquent\\Attributes\\Fillable;",
    "use Illuminate\\Database\\Eloquent\\Attributes\\Guarded;",
    "use Illuminate\\Database\\Eloquent\\Attributes\\Unguarded;",
    "use Illuminate\\Database\\Eloquent\\Model;",
    "",
    ...attributes,
    `final class ${name} extends Model`,
    "{",
    ...(body.length === 0 && lines.length === 0 ? ["    //"] : [...body, ...lines]),
    "}",
  ]);
}

/** The app's StoreNoteRequest, a form request that validates `rules`. */
function storeNoteRequest(rules = "['body' => ['required', 'string']]") {
  return php([
    "namespace App\\Http\\Requests;",
    "",
    "use Illuminate\\Foundation\\Http\\FormRequest;",
    "",
    "final class StoreNoteRequest extends FormRequest",
    "{",
    "    public function authorize(): bool",
    "    {",
    "        return $this->user() !== null;",
    "    }",
    "",
    "    /** @return array<string, list<string>> */",
    "    public function rules(): array",
    "    {",
    `        return ${rules};`,
    "    }",
    "}",
  ]);
}

/** The host's manifest with `settings` as the options of rule SEC-014. */
function withOwnedSettings(settings) {
  const manifest = { version: "0.0.0", tracks: ["laravel"], rules: { "SEC-014": settings } };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** The kit's strip middleware, fully qualified. */
const STRIP = "\\App\\Http\\Middleware\\StripServerOwnedFields";

/** A StoreNote action that runs `lines` with StoreNoteRequest, Note and `uses` imported. */
function storeNote(lines, uses = []) {
  return invokable(
    "StoreNote",
    ["App\\Http\\Requests\\StoreNoteRequest", "App\\Models\\Note", ...uses],
    "StoreNoteRequest $request",
    lines,
  );
}

/**
 * The kit's application templates by their path in the project: the SEC-014 middleware and
 * creating hook, which `adopt` copies only into a project with a key-only model, as the rule's
 * clean overlay lists them in `kit`.
 */
const KIT_APP = Object.fromEntries(
  fs
    .readdirSync(path.join(KIT_DIR, "app"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      return [
        path.relative(KIT_DIR, file).split(path.sep).join("/"),
        fs.readFileSync(file, "utf8"),
      ];
    }),
);

/**
 * The files of a notes API whose Note model guards only its key, with the whole SEC-014 package:
 * the kit's middleware and creating hook, the manifest names user_id as server owned, the api
 * group starts with the strip middleware for it, Note uses the kit's creating hook, and POST
 * api/notes creates a note from validated input. `files` add to them or replace them.
 */
function notes(files = {}) {
  return {
    ...KIT_APP,
    ".cross-stack/standard.json": withOwnedSettings({ serverOwnedFields: { user_id: "id" } }),
    "app/Models/Note.php": ownedModel(),
    "database/migrations/2026_11_25_100000_create_notes_table.php": migration("notes", [
      "user_id",
      "body",
    ]),
    "app/Http/Requests/StoreNoteRequest.php": storeNoteRequest(),
    "app/Http/Controllers/StoreNote.php": storeNote([
      "Note::query()->create($request->validated());",
    ]),
    "routes/api.php": routes(
      ["App\\Http\\Controllers\\StoreNote"],
      ["Route::post('notes', StoreNote::class);"],
    ),
    "bootstrap/app.php": withMiddleware(`$middleware->api(prepend: [${STRIP}::class.':user_id']);`),
    ...files,
  };
}

/** A strip middleware of the app's own that removes user_id from the input `bags`. */
function ownStripMiddleware(name, bags) {
  return middleware(name, [
    ...bags.map((bag) =>
      bag === "json"
        ? "if ($request->isJson()) { $request->json()->remove('user_id'); }"
        : `$request->${bag}->remove('user_id');`,
    ),
    "",
    "return $next($request);",
  ]);
}

const ORDER_MODEL_CLASS = "App\\Models\\Order";
const ORDER_POLICY_CLASS = "App\\Policies\\OrderPolicy";

/**
 * The cases of each rule: the files they write, the exit code Pest must end with (0 passes, 1 is
 * the caught violation, 2 is an error inside the test), text its output must hold and, for a case
 * that shows an evasion, the registry's words for it.
 */
const CASES = {
  "BE-001": [
    {
      name: "a namespaced class without strict types",
      files: {
        "app/Actions/Loose.php": phpClass("App\\Actions", "Loose", "$value", { loose: true }),
      },
      exit: 1,
      output: ["app/Actions/Loose.php declares a namespace but not strict_types=1"],
    },
    {
      name: "a namespaced file of functions, which Pest's toUseStrictTypes() does not see",
      files: {
        "app/helpers.php": php(
          ["namespace App;", "", "function help(): int", "{", "    return 1;", "}"],
          {
            loose: true,
          },
        ),
      },
      exit: 1,
      output: ["app/helpers.php declares a namespace but not strict_types=1"],
    },
    {
      name: "a class whose file name does not match it, which Composer cannot autoload",
      files: { "app/Misnamed.php": phpClass("App", "Other", "$value", { loose: true }) },
      exit: 1,
      output: ["app/Misnamed.php declares a namespace"],
    },
    {
      name: "strict types after a comment and in a declare block with other directives",
      files: {
        "app/Ticks.php": [
          "<?php",
          "/* Licensed under the MIT license. */",
          "declare(ticks=1, strict_types=1);",
          "",
          "namespace App;",
          "",
          "final class Ticks",
          "{",
          "}",
          "",
        ].join("\n"),
      },
      exit: 0,
    },
    {
      name: "a file without a namespace, such as a migration",
      files: {
        "database/migrations/2026_11_22_100001_loose.php": php(["return [];"], { loose: true }),
      },
      exit: 0,
    },
    {
      name: "a directory Pint does not format",
      files: { "storage/app/Loose.php": phpClass("App", "Loose", "$value", { loose: true }) },
      exit: 0,
    },
    {
      name: "an allowlisted file",
      files: {
        "app/Actions/Loose.php": phpClass("App\\Actions", "Loose", "$value", { loose: true }),
        ".cross-stack/allowlists/BE-001.json": allowlist("BE-001", "app/Actions/Loose.php"),
      },
      exit: 0,
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: { ".cross-stack/allowlists/BE-001.json": allowlist("BE-001", "app/Gone.php") },
      exit: 1,
      output: [".cross-stack/allowlists/BE-001.json: the entry for app/Gone.php excuses nothing"],
    },
  ],
  "SEC-001": [
    {
      name: "md5() in an application class",
      files: { "app/Support/Token.php": phpClass("App\\Support", "Token", "md5($value)") },
      exit: 1,
      output: ["Expecting 'md5' not to be used on 'App\\Support\\Token'."],
    },
    {
      name: "unserialize() in an application class",
      files: { "app/Support/Cache.php": phpClass("App\\Support", "Cache", "unserialize($value)") },
      exit: 1,
      output: ["Expecting 'unserialize' not to be used on 'App\\Support\\Cache'."],
    },
    {
      name: "rand() in a seeder",
      evades:
        "code in the Database\\Factories and Database\\Seeders namespaces, which the kit's test leaves out",
      files: {
        "database/seeders/DemoSeeder.php": phpClass(
          "Database\\Seeders",
          "DemoSeeder",
          "rand(1, 6)",
        ),
      },
      exit: 0,
    },
    {
      name: "an allowlisted class",
      files: {
        "app/Support/Token.php": phpClass("App\\Support", "Token", "md5($value)"),
        ".cross-stack/allowlists/SEC-001.json": allowlist("SEC-001", "App\\Support\\Token"),
      },
      exit: 0,
    },
    {
      name: "evasion: an allowlisted class name covers every class whose name starts with it",
      evades: "a class whose name starts with an allowlisted class or namespace name",
      files: {
        "app/Support/TokenLegacy.php": phpClass("App\\Support", "TokenLegacy", "md5($value)"),
        ".cross-stack/allowlists/SEC-001.json": allowlist("SEC-001", "App\\Support\\Token"),
      },
      exit: 0,
    },
    {
      name: "an expired allowlist entry excuses nothing",
      files: {
        "app/Support/Token.php": phpClass("App\\Support", "Token", "md5($value)"),
        ".cross-stack/allowlists/SEC-001.json": allowlist("SEC-001", "App\\Support\\Token").replace(
          "2999-12-31",
          "2000-01-01",
        ),
      },
      exit: 1,
      output: ["Expecting 'md5' not to be used on 'App\\Support\\Token'."],
    },
    {
      name: "evasion: a call through call_user_func()",
      evades: "dynamic invocation through call_user_func or a variable function",
      files: {
        "app/Support/Token.php": phpClass("App\\Support", "Token", "call_user_func('md5', $value)"),
      },
      exit: 0,
    },
    {
      name: "evasion: the backtick shell operator",
      evades: "the backtick shell operator",
      files: { "app/Support/Listing.php": phpClass("App\\Support", "Listing", "`ls`") },
      exit: 0,
    },
    {
      name: "evasion: popen(), which the preset does not list",
      evades:
        "an insecure function the preset does not list, such as proc_open, popen or parse_str",
      files: { "app/Support/Pipe.php": phpClass("App\\Support", "Pipe", "popen($value, 'r')") },
      exit: 0,
    },
    {
      name: "evasion: md5 through hash()",
      evades: "md5 or sha1 called through hash() where the digest protects something",
      files: { "app/Support/Token.php": phpClass("App\\Support", "Token", "hash('md5', $value)") },
      exit: 0,
    },
    {
      name: "evasion: md5() in a class whose parent class is not installed",
      evades:
        "a class that fails to load, such as one whose parent class comes from a package that is not installed, which Pest's architecture layer skips",
      files: {
        "app/Support/Token.php": php([
          "namespace App\\Support;",
          "",
          "final class Token extends \\Acme\\Tokens\\BaseToken",
          "{",
          "    public static function run(string $value): string",
          "    {",
          "        return md5($value);",
          "    }",
          "}",
        ]),
      },
      exit: 0,
    },
    {
      name: "evasion: md5() in a route file",
      evades:
        "code outside the classes Composer loads from the application's namespaces, such as routes, config, migrations, files of functions and misnamed classes",
      files: {
        "routes/api.php": php([
          "use Illuminate\\Support\\Facades\\Route;",
          "",
          "Route::get('/token', fn (): string => md5('token'));",
        ]),
      },
      exit: 0,
    },
  ],
  "SEC-002": [
    {
      name: "GET routes to a closure and to an invokable controller",
      files: {
        "app/Http/Controllers/DailyReportController.php": controller(
          "DailyReportController",
          "__invoke",
        ),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\DailyReportController"],
          [
            "Route::get('ping', fn (): string => 'pong');",
            "Route::get('reports/daily', DailyReportController::class);",
          ],
        ),
      },
      exit: 1,
      output: [
        "GET api/ping maps to a closure, not to index or show",
        "GET api/reports/daily maps to App\\Http\\Controllers\\DailyReportController@__invoke, not to index or show",
      ],
    },
    {
      name: "a route for every method, whose GET maps to store",
      files: {
        "app/Http/Controllers/SyncController.php": controller("SyncController", "store"),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\SyncController"],
          ["Route::any('sync', [SyncController::class, 'store']);"],
        ),
      },
      exit: 1,
      output: [
        "GET api/sync maps to App\\Http\\Controllers\\SyncController@store, not to index or show",
      ],
    },
    {
      name: "a GET route of the web routes",
      files: {
        "bootstrap/app.php": bootstrapApp([
          "        api: __DIR__.'/../routes/api.php',\n",
          "        web: __DIR__.'/../routes/web.php',\n        api: __DIR__.'/../routes/api.php',\n",
        ]),
        "app/Http/Controllers/DashboardController.php": controller(
          "DashboardController",
          "__invoke",
        ),
        "routes/web.php": routes(
          ["App\\Http\\Controllers\\DashboardController"],
          ["Route::get('dashboard', DashboardController::class);"],
        ),
      },
      exit: 1,
      output: [
        "GET dashboard maps to App\\Http\\Controllers\\DashboardController@__invoke, not to index, create, show or edit",
      ],
    },
    {
      name: "a web resource's create and edit forms, and a fallback route to a closure",
      files: {
        "bootstrap/app.php": bootstrapApp([
          "        api: __DIR__.'/../routes/api.php',\n",
          "        web: __DIR__.'/../routes/web.php',\n        api: __DIR__.'/../routes/api.php',\n",
        ]),
        "app/Http/Controllers/OrderController.php": controller("OrderController", "create", "edit"),
        "routes/web.php": routes(
          ["App\\Http\\Controllers\\OrderController"],
          [
            "Route::resource('orders', OrderController::class)->only(['create', 'edit']);",
            "Route::fallback(fn () => abort(404));",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "an API route to create or edit, which Route::apiResource() does not register",
      files: {
        "app/Http/Controllers/OrderController.php": controller("OrderController", "create", "edit"),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\OrderController"],
          ["Route::resource('orders', OrderController::class)->only(['create', 'edit']);"],
        ),
      },
      exit: 1,
      output: [
        "GET api/orders/create maps to App\\Http\\Controllers\\OrderController@create, not to index or show",
        "GET api/orders/{order}/edit maps to App\\Http\\Controllers\\OrderController@edit, not to index or show",
      ],
    },
    {
      name: "a GET route on a domain, named with it, beside an allowlisted one on every domain",
      files: {
        ".cross-stack/allowlists/SEC-002.json": allowlist("SEC-002", "GET api/reports/export"),
        "app/Http/Controllers/ReportController.php": controller("ReportController", "export"),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\ReportController"],
          [
            "Route::domain('{account}.example.test')->group(function (): void {",
            "    Route::get('reports/export', [ReportController::class, 'export']);",
            "});",
            "Route::get('reports/export', [ReportController::class, 'export']);",
          ],
        ),
      },
      exit: 1,
      output: [
        "GET {account}.example.test/api/reports/export maps to App\\Http\\Controllers\\ReportController@export, not to index or show",
      ],
    },
    {
      name: "a resource's write routes and an invokable POST, which may map to any action",
      files: {
        "app/Http/Controllers/OrderController.php": controller(
          "OrderController",
          "index",
          "store",
          "show",
          "update",
          "destroy",
        ),
        "app/Http/Controllers/SubmitOrderController.php": controller(
          "SubmitOrderController",
          "__invoke",
        ),
        "routes/api.php": routes(
          [
            "App\\Http\\Controllers\\OrderController",
            "App\\Http\\Controllers\\SubmitOrderController",
          ],
          [
            "Route::apiResource('orders', OrderController::class);",
            "Route::post('orders/{order}/submit', SubmitOrderController::class);",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "the framework's own GET routes, whose actions its packages define",
      files: {},
      exit: 0,
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: { ".cross-stack/allowlists/SEC-002.json": allowlist("SEC-002", "GET api/logout") },
      exit: 1,
      output: [
        ".cross-stack/allowlists/SEC-002.json: the entry for GET api/logout excuses nothing",
      ],
    },
    {
      name: "evasion: writes inside an index action, a web form action and the fallback route",
      evades:
        "a write performed inside an action the gate accepts: index or show, create or edit on a web route, or the fallback route's action",
      files: {
        "bootstrap/app.php": bootstrapApp([
          "        api: __DIR__.'/../routes/api.php',\n",
          "        web: __DIR__.'/../routes/web.php',\n        api: __DIR__.'/../routes/api.php',\n",
        ]),
        "app/Http/Controllers/OrderController.php": php([
          "namespace App\\Http\\Controllers;",
          "",
          "use Illuminate\\Http\\JsonResponse;",
          "use Illuminate\\Support\\Facades\\Cache;",
          "",
          "final class OrderController extends Controller",
          "{",
          "    public function index(): JsonResponse",
          "    {",
          "        Cache::increment('orders.list-views');",
          "",
          "        return response()->json(['data' => []]);",
          "    }",
          "",
          "    public function create(): JsonResponse",
          "    {",
          "        Cache::increment('orders.drafts');",
          "",
          "        return response()->json(['data' => []]);",
          "    }",
          "}",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\OrderController"],
          ["Route::apiResource('orders', OrderController::class)->only(['index']);"],
        ),
        "routes/web.php": routes(
          ["App\\Http\\Controllers\\OrderController", "Illuminate\\Support\\Facades\\Cache"],
          [
            "Route::resource('orders', OrderController::class)->only(['create']);",
            "Route::fallback(function (): never {",
            "    Cache::increment('pages.missing');",
            "",
            "    abort(404);",
            "});",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a GET route behind a setting the tests leave off",
      evades:
        "a route registered only outside the testing environment or behind a setting the tests leave off",
      files: {
        "app/Http/Controllers/OrderController.php": controller(
          "OrderController",
          "index",
          "archive",
        ),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\OrderController"],
          [
            "Route::get('orders', [OrderController::class, 'index']);",
            "",
            "if (config('features.archive')) {",
            "    Route::get('orders/{order}/archive', [OrderController::class, 'archive']);",
            "}",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a GET route to an action of a package's controller",
      evades: "a route whose action lives in a Composer package",
      files: {
        "routes/api.php": routes(
          ["Illuminate\\Broadcasting\\BroadcastController"],
          ["Route::get('broadcasting/user', [BroadcastController::class, 'authenticateUser']);"],
        ),
      },
      exit: 0,
    },
  ],
  "SEC-004": [
    {
      name: "an ability that the policy of its model does not define",
      files: orders(["view"], {
        "app/Http/Controllers/RefundOrder.php": orderAction("RefundOrder", [
          "Gate::authorize('refund', $order);",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\RefundOrder"],
          ["Route::post('orders/{order}/refund', RefundOrder::class);"],
        ),
      }),
      exit: 1,
      output: [
        `POST api/orders/{order}/refund checks refund on ${ORDER_MODEL_CLASS} in App\\Http\\Controllers\\RefundOrder::__invoke(), but ${ORDER_POLICY_CLASS} has no refund() method`,
      ],
    },
    {
      name: "an API route that checks no ability",
      files: {
        "routes/api.php": routes(
          [],
          ["Route::post('orders', fn (): array => [])->middleware('auth:sanctum');"],
        ),
      },
      exit: 1,
      output: ["POST api/orders checks no policy ability: none in its middleware, in its closure"],
    },
    {
      name: "an ability on a model that has no policy",
      files: orders(null, {
        "app/Http/Controllers/ShowOrder.php": orderAction("ShowOrder", [
          "Gate::authorize('view', $order);",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\ShowOrder"],
          ["Route::get('orders/{order}', ShowOrder::class);"],
        ),
      }),
      exit: 1,
      output: [
        `GET api/orders/{order} checks view on ${ORDER_MODEL_CLASS} in App\\Http\\Controllers\\ShowOrder::__invoke(), which has no policy`,
      ],
    },
    {
      name: "the can middleware, the #[Authorize] attribute and a controller's own middleware",
      files: orders(["view", "update", "delete"], {
        "app/Http/Controllers/ShowOrder.php": orderAction("ShowOrder", []),
        "app/Http/Controllers/UpdateOrder.php": invokable(
          "UpdateOrder",
          ["App\\Models\\Order", "Illuminate\\Routing\\Attributes\\Controllers\\Authorize"],
          "Order $order",
          [],
          ["#[Authorize('update', 'order')]"],
        ),
        "app/Http/Controllers/DeleteOrder.php": php([
          "namespace App\\Http\\Controllers;",
          "",
          "use App\\Models\\Order;",
          "use Illuminate\\Http\\JsonResponse;",
          "use Illuminate\\Routing\\Controllers\\HasMiddleware;",
          "use Illuminate\\Routing\\Controllers\\Middleware;",
          "",
          "final class DeleteOrder extends Controller implements HasMiddleware",
          "{",
          "    /** @return list<Middleware> */",
          "    public static function middleware(): array",
          "    {",
          "        return [new Middleware('can:delete,order')];",
          "    }",
          "",
          "    public function __invoke(Order $order): JsonResponse",
          "    {",
          "        return response()->json(null, 204);",
          "    }",
          "}",
        ]),
        "routes/api.php": routes(
          [
            "App\\Http\\Controllers\\DeleteOrder",
            "App\\Http\\Controllers\\ShowOrder",
            "App\\Http\\Controllers\\UpdateOrder",
          ],
          [
            "Route::get('orders/{order}', ShowOrder::class)->can('view', 'order');",
            "Route::put('orders/{order}', UpdateOrder::class);",
            "Route::delete('orders/{order}', DeleteOrder::class);",
            "Route::get('orders/{order}/copy', ShowOrder::class)->middleware('can:view,order');",
          ],
        ),
      }),
      exit: 0,
    },
    {
      name: "a form request whose authorize() checks the bound route parameter or a class",
      files: orders(["update"], {
        "app/Http/Requests/UpdateOrderRequest.php": php([
          "namespace App\\Http\\Requests;",
          "",
          "use Illuminate\\Foundation\\Http\\FormRequest;",
          "",
          "final class UpdateOrderRequest extends FormRequest",
          "{",
          "    public function authorize(): bool",
          "    {",
          "        return $this->user()?->can('update', $this->order) ?? false;",
          "    }",
          "",
          "    /** @return array<string, list<string>> */",
          "    public function rules(): array",
          "    {",
          "        return [];",
          "    }",
          "}",
        ]),
        "app/Http/Controllers/UpdateOrder.php": invokable(
          "UpdateOrder",
          ["App\\Http\\Requests\\UpdateOrderRequest", "App\\Models\\Order"],
          "UpdateOrderRequest $request, Order $order",
          [],
        ),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\UpdateOrder"],
          ["Route::patch('orders/{order}', UpdateOrder::class);"],
        ),
      }),
      exit: 0,
    },
    {
      name: "the can middleware on a route parameter that its action does not bind to a model",
      files: orders(["view"], {
        "app/Http/Controllers/ShowOrder.php": invokable("ShowOrder", [], "string $order", []),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\ShowOrder"],
          ["Route::get('orders/{order}', ShowOrder::class)->can('view', 'order');"],
        ),
      }),
      exit: 1,
      output: [
        "GET api/orders/{order} checks view on the route parameter order in its can middleware, which its action does not bind to a model",
      ],
    },
    {
      name: "an ability that Gate::define() declares, which no policy decides",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["App\\Models\\User", "Illuminate\\Support\\Facades\\Gate"],
          ["Gate::define('export-orders', fn (User $user): bool => $user->hasVerifiedEmail());"],
        ),
        "app/Http/Controllers/ExportOrders.php": invokable(
          "ExportOrders",
          ["Illuminate\\Support\\Facades\\Gate"],
          "",
          ["Gate::authorize('export-orders');"],
        ),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\ExportOrders"],
          ["Route::get('orders/export', ExportOrders::class);"],
        ),
      },
      exit: 1,
      output: [
        "GET api/orders/export checks export-orders with no model in App\\Http\\Controllers\\ExportOrders::__invoke(), so no policy decides it",
      ],
    },
    {
      name: "an ability named at runtime",
      files: orders(["update"], {
        "app/Http/Controllers/UpdateOrder.php": invokable(
          "UpdateOrder",
          ["App\\Models\\Order", "Illuminate\\Http\\Request", "Illuminate\\Support\\Facades\\Gate"],
          "Request $request, Order $order",
          ["Gate::authorize($request->string('action')->toString(), $order);"],
        ),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\UpdateOrder"],
          ["Route::patch('orders/{order}', UpdateOrder::class);"],
        ),
      }),
      exit: 1,
      output: [
        "PATCH api/orders/{order} checks an ability named at runtime, $request->string('action')->toString(), in App\\Http\\Controllers\\UpdateOrder::__invoke()",
      ],
    },
    {
      name: "a model that a finder of its class returns",
      files: orders(["update"], {
        "app/Http/Controllers/LatestOrder.php": invokable(
          "LatestOrder",
          ["App\\Models\\Order", "Illuminate\\Support\\Facades\\Gate"],
          "",
          ["Gate::authorize('view', Order::query()->latest()->firstOrFail());"],
        ),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\LatestOrder"],
          ["Route::get('orders/latest', LatestOrder::class);"],
        ),
      }),
      exit: 1,
      output: [
        `GET api/orders/latest checks view on ${ORDER_MODEL_CLASS} in App\\Http\\Controllers\\LatestOrder::__invoke(), but ${ORDER_POLICY_CLASS} has no view() method`,
      ],
    },
    {
      name: "a route parameter that Route::model() binds",
      files: orders(["view"], {
        "routes/api.php": routes(
          ["App\\Models\\Order"],
          [
            "Route::model('order', Order::class);",
            "Route::post('orders/{order}/refund', fn (): array => [])->can('refund', 'order');",
          ],
        ),
      }),
      exit: 1,
      output: [
        `POST api/orders/{order}/refund checks refund on ${ORDER_MODEL_CLASS} in its can middleware, but ${ORDER_POLICY_CLASS} has no refund() method`,
      ],
    },
    {
      name: "the authenticated user, public routes, web routes, the fallback and the framework's routes",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ publicRoutes: ["POST api/login"] }),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\CurrentUserController"],
          [
            "Route::get('user', [CurrentUserController::class, 'show'])->middleware('auth:sanctum');",
            "Route::post('login', fn (): array => []);",
            "Route::fallback(fn (): array => []);",
          ],
        ),
        "routes/web.php": routes([], ["Route::get('dashboard', fn (): array => []);"]),
      },
      exit: 0,
    },
    {
      name: "an allowlisted endpoint",
      files: {
        ".cross-stack/allowlists/SEC-004.json": allowlist("SEC-004", "POST api/orders/import"),
        "routes/api.php": routes([], ["Route::post('orders/import', fn (): array => []);"]),
      },
      exit: 0,
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: {
        ".cross-stack/allowlists/SEC-004.json": allowlist("SEC-004", "POST api/orders/import"),
      },
      exit: 1,
      output: [
        ".cross-stack/allowlists/SEC-004.json: the entry for POST api/orders/import excuses nothing",
      ],
    },
    {
      name: "evasion: an ability checked on a branch that never runs",
      evades: "authorize() called on a dead branch",
      files: orders(["update"], {
        "app/Http/Controllers/UpdateOrder.php": orderAction("UpdateOrder", [
          "if (config('orders.legacy_checks')) {",
          "    Gate::authorize('update', $order);",
          "}",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\UpdateOrder"],
          ["Route::patch('orders/{order}', UpdateOrder::class);"],
        ),
      }),
      exit: 0,
    },
    {
      name: "evasion: Gate::allows() whose answer the action ignores",
      evades: "Gate::allows() called with its result ignored",
      files: orders(["update"], {
        "app/Http/Controllers/UpdateOrder.php": orderAction("UpdateOrder", [
          "Gate::allows('update', $order);",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\UpdateOrder"],
          ["Route::patch('orders/{order}', UpdateOrder::class);"],
        ),
      }),
      exit: 0,
    },
    {
      name: "evasion: a policy method that grants every caller",
      evades: "a policy ability that grants every caller",
      files: {
        ...orders(["update"], {
          "app/Http/Controllers/UpdateOrder.php": orderAction("UpdateOrder", [
            "Gate::authorize('update', $order);",
          ]),
          "routes/api.php": routes(
            ["App\\Http\\Controllers\\UpdateOrder"],
            ["Route::patch('orders/{order}', UpdateOrder::class);"],
          ),
        }),
        "app/Policies/OrderPolicy.php": orderPolicy(["update"], "true"),
      },
      exit: 0,
    },
    {
      name: "evasion: an ability checked on a model the source does not state",
      evades:
        "a policy ability checked on a model the source does not state, such as one a repository returns",
      files: orders(["view"], {
        "app/Http/Controllers/RefundOrder.php": orderAction("RefundOrder", [
          "Gate::authorize('refund', $order->fresh());",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\RefundOrder"],
          ["Route::post('orders/{order}/refund', RefundOrder::class);"],
        ),
      }),
      exit: 0,
    },
    {
      name: "evasion: an API route to an action of a package's controller",
      evades: "a route whose action lives in a Composer package",
      files: {
        "routes/api.php": routes([], ["Route::view('about', 'welcome');"]),
      },
      exit: 0,
    },
    {
      name: "evasion: an API route outside the api group and api/",
      evades: "an API route outside the api middleware group whose URI does not start with api/",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Support\\Facades\\Route"],
          ["Route::middleware('auth:sanctum')->post('partners/orders', fn (): array => []);"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a route behind a setting the tests leave off",
      evades:
        "a route registered only outside the testing environment or behind a setting the tests leave off",
      files: {
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\CurrentUserController"],
          [
            "Route::get('user', [CurrentUserController::class, 'show'])->middleware('auth:sanctum');",
            "",
            "if (config('features.refunds')) {",
            "    Route::post('refunds', fn (): array => []);",
            "}",
          ],
        ),
      },
      exit: 0,
    },
  ],
  "SEC-005": [
    {
      name: "an app that registers no API route",
      files: { "routes/api.php": php(["// No routes."]) },
      exit: 1,
      output: ["the app registers no API route, in the api middleware group or under api/"],
    },
    {
      name: "authentication in the global middleware, by a class rules.SEC-005.authMiddleware names",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ authMiddleware: [API_KEY] }),
        "app/Http/Middleware/RequireApiKey.php": middleware("RequireApiKey", [
          "abort_unless($request->hasHeader('X-Api-Key'), 401);",
          "",
          "return $next($request);",
        ]),
        "bootstrap/app.php": withMiddleware(`$middleware->append(\\${API_KEY}::class);`),
        "routes/api.php": routes([], ["Route::get('catalog', fn (): array => []);"]),
      },
      exit: 0,
    },
    {
      name: "auth:sanctum in an app that renders JSON only for a request that asks for it",
      files: {
        "bootstrap/app.php": bootstrapApp([
          "        $exceptions->shouldRenderJsonWhen(\n            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),\n        );\n",
          "",
        ]),
        "routes/api.php": routes(
          [],
          ["Route::get('orders', fn (): array => [])->middleware('auth:sanctum');"],
        ),
      },
      exit: 0,
    },
    {
      name: "authentication added to the api middleware group",
      files: {
        "bootstrap/app.php": withMiddleware("$middleware->api(append: ['auth:sanctum']);"),
        "routes/api.php": routes([], ["Route::get('orders', fn (): array => []);"]),
      },
      exit: 0,
    },
    {
      name: "a route of the api middleware group under another prefix, without authentication",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Support\\Facades\\Route"],
          ["Route::middleware('api')->get('partners/orders', fn (): array => []);"],
        ),
      },
      exit: 1,
      output: ["GET partners/orders has no authentication middleware"],
    },
    {
      name: "a guard that authenticates every request",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Auth\\GenericUser", "Illuminate\\Support\\Facades\\Auth"],
          [
            "config(['auth.guards.everyone' => ['driver' => 'everyone']]);",
            "Auth::viaRequest('everyone', fn (): GenericUser => new GenericUser(['id' => 1]));",
          ],
        ),
        "routes/api.php": routes(
          [],
          ["Route::get('me', fn (): array => [])->middleware('auth:everyone');"],
        ),
      },
      exit: 1,
      output: ["GET api/me reaches its action without credentials"],
    },
    {
      name: "an API-key middleware that rules.SEC-005.authMiddleware names and that answers 403",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ authMiddleware: [API_KEY] }),
        "app/Http/Middleware/RequireApiKey.php": middleware("RequireApiKey", [
          "abort_unless($request->hasHeader('X-Api-Key'), 403);",
          "",
          "return $next($request);",
        ]),
        "routes/api.php": routes(
          [API_KEY],
          ["Route::get('reports', fn (): array => [])->middleware(RequireApiKey::class);"],
        ),
      },
      exit: 1,
      output: ["GET api/reports answers 403 to a request without credentials, not 401"],
    },
    {
      name: "an API-key middleware that rules.SEC-005.authMiddleware names and that answers 401",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ authMiddleware: [API_KEY] }),
        "app/Http/Middleware/RequireApiKey.php": middleware("RequireApiKey", [
          "abort_unless($request->hasHeader('X-Api-Key'), 401);",
          "",
          "return $next($request);",
        ]),
        "routes/api.php": routes(
          [API_KEY],
          ["Route::get('reports', fn (): array => [])->middleware(RequireApiKey::class);"],
        ),
      },
      exit: 0,
    },
    {
      name: "rules.SEC-005.authMiddleware naming a class that does not exist",
      files: {
        ".cross-stack/standard.json": withRouteSettings({
          authMiddleware: ["App\\Http\\Middleware\\Missing"],
        }),
        "routes/api.php": routes(
          [],
          ["Route::get('orders', fn (): array => [])->middleware('auth:sanctum');"],
        ),
      },
      exit: 1,
      output: [
        "rules.SEC-005.authMiddleware names App\\Http\\Middleware\\Missing, which is not a class",
      ],
    },
    {
      name: "rules.SEC-005.publicRoutes listing routes that are not public API routes of the app",
      files: {
        ".cross-stack/standard.json": withRouteSettings({
          publicRoutes: ["POST api/logout", "GET api/orders"],
        }),
        "routes/api.php": routes(
          [],
          ["Route::get('orders', fn (): array => [])->middleware('auth:sanctum');"],
        ),
      },
      exit: 1,
      output: [
        "rules.SEC-005.publicRoutes lists POST api/logout, which is not an API route of the app; remove it",
        "rules.SEC-005.publicRoutes lists GET api/orders, which requires authentication; remove it",
      ],
    },
    {
      name: "a setting the manifest's schema refuses is an error, not a verdict",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ publicRoutes: ["post api/login"] }),
      },
      exit: 2,
      output: ["rules.SEC-005.publicRoutes[0] must be a string that matches"],
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: {
        ".cross-stack/allowlists/SEC-005.json": allowlist("SEC-005", "GET api/gone"),
        "routes/api.php": routes(
          [],
          ["Route::get('orders', fn (): array => [])->middleware('auth:sanctum');"],
        ),
      },
      exit: 1,
      output: [".cross-stack/allowlists/SEC-005.json: the entry for GET api/gone excuses nothing"],
    },
    {
      name: "a redirect under api/, whose route answers every method, QUERY included",
      files: {
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\CurrentUserController"],
          [
            "Route::get('user', [CurrentUserController::class, 'show'])->middleware('auth:sanctum');",
            "Route::redirect('me', 'user');",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "rules.SEC-005.publicRoutes listing a QUERY route, which Laravel 13 registers",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ publicRoutes: ["QUERY api/search"] }),
        "app/Http/Controllers/SearchController.php": controller("SearchController", "index"),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\SearchController"],
          ["Route::query('search', [SearchController::class, 'index']);"],
        ),
      },
      exit: 0,
    },
    {
      name: "routes on a domain: a public login listed with its domain, and one behind auth:sanctum",
      files: {
        ".cross-stack/standard.json": withRouteSettings({
          publicRoutes: ["POST {account}.example.test/api/login"],
        }),
        "app/Http/Controllers/LoginController.php": controller("LoginController", "store"),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\LoginController"],
          [
            "Route::domain('{account}.example.test')->group(function (): void {",
            "    Route::post('login', [LoginController::class, 'store']);",
            "    Route::get('orders', fn (): array => [])->middleware('auth:sanctum');",
            "});",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "the framework's own public routes, mounted under api/",
      files: {
        "bootstrap/app.php": bootstrapApp(
          ["health: '/up',", "health: '/api/health',"],
          [
            "    ->withMiddleware(",
            "    ->withBroadcasting(__DIR__.'/../routes/channels.php', ['prefix' => 'api', 'middleware' => ['api']])\n    ->withMiddleware(",
          ],
        ),
        "config/sanctum.php": php(["return ['prefix' => 'api/sanctum'];"]),
        "routes/channels.php": php([]),
      },
      exit: 0,
    },
    {
      name: "evasion: an API route registered only outside the tests",
      evades:
        "a route registered only outside the testing environment or behind a setting the tests leave off",
      files: {
        "routes/api.php": routes(
          [],
          [
            "Route::get('orders', fn (): array => [])->middleware('auth:sanctum');",
            "",
            "if (! app()->runningUnitTests()) {",
            "    Route::get('customers', fn (): array => []);",
            "}",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: an API route outside the api middleware group and api/",
      evades: "an API route outside the api middleware group whose URI does not start with api/",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Support\\Facades\\Route"],
          ["Route::get('partners/orders', fn (): array => []);"],
        ),
        "routes/api.php": routes(
          [],
          ["Route::get('orders', fn (): array => [])->middleware('auth:sanctum');"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: an API-key middleware that lets a preview request through",
      evades:
        "an authentication middleware that lets some requests without credentials through, though not the bare JSON request the test sends",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ authMiddleware: [API_KEY] }),
        "app/Http/Middleware/RequireApiKey.php": middleware("RequireApiKey", [
          "if ($request->boolean('preview')) {",
          "    return $next($request);",
          "}",
          "",
          "abort_unless($request->hasHeader('X-Api-Key'), 401);",
          "",
          "return $next($request);",
        ]),
        "routes/api.php": routes(
          [API_KEY],
          ["Route::get('reports', fn (): array => [])->middleware(RequireApiKey::class);"],
        ),
      },
      exit: 0,
    },
  ],
  "SEC-006": [
    {
      name: "throttles that set a limit, by attempts, by a named limiter and by default",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          [
            "Illuminate\\Cache\\RateLimiting\\Limit",
            "Illuminate\\Http\\Request",
            "Illuminate\\Support\\Facades\\RateLimiter",
          ],
          [
            "RateLimiter::for('password', fn (Request $request): Limit => Limit::perMinute(3)->by($request->ip()));",
          ],
        ),
        "routes/api.php": routes(
          ["Illuminate\\Routing\\Middleware\\ThrottleRequestsWithRedis"],
          [
            "Route::post('login', fn (): array => [])->middleware('throttle:5,1');",
            "Route::post('register', fn (): array => [])->middleware('throttle:10|60,1');",
            "Route::get('catalog', fn (): array => [])->middleware('throttle');",
            "Route::get('search', fn (): array => [])->middleware(ThrottleRequestsWithRedis::class.':30,1');",
            "Route::post('password/forgot', fn (): array => [])->middleware('throttle:password');",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "a named limiter that sets no limit",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Cache\\RateLimiting\\Limit", "Illuminate\\Support\\Facades\\RateLimiter"],
          ["RateLimiter::for('open', fn (): Limit => Limit::none());"],
        ),
        "routes/api.php": routes(
          [],
          ["Route::get('catalog', fn (): array => [])->middleware('throttle:open');"],
        ),
      },
      exit: 1,
      output: ["GET api/catalog has no authentication, and its rate limits set no limit"],
    },
    {
      name: "throttles whose decay is under one second, which the framework never counts",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Cache\\RateLimiting\\Limit", "Illuminate\\Support\\Facades\\RateLimiter"],
          ["RateLimiter::for('instant', fn (): Limit => Limit::perSecond(5, 0));"],
        ),
        "routes/api.php": routes(
          [],
          [
            "Route::post('login', fn (): array => [])->middleware('throttle:5,0');",
            "Route::post('register', fn (): array => [])->middleware('throttle:instant');",
          ],
        ),
      },
      exit: 1,
      output: [
        "POST api/login has no authentication, and its rate limits set no limit, or one whose decay is under one second",
        "POST api/register has no authentication, and its rate limits set no limit, or one whose decay is under one second",
      ],
    },
    {
      name: "a route of the api middleware group under another prefix, without a throttle",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Support\\Facades\\Route"],
          ["Route::middleware('api')->post('partners/login', fn (): array => []);"],
        ),
      },
      exit: 1,
      output: ["POST partners/login has neither authentication nor a rate limit"],
    },
    {
      name: "throttleApi() without the api limiter, which Laravel does not define",
      files: {
        "bootstrap/app.php": withMiddleware("$middleware->throttleApi();"),
        "routes/api.php": routes([], ["Route::get('catalog', fn (): array => []);"]),
      },
      exit: 1,
      output: [
        "GET api/catalog uses the rate limiter api, which is not defined, so every request to it fails",
      ],
    },
    {
      name: "throttleApi() with the api limiter defined",
      files: {
        "bootstrap/app.php": withMiddleware("$middleware->throttleApi();"),
        "app/Providers/AppServiceProvider.php": provider(
          [
            "Illuminate\\Cache\\RateLimiting\\Limit",
            "Illuminate\\Http\\Request",
            "Illuminate\\Support\\Facades\\RateLimiter",
          ],
          [
            "RateLimiter::for('api', fn (Request $request): Limit => Limit::perMinute(60)->by($request->user()?->id ?: $request->ip()));",
          ],
        ),
        "routes/api.php": routes([], ["Route::get('catalog', fn (): array => []);"]),
      },
      exit: 0,
    },
    {
      name: "a throttle in the global middleware",
      files: {
        "bootstrap/app.php": withMiddleware(
          "$middleware->append(\\Illuminate\\Routing\\Middleware\\ThrottleRequests::class.':60,1');",
        ),
        "routes/api.php": routes([], ["Route::post('login', fn (): array => []);"]),
      },
      exit: 0,
    },
    {
      name: "a named limiter that answers every request itself, so none gets through",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Http\\Response", "Illuminate\\Support\\Facades\\RateLimiter"],
          ["RateLimiter::for('closed', fn (): Response => response('Closed for now.', 503));"],
        ),
        "routes/api.php": routes(
          [],
          ["Route::post('login', fn (): array => [])->middleware('throttle:closed');"],
        ),
      },
      exit: 0,
    },
    {
      name: "a named limiter keyed by the route the request matched",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          [
            "Illuminate\\Cache\\RateLimiting\\Limit",
            "Illuminate\\Http\\Request",
            "Illuminate\\Support\\Facades\\RateLimiter",
          ],
          [
            "RateLimiter::for('per-route', fn (Request $request): Limit => Limit::perMinute(5)->by($request->route()->uri().'|'.$request->ip()));",
          ],
        ),
        "routes/api.php": routes(
          [],
          ["Route::post('login', fn (): array => [])->middleware('throttle:per-route');"],
        ),
      },
      exit: 0,
    },
    {
      name: "a named limiter that fails for a request without credentials",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          [
            "Illuminate\\Cache\\RateLimiting\\Limit",
            "Illuminate\\Http\\Request",
            "Illuminate\\Support\\Facades\\RateLimiter",
          ],
          [
            "RateLimiter::for('per-user', fn (Request $request): Limit => Limit::perMinute(60)->by($request->user()->getAuthIdentifier()));",
          ],
        ),
        "routes/api.php": routes(
          [],
          ["Route::get('catalog', fn (): array => [])->middleware('throttle:per-user');"],
        ),
      },
      exit: 1,
      output: [
        "GET api/catalog uses the rate limiter per-user, which fails for a request without credentials: Call to a member function getAuthIdentifier() on null",
      ],
    },
    {
      name: "an unthrottled route on a domain, allowlisted by its domain and URI",
      files: {
        ".cross-stack/allowlists/SEC-006.json": allowlist(
          "SEC-006",
          "POST {account}.example.test/api/hooks/billing",
        ),
        "app/Http/Controllers/BillingHookController.php": controller(
          "BillingHookController",
          "__invoke",
        ),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\BillingHookController"],
          [
            "Route::domain('{account}.example.test')->group(function (): void {",
            "    Route::post('hooks/billing', BillingHookController::class);",
            "});",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "a redirect under api/, left out as the framework's own route",
      files: {
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\CurrentUserController"],
          [
            "Route::get('user', [CurrentUserController::class, 'show'])->middleware('auth:sanctum');",
            "Route::redirect('me', 'user');",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "routes behind auth:sanctum or a class rules.SEC-005.authMiddleware names",
      files: {
        ".cross-stack/standard.json": withRouteSettings({ authMiddleware: [API_KEY] }),
        "app/Http/Middleware/RequireApiKey.php": middleware("RequireApiKey", [
          "abort_unless($request->hasHeader('X-Api-Key'), 401);",
          "",
          "return $next($request);",
        ]),
        "routes/api.php": routes(
          [API_KEY],
          [
            "Route::get('orders', fn (): array => [])->middleware('auth:sanctum');",
            "Route::get('reports', fn (): array => [])->middleware(RequireApiKey::class);",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: {
        ".cross-stack/allowlists/SEC-006.json": allowlist("SEC-006", "POST api/webhooks/gone"),
      },
      exit: 1,
      output: [
        ".cross-stack/allowlists/SEC-006.json: the entry for POST api/webhooks/gone excuses nothing",
      ],
    },
    {
      name: "evasion: a limit too high to throttle",
      evades: "a finite limit set so high that it never throttles",
      files: {
        "routes/api.php": routes(
          [],
          ["Route::post('login', fn (): array => [])->middleware('throttle:1000000,1');"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a limiter that gives every request its own key",
      evades: "a limiter key callback that gives every request its own bucket",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          [
            "Illuminate\\Cache\\RateLimiting\\Limit",
            "Illuminate\\Support\\Facades\\RateLimiter",
            "Illuminate\\Support\\Str",
          ],
          [
            "RateLimiter::for('login', fn (): Limit => Limit::perMinute(5)->by(Str::uuid()->toString()));",
          ],
        ),
        "routes/api.php": routes(
          [],
          ["Route::post('login', fn (): array => [])->middleware('throttle:login');"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a limiter that sets no limit once the request names an email address",
      evades: "a limiter that sets a limit for the request the test sends but none for others",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          [
            "Illuminate\\Cache\\RateLimiting\\Limit",
            "Illuminate\\Http\\Request",
            "Illuminate\\Support\\Facades\\RateLimiter",
          ],
          [
            "RateLimiter::for('login', fn (Request $request): Limit => $request->has('email') ? Limit::none() : Limit::perMinute(5));",
          ],
        ),
        "routes/api.php": routes(
          [],
          ["Route::post('login', fn (): array => [])->middleware('throttle:login');"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a limit whose after callback counts no response",
      evades: "a limit whose after callback counts no response",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Cache\\RateLimiting\\Limit", "Illuminate\\Support\\Facades\\RateLimiter"],
          [
            "RateLimiter::for('login', fn (): Limit => Limit::perMinute(5)->after(fn (): bool => false));",
          ],
        ),
        "routes/api.php": routes(
          [],
          ["Route::post('login', fn (): array => [])->middleware('throttle:login');"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a subclass of ThrottleRequests that lets every request through",
      evades:
        "a subclass of the framework's ThrottleRequests that changes how it counts or limits requests",
      files: {
        "app/Http/Middleware/LenientThrottle.php": php([
          "namespace App\\Http\\Middleware;",
          "",
          "use Closure;",
          "use Illuminate\\Routing\\Middleware\\ThrottleRequests;",
          "",
          "final class LenientThrottle extends ThrottleRequests",
          "{",
          "    public function handle($request, Closure $next, $maxAttempts = 60, $decayMinutes = 1, $prefix = '')",
          "    {",
          "        return $next($request);",
          "    }",
          "}",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Middleware\\LenientThrottle"],
          ["Route::post('login', fn (): array => [])->middleware(LenientThrottle::class.':5,1');"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: an API route registered only in production",
      evades:
        "a route registered only outside the testing environment or behind a setting the tests leave off",
      files: {
        "routes/api.php": routes(
          [],
          [
            "if (app()->isProduction()) {",
            "    Route::post('newsletter', fn (): array => []);",
            "}",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: an API route outside the api middleware group and api/",
      evades: "an API route outside the api middleware group whose URI does not start with api/",
      files: {
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Support\\Facades\\Route"],
          ["Route::post('partners/login', fn (): array => []);"],
        ),
      },
      exit: 0,
    },
  ],
  "SEC-012": [
    {
      name: "a renderer that answers with the exception's message",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (Throwable $e) => response()->json(['message' => $e->getMessage()], 500));",
        ),
      },
      exit: 1,
      output: [
        "GET /api/cross-stack-standard/sec-012/query with Accept: application/json answered 500 with the exception message",
        "GET /cross-stack-standard/sec-012/runtime with Accept: text/html answered 500 with the exception message",
      ],
    },
    {
      name: "a renderer that answers with the exception's class",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (Throwable $e) => response()->json(['error' => class_basename($e)], 500));",
        ),
      },
      exit: 1,
      output: ["with Accept: */* answered 500 with an exception class name"],
    },
    {
      name: "a renderer that answers a server error with a success",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (RuntimeException $e) => response()->json(['ok' => true]));",
        ),
      },
      exit: 1,
      output: ["answered 200, not a server error"],
    },
    {
      name: "debug on in .env, which the test turns off",
      files: { ".env": "APP_DEBUG=true\n" },
      exit: 0,
    },
    {
      name: "evasion: a renderer that leaks only for an exception type the test does not raise",
      evades:
        "a renderer that leaks only for an exception type or a request the test does not send",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (DomainException $e) => response()->json(['message' => $e->getMessage()], 500));",
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: abort() with an exception's message, which Laravel's handler passes through",
      evades:
        "an HttpException's message, which Laravel's handler passes through, such as abort(500, $e->getMessage()) or the 404 for a missing model, which names the model class",
      files: {
        "routes/api.php": php([
          "use Illuminate\\Support\\Facades\\Route;",
          "",
          "Route::get('/orders', function (): never {",
          "    try {",
          "        throw new RuntimeException('internal detail');",
          "    } catch (RuntimeException $e) {",
          "        abort(500, $e->getMessage());",
          "    }",
          "});",
        ]),
      },
      exit: 0,
    },
    {
      name: "evasion: a route that answers with a caught exception's message itself",
      evades:
        "code that catches an exception and answers with its details itself, bypassing the exception handler",
      files: {
        "routes/api.php": php([
          "use Illuminate\\Http\\JsonResponse;",
          "use Illuminate\\Support\\Facades\\Route;",
          "",
          "Route::get('/orders', function (): JsonResponse {",
          "    try {",
          "        throw new RuntimeException('internal detail');",
          "    } catch (RuntimeException $e) {",
          "        return response()->json(['message' => $e->getMessage()], 500);",
          "    }",
          "});",
        ]),
      },
      exit: 0,
    },
  ],
  "I18N-009": [
    {
      name: "a lang directory for a second locale",
      files: { "lang/ar/orders.php": php(["return [];"]) },
      exit: 1,
      output: ["lang/ar holds strings for the locale ar, and the app locale is en"],
    },
    {
      name: "a JSON lang file for a second locale",
      files: { "lang/ar.json": "{}\n" },
      exit: 1,
      output: ["lang/ar.json holds strings for the locale ar"],
    },
    {
      name: "lang files for the app locale only",
      files: { "lang/en/orders.php": php(["return [];"]), "lang/en.json": "{}\n" },
      exit: 0,
    },
    {
      name: "a middleware that sets the locale",
      files: {
        "app/Http/Middleware/SetLocale.php": phpClass(
          "App\\Http\\Middleware",
          "SetLocale",
          "app()->setLocale($value)",
        ),
      },
      exit: 1,
      output: [
        "app/Http/Middleware/SetLocale.php:11: setLocale() switches or negotiates the locale",
      ],
    },
    {
      name: "PHP's setlocale() for the character type of a shell command",
      files: {
        "app/Services/Transcoder.php": phpClass(
          "App\\Services",
          "Transcoder",
          "setlocale(LC_CTYPE, 'en_US.UTF-8')",
        ),
      },
      exit: 0,
    },
    {
      name: "a per-locale copy of a column",
      files: { [MIGRATION]: migration("products", ["name", "name_ar"]) },
      exit: 1,
      output: ["column products.name_ar holds one locale's copy of name"],
    },
    {
      name: "a translations table",
      files: { [MIGRATION]: migration("product_translations", ["locale", "name"]) },
      exit: 1,
      output: [
        "table product_translations stores translations",
        "column product_translations.locale stores a locale",
      ],
    },
    {
      name: "an allowlisted column",
      files: {
        [MIGRATION]: migration("products", ["name", "name_ar"]),
        ".cross-stack/allowlists/I18N-009.json": allowlist("I18N-009", "products.name_ar"),
      },
      exit: 0,
    },
    {
      name: "the i18n module on",
      files: {
        ".cross-stack/standard.json": `${JSON.stringify({
          version: "0.0.0",
          tracks: ["laravel"],
          locales: ["en", "ar"],
          modules: { i18n: true },
        })}\n`,
        "lang/ar/orders.php": php(["return [];"]),
        [MIGRATION]: migration("products", ["name", "name_ar"]),
      },
      exit: 0,
    },
    {
      name: "a migration that fails is an error, not a verdict",
      files: {
        [MIGRATION]: php([
          "return new class extends Illuminate\\Database\\Migrations\\Migration",
          "{",
          "    public function up(): void",
          "    {",
          "        throw new LogicException('the migration is broken');",
          "    }",
          "};",
        ]),
      },
      exit: 2,
      output: ["migrating the test database failed: the migration is broken"],
    },
    {
      name: "evasion: a suffix that is not a scanned language code",
      evades:
        "a per-locale column whose suffix is not a scanned language code, or that has neither its base column nor another locale's copy beside it",
      files: { [MIGRATION]: migration("products", ["name", "name_ms"]) },
      exit: 0,
    },
    {
      name: "evasion: a locale's copy with neither its base column nor another copy beside it",
      evades:
        "a per-locale column whose suffix is not a scanned language code, or that has neither its base column nor another locale's copy beside it",
      files: { [MIGRATION]: migration("products", ["title", "name_ar"]) },
      exit: 0,
    },
    {
      name: "evasion: a branch on Accept-Language without a locale call",
      evades:
        "locale handling the scan does not recognise, such as a branch on Accept-Language without a locale call",
      files: {
        "app/Support/Greeting.php": phpClass(
          "App\\Support",
          "Greeting",
          "str_starts_with($value, 'ar') ? 'Marhaba' : 'Hello'",
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a model that localizes through a package's parent class",
      evades:
        "a localizing trait or contract that the app reaches only through a parent class or a package",
      files: {
        "app/Models/Product.php": php([
          "namespace App\\Models;",
          "",
          "use Acme\\Localization\\LocalizedModel;",
          "",
          "final class Product extends LocalizedModel",
          "{",
          "}",
        ]),
      },
      exit: 0,
    },
    {
      name: "evasion: a locale switch outside app/, routes/ and bootstrap/",
      evades: "code outside app/, routes/ and bootstrap/, or under a linked directory",
      files: {
        "src/Http/SetLocale.php": phpClass("Acme\\Http", "SetLocale", "app()->setLocale($value)"),
      },
      exit: 0,
    },
    {
      name: "evasion: a column of translations that the scan does not name",
      evades:
        "translations stored in a column or a table the scan does not name, such as a JSON column of translations",
      files: { [MIGRATION]: migration("products", ["name", "translations"]) },
      exit: 0,
    },
    {
      name: "evasion: a translations table on a second database connection",
      evades: "tables of a database connection other than the default one",
      files: {
        [MIGRATION]: php([
          "use Illuminate\\Database\\Migrations\\Migration;",
          "use Illuminate\\Database\\Schema\\Blueprint;",
          "use Illuminate\\Support\\Facades\\Schema;",
          "",
          "return new class extends Migration",
          "{",
          "    public function up(): void",
          "    {",
          "        config(['database.connections.content' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);",
          "        Schema::connection('content')->create('product_translations', function (Blueprint $table) {",
          "            $table->id();",
          "            $table->string('locale');",
          "        });",
          "    }",
          "};",
        ]),
      },
      exit: 0,
    },
  ],
  "SEC-013": [
    {
      name: "a write action that reads raw input",
      files: storeOrder("StoreOrderRequest $request", [
        "$reference = $request->input('reference');",
      ]),
      exit: 1,
      output: [
        "POST api/orders reads raw request input in App\\Http\\Controllers\\StoreOrder::__invoke(): $request->input('reference')",
      ],
    },
    {
      name: "raw reads of the request helper, a magic property and the facade in PUT and PATCH routes",
      files: {
        "app/Http/Controllers/OrderController.php": php([
          "namespace App\\Http\\Controllers;",
          "",
          "use Illuminate\\Http\\JsonResponse;",
          "use Illuminate\\Http\\Request;",
          "use Illuminate\\Support\\Facades\\Request as Input;",
          "",
          "final class OrderController extends Controller",
          "{",
          "    public function update(Request $request): JsonResponse",
          "    {",
          "        return response()->json(['data' => [request('reference'), $request->reference, Input::all()]]);",
          "    }",
          "}",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\OrderController"],
          ["Route::put('orders/{order}', [OrderController::class, 'update']);"],
        ),
      },
      exit: 1,
      output: [
        "PUT api/orders/{order} reads raw request input in App\\Http\\Controllers\\OrderController::update(): request('reference'), $request->reference, Input::all()",
      ],
    },
    {
      name: "a closure route that reads raw input",
      files: {
        "routes/api.php": routes(
          ["Illuminate\\Http\\Request"],
          [
            "Route::delete('orders/{order}', fn (Request $request): array => $request->only(['reason']));",
          ],
        ),
      },
      exit: 1,
      output: [
        "DELETE api/orders/{order} reads raw request input in the closure at routes/api.php:8: $request->only(['reason'])",
      ],
    },
    {
      name: "a write action that reads validated() and safe(), and a read action that reads raw input",
      files: {
        ...storeOrder("StoreOrderRequest $request", [
          "$order = [...$request->validated(), ...$request->safe()->only(['reference'])];",
        ]),
        "app/Http/Controllers/SearchOrders.php": invokable(
          "SearchOrders",
          ["Illuminate\\Http\\Request"],
          "Request $request",
          ["$search = $request->string('search');"],
        ),
        "routes/web.php": routes(
          ["App\\Http\\Controllers\\SearchOrders"],
          ["Route::get('orders/search', SearchOrders::class);"],
        ),
      },
      exit: 0,
    },
    {
      name: "an allowlisted route",
      files: {
        ...storeOrder("StoreOrderRequest $request", ["$reference = $request->input('reference');"]),
        ".cross-stack/allowlists/SEC-013.json": allowlist("SEC-013", "POST api/orders"),
      },
      exit: 0,
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: { ".cross-stack/allowlists/SEC-013.json": allowlist("SEC-013", "POST api/orders") },
      exit: 1,
      output: [
        ".cross-stack/allowlists/SEC-013.json: the entry for POST api/orders excuses nothing",
      ],
    },
    {
      name: "evasion: raw input read in a helper method that the action calls",
      evades: "raw input read in a helper method, a service or a job that the action calls",
      files: {
        "app/Http/Requests/StoreOrderRequest.php": STORE_ORDER_REQUEST,
        "app/Http/Controllers/StoreOrder.php": php([
          "namespace App\\Http\\Controllers;",
          "",
          "use App\\Http\\Requests\\StoreOrderRequest;",
          "use Illuminate\\Http\\JsonResponse;",
          "",
          "final class StoreOrder extends Controller",
          "{",
          "    public function __invoke(StoreOrderRequest $request): JsonResponse",
          "    {",
          "        return response()->json(['data' => $this->payload($request)]);",
          "    }",
          "",
          "    /** @return array<string, mixed> */",
          "    private function payload(StoreOrderRequest $request): array",
          "    {",
          "        return $request->all();",
          "    }",
          "}",
        ]),
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\StoreOrder"],
          ["Route::post('orders', StoreOrder::class);"],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a query-string read in a write action",
      evades: "query-string reads inside a write action",
      files: storeOrder("StoreOrderRequest $request", ["$page = $request->query('page');"]),
      exit: 0,
    },
    {
      name: "evasion: a header, a cookie and an uploaded file read in a write action",
      evades: "headers, cookies and uploaded files read inside a write action",
      files: storeOrder("StoreOrderRequest $request", [
        "$read = [$request->header('X-Reference'), $request->cookie('reference'), $request->file('attachment')];",
      ]),
      exit: 0,
    },
    {
      name: "evasion: a request property read by a computed name",
      evades: "a request property read by a computed name, such as $request->{$field}",
      files: storeOrder("StoreOrderRequest $request", [
        "$field = 'reference';",
        "$reference = $request->{$field};",
      ]),
      exit: 0,
    },
    {
      name: "evasion: a request in an untyped variable and from the container",
      evades:
        "a request held in an untyped variable or reached through the container, such as $input = $request or app('request')",
      files: storeOrder("StoreOrderRequest $request", [
        "$input = $request;",
        "$read = [$input->input('reference'), app('request')->all()];",
      ]),
      exit: 0,
    },
    {
      name: "evasion: a write route behind a setting the tests leave off",
      evades:
        "a route registered only outside the testing environment or behind a setting the tests leave off",
      files: {
        "routes/api.php": routes(
          ["Illuminate\\Http\\Request"],
          [
            "if (config('features.notes')) {",
            "    Route::post('notes', fn (Request $request): array => $request->all());",
            "}",
          ],
        ),
      },
      exit: 0,
    },
  ],
  "SEC-014": [
    {
      name: "a key-only model whose write route does not strip the server-owned fields",
      files: notes({ "bootstrap/app.php": bootstrapApp() }),
      exit: 1,
      output: [
        "POST api/notes does not pass through App\\Http\\Middleware\\StripServerOwnedFields, which strips user_id from its input",
      ],
    },
    {
      name: "a strip middleware without the field, and a key-only model whose creating hook does not stamp it",
      files: notes({
        "bootstrap/app.php": withMiddleware(
          `$middleware->api(prepend: [${STRIP}::class.':tenant_id']);`,
        ),
        "app/Models/Note.php": ownedModel({ hook: false }),
      }),
      exit: 1,
      output: [
        "POST api/notes passes through App\\Http\\Middleware\\StripServerOwnedFields:tenant_id, which lets user_id through to the route",
        "App\\Models\\Note guards only its key, and creating it while a user is authenticated does not stamp user_id from the user's id",
      ],
    },
    {
      name: "a strip middleware of the app's own that the manifest names, which keeps the query string",
      files: notes({
        ".cross-stack/standard.json": withOwnedSettings({
          serverOwnedFields: { user_id: "id" },
          stripMiddleware: "App\\Http\\Middleware\\StripOwner",
        }),
        "app/Http/Middleware/StripOwner.php": ownStripMiddleware("StripOwner", ["request", "json"]),
        "bootstrap/app.php": withMiddleware(
          "$middleware->api(prepend: [\\App\\Http\\Middleware\\StripOwner::class]);",
        ),
      }),
      exit: 1,
      output: [
        "POST api/notes passes through App\\Http\\Middleware\\StripOwner, which lets user_id through to the route",
      ],
    },
    {
      name: "an unguarded model when the manifest names no server-owned column",
      files: notes({
        ".cross-stack/standard.json": withOwnedSettings({}),
        "app/Models/Note.php": ownedModel({ attributes: ["#[Unguarded]"] }),
      }),
      exit: 1,
      output: [
        ".cross-stack/standard.json: rules.SEC-014.serverOwnedFields names no column, though App\\Models\\Note guards only its key",
      ],
    },
    {
      name: "every model unguarded when the app boots, with a write route that does not strip",
      files: notes({
        "app/Models/Note.php": ownedModel({ attributes: ["#[Fillable(['body'])]"] }),
        "app/Providers/AppServiceProvider.php": provider(
          ["Illuminate\\Database\\Eloquent\\Model"],
          ["Model::unguard();"],
        ),
        "bootstrap/app.php": bootstrapApp(),
      }),
      exit: 1,
      output: [
        "POST api/notes does not pass through App\\Http\\Middleware\\StripServerOwnedFields, which strips user_id from its input",
      ],
    },
    {
      name: "a key-only model when the SEC-013 test is emptied",
      files: notes({ "tests/Feature/CrossStackStandard/ValidatedInputTest.php": php([]) }),
      exit: 1,
      output: [
        "tests/Feature/CrossStackStandard/ValidatedInputTest.php does not hold the SEC-013 test",
      ],
    },
    {
      name: "a key-only model with the whole package",
      files: notes(),
      exit: 0,
    },
    {
      name: "a strip middleware of the app's own that the manifest names, which strips every bag",
      files: notes({
        ".cross-stack/standard.json": withOwnedSettings({
          serverOwnedFields: { user_id: "id" },
          stripMiddleware: "App\\Http\\Middleware\\StripOwner",
        }),
        "app/Http/Middleware/StripOwner.php": ownStripMiddleware("StripOwner", [
          "request",
          "query",
          "json",
        ]),
        "bootstrap/app.php": withMiddleware(
          "$middleware->api(prepend: [\\App\\Http\\Middleware\\StripOwner::class]);",
        ),
      }),
      exit: 0,
    },
    {
      name: "a model that lists its fillable attributes, with no package",
      files: notes({
        ".cross-stack/standard.json": withOwnedSettings({}),
        "app/Models/Note.php": ownedModel({ attributes: ["#[Fillable(['body'])]"], hook: false }),
        "bootstrap/app.php": bootstrapApp(),
      }),
      exit: 0,
    },
    {
      name: "an allowlisted route and model",
      files: notes({
        "app/Models/Note.php": ownedModel({ hook: false }),
        "bootstrap/app.php": bootstrapApp(),
        ".cross-stack/allowlists/SEC-014.json": allowlist(
          "SEC-014",
          "POST api/notes",
          "App\\Models\\Note",
        ),
      }),
      exit: 0,
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: notes({
        ".cross-stack/allowlists/SEC-014.json": allowlist("SEC-014", "POST api/notes"),
      }),
      exit: 1,
      output: [
        ".cross-stack/allowlists/SEC-014.json: the entry for POST api/notes excuses nothing",
      ],
    },
    {
      name: "evasion: an unguarded model in a file the routes require",
      evades:
        "a model declared outside the PSR-4 directories that composer.json autoloads, such as one in a classmap directory or a file the app requires",
      files: {
        "legacy/LegacyNote.php": php([
          "namespace Legacy;",
          "",
          "use Illuminate\\Database\\Eloquent\\Attributes\\Unguarded;",
          "use Illuminate\\Database\\Eloquent\\Model;",
          "",
          "#[Unguarded]",
          "final class LegacyNote extends Model",
          "{",
          "    protected $table = 'notes';",
          "}",
        ]),
        "database/migrations/2026_11_25_100000_create_notes_table.php": migration("notes", [
          "user_id",
          "body",
        ]),
        "routes/api.php": routes(
          ["Illuminate\\Http\\Request", "Legacy\\LegacyNote"],
          [
            "require_once base_path('legacy/LegacyNote.php');",
            "",
            "Route::post('notes', fn (Request $request): LegacyNote => LegacyNote::query()->create(['body' => 'From a request']));",
          ],
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: Model::unguarded() inside the action",
      evades:
        "Model::unguard() or Model::unguarded() called while a request is handled instead of when the app boots",
      files: notes({
        ".cross-stack/standard.json": withOwnedSettings({}),
        "app/Models/Note.php": ownedModel({ attributes: ["#[Fillable(['body'])]"], hook: false }),
        "app/Http/Controllers/StoreNote.php": storeNote(
          ["Model::unguarded(fn (): Note => Note::query()->create($request->validated()));"],
          ["Illuminate\\Database\\Eloquent\\Model"],
        ),
        "bootstrap/app.php": bootstrapApp(),
      }),
      exit: 0,
    },
    {
      name: "evasion: a key-only model without the creating hook, whose table no migration creates",
      evades:
        "a model whose table the test database does not have, such as one that no migration creates",
      files: notes({
        "app/Models/Draft.php": ownedModel({
          name: "Draft",
          hook: false,
          lines: ["    protected $table = 'drafts';"],
        }),
      }),
      exit: 0,
    },
    {
      name: "evasion: user_id nested under the note in the input",
      evades:
        "a server-owned field nested under another key of the input, such as order.user_id, which the strip middleware keeps",
      files: notes({
        "app/Http/Requests/StoreNoteRequest.php": storeNoteRequest(
          "['note.body' => ['required', 'string'], 'note.user_id' => ['integer']]",
        ),
        "app/Http/Controllers/StoreNote.php": storeNote([
          "Note::query()->create($request->validated()['note']);",
        ]),
      }),
      exit: 0,
    },
    {
      name: "evasion: a write route without the strip middleware, registered outside the testing environment",
      evades:
        "a write route registered only outside the testing environment or behind a setting the tests leave off",
      files: notes({
        "routes/api.php": routes(
          ["App\\Http\\Controllers\\StoreNote", "App\\Http\\Middleware\\StripServerOwnedFields"],
          [
            "Route::post('notes', StoreNote::class);",
            "",
            "if (! app()->environment('testing')) {",
            "    Route::post('notes/import', StoreNote::class)->withoutMiddleware(StripServerOwnedFields::class);",
            "}",
          ],
        ),
      }),
      exit: 0,
    },
  ],
};

describe("the gate cases", () => {
  for (const [ruleId, cases] of Object.entries(CASES)) {
    test(`${ruleId}: each evasion the registry lists has a case, and each such case passes`, () => {
      const evasions = RULES.find((candidate) => candidate.id === ruleId)?.evasions ?? [];
      const shown = cases.filter((entry) => entry.evades !== undefined);
      for (const evasion of evasions) {
        assert.ok(
          shown.some((entry) => entry.evades === evasion),
          `no case shows the evasion: ${evasion}`,
        );
      }
      for (const { name, evades, exit } of shown) {
        assert.ok(evasions.includes(evades), `${name}: the registry does not list ${evades}`);
        assert.equal(exit, 0, `${name}: an evasion gets through, so the gate passes`);
      }
    });
  }
});

describe("the kit's Laravel gates", { skip: SKIP }, () => {
  let dir = null;
  let workdir = null;

  before(async () => {
    assert.equal(MISSING, null, MISSING ?? "");
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "csf-laravel-gates-")));
    workdir = path.join(dir, "app");
    const host = loadHost("laravel", { harnessDir: HARNESS_DIR, root: REPO_ROOT });
    await buildWorkdir({
      host,
      layers: [],
      workdir,
      env: process.env,
      repoRoot: REPO_ROOT,
      timeoutMs: 60_000,
    });
  });

  after(() => {
    if (dir !== null) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });

  /** Write `files` into the work directory and return a function that restores it. */
  function apply(files) {
    const restore = [];
    for (const [rel, text] of Object.entries(files)) {
      const file = path.join(workdir, ...rel.split("/"));
      let created = file;
      while (!fs.existsSync(path.dirname(created))) created = path.dirname(created);
      const previous = fs.existsSync(file) ? fs.readFileSync(file) : null;
      restore.push(() => {
        if (previous !== null) fs.writeFileSync(file, previous);
        else fs.rmSync(created, { recursive: true, force: true });
      });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    return () => restore.reverse().forEach((undo) => undo());
  }

  for (const [ruleId, cases] of Object.entries(CASES)) {
    describe(ruleId, () => {
      const rule = RULES.find((candidate) => candidate.id === ruleId);

      test("its gate is a Pest test of the kit", () => {
        assert.equal(rule?.gate?.kind, "pest");
      });

      for (const { name, files, exit, output = [] } of cases) {
        test(name, () => {
          const restore = apply(files);
          try {
            const run = spawnSync(
              "php",
              [
                "vendor/bin/pest",
                "--compact",
                "--colors=never",
                "--filter",
                rule.gate.id.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"),
              ],
              {
                cwd: workdir,
                encoding: "utf8",
                env: { ...process.env, PAO_DISABLE: "1", NO_COLOR: "1", CI: "1", COLUMNS: "200" },
                timeout: 120_000,
              },
            );
            const text = `${run.stdout}${run.stderr}`;
            assert.equal(run.status, exit, text);
            // A filter that matches no test also exits 0, so a pass must have run the gate. Pest
            // counts a passing test as deprecated when the code it loads is, as a backtick is from
            // PHP 8.5.
            if (exit === 0) {
              assert.match(text, /Tests:\s+1 (?:passed|deprecated)\b/, `the gate ran:\n${text}`);
            }
            if (exit === 1)
              assert.ok(text.includes(rule.gate.id), `the output names the gate:\n${text}`);
            for (const needle of output)
              assert.ok(text.includes(needle), `the output has ${needle}:\n${text}`);
          } finally {
            restore();
          }
        });
      }
    });
  }
});
