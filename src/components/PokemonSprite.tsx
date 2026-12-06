import { memo, useMemo, useState } from "react";
import { Dex } from "@pkmn/dex";

interface PokemonSpriteProps {
  displayName: string;
  className?: string;
}

const globalImageIndexCache: Record<string, number> = {};

// Exact PokeAPI numeric sprite IDs for alternate forms, regional variants, and Gen 6 Megas
const POKEAPI_FORM_IDS: Record<string, number> = {
  "rotom heat": 10008,
  "rotom wash": 10009,
  "rotom frost": 10010,
  "rotom fan": 10011,
  "rotom mow": 10012,
  "meowstic female": 10025,
  "gourgeist small variety": 10030,
  "gourgeist large variety": 10031,
  "gourgeist jumbo variety": 10032,
  "alolan raichu": 10100,
  "alolan ninetales": 10104,
  "lycanroc midnight form": 10126,
  "lycanroc dusk form": 10152,
  "galarian slowbro": 10165,
  "galarian slowking": 10172,
  "galarian stunfisk": 10180,
  "hisuian arcanine": 10230,
  "hisuian typhlosion": 10233,
  "hisuian samurott": 10236,
  "hisuian zoroark": 10239,
  "hisuian goodra": 10242,
  "hisuian avalugg": 10243,
  "hisuian decidueye": 10244,
  "basculegion female": 10248,
  "paldean tauros combat breed": 10250,
  "paldean tauros blaze breed": 10251,
  "paldean tauros aqua breed": 10252,
  "palafin hero form": 10256,

  // Classic Mega Evolutions in PokeAPI/sprites
  "mega venusaur": 10033,
  "mega charizard x": 10034,
  "mega charizard y": 10035,
  "mega blastoise": 10036,
  "mega alakazam": 10037,
  "mega gengar": 10038,
  "mega kangaskhan": 10039,
  "mega pinsir": 10040,
  "mega gyarados": 10041,
  "mega aerodactyl": 10042,
  "mega mewtwo x": 10043,
  "mega mewtwo y": 10044,
  "mega ampharos": 10045,
  "mega scizor": 10046,
  "mega heracross": 10047,
  "mega houndoom": 10048,
  "mega tyranitar": 10049,
  "mega blaziken": 10050,
  "mega gardevoir": 10051,
  "mega mawile": 10052,
  "mega aggron": 10053,
  "mega medicham": 10054,
  "mega manectric": 10055,
  "mega banette": 10056,
  "mega absol": 10057,
  "mega garchomp": 10058,
  "mega lucario": 10059,
  "mega abomasnow": 10060,
  "mega swampert": 10064,
  "mega sceptile": 10065,
  "mega sableye": 10066,
  "mega altaria": 10067,
  "mega gallade": 10068,
  "mega audino": 10069,
  "mega sharpedo": 10070,
  "mega slowbro": 10071,
  "mega steelix": 10072,
  "mega pidgeot": 10073,
  "mega glalie": 10074,
  "mega metagross": 10076,
  "mega camerupt": 10087,
  "mega lopunny": 10088,
  "mega beedrill": 10090,
};

const DEX_SPECIES_ALIASES: Record<string, string> = {
  "basculegion male": "Basculegion",
  "basculegion female": "Basculegion-F",
  "florges red flower": "Florges",
  "furfrou natural form": "Furfrou",
  "gourgeist small variety": "Gourgeist-Small",
  "gourgeist large variety": "Gourgeist-Large",
  "gourgeist jumbo variety": "Gourgeist-Super",
  "lycanroc dusk form": "Lycanroc-Dusk",
  "lycanroc midnight form": "Lycanroc-Midnight",
  "meowstic female": "Meowstic-F",
  "palafin zero form": "Palafin",
  "palafin hero form": "Palafin-Hero",
  "paldean tauros aqua breed": "Tauros-Paldea-Aqua",
  "paldean tauros blaze breed": "Tauros-Paldea-Blaze",
  "paldean tauros combat breed": "Tauros-Paldea-Combat",
  "vivillon fancy pattern": "Vivillon-Fancy",
  "alolan ninetales": "Ninetales-Alola",
  "alolan raichu": "Raichu-Alola",
  "galarian slowbro": "Slowbro-Galar",
  "galarian slowking": "Slowking-Galar",
  "galarian stunfisk": "Stunfisk-Galar",
  "hisuian arcanine": "Arcanine-Hisui",
  "hisuian avalugg": "Avalugg-Hisui",
  "hisuian decidueye": "Decidueye-Hisui",
  "hisuian goodra": "Goodra-Hisui",
  "hisuian samurott": "Samurott-Hisui",
  "hisuian typhlosion": "Typhlosion-Hisui",
  "hisuian zoroark": "Zoroark-Hisui",
};

const SHOWDOWN_EXCEPTIONS: Record<string, string> = {
  "basculegion male": "basculegion",
  "basculegion female": "basculegion-f",
  "furfrou natural form": "furfrou",
  "alolan ninetales": "ninetales-alola",
  "alolan raichu": "raichu-alola",
  "florges red flower": "florges",
  "galarian slowbro": "slowbro-galar",
  "galarian slowking": "slowking-galar",
  "galarian stunfisk": "stunfisk-galar",
  "rotom wash": "rotom-wash",
  "rotom heat": "rotom-heat",
  "rotom fan": "rotom-fan",
  "rotom mow": "rotom-mow",
  "rotom frost": "rotom-frost",
  "gourgeist small variety": "gourgeist-small",
  "gourgeist large variety": "gourgeist-large",
  "gourgeist jumbo variety": "gourgeist-super",
  "hisuian arcanine": "arcanine-hisui",
  "hisuian avalugg": "avalugg-hisui",
  "hisuian decidueye": "decidueye-hisui",
  "hisuian goodra": "goodra-hisui",
  "hisuian samurott": "samurott-hisui",
  "hisuian typhlosion": "typhlosion-hisui",
  "hisuian zoroark": "zoroark-hisui",
  "kommo-o": "kommoo",
  "lycanroc dusk form": "lycanroc-dusk",
  "lycanroc midnight form": "lycanroc-midnight",
  "meowstic female": "meowstic-f",
  "mr. rime": "mrrime",
  "palafin zero form": "palafin",
  "palafin hero form": "palafin-hero",
  "paldean tauros aqua breed": "tauros-paldeaaqua",
  "paldean tauros blaze breed": "tauros-paldeablaze",
  "paldean tauros combat breed": "tauros-paldeacombat",
  "vivillon fancy pattern": "vivillon",
  "mega charizard x": "charizard-megax",
  "mega charizard y": "charizard-megay",
  "mega mewtwo x": "mewtwo-megax",
  "mega mewtwo y": "mewtwo-megay",
};

function resolveDexIds(rawName: string): { primaryId: number; baseId: number } {
  const clean = rawName.toLowerCase().trim();
  const strippedBase = clean.replace(/^mega\s+/, "").replace(/\s+[xy]$/i, "").trim();

  const dexQuery = DEX_SPECIES_ALIASES[strippedBase] || strippedBase;
  const sp = Dex.species.get(dexQuery);
  const baseId = sp.exists && sp.num > 0 ? sp.num : 1;
  const primaryId = POKEAPI_FORM_IDS[clean] || baseId;
  return { primaryId, baseId };
}

function getShowdownName(rawName: string): string {
  const cleanName = rawName.toLowerCase().trim();
  if (SHOWDOWN_EXCEPTIONS[cleanName]) return SHOWDOWN_EXCEPTIONS[cleanName];
  if (cleanName.startsWith("mega ")) {
    const base = cleanName.replace(/^mega\s+/, "").replace(/\s+[xy]$/i, "").replace(/[^a-z0-9]/g, "");
    return `${base}-mega`;
  }
  let mapped = cleanName;
  if (mapped.includes(" male")) mapped = mapped.replace(" male", "");
  if (mapped.includes(" female")) mapped = mapped.replace(" female", "-f");
  return mapped.replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-");
}

function buildSpriteSources(displayName: string): string[] {
  const { primaryId, baseId } = resolveDexIds(displayName);
  const showdownName = getShowdownName(displayName);
  const urls: string[] = [
    // 1. PokeAPI GitHub CDN: Animated 3D Showdown sprite + HD PNGs (avoids play.pokemonshowdown.com blocks/rate-limits)
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${primaryId}.gif`,
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${primaryId}.png`,
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/${primaryId}.png`,
  ];

  // 2. If form/Mega ID is distinct from base species ID (e.g. Legends: Z-A Megas), fall back to base species before Poké Ball
  if (primaryId !== baseId) {
    urls.push(
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${baseId}.gif`,
      `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${baseId}.png`
    );
  }

  // 3. Secondary CDNs (jsDelivr + Showdown mirror) + local Poké Ball SVG fallback
  urls.push(
    `https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/${baseId}.png`,
    `https://play.pokemonshowdown.com/sprites/ani/${showdownName}.gif`,
    `https://play.pokemonshowdown.com/sprites/dex/${showdownName}.png`,
    `/pokeball.svg`
  );

  return urls;
}

function PokemonSpriteComponent({ displayName, className }: PokemonSpriteProps) {
  const sources = useMemo(() => buildSpriteSources(displayName), [displayName]);

  const [prevName, setPrevName] = useState(displayName);
  const [imgIndex, setImgIndex] = useState<number>(
    () => globalImageIndexCache[displayName] ?? 0
  );

  // Reset fallback index immediately whenever displayName prop changes on a mounted element
  if (prevName !== displayName) {
    setPrevName(displayName);
    setImgIndex(globalImageIndexCache[displayName] ?? 0);
  }

  const safeIndex = Math.min(imgIndex, sources.length - 1);

  return (
    <img
      src={sources[safeIndex]}
      alt={displayName}
      onError={() => {
        if (safeIndex < sources.length - 1) {
          const nextIndex = safeIndex + 1;
          // Never permanently cache the final Poké Ball placeholder in case of transient offline blips
          if (nextIndex < sources.length - 1) {
            globalImageIndexCache[displayName] = nextIndex;
          }
          setImgIndex(nextIndex);
        }
      }}
      loading="lazy"
      decoding="async"
      className={className || "max-h-14 max-w-full object-contain select-none"}
    />
  );
}

const PokemonSprite = memo(PokemonSpriteComponent);
export default PokemonSprite;
