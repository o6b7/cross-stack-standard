<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\PhpFiles;

afterEach(fn () => removeProjects());

it('lists the PHP files Pint formats by default, in byte order', function () {
    $root = project([
        'app/Models/User.php' => '',
        'app/helpers.php' => '',
        'routes/api.php' => '',
        'artisan.php' => '',
        'resources/views/home.blade.php' => '',
        'app/Notes.txt' => '',
        'app/.Hidden.php' => '',
        '.github/scripts/Check.php' => '',
        '_ide_helper.php' => '',
        '_ide_helper_models.php' => '',
        '_ide_helper_actions.php' => '',
        'bootstrap/app.php' => '',
        'bootstrap/cache/packages.php' => '',
        'storage/framework/views/compiled.php' => '',
        'app/Reports/storage/Cached.php' => '',
        'app/Reports/build/Built.php' => '',
        'vendor/acme/Thing.php' => '',
        'packages/acme/vendor/Thing.php' => '',
        'node_modules/pkg/Thing.php' => '',
    ]);

    expect(PhpFiles::under($root))->toBe([
        $root.'/app/Models/User.php',
        $root.'/app/helpers.php',
        $root.'/artisan.php',
        $root.'/bootstrap/app.php',
        $root.'/routes/api.php',
    ]);
});

it('lists one directory of the app and skips the app\'s bootstrap/cache there too', function () {
    $root = project(['bootstrap/app.php' => '', 'bootstrap/cache/services.php' => '', 'app/A.php' => '']);

    expect(PhpFiles::under($root, 'bootstrap'))->toBe([$root.'/bootstrap/app.php'])
        ->and(PhpFiles::under($root, '/app/'))->toBe([$root.'/app/A.php'])
        ->and(PhpFiles::under($root, 'routes'))->toBe([])
        ->and(PhpFiles::under($root.'/missing'))->toBe([]);
});

it('neither follows nor lists a link to a directory', function () {
    $root = project(['app/A.php' => '']);
    $elsewhere = project(['B.php' => '']);
    symlink($elsewhere, $root.'/app/Linked');
    symlink($elsewhere, $root.'/routes');

    expect(PhpFiles::under($root))->toBe([$root.'/app/A.php'])
        ->and(PhpFiles::under($root, 'routes'))->toBe([]);
})->skip(PHP_OS_FAMILY === 'Windows', 'creating a symbolic link needs extra rights on Windows');

it('reads a file, and stops with an error on one it cannot read', function () {
    $root = project(['app/A.php' => '<?php']);

    expect(PhpFiles::read($root.'/app/A.php', 'app/A.php'))->toBe('<?php')
        ->and(fn () => PhpFiles::read($root.'/app/Missing.php', 'app/Missing.php'))
        ->toThrow(ConfigurationError::class, 'app/Missing.php cannot be read');
});
