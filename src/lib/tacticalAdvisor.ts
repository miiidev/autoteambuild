import type { TeamMember, TacticalNote } from "../types/pokemon";
import { ALL_TYPES, getDefensiveMultiplier, type PType } from "./dex";

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return h;
}

function pick<T>(options: T[], seed: string): T {
  return options[hashSeed(seed) % options.length];
}

const norm = (s: string) => s.toLowerCase().replace(/[-_]/g, " ").trim();

function hasAnyMove(p: TeamMember, needles: string[]): boolean {
  const moves = p.build?.moves ?? [];
  return moves.some((m) => needles.some((n) => norm(m).includes(n)));
}

function effectiveAbility(p: TeamMember): string {
  return norm(p.build?.megaAbility || p.build?.ability || "");
}

function hasAbility(p: TeamMember, needles: string[]): boolean {
  const ab = effectiveAbility(p);
  if (!ab) return false;
  return needles.some((n) => ab.includes(n));
}

function findByMove(team: TeamMember[], needles: string[]): TeamMember[] {
  return team.filter((p) => hasAnyMove(p, needles));
}

function findByAbility(team: TeamMember[], needles: string[]): TeamMember[] {
  return team.filter((p) => hasAbility(p, needles));
}

export function getTacticalAdvice(team: TeamMember[]): TacticalNote[] {
  const advice: TacticalNote[] = [];
  if (!team || team.length === 0) return advice;

  const fakeOuts = findByMove(team, ["fake out"]);
  const tailwinds = findByMove(team, ["tailwind"]);
  const trickRooms = findByMove(team, ["trick room"]);
  const redirectors = findByMove(team, ["follow me", "rage powder"]);
  const wideGuards = findByMove(team, ["wide guard"]);
  const quickGuards = findByMove(team, ["quick guard"]);
  const taunts = findByMove(team, ["taunt"]);
  const screeners = findByMove(team, ["reflect", "light screen", "aurora veil"]);
  const perishSongs = findByMove(team, ["perish song"]);
  const protectors = findByMove(team, [
    "protect", "detect", "spiky shield", "king's shield", "kings shield",
    "baneful bunker", "obstruct", "silk trap", "burning bulwark",
  ]);
  const speedSpreads = findByMove(team, ["icy wind", "electroweb", "bulldoze"]);

  const weatherSetters = findByAbility(team, ["drizzle", "drought", "orichalcum pulse", "snow warning", "sand stream"]);
  const swiftSwims = findByAbility(team, ["swift swim"]);
  const chlorophylls = findByAbility(team, ["chlorophyll", "solar power"]);
  const sandRush = findByAbility(team, ["sand rush", "sand force"]);
  const slushRush = findByAbility(team, ["slush rush"]);
  const intimids = findByAbility(team, ["intimidate"]);
  const speedAbilities = findByAbility(team, ["unburden", "quick feet", "surge surfer"]);

  const label = (p: TeamMember) => p.activeForm || p.name;

  // Leads
  if (fakeOuts.length > 0 && tailwinds.length > 0 && fakeOuts[0] !== tailwinds[0]) {
    const a = label(fakeOuts[0]);
    const b = label(tailwinds[0]);
    advice.push({
      category: "Lead",
      title: "Fake Out + Tailwind Opening",
      desc: pick(
        [
          `Open with ${a} and ${b}. Pin the slot threatening ${b} with Fake Out so Tailwind goes up cleanly on Turn 1.`,
          `Lead ${a} alongside ${b}: Fake Out buys the tempo window needed to establish Tailwind without trading HP.`,
        ],
        `lead-tw-${a}-${b}`
      ),
    });
  } else if (fakeOuts.length > 0 && trickRooms.length > 0 && fakeOuts[0] !== trickRooms[0]) {
    const a = label(fakeOuts[0]);
    const b = label(trickRooms[0]);
    advice.push({
      category: "Lead",
      title: "Protected Trick Room Setup",
      desc: pick(
        [
          `Lead ${a} and ${b}. Flinch the opposing disruptor or double-target threat while ${b} reverses turn order.`,
          `Pair ${a} with ${b} on Turn 1 against faster offense so Trick Room resolves before ${b} can be pressured.`,
        ],
        `lead-tr-${a}-${b}`
      ),
    });
  }

  if (fakeOuts.length >= 2) {
    const [a, b] = fakeOuts;
    advice.push({
      category: "Lead",
      title: "Dual Fake Out Cycling",
      desc: `${label(a)} and ${label(b)} both carry Fake Out. Stagger their entry turns via pivots to deny opposing setup turns repeatedly.`,
    });
  }

  // Pairs
  if (weatherSetters.length > 0) {
    const setter = weatherSetters[0];
    const wAb = effectiveAbility(setter);
    let abuser: TeamMember | null = null;
    if (wAb.includes("drizzle") && swiftSwims.length > 0) abuser = swiftSwims[0];
    if ((wAb.includes("drought") || wAb.includes("orichalcum")) && chlorophylls.length > 0) abuser = chlorophylls[0];
    if (wAb.includes("sand stream") && sandRush.length > 0) abuser = sandRush[0];
    if (wAb.includes("snow warning") && slushRush.length > 0) abuser = slushRush[0];

    if (abuser && abuser !== setter) {
      advice.push({
        category: "Pair",
        title: "Weather + Sweeper Engine",
        desc: `Preserve ${label(setter)} in the back when contesting opposing weather; switching it in mid-turn immediately activates ${label(abuser)}.`,
      });
    } else {
      advice.push({
        category: "Pair",
        title: "Field Weather Control",
        desc: `Use ${label(setter)} to overwrite opposing weather conditions and tilt Fire/Water or defensive damage rolls in your favor.`,
      });
    }
  }

  if (redirectors.length > 0) {
    const r = redirectors[0];
    const partner = team.find((p) => p !== r && (p.isMega || norm(p.build?.item || "").includes("choice") || norm(p.build?.item || "").includes("life orb"))) || team.find((p) => p !== r);
    if (partner) {
      advice.push({
        category: "Pair",
        title: "Redirection Escort",
        desc: `Position ${label(r)} next to ${label(partner)} so Follow Me / Rage Powder absorbs single-target checks while ${label(partner)} attacks.`,
      });
    }
  }

  if (intimids.length >= 2) {
    const [a, b] = intimids;
    advice.push({
      category: "Pair",
      title: "Double Intimidate Rotation",
      desc: `Rotate ${label(a)} and ${label(b)} through pivot moves to stack Attack drops on physical sweepers (watch for Defiant / Clear Amulet).`,
    });
  } else if (intimids.length === 1 && screeners.length > 0) {
    advice.push({
      category: "Pair",
      title: "Layered Damage Mitigation",
      desc: `Combining ${label(intimids[0])}'s Intimidate with ${label(screeners[0])}'s screens lets bulky attackers win extended trades.`,
    });
  }

  // Speed Control
  if (tailwinds.length > 0 && trickRooms.length > 0) {
    advice.push({
      category: "Speed",
      title: "Dual Speed Mode (TailRoom)",
      desc: `Commit to Tailwind against mid-speed balance and reserve ${label(trickRooms[0])}'s Trick Room specifically to punish hyper-offense or mirror Tailwind.`,
    });
  } else if (
    tailwinds.length === 0 &&
    trickRooms.length === 0 &&
    speedSpreads.length === 0 &&
    speedAbilities.length === 0 &&
    swiftSwims.length === 0 &&
    chlorophylls.length === 0
  ) {
    advice.push({
      category: "Speed",
      title: "No Active Speed Control",
      desc: "This six lacks Tailwind, Trick Room, and Icy Wind/Electroweb. Lean on positioning, priority, and defensive switches against Tailwind teams.",
    });
  }

  // Counters
  if (wideGuards.length > 0) {
    advice.push({
      category: "Counter",
      title: "Spread Damage Shield",
      desc: `${label(wideGuards[0])}'s Wide Guard blanks Earthquake, Rock Slide, Blizzard, Make It Rain, and Heat Wave turns.`,
    });
  }
  if (quickGuards.length > 0) {
    advice.push({
      category: "Counter",
      title: "Priority Blocker",
      desc: `${label(quickGuards[0])}'s Quick Guard shuts down opposing Fake Out, Grassy Glide, and Extreme Speed.`,
    });
  }
  if (taunts.length > 0) {
    advice.push({
      category: "Counter",
      title: "Anti-Setup Taunt",
      desc: `Lead or pivot ${label(taunts[0])} into Trick Room setters, Spore users, and redirection supports.`,
    });
  }
  if (perishSongs.length > 0) {
    advice.push({
      category: "Counter",
      title: "Endgame Perish Win-Con",
      desc: `Take two early KOs, then close out bulky setup or stall endgames on a 3-turn clock with ${label(perishSongs[0])}'s Perish Song.`,
    });
  }

  // Gaps & Shared Weaknesses
  if (protectors.length < 2) {
    advice.push({
      category: "Gap",
      title: "Low Protect Density",
      desc: `Only ${protectors.length} member carries Protect. Opponents can double-target pinned slots without fearing a scout turn.`,
    });
  }

  const weakCounts: { type: PType; members: string[]; resists: string[] }[] = [];
  for (const atk of ALL_TYPES) {
    const weakMembers: string[] = [];
    const resistMembers: string[] = [];
    for (const m of team) {
      const mult = getDefensiveMultiplier(atk, m.types || ["Normal"], effectiveAbility(m));
      if (mult >= 2) weakMembers.push(label(m));
      else if (mult <= 0.5) resistMembers.push(label(m));
    }
    if (weakMembers.length >= 3) {
      weakCounts.push({ type: atk, members: weakMembers, resists: resistMembers });
    }
  }
  weakCounts.sort((a, b) => b.members.length - a.members.length);

  if (weakCounts.length > 0) {
    const worst = weakCounts[0];
    advice.push({
      category: "Gap",
      title: `Shared ${worst.type} Pressure (${worst.members.length}/6)`,
      desc:
        worst.resists.length > 0
          ? `${worst.members.join(", ")} are weak to ${worst.type}. Keep ${worst.resists.join(" or ")} healthy as your defensive pivot.`
          : `${worst.members.join(", ")} are weak to ${worst.type} with zero natural resistances on the roster. Scout ${worst.type} coverage carefully.`,
    });
  }

  if (advice.length === 0) {
    advice.push({
      category: "General",
      title: "Balanced Midrange Plan",
      desc: "Win the positioning war with defensive pivots early, preserve HP on your primary breaker, and close once checks are chipped.",
    });
  }

  return advice;
}
