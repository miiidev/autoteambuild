import { useState, useCallback } from "react";
import { optimizeTeam, type OptimizedTeamResult } from "../lib/teamOptimizer";

export function useTeamBuilder() {
  const [sandboxBox, setSandboxBox] = useState<string[]>([]);
  const [lockedPokemon, setLockedPokemon] = useState<string[]>([]);
  const [optimizedStrategies, setOptimizedStrategies] = useState<OptimizedTeamResult[]>([]);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAddPokemon = useCallback((name: string) => {
    setErrorMessage(null);
    if (sandboxBox.includes(name)) {
      setErrorMessage(`${name} is already inside your sandbox workbench box.`);
      return;
    }
    if (sandboxBox.length >= 50) {
      setErrorMessage("Your workbench box is full! Max limit is 50 entries.");
      return;
    }
    setSandboxBox((prev) => [...prev, name]);
  }, [sandboxBox]);

  const handleRemovePokemon = useCallback((name: string) => {
    setSandboxBox((prev) => prev.filter((p) => p !== name));
    setLockedPokemon((prev) => prev.filter((n) => n !== name));
    setErrorMessage(null);
  }, []);

  const handleToggleLock = useCallback((name: string) => {
    setLockedPokemon((prev) => {
      if (prev.includes(name)) return prev.filter((n) => n !== name);
      if (prev.length >= 6) {
        setErrorMessage("You can only lock up to 6 Pokémon — that's a full team.");
        return prev;
      }
      setErrorMessage(null);
      return [...prev, name];
    });
  }, []);

  const handleClearBox = useCallback(() => {
    setSandboxBox([]);
    setLockedPokemon([]);
    setOptimizedStrategies([]);
    setErrorMessage(null);
  }, []);

  const handleRunOptimization = useCallback(async () => {
    if (sandboxBox.length < 6) {
      setErrorMessage("You must select at least 6 Pokémon to initialize the Champions algorithm.");
      return;
    }
    setIsOptimizing(true);
    setErrorMessage(null);
    try {
      const results = await optimizeTeam(sandboxBox, lockedPokemon);
      setOptimizedStrategies(results);
    } catch (err: any) {
      setErrorMessage(err.message || "An error occurred during Beam Search optimization.");
    } finally {
      setIsOptimizing(false);
    }
  }, [sandboxBox, lockedPokemon]);

  const exportShowdownText = useCallback((team: any[]) => {
    const text = team
      .map((p) => {
        const build = p.build;
        if (!build) return `${p.name} @ Leftovers\nAbility: Unknown\nEVs: 252 HP / 252 Spe\nHardy Nature\n- Protect`;
        return `${p.name} @ ${build.item}\nAbility: ${build.ability}\nEVs: ${build.evs}\n${build.nature} Nature\n${build.moves.map((m: string) => `- ${m}`).join("\n")}`;
      })
      .join("\n\n");
    navigator.clipboard.writeText(text);
    alert("Copied Champions Team to clipboard!");
  }, []);

  return {
    sandboxBox,
    lockedPokemon,
    optimizedStrategies,
    isOptimizing,
    errorMessage,
    setOptimizedStrategies,
    setIsOptimizing,
    setErrorMessage,
    handleAddPokemon,
    handleRemovePokemon,
    handleToggleLock,
    handleClearBox,
    handleRunOptimization,
    exportShowdownText,
  };
}
