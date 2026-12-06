<?php

namespace App\Services;

use Closure;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Native\Mobile\Facades\Device;
use PDO;
use Pdo\Sqlite;
use PDOException;
use Throwable;

class OfflineFoodCatalogue
{
    public function __construct(private readonly BuffApiClient $api) {}

    public function directory(): string
    {
        $directory = Storage::disk('local')->path('offline-foods');
        File::ensureDirectoryExists($directory);

        return $directory;
    }

    /** @return array<string, mixed> */
    public function settings(): array
    {
        $path = $this->directory().'/settings.json';

        return (is_file($path) ? json_decode(File::get($path), true, flags: JSON_THROW_ON_ERROR) : [])
            + ['country' => null, 'automatic_updates' => true, 'last_checked_at' => null];
    }

    /** @param array<string, mixed> $settings */
    public function saveSettings(array $settings): void
    {
        Cache::lock('offline-foods:settings', 10)->block(1, function () use ($settings): void {
            $path = $this->directory().'/settings.json';
            File::put($path.'.tmp', json_encode([...$this->settings(), ...$settings], JSON_THROW_ON_ERROR), true);
            rename($path.'.tmp', $path);
        });
    }

    public function deviceCountry(?string $locale = null): string
    {
        if ($locale === null) {
            $info = json_decode(Device::getInfo() ?? '{}', true);
            $locale = $info['language'] ?? '';
        }
        preg_match('/[-_]rg[-_]([a-z]{2})zzzz/i', $locale, $override);
        preg_match('/[-_]([a-z]{2})(?:[-_]|$)/i', $locale, $region);
        $country = strtoupper($override[1] ?? $region[1] ?? '');

        return array_key_exists($country, config('offline-food-countries')) ? $country : '';
    }

    /** @return array<string, mixed>|null */
    public function installed(?string $country = null): ?array
    {
        $installed = $this->installedCountries();
        if ($country !== null) {
            return $installed[$country] ?? null;
        }

        return $installed[$this->settings()['country'] ?? ''] ?? (array_values($installed)[0] ?? null);
    }

    /** @return array<string, array<string, mixed>> */
    public function installedCountries(): array
    {
        $installed = [];
        foreach ($this->cataloguePaths() as $path) {
            $manifest = $this->manifestForPath($path);
            if ($manifest !== null && ! isset($installed[$manifest['country']])) {
                $installed[$manifest['country']] = $manifest;
            }
        }

        return $installed;
    }

    /** @return array<string, mixed>|null */
    public function lookup(string $barcode): ?array
    {
        foreach ($this->cataloguePaths() as $path) {
            $database = $this->readDatabase($path);
            if ($database === null) {
                continue;
            }
            $query = $database->prepare('SELECT data FROM products WHERE barcode=?');
            $query->execute([$barcode]);
            $json = $query->fetchColumn();
            if ($json !== false) {
                return json_decode($json, true, flags: JSON_THROW_ON_ERROR);
            }
        }

        return null;
    }

    /** @return list<array<string, mixed>> */
    public function search(string $query, int $limit = 20): array
    {
        $terms = $this->searchTerms($query);
        if (mb_strlen(trim($query)) < 2 || $terms === []) {
            return [];
        }

        $limit = min(max($limit, 1), 50);
        $matches = [];
        $selects = array_fill(0, count($terms), 'SELECT barcode FROM product_search WHERE term >= ? AND term < ?');
        $bindings = [];
        foreach ($terms as $term) {
            $bindings[] = $term;
            $bindings[] = $term."\u{10FFFF}";
        }

        foreach ($this->cataloguePaths() as $path) {
            $database = $this->readDatabase($path);
            if ($database === null) {
                continue;
            }
            if (! $this->hasSearchIndex($database)) {
                $database = null;
                Cache::lock('offline-foods:install', 1200)->block(1, function () use ($path): void {
                    if (is_file($path)) {
                        $this->createSearchIndex(new PDO('sqlite:'.$path));
                    }
                });
                $database = $this->readDatabase($path);
                if ($database === null) {
                    continue;
                }
            }

            $statement = $database->prepare('SELECT data FROM products WHERE barcode IN ('.implode(' INTERSECT ', $selects).') ORDER BY barcode LIMIT ?');
            $statement->execute([...$bindings, $limit]);
            while (($json = $statement->fetchColumn()) !== false) {
                $product = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
                $matches[$product['barcode']] ??= $product;
                if (count($matches) >= $limit) {
                    return array_values($matches);
                }
            }
        }

        return array_values($matches);
    }

    /** @return array<string, mixed> */
    public function check(string $country): array
    {
        $this->validateCountry($country);
        $result = $this->api->get('foods/offline/'.$country);
        if (! $result->successful()) {
            throw ValidationException::withMessages(['catalogue' => $result->httpStatus === 401
                ? 'Sign in again to download offline foods.'
                : 'Offline food downloads are unavailable. Try again later.']);
        }
        $manifest = $result->data;
        if (($manifest['status'] ?? null) === 'preparing' && ($manifest['country'] ?? null) === $country) {
            return $manifest;
        }
        $validator = Validator::make($manifest, [
            'format' => ['required', 'in:1'], 'country' => ['required', 'in:'.$country],
            'version' => ['required', 'uuid'], 'generated_at' => ['required', 'date'],
            'products' => ['required', 'integer', 'min:0', 'max:10000000'],
            'installed_bytes' => ['required', 'integer', 'between:1,2147483648'],
            'snapshot.bytes' => ['required', 'integer', 'between:1,536870912'],
            'snapshot.sha256' => ['required', 'regex:/\A[a-f0-9]{64}\z/'],
            'delta' => ['nullable', 'array'], 'delta.from_version' => ['required_with:delta', 'uuid'],
            'delta.bytes' => ['required_with:delta', 'integer', 'between:1,536870912'],
            'delta.sha256' => ['required_with:delta', 'regex:/\A[a-f0-9]{64}\z/'],
        ]);
        if ($validator->fails()) {
            throw ValidationException::withMessages(['catalogue' => 'This food download could not be read. Try again later.']);
        }

        return $manifest;
    }

    /**
     * @param  Closure(string, int): void|null  $progress
     * @return array<string, mixed>
     */
    public function download(string $country, ?Closure $progress = null, bool $rememberCountry = true): array
    {
        $this->validateCountry($country);

        return Cache::lock('offline-foods:install', 1200)->block(1, function () use ($country, $progress, $rememberCountry): array {
            $progress?->__invoke('downloading', 0);
            $manifest = $this->check($country);
            if (($manifest['status'] ?? null) === 'preparing') {
                return $manifest;
            }
            $installed = $this->installed($country);
            $path = $this->directory().'/'.$country.'.sqlite';
            $existingPath = is_file($path) ? $path : $this->directory().'/catalogue.sqlite';
            if (($installed['country'] ?? null) === $country && ($installed['version'] ?? null) === $manifest['version']) {
                $this->saveSettings([...($rememberCountry ? ['country' => $country] : []), 'last_checked_at' => now()->toIso8601String()]);
                $progress?->__invoke('complete', 100);

                return $installed;
            }
            $kind = ($installed['country'] ?? null) === $country
                && ($manifest['delta']['from_version'] ?? null) === ($installed['version'] ?? null) ? 'delta' : 'snapshot';
            $artifact = $manifest[$kind];
            $available = disk_free_space($this->directory());
            $needed = max($manifest['installed_bytes'], $installed !== null && is_file($existingPath) ? filesize($existingPath) : 0)
                + $artifact['bytes'] + 10485760;
            if ($available !== false && $available < $needed) {
                throw ValidationException::withMessages(['catalogue' => 'There is not enough free space for this food download.']);
            }
            $temporary = $this->directory().'/'.Str::uuid();
            $compressed = $temporary.'.gz';
            $stage = $temporary.'.sqlite';
            $database = $stream = null;

            try {
                $result = $this->api->download('foods/offline/'.$country.'/'.$manifest['version'].'/'.$kind, $compressed, $artifact['bytes'],
                    $progress === null ? null : static function (int $downloaded, int $total) use ($progress): void {
                        $progress('downloading', min(100, (int) floor($downloaded / $total * 100)));
                    });
                clearstatcache(true, $compressed);
                if (! $result->successful()) {
                    throw ValidationException::withMessages(['catalogue' => 'The download failed. Check your connection and try again.']);
                }
                if (! is_file($compressed) || filesize($compressed) !== $artifact['bytes']
                    || ! hash_equals($artifact['sha256'], hash_file('sha256', $compressed))) {
                    throw ValidationException::withMessages(['catalogue' => 'The download was incomplete. Try again.']);
                }
                $progress?->__invoke('saving', 100);
                if ($kind === 'delta') {
                    File::copy($existingPath, $stage);
                }
                $database = new PDO('sqlite:'.$stage);
                $database->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
                if ($kind === 'snapshot') {
                    $database->exec('CREATE TABLE products (barcode TEXT PRIMARY KEY, data TEXT NOT NULL) WITHOUT ROWID');
                    $database->exec('CREATE TABLE metadata (data TEXT NOT NULL)');
                }
                $this->createSearchIndex($database);
                $database->beginTransaction();
                $upsert = $database->prepare('INSERT INTO products VALUES (?, ?) ON CONFLICT(barcode) DO UPDATE SET data=excluded.data');
                $delete = $database->prepare('DELETE FROM products WHERE barcode=?');
                $stream = gzopen($compressed, 'rb');
                $bytes = 0;
                while (($line = gzgets($stream, 1048577)) !== false) {
                    $bytes += strlen($line);
                    if (! str_ends_with($line, "\n") || $bytes > 2147483648) {
                        throw ValidationException::withMessages(['catalogue' => 'The food download could not be read.']);
                    }
                    $record = json_decode($line, true, flags: JSON_THROW_ON_ERROR);
                    if (($record['op'] ?? null) === 'upsert' && is_array($record['product'] ?? null)) {
                        $product = $record['product'];
                        $this->validateProduct($product);
                        $upsert->execute([$product['barcode'], json_encode($product, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
                        $this->indexProduct($database, $product);
                    } elseif ($kind === 'delta' && ($record['op'] ?? null) === 'delete' && is_string($record['barcode'] ?? null)
                        && preg_match('/\A[0-9]{1,32}\z/', $record['barcode'])) {
                        $delete->execute([$record['barcode']]);
                    } else {
                        throw ValidationException::withMessages(['catalogue' => 'The food download contains an invalid product.']);
                    }
                }
                if (! gzeof($stream) || (int) $database->query('SELECT COUNT(*) FROM products')->fetchColumn() !== $manifest['products']) {
                    throw ValidationException::withMessages(['catalogue' => 'The food download is incomplete. Try again.']);
                }
                $database->exec('DELETE FROM metadata');
                $metadata = $database->prepare('INSERT INTO metadata VALUES (?)');
                $metadata->execute([json_encode($manifest, JSON_THROW_ON_ERROR)]);
                $database->commit();
                $upsert = $delete = $metadata = $database = null;
                if (! rename($stage, $path)) {
                    throw ValidationException::withMessages(['catalogue' => 'Could not save the food download.']);
                }
                if ($installed !== null && $existingPath !== $path) {
                    File::delete($existingPath);
                }
                $this->saveSettings([...($rememberCountry ? ['country' => $country] : []), 'last_checked_at' => now()->toIso8601String()]);
                $progress?->__invoke('complete', 100);

                return $manifest;
            } finally {
                if (is_resource($stream)) {
                    gzclose($stream);
                }
                if ($database instanceof PDO && $database->inTransaction()) {
                    $database->rollBack();
                }
                $upsert = $delete = $metadata = $database = null;
                File::delete([$compressed, $stage, $stage.'-journal']);
            }
        });
    }

    public function refreshIfDue(): void
    {
        $settings = $this->settings();
        $installed = $this->installedCountries();
        if ($installed === [] || ! $settings['automatic_updates']
            || ($settings['last_checked_at'] !== null && now()->subDay()->lt($settings['last_checked_at']))) {
            return;
        }
        // Only downloaded countries are updated; a region change never starts a new download.
        $this->saveSettings(['last_checked_at' => now()->toIso8601String()]);
        foreach (array_keys($installed) as $country) {
            try {
                $this->download($country, rememberCountry: false);
            } catch (Throwable $exception) {
                report($exception);
            }
        }
    }

    public function remove(?string $country = null): void
    {
        Cache::lock('offline-foods:install', 1200)->block(1, function () use ($country): void {
            foreach ($this->cataloguePaths() as $path) {
                if ($country === null || ($this->manifestForPath($path)['country'] ?? null) === $country) {
                    File::delete($path);
                }
            }
        });
    }

    /** @return list<string> */
    private function cataloguePaths(): array
    {
        $paths = glob($this->directory().'/[A-Z][A-Z].sqlite') ?: [];
        $legacy = $this->directory().'/catalogue.sqlite';
        if (is_file($legacy)) {
            $paths[] = $legacy;
        }
        $country = $this->settings()['country'];
        if (is_string($country) && preg_match('/\A[A-Z]{2}\z/', $country)) {
            $preferred = $this->directory().'/'.$country.'.sqlite';
            if (! is_file($preferred) && ($this->manifestForPath($legacy)['country'] ?? null) === $country) {
                $preferred = $legacy;
            }
            if (in_array($preferred, $paths, true)) {
                $paths = [$preferred, ...array_values(array_diff($paths, [$preferred]))];
            }
        }

        return $paths;
    }

    /** @return array<string, mixed>|null */
    private function manifestForPath(string $path): ?array
    {
        $database = $this->readDatabase($path);
        if ($database === null) {
            return null;
        }

        return json_decode($database->query('SELECT data FROM metadata')->fetchColumn(), true, flags: JSON_THROW_ON_ERROR);
    }

    private function readDatabase(string $path): ?PDO
    {
        if (! is_file($path)) {
            return null;
        }
        try {
            $database = new PDO('sqlite:'.$path, options: [Sqlite::ATTR_OPEN_FLAGS => Sqlite::OPEN_READONLY]);
            $database->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
            $database->exec('PRAGMA query_only=ON');
        } catch (PDOException) {
            return null;
        }

        return $database;
    }

    private function hasSearchIndex(PDO $database): bool
    {
        return $database->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='product_search'")->fetchColumn() !== false;
    }

    private function createSearchIndex(PDO $database): void
    {
        if ($this->hasSearchIndex($database)) {
            return;
        }

        $database->beginTransaction();
        try {
            $database->exec('CREATE TABLE product_search (term TEXT NOT NULL, barcode TEXT NOT NULL, PRIMARY KEY (term, barcode)) WITHOUT ROWID');
            $database->exec('CREATE INDEX product_search_barcode ON product_search (barcode)');
            $database->exec('CREATE TRIGGER products_search_delete AFTER DELETE ON products BEGIN DELETE FROM product_search WHERE barcode=old.barcode; END');
            $products = $database->query('SELECT data FROM products');
            while (($json = $products->fetchColumn()) !== false) {
                $this->indexProduct($database, json_decode($json, true, flags: JSON_THROW_ON_ERROR));
            }
            $database->commit();
        } catch (Throwable $exception) {
            $database->rollBack();
            throw $exception;
        }
    }

    /** @param array<string, mixed> $product */
    private function indexProduct(PDO $database, array $product): void
    {
        $delete = $database->prepare('DELETE FROM product_search WHERE barcode=?');
        $delete->execute([$product['barcode']]);
        $insert = $database->prepare('INSERT INTO product_search (term, barcode) VALUES (?, ?)');
        foreach ($this->searchTerms($product['name'].' '.($product['brand'] ?? '').' '.$product['barcode']) as $term) {
            $insert->execute([$term, $product['barcode']]);
        }
    }

    /** @return list<string> */
    private function searchTerms(string $text): array
    {
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = mb_strtolower(preg_replace_callback('/\p{Latin}[\p{Latin}\p{M}]*/u', fn (array $match): string => Str::ascii($match[0]), $text) ?? $text);

        return array_values(array_unique(preg_split('/[^\pL\pN]+/u', $text, flags: PREG_SPLIT_NO_EMPTY) ?: []));
    }

    private function validateCountry(string $country): void
    {
        if (! array_key_exists($country, config('offline-food-countries'))) {
            throw ValidationException::withMessages(['country' => 'Choose a country.']);
        }
    }

    /** @param array<string, mixed> $product */
    private function validateProduct(array $product): void
    {
        $valid = is_string($product['id'] ?? null) && Str::isUuid($product['id'])
            && is_string($product['barcode'] ?? null) && preg_match('/\A[0-9]{1,32}\z/', $product['barcode'])
            && is_string($product['name'] ?? null) && trim($product['name']) !== ''
            && in_array($product['nutrition_unit'] ?? null, ['g', 'ml'], true);
        foreach (['calories_per_100', 'protein_per_100', 'carbs_per_100', 'fat_per_100'] as $field) {
            $value = $product[$field] ?? null;
            $valid = $valid && is_numeric($value) && is_finite((float) $value) && (float) $value >= 0;
        }
        foreach (['brand', 'image_url', 'serving_label', 'serving_unit', 'package_label', 'package_unit'] as $field) {
            $valid = $valid && (! isset($product[$field]) || is_string($product[$field]));
        }
        foreach (['serving_quantity', 'package_quantity'] as $field) {
            $value = $product[$field] ?? null;
            $valid = $valid && ($value === null || (is_numeric($value) && is_finite((float) $value) && (float) $value >= 0));
        }
        if (! $valid) {
            throw ValidationException::withMessages(['catalogue' => 'The food download contains invalid nutrition data.']);
        }
    }
}
