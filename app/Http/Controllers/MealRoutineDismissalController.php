<?php

namespace App\Http\Controllers;

use App\Services\MealRoutineService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class MealRoutineDismissalController extends Controller
{
    public function store(Request $request, string $routineKey, MealRoutineService $routines): JsonResponse
    {
        $validated = $request->validate(['permanent' => ['required', 'boolean']]);

        abort_unless(collect($routines->forDate(today()))->contains('id', $routineKey), 404);

        DB::table('meal_routine_dismissals')->updateOrInsert(
            ['routine_key' => $routineKey],
            ['dismissed_on' => $validated['permanent'] ? null : today()->toDateString()],
        );

        return response()->json(['message' => 'Suggestion dismissed.']);
    }
}
