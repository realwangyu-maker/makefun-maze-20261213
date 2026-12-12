// Maze generation and pathfinding. Pure logic, no DOM: the Node test suite
// imports this file directly.
//
// A maze is cols x rows cells. Each cell stores a wall bitmask
// (N=1, E=2, S=4, W=8). Carving always clears the matching bit on both
// sides of a wall, so the two neighbours can never disagree.

export const WALL = { N: 1, E: 2, S: 4, W: 8 };
export const DIRS = [
  { dx: 0, dy: -1, wall: WALL.N, opposite: WALL.S, name: 'north' },
  { dx: 1, dy: 0, wall: WALL.E, opposite: WALL.W, name: 'east' },
  { dx: 0, dy: 1, wall: WALL.S, opposite: WALL.N, name: 'south' },
  { dx: -1, dy: 0, wall: WALL.W, opposite: WALL.E, name: 'west' },
];

export const idx = (maze, x, y) => y * maze.cols + x;
export const inBounds = (maze, x, y) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;

export function generateMaze(cols, rows, rng, braid = 0.12) {
  const cells = new Uint8Array(cols * rows).fill(15);
  const maze = { cols, rows, cells };
  const visited = new Uint8Array(cols * rows);
  // Iterative recursive-backtracker from a random cell.
  const startX = rng.int(cols);
  const startY = rng.int(rows);
  const stack = [[startX, startY]];
  visited[idx(maze, startX, startY)] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = x + d.dx;
      const ny = y + d.dy;
      return inBounds(maze, nx, ny) && !visited[idx(maze, nx, ny)];
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const d = rng.pick(options);
    const nx = x + d.dx;
    const ny = y + d.dy;
    cells[idx(maze, x, y)] &= ~d.wall;
    cells[idx(maze, nx, ny)] &= ~d.opposite;
    visited[idx(maze, nx, ny)] = 1;
    stack.push([nx, ny]);
  }
  // Braiding: knock through some dead ends so the vault has loops to flee
  // around instead of one perfect-tree solution path.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const walls = cells[idx(maze, x, y)];
      const open = DIRS.filter((d) => !(walls & d.wall)).length;
      if (open !== 1 || !rng.chance(braid)) continue;
      const closed = DIRS.filter((d) => (walls & d.wall) && inBounds(maze, x + d.dx, y + d.dy));
      if (!closed.length) continue;
      const d = rng.pick(closed);
      cells[idx(maze, x, y)] &= ~d.wall;
      cells[idx(maze, x + d.dx, y + d.dy)] &= ~d.opposite;
    }
  }
  return maze;
}

export function openNeighbours(maze, x, y) {
  const walls = maze.cells[idx(maze, x, y)];
  const out = [];
  for (const d of DIRS) {
    if (walls & d.wall) continue;
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (inBounds(maze, nx, ny)) out.push({ x: nx, y: ny, dir: d });
  }
  return out;
}

// Breadth-first distances from one cell; -1 where unreachable (never, in a
// carved maze, but the tests assert exactly that).
export function bfsDistances(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [[sx, sy]];
  dist[idx(maze, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const n of openNeighbours(maze, x, y)) {
      if (dist[idx(maze, n.x, n.y)] !== -1) continue;
      dist[idx(maze, n.x, n.y)] = dist[idx(maze, x, y)] + 1;
      queue.push([n.x, n.y]);
    }
  }
  return dist;
}

// A* over maze cells with a Manhattan heuristic and a binary heap. Returns
// the cell list from start to goal inclusive, or null if there is no route.
export function findPath(maze, sx, sy, gx, gy) {
  if (!inBounds(maze, sx, sy) || !inBounds(maze, gx, gy)) return null;
  const size = maze.cols * maze.rows;
  const gScore = new Float64Array(size).fill(Infinity);
  const cameFrom = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const heuristic = (x, y) => Math.abs(x - gx) + Math.abs(y - gy);
  const heap = []; // [fScore, cellIndex]
  const push = (f, i) => {
    heap.push([f, i]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1;
        const r = l + 1;
        let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };
  const start = idx(maze, sx, sy);
  const goal = idx(maze, gx, gy);
  gScore[start] = 0;
  push(heuristic(sx, sy), start);
  while (heap.length) {
    const [, current] = pop();
    if (current === goal) {
      const path = [];
      for (let i = current; i !== -1; i = cameFrom[i]) {
        path.push({ x: i % maze.cols, y: Math.floor(i / maze.cols) });
      }
      return path.reverse();
    }
    if (closed[current]) continue;
    closed[current] = 1;
    const cx = current % maze.cols;
    const cy = Math.floor(current / maze.cols);
    for (const n of openNeighbours(maze, cx, cy)) {
      const ni = idx(maze, n.x, n.y);
      const tentative = gScore[current] + 1;
      if (tentative >= gScore[ni]) continue;
      gScore[ni] = tentative;
      cameFrom[ni] = current;
      push(tentative + heuristic(n.x, n.y), ni);
    }
  }
  return null;
}

export function farthestCell(maze, sx, sy) {
  const dist = bfsDistances(maze, sx, sy);
  let best = { x: sx, y: sy, dist: 0 };
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = dist[idx(maze, x, y)];
      if (d > best.dist) best = { x, y, dist: d };
    }
  }
  return best;
}

// Greedily choose `count` cells that are far from the start and far from
// each other (by true maze distance), so shards force real exploration.
export function spreadCells(maze, sx, sy, count, rng, minFromStart = 6) {
  const fromStart = bfsDistances(maze, sx, sy);
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = fromStart[idx(maze, x, y)];
      if (d >= minFromStart) candidates.push({ x, y, d, jitter: rng() * 4 });
    }
  }
  candidates.sort((a, b) => b.d + b.jitter - (a.d + a.jitter));
  const chosen = [];
  const fields = [];
  for (const c of candidates) {
    if (chosen.length >= count) break;
    const tooClose = fields.some((f) => f[idx(maze, c.x, c.y)] < Math.max(5, maze.cols * 0.32));
    if (tooClose) continue;
    chosen.push({ x: c.x, y: c.y });
    fields.push(bfsDistances(maze, c.x, c.y));
  }
  // Relax the spacing rather than ever returning short.
  for (const c of candidates) {
    if (chosen.length >= count) break;
    if (!chosen.some((k) => k.x === c.x && k.y === c.y)) chosen.push({ x: c.x, y: c.y });
  }
  return chosen;
}

// The expanded tile grid the renderer and the collision solver share:
// (2*cols+1) x (2*rows+1), 1 = solid stone, 0 = open floor. Cell (x,y)
// centres on tile (2x+1, 2y+1); a carved passage clears the tile between.
export function tileGrid(maze) {
  const w = maze.cols * 2 + 1;
  const h = maze.rows * 2 + 1;
  const tiles = new Uint8Array(w * h).fill(1);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      tiles[(2 * y + 1) * w + (2 * x + 1)] = 0;
      const walls = maze.cells[idx(maze, x, y)];
      if (!(walls & WALL.E)) tiles[(2 * y + 1) * w + (2 * x + 2)] = 0;
      if (!(walls & WALL.S)) tiles[(2 * y + 2) * w + (2 * x + 1)] = 0;
    }
  }
  return { w, h, tiles };
}
