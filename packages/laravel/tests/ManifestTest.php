<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\Manifest;

afterEach(fn () => removeProjects());

describe('find', function () {
    it('reads the manifest of an app at the project root', function () {
        $root = project(['.cross-stack/standard.json' => manifest(), 'artisan' => '']);

        expect(Manifest::find($root)->root())->toBe($root);
    });

    it('walks up from a trackRoots.laravel directory to the project root', function (mixed $roots) {
        $root = project([
            '.cross-stack/standard.json' => manifest([
                'tracks' => ['laravel', 'web'],
                'trackRoots' => ['laravel' => $roots, 'web' => 'web'],
            ]),
            'api/artisan' => '',
        ]);

        expect(Manifest::find($root.'/api')->root())->toBe($root);
    })->with([
        'a directory' => ['api'],
        'a directory with ./ and a trailing slash' => ['./api/'],
        'a list of directories' => [['admin', 'api']],
    ]);

    it('fails when no directory above the app holds a manifest', function () {
        $root = project(['app/artisan' => '']);

        expect(fn () => Manifest::find($root.'/app'))
            ->toThrow(ConfigurationError::class, 'adopt the Standard first');
    });

    it('stops at a directory in the manifest\'s place instead of walking past it', function () {
        $outer = project(['.cross-stack/standard.json' => manifest()]);
        mkdir($outer.'/app/.cross-stack/standard.json', 0777, true);

        expect(fn () => Manifest::find($outer.'/app'))
            ->toThrow(ConfigurationError::class, 'is a directory');
    });

    it('fails when the manifest does not declare the laravel track', function () {
        $root = project(['.cross-stack/standard.json' => manifest(['tracks' => ['web']])]);

        expect(fn () => Manifest::find($root))
            ->toThrow(ConfigurationError::class, 'does not declare the laravel track');
    });

    it('fails when the app is not one of the laravel track roots', function () {
        $root = project(['.cross-stack/standard.json' => manifest(), 'api/artisan' => '']);

        expect(fn () => Manifest::find($root.'/api'))
            ->toThrow(ConfigurationError::class, 'trackRoots.laravel');
    });

    it('fails for a path that is not a directory', function () {
        $root = project(['artisan' => '']);

        expect(fn () => Manifest::find($root.'/artisan'))
            ->toThrow(ConfigurationError::class, 'is not a directory');
    });
});

describe('load', function () {
    it('ignores a byte-order mark', function () {
        $root = project(['.cross-stack/standard.json' => "\u{FEFF}".manifest()]);

        expect(Manifest::load($root)->tracks())->toBe(['laravel']);
    });

    it('fails on a file it cannot use', function (string $contents, string $message) {
        $root = project(['.cross-stack/standard.json' => $contents]);

        expect(fn () => Manifest::load($root))->toThrow(ConfigurationError::class, $message);
    })->with([
        'invalid JSON' => ['{"version": "0.0.0",}', 'is not valid JSON'],
        'a list' => ['[]', 'must hold a JSON object'],
        'a string' => ['"laravel"', 'must hold a JSON object'],
    ]);

    it('fails when the manifest is missing or a directory', function () {
        $missing = project();
        $directory = project(['.cross-stack/standard.json/keep' => '']);

        expect(fn () => Manifest::load($missing))
            ->toThrow(ConfigurationError::class, 'does not exist')
            ->and(fn () => Manifest::load($directory))
            ->toThrow(ConfigurationError::class, 'is a directory');
    });
});

describe('moduleEnabled', function () {
    it('reads every form of a module setting', function (mixed $setting, bool $enabled) {
        $root = project(['.cross-stack/standard.json' => manifest(['modules' => ['i18n' => $setting]])]);

        expect(Manifest::load($root)->moduleEnabled('i18n'))->toBe($enabled);
    })->with([
        'true' => [true, true],
        'false' => [false, false],
        'an empty object' => [new stdClass, true],
        'enabled true' => [['enabled' => true], true],
        'enabled false' => [['enabled' => false], false],
    ]);

    it('is off for a module the manifest does not name', function () {
        $named = project(['.cross-stack/standard.json' => manifest(['modules' => ['tenancy' => true]])]);
        $none = project(['.cross-stack/standard.json' => manifest()]);

        expect(Manifest::load($named)->moduleEnabled('i18n'))->toBeFalse()
            ->and(Manifest::load($named)->moduleEnabled('tenancy'))->toBeTrue()
            ->and(Manifest::load($none)->moduleEnabled('i18n'))->toBeFalse();
    });
});

describe('allowlistsDir', function () {
    it('defaults to .cross-stack/allowlists', function () {
        $root = project(['.cross-stack/standard.json' => manifest()]);

        expect(Manifest::load($root)->allowlistsDir())->toBe('.cross-stack/allowlists');
    });

    it('uses the configured directory without its trailing slashes', function () {
        $root = project(['.cross-stack/standard.json' => manifest(['allowlistsDir' => 'config/allowlists//'])]);

        expect(Manifest::load($root)->allowlistsDir())->toBe('config/allowlists');
    });

    it('falls back to the default for a directory the schema refuses', function (mixed $dir) {
        $root = project(['.cross-stack/standard.json' => manifest(['allowlistsDir' => $dir])]);

        expect(Manifest::load($root)->allowlistsDir())->toBe('.cross-stack/allowlists');
    })->with([
        'an absolute path' => ['/etc/allowlists'],
        'a drive letter' => ['C:/allowlists'],
        'a parent segment' => ['config/../../allowlists'],
        'a glob' => ['config/*'],
        'a backslash' => ['config\\allowlists'],
        'an empty string' => [''],
        'not a string' => [7],
    ]);
});
