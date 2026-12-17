<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

final class DemoSeeder extends Seeder
{
    public function run(): void
    {
        foreach (range(1, 10) as $number) {
            DB::table('users')->insert([
                'name' => "Demo user {$number}",
                'email' => "demo{$number}@example.com",
                'password' => Hash::make('password'),
                'email_verified_at' => rand(0, 1) === 1 ? now() : null,
            ]);
        }
    }
}
