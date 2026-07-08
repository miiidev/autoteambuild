/**
 * Parses competitive showdown EV strings into a structured statistics map.
 * E.g., "252 HP / 4 SpD / 252 Spe" -> { hp: 252, ... }
 */
export const parseEVsToMap = (evString: string): Record<string, number> => {
  const evMap: Record<string, number> = {
    hp: 0,
    attack: 0,
    defense: 0,
    "special-attack": 0,
    "special-defense": 0,
    speed: 0,
  };
  if (!evString) return evMap;

  const parts = evString.split("/");
  parts.forEach((part) => {
    const match = part.trim().match(/^(\d+)\s+(.+)$/);
    if (match) {
      const val = parseInt(match[1], 10);
      const label = match[2].toLowerCase().trim();

      if (label === "hp") evMap["hp"] = val;
      else if (label === "atk" || label === "attack") evMap["attack"] = val;
      else if (label === "def" || label === "defense") evMap["defense"] = val;
      else if (label === "spa" || label === "special-attack" || label === "spatk") evMap["special-attack"] = val;
      else if (label === "spd" || label === "special-defense" || label === "spdef") evMap["special-defense"] = val;
      else if (label === "spe" || label === "speed") evMap["speed"] = val;
    }
  });
  return evMap;
};
