<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use PhpToken;

/**
 * The BE-001 gate: every PHP file of the Laravel app that declares a namespace declares
 * `strict_types=1` before its first statement.
 *
 * The files are the ones Pint formats by default ({@see PhpFiles}), so the formatter's
 * `declare_strict_types` fixer adds the declaration wherever this gate asks for it. Each file is
 * read with PHP's own tokenizer, which decides exactly what PHP decides. Pest's
 * `toUseStrictTypes()` is not wrapped: it sees only files whose class loads by reflection and
 * matches the declaration with a regular expression that a string in the file can satisfy
 * (decision record 0111).
 */
final class StrictTypes
{
    public const RULE = 'BE-001';

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}).
     * An allowlist entry names a file by its path relative to the project root.
     *
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     * @return list<string>
     */
    public static function problems(string $appPath, ?string $today = null): array
    {
        $manifest = Manifest::find($appPath);

        return $manifest->allowlist(self::RULE, $today)->problems(self::findings($manifest, $appPath));
    }

    /**
     * The namespaced files of the app that do not declare strict types.
     *
     * @return list<Finding>
     */
    public static function findings(Manifest $manifest, string $appPath): array
    {
        $findings = [];
        foreach (PhpFiles::under($appPath) as $file) {
            $path = $manifest->relativePath($file);
            $tokens = self::significantTokens(PhpFiles::read($file, $path));
            if (self::declaresNamespace($tokens) && ! self::declaresStrictTypes($tokens)) {
                $findings[] = new Finding($path, "{$path} declares a namespace but not strict_types=1");
            }
        }

        return $findings;
    }

    /** Whether PHP runs the source in strict mode: a leading declare sets strict_types to 1. */
    public static function isStrict(string $code): bool
    {
        return self::declaresStrictTypes(self::significantTokens($code));
    }

    /** Whether the source declares a namespace, named or braced. */
    public static function isNamespaced(string $code): bool
    {
        return self::declaresNamespace(self::significantTokens($code));
    }

    /**
     * The tokens PHP's parser reads: no whitespace, comments or open tags, and no shebang line,
     * which the command-line interpreter skips before it compiles a file.
     *
     * @return list<PhpToken>
     */
    private static function significantTokens(string $code): array
    {
        $tokens = array_values(array_filter(
            PhpToken::tokenize($code),
            static fn (PhpToken $token): bool => ! $token->isIgnorable(),
        ));
        if ($tokens !== [] && $tokens[0]->is(T_INLINE_HTML) && preg_match('/\A#![^\n]*\n?\z/', $tokens[0]->text) === 1) {
            array_shift($tokens);
        }

        return $tokens;
    }

    /**
     * A namespace declaration is the keyword followed by a name or a brace; the keyword also
     * lexes as a method or constant name, as in `function namespace()`.
     *
     * @param  list<PhpToken>  $tokens
     */
    private static function declaresNamespace(array $tokens): bool
    {
        foreach ($tokens as $index => $token) {
            if ($token->is(T_NAMESPACE) && ($tokens[$index + 1] ?? null)?->is([T_STRING, T_NAME_QUALIFIED, '{']) === true) {
                return true;
            }
        }

        return false;
    }

    /**
     * PHP reads strict_types only from the declare statements before the first other statement,
     * and turns strict mode on when any of them sets it to 1, in any integer notation; a later
     * strict_types=0 does not turn it off. A declare that does not end in `;` or `?>`, such as
     * one with a block, ends the leading statements and counts for nothing: with strict_types it
     * does not compile.
     *
     * @param  list<PhpToken>  $tokens
     */
    private static function declaresStrictTypes(array $tokens): bool
    {
        $strict = false;
        $at = 0;
        while (self::is($tokens, $at, T_DECLARE) && self::is($tokens, $at + 1, '(')) {
            $at += 2;
            $setsStrict = false;
            while (true) {
                if (! self::is($tokens, $at, T_STRING) || ! self::is($tokens, $at + 1, '=') || ! isset($tokens[$at + 2])) {
                    return $strict;
                }
                if (strtolower($tokens[$at]->text) === 'strict_types' && self::isOne($tokens[$at + 2])) {
                    $setsStrict = true;
                }
                $at += 3;
                if (! self::is($tokens, $at, ',')) {
                    break;
                }
                $at++;
            }
            if (! self::is($tokens, $at, ')') || ! (self::is($tokens, $at + 1, ';') || self::is($tokens, $at + 1, T_CLOSE_TAG))) {
                return $strict;
            }
            $strict = $strict || $setsStrict;
            $at += 2;
        }

        return $strict;
    }

    /**
     * Whether a token is an integer literal equal to 1: digits that read "1" once the separators,
     * the base prefix and leading zeros are gone (1, 01, 0x1, 0b1, 0o1).
     */
    private static function isOne(PhpToken $token): bool
    {
        if (! $token->is(T_LNUMBER)) {
            return false;
        }
        $digits = (string) preg_replace('/\A0[xbo]/', '', strtolower(str_replace('_', '', $token->text)));

        return ltrim($digits, '0') === '1';
    }

    /**
     * @param  list<PhpToken>  $tokens
     * @param  int|string  $kind  A token ID or a single-character token.
     */
    private static function is(array $tokens, int $at, int|string $kind): bool
    {
        return isset($tokens[$at]) && $tokens[$at]->is($kind);
    }
}
