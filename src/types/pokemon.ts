export type PokemonBuild = {
  ability: string;
  item: string;
  nature: string;
  evs: string;
  moves: string[];
};

export type UsageEntry = { name: string; usage: string };

export type Pokemon = {
  name: string;
  types: string[];
  archetypes: string[];
  roles: Record<string, number>;
  builds: Record<string, PokemonBuild>;
  requires_item?: string;
  usageData?: {
    moves: UsageEntry[];
    items: UsageEntry[];
    abilities: UsageEntry[];
  };
};

export type PokemonWithRawData = Pokemon & {
  baseStats?: any;
  availableForms?: any;
};

export type TeamMember = {
  name: string;
  types?: string[];
  build?: {
    ability?: string;
    item?: string;
    nature?: string;
    evs?: string;
    moves?: string[];
  } | null;
  [key: string]: any;
};

export type AdviceCategory = "Lead" | "Pair" | "Speed" | "Counter" | "Gap" | "General";

export type TacticalNote = {
  category: AdviceCategory;
  icon: string;
  title: string;
  desc: string;
};
