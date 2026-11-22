<?php

declare(strict_types=1);

// Answers, as JSON, what the Laravel gate package reads from scratch projects, for
// laravel.test.mjs to compare with what the project tool reads from the same files. Standard
// input holds a list of requests, and each answer is in the same place in the printed list:
//
//   {"find": "<app directory>"}                 => {"root": "<the project root find() picks>"}
//   {"root": "<project root>", "modules": ["<module>", ...], "rule": "<RULE-ID>",
//    "today": "<YYYY-MM-DD>"}                    => {"modules": {"<module>": bool, ...},
//                                                   "allowlistsDir": "...", "matches": [...]}
//   {"root": "<project root>", "authentication": true, "today": "<YYYY-MM-DD>"}
//                                                => {"problems": [...]}, the API authentication
//                                                   gate's problems for an app with no routes
//
// A request the package refuses answers {"error": "<the ConfigurationError message>"}.

use CrossStackStandard\Laravel\Authentication;
use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\Manifest;

require dirname(__DIR__, 2).'/packages/laravel/vendor/autoload.php';

/** @var list<array{find: string}|array{root: string, authentication: true, today: string}|array{root: string, modules?: list<string>, rule: string, today: string}> $requests */
$requests = json_decode((string) stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
$answers = [];
foreach ($requests as $request) {
    try {
        if (isset($request['find'])) {
            $answers[] = ['root' => Manifest::find($request['find'])->root()];

            continue;
        }
        if (isset($request['authentication'])) {
            $answers[] = ['problems' => Authentication::problems($request['root'], [], fn (): int => 401, $request['today'])];

            continue;
        }
        $manifest = Manifest::load($request['root']);
        $modules = $request['modules'] ?? [];
        $answers[] = [
            'modules' => (object) array_combine($modules, array_map($manifest->moduleEnabled(...), $modules)),
            'allowlistsDir' => $manifest->allowlistsDir(),
            'matches' => $manifest->allowlist($request['rule'], $request['today'])->matches(),
        ];
    } catch (ConfigurationError $error) {
        $answers[] = ['error' => $error->getMessage()];
    }
}

echo json_encode($answers, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR), "\n";
