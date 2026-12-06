import type { EnrichedTeamMember } from "./pokemon";

export type SharedWeakness = {
  type: string;
  weakCount: number;
  resistCount: number;
};

export type TeamSubscores = {
  defensive: number;
  roles: number;
  synergy: number;
  viability: number;
};

export type TeamEvaluation = {
  score: number;
  totalScore?: number;
  subscores?: TeamSubscores;
  uniqueTypes: string[];
  coveredRoles?: string[];
  sharedWeaknesses?: SharedWeakness[];
  breakdown: string[];
};

export type OptimizedTeamResult = {
  archetype: string;
  team: EnrichedTeamMember[];
  score: number;
  evaluation: TeamEvaluation;
  meta?: {
    elapsedMs: number;
    poolSize: number;
    totalCombinations?: number;
    engine?: "server" | "local";
  };
};

export type SavedTeam = {
  id: string;
  label: string;
  savedAt: number;
  strategy: OptimizedTeamResult;
};
