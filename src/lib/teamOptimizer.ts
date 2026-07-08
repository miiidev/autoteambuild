import type { TeamEvaluation, OptimizedTeamResult } from "../types/api";

export type { TeamEvaluation, OptimizedTeamResult };

// Ensure this matches the URL/port where your FastAPI server runs.
// No trailing slash - it's stripped below before building request URLs so
// that a stray "/" here (or not) never produces a double slash.
const API_BASE_URL = import.meta.env.NEXT_PUBLIC_API_URL || "https://autoteambuild.onrender.com";

/**
 * Sends the candidate box to the Python FastAPI backend to build the best
 * available VGC teams using the trained MaskablePPO model.
 *
 * @param lockedPokemon - Pokemon (must be a subset of `box`, max 6) that the
 * optimizer is required to keep on every suggested team.
 */
export async function optimizeTeam(box: string[], lockedPokemon: string[] = []): Promise<OptimizedTeamResult[]> {
    // Filter out empty strings or invalid entries just to be safe
    const safeBox = box.filter(name => name.trim() !== "");
    // Locks only make sense for Pokemon actually in the box being sent
    const safeLocked = lockedPokemon.filter(name => name.trim() !== "" && safeBox.includes(name));

    const baseUrl = API_BASE_URL.replace(/\/+$/, "");

    try {
        const response = await fetch(`${baseUrl}/api/optimize`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            // The Python DraftRequest expects 'pokemon_pool' and 'locked_pokemon' arrays
            body: JSON.stringify({ pokemon_pool: safeBox, locked_pokemon: safeLocked }),
        });

        if (!response.ok) {
            // Attempt to read the error detail from FastAPI
            const errorData = await response.json().catch(() => null);
            const detail = errorData?.detail || response.statusText;
            throw new Error(`Failed to optimize team: ${detail}`);
        }

        const results: OptimizedTeamResult[] = await response.json();
        return results;

    } catch (error) {
        console.error("Error calling Python optimizer API:", error);
        throw error;
    }
}
