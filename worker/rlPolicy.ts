import rawWeights from "./modelWeights.json";

interface LayerJson {
  w: number[][];
  b: number[];
}

interface ExportedWeights {
  meta: {
    architecture: string;
    poolSize: number;
    rawFeatDim: number;
    inPerSlot: number;
  };
  slotEncoder: [LayerJson, LayerJson];
  logitHead: [LayerJson, LayerJson, LayerJson];
}

interface CompiledLayer {
  inDim: number;
  outDim: number;
  w: Float32Array;
  b: Float32Array;
}

function compileLayer(layer: LayerJson): CompiledLayer {
  const outDim = layer.b.length;
  const inDim = layer.w[0]?.length || 0;
  const w = new Float32Array(outDim * inDim);
  const b = new Float32Array(outDim);
  for (let o = 0; o < outDim; o++) {
    b[o] = layer.b[o];
    const row = layer.w[o];
    const offset = o * inDim;
    for (let i = 0; i < inDim; i++) {
      w[offset + i] = row[i];
    }
  }
  return { inDim, outDim, w, b };
}

function silu(x: number): number {
  return x / (1 + Math.exp(-x));
}

function linearSilu(layer: CompiledLayer, input: Float32Array, out: Float32Array): void {
  const { inDim, outDim, w, b } = layer;
  for (let o = 0; o < outDim; o++) {
    let sum = b[o];
    const offset = o * inDim;
    for (let i = 0; i < inDim; i++) {
      sum += w[offset + i] * input[i];
    }
    out[o] = silu(sum);
  }
}

function linearScalar(layer: CompiledLayer, input: Float32Array): number {
  const { inDim, w, b } = layer;
  let sum = b[0];
  for (let i = 0; i < inDim; i++) {
    sum += w[i] * input[i];
  }
  return sum;
}

class CompiledEquivariantPolicy {
  readonly poolSize: number;
  readonly rawFeatDim: number;
  readonly hiddenDim: number;
  private readonly se0: CompiledLayer;
  private readonly se1: CompiledLayer;
  private readonly lh0: CompiledLayer;
  private readonly lh1: CompiledLayer;
  private readonly lh2: CompiledLayer;

  constructor(data: ExportedWeights) {
    this.poolSize = data.meta.poolSize;
    this.rawFeatDim = data.meta.rawFeatDim;
    this.se0 = compileLayer(data.slotEncoder[0]);
    this.se1 = compileLayer(data.slotEncoder[1]);
    this.lh0 = compileLayer(data.logitHead[0]);
    this.lh1 = compileLayer(data.logitHead[1]);
    this.lh2 = compileLayer(data.logitHead[2]);
    this.hiddenDim = this.se1.outDim;
  }

  encodeSlot(avail: number, chosen: number, featSlice: Float32Array): Float32Array {
    const inVec = new Float32Array(2 + this.rawFeatDim);
    inVec[0] = avail;
    inVec[1] = chosen;
    inVec.set(featSlice, 2);

    const h0 = new Float32Array(this.se0.outDim);
    const h1 = new Float32Array(this.se1.outDim);
    linearSilu(this.se0, inVec, h0);
    linearSilu(this.se1, h0, h1);
    return h1;
  }

  /**
   * Preprojects `W_slot * embUnchosen[i] + w_avail * 1 + b` once per box slot so per-step
   * evaluation skips 2/3 of the first logit-head matrix multiply and stays well below
   * Cloudflare Workers Free-Tier's 10ms CPU ceiling.
   */
  private preprojectSlotPart(embUnchosen: Float32Array): Float32Array {
    const H = this.hiddenDim;
    const outDim = this.lh0.outDim;
    const inDim = this.lh0.inDim; // 3*H + 2
    const w = this.lh0.w;
    const b = this.lh0.b;
    const proj = new Float32Array(outDim);

    for (let o = 0; o < outDim; o++) {
      const rowOff = o * inDim;
      let sum = b[o] + w[rowOff + H * 3]; // + w_avail * 1.0 (chosen=0)
      for (let i = 0; i < H; i++) {
        sum += w[rowOff + i] * embUnchosen[i];
      }
      proj[o] = sum;
    }
    return proj;
  }

  private projectContextPart(
    teamCtx: Float32Array,
    poolCtx: Float32Array,
    ctxProjOut: Float32Array
  ): void {
    const H = this.hiddenDim;
    const outDim = this.lh0.outDim;
    const inDim = this.lh0.inDim;
    const w = this.lh0.w;

    for (let o = 0; o < outDim; o++) {
      const teamOff = o * inDim + H;
      const poolOff = o * inDim + H * 2;
      let sum = 0;
      for (let i = 0; i < H; i++) {
        sum += w[teamOff + i] * teamCtx[i] + w[poolOff + i] * poolCtx[i];
      }
      ctxProjOut[o] = sum;
    }
  }

  runRollouts(
    poolCatIndices: number[],
    lockedCatIndices: number[],
    getFeatureSlice: (catIdx: number) => Float32Array,
    nRollouts = 16
  ): number[][] {
    const validCount = poolCatIndices.length;
    const freeNeeded = 6 - lockedCatIndices.length;
    if (freeNeeded <= 0) {
      return [[...lockedCatIndices].sort((a, b) => a - b)];
    }

    const H = this.hiddenDim;
    const lh0Out = this.lh0.outDim;

    const embUnchosen: Float32Array[] = new Array(validCount);
    const embChosen: Float32Array[] = new Array(validCount);
    const slotProjs: Float32Array[] = new Array(validCount);

    // Precompute total unchosen sum so poolCtx updates in O(H) instead of O(N*H)
    const totalUnchosenSum = new Float32Array(H);

    for (let i = 0; i < validCount; i++) {
      const feat = getFeatureSlice(poolCatIndices[i]);
      const eu = this.encodeSlot(1.0, 0.0, feat);
      embUnchosen[i] = eu;
      embChosen[i] = this.encodeSlot(1.0, 1.0, feat);
      slotProjs[i] = this.preprojectSlotPart(eu);
      for (let d = 0; d < H; d++) totalUnchosenSum[d] += eu[d];
    }

    const lockedSlots: number[] = [];
    for (const lCat of lockedCatIndices) {
      const slot = poolCatIndices.indexOf(lCat);
      if (slot >= 0) lockedSlots.push(slot);
    }

    const teams: number[][] = [];
    const chosenFlags = new Uint8Array(validCount);
    const logits = new Float32Array(validCount);
    const probs = new Float32Array(validCount);

    const teamSum = new Float32Array(H);
    const availSum = new Float32Array(H);
    const teamCtx = new Float32Array(H);
    const poolCtx = new Float32Array(H);
    const ctxProj = new Float32Array(lh0Out);
    const l0 = new Float32Array(lh0Out);
    const l1 = new Float32Array(this.lh1.outDim);

    for (let r = 0; r < nRollouts; r++) {
      chosenFlags.fill(0);
      teamSum.fill(0);
      availSum.set(totalUnchosenSum);
      let chosenCount = 0;

      for (const ls of lockedSlots) {
        chosenFlags[ls] = 1;
        chosenCount++;
        const ec = embChosen[ls];
        const eu = embUnchosen[ls];
        for (let d = 0; d < H; d++) {
          teamSum[d] += ec[d];
          availSum[d] -= eu[d];
        }
      }

      const deterministic = r === 0;
      const temp = r < 5 ? 0.6 : 1.0;

      for (let step = 0; step < freeNeeded; step++) {
        const cDenom = Math.max(1, chosenCount);
        const aDenom = Math.max(1, validCount - chosenCount);
        for (let d = 0; d < H; d++) {
          teamCtx[d] = teamSum[d] / cDenom;
          poolCtx[d] = availSum[d] / aDenom;
        }

        this.projectContextPart(teamCtx, poolCtx, ctxProj);

        for (let i = 0; i < validCount; i++) {
          if (chosenFlags[i] === 1) {
            logits[i] = -1e9;
            continue;
          }
          const sp = slotProjs[i];
          for (let d = 0; d < lh0Out; d++) {
            l0[d] = silu(sp[d] + ctxProj[d]);
          }
          linearSilu(this.lh1, l0, l1);
          logits[i] = linearScalar(this.lh2, l1);
        }

        let pickedSlot = -1;
        if (deterministic) {
          let bestLogit = -Infinity;
          for (let i = 0; i < validCount; i++) {
            if (chosenFlags[i] === 0 && logits[i] > bestLogit) {
              bestLogit = logits[i];
              pickedSlot = i;
            }
          }
        } else {
          let maxL = -Infinity;
          for (let i = 0; i < validCount; i++) {
            if (chosenFlags[i] === 0 && logits[i] > maxL) maxL = logits[i];
          }
          let sumExp = 0;
          for (let i = 0; i < validCount; i++) {
            if (chosenFlags[i] === 0) {
              const e = Math.exp((logits[i] - maxL) / temp);
              probs[i] = e;
              sumExp += e;
            } else {
              probs[i] = 0;
            }
          }
          let draw = Math.random() * sumExp;
          for (let i = 0; i < validCount; i++) {
            if (chosenFlags[i] === 0) {
              draw -= probs[i];
              if (draw <= 0) {
                pickedSlot = i;
                break;
              }
            }
          }
        }

        if (pickedSlot < 0) {
          for (let i = 0; i < validCount; i++) {
            if (chosenFlags[i] === 0) {
              pickedSlot = i;
              break;
            }
          }
        }

        chosenFlags[pickedSlot] = 1;
        chosenCount++;
        const ec = embChosen[pickedSlot];
        const eu = embUnchosen[pickedSlot];
        for (let d = 0; d < H; d++) {
          teamSum[d] += ec[d];
          availSum[d] -= eu[d];
        }
      }

      const teamCat: number[] = [];
      for (let i = 0; i < validCount; i++) {
        if (chosenFlags[i] === 1) teamCat.push(poolCatIndices[i]);
      }
      teamCat.sort((a, b) => a - b);
      teams.push(teamCat);
    }

    return teams;
  }
}

let _cachedPolicy: CompiledEquivariantPolicy | null = null;

export function getEdgePolicy(): CompiledEquivariantPolicy {
  if (!_cachedPolicy) {
    _cachedPolicy = new CompiledEquivariantPolicy(rawWeights as unknown as ExportedWeights);
  }
  return _cachedPolicy;
}
