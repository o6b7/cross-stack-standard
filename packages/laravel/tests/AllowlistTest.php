<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\Allowlist;
use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\Finding;
use CrossStackStandard\Laravel\Manifest;

afterEach(fn () => removeProjects());

/**
 * A project with the rule's allowlist file holding `$document`.
 *
 * @param  array<string, mixed>  $manifestFields
 */
function projectWithAllowlist(string $ruleId, mixed $document, array $manifestFields = []): string
{
    $dir = $manifestFields['allowlistsDir'] ?? '.cross-stack/allowlists';

    return project([
        '.cross-stack/standard.json' => manifest($manifestFields),
        (is_string($dir) ? $dir : '').'/'.$ruleId.'.json' => is_string($document) ? $document : json($document),
    ]);
}

it('is empty when the rule has no allowlist', function () {
    $root = project(['.cross-stack/standard.json' => manifest()]);

    expect(Manifest::load($root)->allowlist('BE-001')->matches())->toBe([]);
});

it('allows each entry through its expiry date and no longer', function () {
    $root = projectWithAllowlist('BE-001', ['rule' => 'BE-001', 'entries' => [
        entry('app/Legacy/Expired.php', '2026-11-21'),
        entry('app/Legacy/LastDay.php', '2026-11-22'),
        entry('app/Legacy/Later.php', '2027-01-31'),
    ]]);

    $allowlist = Manifest::load($root)->allowlist('BE-001', '2026-11-22');

    expect($allowlist->ruleId())->toBe('BE-001')
        ->and($allowlist->matches())->toBe(['app/Legacy/LastDay.php', 'app/Legacy/Later.php'])
        ->and($allowlist->allows('app/Legacy/LastDay.php'))->toBeTrue()
        ->and($allowlist->allows('app/Legacy/Expired.php'))->toBeFalse()
        ->and($allowlist->allows('app/Legacy'))->toBeFalse();
});

it('takes today from the UTC clock by default', function () {
    $root = projectWithAllowlist('BE-001', ['rule' => 'BE-001', 'entries' => [
        entry('app/Old.php', '2000-01-01'),
        entry('app/Current.php', '9999-12-31'),
    ]]);

    expect(Manifest::load($root)->allowlist('BE-001')->matches())->toBe(['app/Current.php']);
});

it('reads the directory the manifest configures', function () {
    $root = projectWithAllowlist(
        'SEC-006',
        ['rule' => 'SEC-006', 'entries' => [entry('webhooks.stripe', '2027-01-31')]],
        ['allowlistsDir' => 'config/allowlists'],
    );

    expect(Manifest::load($root)->allowlist('SEC-006', '2026-11-22')->matches())->toBe(['webhooks.stripe']);
});

it('lists a repeated match once', function () {
    $root = projectWithAllowlist('BE-001', ['rule' => 'BE-001', 'entries' => [
        entry('app/Twice.php', '2026-12-01'),
        entry('app/Twice.php', '2027-01-31'),
    ]]);

    expect(Manifest::load($root)->allowlist('BE-001', '2026-11-22')->matches())->toBe(['app/Twice.php']);
});

it('refuses a file it cannot use', function (mixed $document, string $message) {
    $root = projectWithAllowlist('BE-001', $document);

    expect(fn () => Manifest::load($root)->allowlist('BE-001', '2026-11-22'))
        ->toThrow(ConfigurationError::class, $message);
})->with([
    'invalid JSON' => ['{"rule": "BE-001", "entries": [}', 'is not valid JSON'],
    'another rule' => [['rule' => 'BE-002', 'entries' => []], 'rule must be "BE-001"'],
    'no rule' => [['entries' => []], 'rule must be "BE-001"'],
    'entries not a list' => [['rule' => 'BE-001', 'entries' => ['a' => 1]], 'entries must be a list'],
    'an entry that is not an object' => [['rule' => 'BE-001', 'entries' => ['app/X.php']], 'entries[0] must be an object'],
    'an empty match' => [['rule' => 'BE-001', 'entries' => [entry('', '2027-01-31')]], 'entries[0].match must be a non-empty string'],
    'no expiry date' => [['rule' => 'BE-001', 'entries' => [['match' => 'app/X.php']]], 'entries[0].expires must be a date'],
    'a day that does not exist' => [['rule' => 'BE-001', 'entries' => [entry('app/X.php', '2027-02-30')]], 'entries[0].expires must be a date'],
    'a date with a time' => [['rule' => 'BE-001', 'entries' => [entry('app/X.php', '2027-01-31T00:00:00Z')]], 'entries[0].expires must be a date'],
]);

it('refuses an allowlist that is a symbolic link', function () {
    $root = project([
        '.cross-stack/standard.json' => manifest(),
        'elsewhere.json' => json(['rule' => 'BE-001', 'entries' => [entry('app/X.php', '2027-01-31')]]),
    ]);
    mkdir($root.'/.cross-stack/allowlists');
    symlink($root.'/elsewhere.json', $root.'/.cross-stack/allowlists/BE-001.json');

    expect(fn () => Manifest::load($root)->allowlist('BE-001', '2026-11-22'))
        ->toThrow(ConfigurationError::class, 'is a symbolic link');
})->skip(PHP_OS_FAMILY === 'Windows', 'creating a symbolic link needs extra rights on Windows');

describe('problems', function () {
    it('reports the findings no entry excuses, then the entries that excuse nothing', function () {
        $root = projectWithAllowlist('BE-001', ['rule' => 'BE-001', 'entries' => [
            entry('app/Excused.php', '2027-01-31'),
            entry('app/Gone.php', '2027-01-31'),
            entry('app/Expired.php', '2026-11-21'),
            entry('app/Twice.php', '2027-01-31'),
        ]]);
        $allowlist = Manifest::load($root)->allowlist('BE-001', '2026-11-22');

        expect($allowlist->problems([
            new Finding('app/Excused.php', 'excused'),
            new Finding('app/Open.php', 'open'),
            new Finding('app/Expired.php', 'expired'),
            new Finding('app/Twice.php', 'twice, first'),
            new Finding('app/Twice.php', 'twice, second'),
        ]))->toBe([
            'open',
            'expired',
            '.cross-stack/allowlists/BE-001.json: the entry for app/Gone.php excuses nothing; remove it',
        ]);
    });

    it('records the findings no entry excuses, and returns the same verdict', function () {
        $root = projectWithAllowlist('BE-001', ['rule' => 'BE-001', 'entries' => [
            entry('app/Excused.php', '2027-01-31'),
            entry('app/Gone.php', '2027-01-31'),
        ]]);
        $allowlist = Manifest::load($root)->allowlist('BE-001', '2026-11-22');
        $findings = [
            new Finding('app/Excused.php', 'excused'),
            new Finding('app/Open.php', 'open: "quoted" and a/slash'),
            new Finding('app/Ünïcode.php', 'second'),
        ];
        $verdict = $allowlist->problems($findings);
        $file = $root.'/findings.jsonl';

        putenv(Allowlist::RECORD_ENV.'='.$file);
        try {
            expect($allowlist->problems($findings))->toBe($verdict)
                ->and($allowlist->problems([$findings[1]]))->toHaveCount(3);
            // Nothing open, nothing written.
            $before = file_get_contents($file);
            $allowlist->problems([$findings[0]]);
            expect(file_get_contents($file))->toBe($before);
        } finally {
            putenv(Allowlist::RECORD_ENV);
        }

        expect($before)->toBe(
            '{"rule":"BE-001","match":"app/Open.php","message":"open: \"quoted\" and a/slash"}'."\n"
            .'{"rule":"BE-001","match":"app/Ünïcode.php","message":"second"}'."\n"
            .'{"rule":"BE-001","match":"app/Open.php","message":"open: \"quoted\" and a/slash"}'."\n",
        );
    });

    it('writes no file unless the variable names one', function () {
        $root = project(['.cross-stack/standard.json' => manifest()]);
        $allowlist = Manifest::load($root)->allowlist('BE-001');

        putenv(Allowlist::RECORD_ENV.'=');
        try {
            expect($allowlist->problems([new Finding('app/Open.php', 'open')]))->toBe(['open']);
        } finally {
            putenv(Allowlist::RECORD_ENV);
        }

        expect(glob($root.'/*'))->toBe([]);
    });

    it('fails when it cannot write the record', function () {
        $root = project(['.cross-stack/standard.json' => manifest()]);
        $allowlist = Manifest::load($root)->allowlist('BE-001');

        putenv(Allowlist::RECORD_ENV.'='.$root.'/missing/findings.jsonl');
        try {
            expect(fn () => $allowlist->problems([new Finding('app/Open.php', 'open')]))
                ->toThrow(ConfigurationError::class, 'could not record the findings');
        } finally {
            putenv(Allowlist::RECORD_ENV);
        }
    });

    it('passes with no findings and no entries', function () {
        $allowlist = Manifest::load(project(['.cross-stack/standard.json' => manifest()]))->allowlist('BE-001');

        expect($allowlist->problems([]))->toBe([]);
    });

    it('names the allowlist the manifest configures', function () {
        $root = projectWithAllowlist(
            'SEC-001',
            ['rule' => 'SEC-001', 'entries' => [entry('App\Legacy', '2027-01-31')]],
            ['allowlistsDir' => 'config/allowlists/'],
        );

        expect(Manifest::load($root)->allowlist('SEC-001', '2026-11-22')->problems([]))
            ->toBe(['config/allowlists/SEC-001.json: the entry for App\Legacy excuses nothing; remove it']);
    });
});

it('refuses an argument that is not a rule ID or a date', function () {
    $manifest = Manifest::load(project(['.cross-stack/standard.json' => manifest()]));

    expect(fn () => $manifest->allowlist('be-001'))
        ->toThrow(InvalidArgumentException::class, 'is not a rule ID')
        ->and(fn () => $manifest->allowlist('BE-001', '2026-02-30'))
        ->toThrow(InvalidArgumentException::class, 'is not a date');
});
