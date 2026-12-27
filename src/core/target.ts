import type { Graph } from './model.ts';
import { seconds } from './model.ts';
import { fraction, replay } from './replay.ts';

export interface Plan {
  feasible: boolean;
  earliest: number;
  cuts: Map<string, number>;
  /** A lower bound from the flow dual. Equals total cut on every feasible plan. */
  minimum: number | null;
}

interface Arc {
  to: number;
  weight: number;
  remaining: number;
  back: number;
}

type Entry = [loss: number, node: number];

function push(heap: Entry[], entry: Entry) {
  let i = heap.length;
  heap.push(entry);
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent][0] <= entry[0]) break;
    heap[i] = heap[parent];
    i = parent;
  }
  heap[i] = entry;
}

function pop(heap: Entry[]): Entry {
  const best = heap[0];
  const last = heap.pop() as Entry;
  if (!heap.length) return best;
  let i = 0;
  while (2 * i + 1 < heap.length) {
    let child = 2 * i + 1;
    if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
    if (heap[child][0] >= last[0]) break;
    heap[i] = heap[child];
    i = child;
  }
  heap[i] = last;
  return best;
}

/**
 * One longest augmenting path in the residual network. Feasible timestamp
 * potentials turn maximization into Dijkstra with nonnegative edge losses.
 * Visit all nodes, including those reachable via reverse arcs from the sink.
 */
function augment(net: Arc[][], time: number[], deadline: number): number {
  const sink = net.length - 1;
  const losses = new Array<number>(net.length).fill(Number.POSITIVE_INFINITY);
  const via = new Array<Arc>(net.length);
  const heap: Entry[] = [[0, 0]];
  losses[0] = 0;
  while (heap.length) {
    const [loss, u] = pop(heap);
    if (loss !== losses[u]) continue;
    for (const edge of net[u]) {
      if (!edge.remaining) continue;
      const v = edge.to;
      const next = loss + time[v] - time[u] - edge.weight;
      if (next >= losses[v]) continue;
      losses[v] = next;
      via[v] = edge;
      push(heap, [next, v]);
    }
  }
  for (let i = 0; i < time.length; i++) time[i] -= losses[i];
  const price = time[sink] - deadline;
  if (price > 0) {
    for (let v = sink; v !== 0; ) {
      const arc = via[v];
      const reverse = net[v][arc.back];
      arc.remaining--;
      reverse.remaining++;
      v = reverse.to;
    }
  }
  return price;
}

/**
 * Inverse of replay. Minimize total seconds removed subject to one finish
 * deadline and a uniform per-job percentage cap. See docs/solver.md.
 */
export function target(graph: Graph, deadline: number, cap = 50, locked: readonly string[] = []): Plan {
  if (!seconds(deadline)) throw new Error('Target must be a nonnegative whole number of seconds.');
  const maxCuts = new Map(graph.nodes.map(({ job }) => [job.id, fraction(job.duration, cap)]));
  for (const id of locked) {
    if (!maxCuts.has(id)) throw new Error('Locked job is missing from this run.');
    maxCuts.set(id, 0);
  }
  const earliest = replay(graph, maxCuts).elapsed;
  if (deadline < earliest) return { feasible: false, earliest, cuts: maxCuts, minimum: null };
  const cuts = new Map<string, number>();
  if (deadline >= graph.baseline) return { feasible: true, earliest, cuts, minimum: 0 };

  const count = graph.nodes.length;
  const sink = 2 * count + 1;
  const net: Arc[][] = Array.from({ length: sink + 1 }, () => []);
  const time = new Array<number>(sink + 1).fill(0);
  function add(from: number, to: number, weight: number, capacity = count + 1) {
    const back = net[to].length;
    net[to].push({ to: from, weight: -weight, back: net[from].length, remaining: 0 });
    net[from].push({ to, weight, back, remaining: capacity });
  }

  for (const [i, { job, parents, gap }] of graph.nodes.entries()) {
    const start = 2 * i + 1;
    const end = start + 1;
    time[start] = job.start;
    time[end] = job.start + job.duration;
    if (!parents.length) add(0, start, gap);
    for (const p of parents) add(2 * p + 2, start, gap);
    // Only the first unit earns the full duration. All further units earn
    // the irreducible part. Infinite capacities only need to exceed count.
    add(start, end, job.duration, 1);
    add(start, end, job.duration - (maxCuts.get(job.id) as number));
    add(end, sink, 0);
  }
  time[sink] = graph.baseline;
  // Anchor the final potential at the requested deadline even if the last
  // augmentation leaves a much shorter path. This edge never carries flow.
  add(0, sink, deadline);
  let lowerBound = 0;
  for (let round = 0; round <= count; round++) {
    const price = augment(net, time, deadline);
    if (!price) break;
    lowerBound += price;
  }

  for (const [i, { job }] of graph.nodes.entries()) {
    const cut = Math.max(0, job.duration - (time[2 * i + 2] - time[2 * i + 1]));
    if (cut > (maxCuts.get(job.id) as number)) throw new Error('Plan exceeds the job cap.');
    if (cut) cuts.set(job.id, cut);
  }
  const check = replay(graph, cuts);
  if (check.elapsed > deadline || check.workSaved !== lowerBound) {
    throw new Error('Could not certify this plan. Please report the graph shape.');
  }
  return { feasible: true, earliest, cuts, minimum: lowerBound };
}
