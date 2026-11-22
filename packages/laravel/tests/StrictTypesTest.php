<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\StrictTypes;

afterEach(fn () => removeProjects());

/** A namespaced class file, `$head` standing between the open tag and the namespace. */
function classFile(string $head, string $namespace = 'App'): string
{
    return "<?php\n\n{$head}\nnamespace {$namespace};\n\nfinal class Example {}\n";
}

describe('isStrict', function () {
    it('accepts what PHP compiles in strict mode', function (string $code) {
        expect(StrictTypes::isStrict($code))->toBeTrue();
    })->with([
        'the declaration' => ["<?php\n\ndeclare(strict_types=1);\n\nnamespace App;\n"],
        'comments before it' => ["<?php\n/**\n * Header.\n */\n// note\n# note\ndeclare(strict_types=1);\n"],
        'another case' => ['<?php DECLARE(Strict_Types=1);'],
        'spaces inside' => ['<?php declare ( strict_types = 1 ) ;'],
        'one of a list' => ['<?php declare(ticks=1, strict_types=1);'],
        'after another declare' => ["<?php declare(ticks=1);\ndeclare(strict_types=1);"],
        'a later strict_types=0, which does not turn it off' => ["<?php declare(strict_types=1);\ndeclare(strict_types=0);"],
        'an octal one' => ['<?php declare(strict_types=01);'],
        'a hexadecimal one' => ['<?php declare(strict_types=0x1);'],
        'a binary one' => ['<?php declare(strict_types=0b1);'],
        'an explicit octal one' => ['<?php declare(strict_types=0o1);'],
        'one with a digit separator' => ['<?php declare(strict_types=0_1);'],
        'a hexadecimal one with a digit separator' => ['<?php declare(strict_types=0x0_1);'],
        'a closing tag for a semicolon' => ["<?php declare(strict_types=1) ?>\n<?php namespace App;"],
        'after a shebang line' => ["#!/usr/bin/env php\n<?php\ndeclare(strict_types=1);\n"],
    ]);

    it('refuses what PHP does not compile in strict mode', function (string $code) {
        expect(StrictTypes::isStrict($code))->toBeFalse();
    })->with([
        'no declaration' => ["<?php\n\nnamespace App;\n"],
        'strict_types=0' => ['<?php declare(strict_types=0);'],
        'another directive only' => ['<?php declare(ticks=1);'],
        'the declaration after the namespace' => ["<?php\nnamespace App;\ndeclare(strict_types=1);\n"],
        'the declaration after a statement' => ["<?php\necho 1;\ndeclare(strict_types=1);\n"],
        'output before the open tag' => ["<html>\n<?php declare(strict_types=1);"],
        'a block' => ["<?php declare(strict_types=1) {\n}\n"],
        'a value that is not 0 or 1' => ['<?php declare(strict_types=10);'],
        'a string value' => ["<?php declare(strict_types='1');"],
        'no value' => ['<?php declare(strict_types=);'],
        'no directive' => ['<?php declare();'],
        'a directive that is not a name' => ['<?php declare(1);'],
        'no closing parenthesis' => ['<?php declare(strict_types=1;'],
        'a declaration in a comment' => ["<?php\n// declare(strict_types=1);\nnamespace App;\n"],
        // Pest's toUseStrictTypes() matches the file text, so it passes this file.
        'a declaration inside a nowdoc' => ["<?php\nnamespace App;\n\$text = <<<'PHP'\n<?php\ndeclare(strict_types=1);\nPHP;\n"],
        'a declaration on a later line after a shebang' => ["#!/usr/bin/env php\necho\n<?php declare(strict_types=1);"],
        'an empty file' => [''],
    ]);
});

describe('isNamespaced', function () {
    it('finds a namespace declaration', function (string $code) {
        expect(StrictTypes::isNamespaced($code))->toBeTrue();
    })->with([
        'a name' => ["<?php\nnamespace App;\n"],
        'a qualified name' => ["<?php\nnamespace App\\Models;\n"],
        'a braced namespace' => ["<?php\nnamespace App {\n}\n"],
        'the braced global namespace' => ["<?php\nnamespace {\n}\n"],
    ]);

    it('ignores the keyword where it names something else', function (string $code) {
        expect(StrictTypes::isNamespaced($code))->toBeFalse();
    })->with([
        'no namespace' => ["<?php\nreturn [];\n"],
        'a method and a constant named namespace' => ["<?php\nclass A { public function namespace() { return B::namespace; } }\n"],
        'a namespace-relative name' => ["<?php\necho namespace\\helper();\n"],
        'a comment and a string' => ["<?php\n// namespace App;\n\$a = 'namespace App;';\n"],
    ]);
});

describe('problems', function () {
    it('reports the namespaced files without the declaration that Pint formats', function () {
        $root = project([
            '.cross-stack/standard.json' => manifest(),
            'app/Strict.php' => classFile('declare(strict_types=1);'),
            'app/Models/Loose.php' => classFile('', 'App\\Models'),
            // Pest's toUseStrictTypes() sees only class files whose class loads by reflection.
            'app/helpers.php' => "<?php\n\nnamespace App;\n\nfunction helper(): void {}\n",
            'app/Misnamed.php' => classFile('', 'App\\Elsewhere'),
            'database/factories/UserFactory.php' => classFile('', 'Database\\Factories'),
            'tests/TestCase.php' => classFile('', 'Tests'),
            'routes/web.php' => "<?php\n\nreturn [];\n",
            'database/migrations/2026_01_01_000000_create_users_table.php' => "<?php\n\nreturn new class {};\n",
            'resources/views/home.blade.php' => "<?php\nnamespace App;\n",
            '_ide_helper.php' => "<?php\nnamespace Illuminate\\Support {\n}\n",
            'app/.Hidden.php' => classFile(''),
            '.hidden/Hidden.php' => classFile(''),
            'app/Notes.txt' => classFile(''),
            'bootstrap/cache/services.php' => classFile(''),
            'storage/framework/views/compiled.php' => classFile(''),
            'app/Reports/storage/Cached.php' => classFile(''),
            'vendor/acme/package/src/Thing.php' => classFile('', 'Acme'),
            'packages/acme/vendor/Thing.php' => classFile('', 'Acme'),
            'node_modules/pkg/Thing.php' => classFile(''),
            'build/Thing.php' => classFile(''),
        ]);

        expect(StrictTypes::problems($root, '2026-11-22'))->toBe([
            'app/Misnamed.php declares a namespace but not strict_types=1',
            'app/Models/Loose.php declares a namespace but not strict_types=1',
            'app/helpers.php declares a namespace but not strict_types=1',
            'database/factories/UserFactory.php declares a namespace but not strict_types=1',
            'tests/TestCase.php declares a namespace but not strict_types=1',
        ]);
    });

    it('passes when every namespaced file declares strict types', function () {
        $root = project([
            '.cross-stack/standard.json' => manifest(),
            'app/Strict.php' => classFile('declare(strict_types=1);'),
            'routes/web.php' => "<?php\n\nreturn [];\n",
        ]);

        expect(StrictTypes::problems($root))->toBe([]);
    });

    it('takes a file out while an allowlist entry names its path, and reports entries that excuse nothing', function () {
        $root = project([
            '.cross-stack/standard.json' => manifest(),
            'app/Legacy/Report.php' => classFile('', 'App\\Legacy'),
            'app/Legacy/Converted.php' => classFile('declare(strict_types=1);', 'App\\Legacy'),
            'app/Open.php' => classFile(''),
            '.cross-stack/allowlists/BE-001.json' => json(['rule' => 'BE-001', 'entries' => [
                entry('app/Legacy/Report.php', '2027-01-31'),
                entry('app/Legacy/Converted.php', '2027-01-31'),
                entry('app/Legacy/Deleted.php', '2027-01-31'),
                entry('app/Open.php', '2026-11-21'),
            ]]),
        ]);

        expect(StrictTypes::problems($root, '2026-11-22'))->toBe([
            'app/Open.php declares a namespace but not strict_types=1',
            '.cross-stack/allowlists/BE-001.json: the entry for app/Legacy/Converted.php excuses nothing; remove it',
            '.cross-stack/allowlists/BE-001.json: the entry for app/Legacy/Deleted.php excuses nothing; remove it',
        ]);
    });

    it('names files relative to the project root for an app in a track root', function () {
        $root = project([
            '.cross-stack/standard.json' => manifest(['tracks' => ['laravel', 'web'], 'trackRoots' => ['laravel' => 'api']]),
            '.cross-stack/allowlists/BE-001.json' => allowlistOf('BE-001', 'api/app/Legacy.php'),
            'api/app/Legacy.php' => classFile(''),
            'api/app/Open.php' => classFile(''),
            'web/app/Other.php' => classFile(''),
        ]);

        expect(StrictTypes::problems($root.'/api', '2026-11-22'))->toBe([
            'api/app/Open.php declares a namespace but not strict_types=1',
        ]);
    });

    it('does not follow a link to a directory', function () {
        $root = project([
            '.cross-stack/standard.json' => manifest(),
            'app/Strict.php' => classFile('declare(strict_types=1);'),
        ]);
        $elsewhere = project(['Loose.php' => classFile('')]);
        symlink($elsewhere, $root.'/app/Linked');

        expect(StrictTypes::problems($root))->toBe([]);
    })->skip(PHP_OS_FAMILY === 'Windows', 'creating a symbolic link needs extra rights on Windows');

    it('stops with an error instead of a verdict without a manifest', function () {
        $root = project(['app/Loose.php' => classFile('')]);

        expect(fn () => StrictTypes::problems($root))->toThrow(ConfigurationError::class, 'adopt the Standard first');
    });
});
