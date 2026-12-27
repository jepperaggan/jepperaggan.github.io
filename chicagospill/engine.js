/* Chicago engine: deal, swap rounds with hand scoring, Chicago call, tricks.
   No DOM in here, so it can be tested on its own (node chicagospill/engine.test.js). */
(function (root) {
"use strict";

const SUITS = ["♠", "♥", "♦", "♣"];
const RED = [false, true, true, false];
const RANKS = ["", "", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]; // ace is 14
const GOAL = 50, LAST_TRICK = 5, CHICAGO = 15;
const HANDS = [
  { k: "hoy", l: "Høyeste kort", v: 0 }, { k: "par", l: "Par", v: 1 }, { k: "topar", l: "To par", v: 2 },
  { k: "tress", l: "Tress", v: 3 }, { k: "straight", l: "Straight", v: 4 }, { k: "flush", l: "Flush", v: 5 },
  { k: "hus", l: "Hus", v: 6 }, { k: "fire", l: "Fire like", v: 7 }, { k: "sf", l: "Straight flush", v: 8 },
  { k: "royal", l: "Royal flush", v: 52 }
];

const label = c => RANKS[c.r] + SUITS[c.s];

function shuffle(a, rnd) {
  rnd = rnd || Math.random;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function newDeck(rnd) {
  const d = []; let id = 0;
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ id: id++, r, s });
  return shuffle(d, rnd);
}

/* ---------- Poker hands ---------- */

// Returns { cat, score: [cat, ...tiebreak ranks], cards } for a hand of up to 5 cards.
// Bigger score array (compared left to right) is the better hand.
function evaluate(hand) {
  const by = new Map();
  for (const c of hand) by.set(c.r, (by.get(c.r) || 0) + 1);
  // Ranks ordered by how many, then how high: [K,K,K,4,4] -> [13,4]
  const groups = [...by].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const counts = groups.map(g => g[1]), ranks = groups.map(g => g[0]);
  const five = hand.length === 5;
  const flush = five && hand.every(c => c.s === hand[0].s);
  let high = 0;
  if (five && groups.length === 5) {
    const rs = ranks.slice().sort((a, b) => b - a);
    if (rs[0] - rs[4] === 4) high = rs[0];
    else if (rs.join() === "14,5,4,3,2") high = 5; // A-2-3-4-5
  }
  let cat;
  if (high && flush) cat = high === 14 ? 9 : 8;
  else if (counts[0] === 4) cat = 7;
  else if (counts[0] === 3 && counts[1] === 2) cat = 6;
  else if (flush) cat = 5;
  else if (high) cat = 4;
  else if (counts[0] === 3) cat = 3;
  else if (counts[0] === 2 && counts[1] === 2) cat = 2;
  else if (counts[0] === 2) cat = 1;
  else cat = 0;
  const score = [cat].concat(high ? [high] : ranks);
  // The cards that make the hand, to show on the table.
  const cards = cat >= 4 && cat !== 7 ? hand.slice() : hand.filter(c => by.get(c.r) >= 2);
  return { cat, score, cards: cat === 0 ? [] : cards };
}
function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; }
  return 0;
}

/* ---------- Sorting a hand: by suit, black and red alternating (♠ ♥ ♣ ♦), then by number ---------- */
const SUIT_ORDER = [0, 1, 3, 2];
const sortHand = hand => hand.slice().sort((a, b) => SUIT_ORDER.indexOf(a.s) * 100 + a.r - (SUIT_ORDER.indexOf(b.s) * 100 + b.r));

/* ---------- Game state ---------- */

const total = p => p.score;
const swapsFor = g => g.players.some(p => p.score >= 25) && g.opts.three ? 3 : 2;
const maySwap = (g, i) => !(g.opts.stop && g.players[i].score >= GOAL);
const next = (g, i) => (i + 1) % g.players.length;

function newGame(names, opts, rnd) {
  const g = {
    v: 1, deal: 0, dealer: -1,
    opts: { stop: true, three: true, ...(opts || {}) },
    players: names.map(name => ({ name, score: 0, hand: [] })),
    winner: -1, finished: false
  };
  return newDeal(g, rnd);
}

function newDeal(g, rnd) {
  const n = g.players.length, deck = newDeck(rnd);
  g.deal++; g.dealer = next(g, g.dealer);
  g.players.forEach(p => { p.hand = deck.splice(0, 5); p.tricks = 0; p.swapped = null; });
  g.stock = deck; g.muck = [];
  g.phase = "swap"; g.swap = 1; g.turn = next(g, g.dealer);
  g.counts = [];              // one entry per hand count: { swap, seat, cat, points, cards }
  g.chicago = -1; g.trick = []; g.tricks = []; g.lead = -1; g.result = null; g.dealOver = false;
  // Everyone stopped at 50: count the hands once and go straight to the tricks.
  if (!anySwap(g)) { scoreHands(g); toCall(g); } else skipNoSwap(g);
  return g;
}

// Players stopped at 50 are passed over automatically (someone can always swap when this runs).
const anySwap = g => g.players.some((p, i) => maySwap(g, i));
function skipNoSwap(g) {
  if (g.phase === "swap" && !maySwap(g, g.turn)) { g.players[g.turn].swapped = 0; advanceSwap(g); }
}

function draw(g) {
  if (!g.stock.length) { g.stock = shuffle(g.muck); g.muck = []; }
  return g.stock.shift();
}

// Swap the given cards (0 to 5 of them). Returns the new cards.
function swap(g, seat, ids) {
  if (g.phase !== "swap" || g.turn !== seat) throw new Error("not your swap");
  if (!maySwap(g, seat)) throw new Error("byttestopp");
  const p = g.players[seat], set = new Set(ids);
  if (set.size !== ids.length || ids.some(id => !p.hand.some(c => c.id === id))) throw new Error("bad cards");
  const out = p.hand.filter(c => set.has(c.id));
  p.hand = p.hand.filter(c => !set.has(c.id));
  const got = [];
  for (let i = 0; i < out.length; i++) { const c = draw(g); if (c) got.push(c); }
  g.muck.push(...out); // after drawing, so nobody gets back what they threw
  p.hand.push(...got);
  p.swapped = out.length;
  advanceSwap(g);
  return got;
}

function advanceSwap(g) {
  g.turn = next(g, g.turn);
  if (g.turn !== next(g, g.dealer)) return skipNoSwap(g);
  scoreHands(g);
  if (g.swap < swapsFor(g) && anySwap(g)) {
    g.swap++; g.players.forEach(p => { p.swapped = null; });
    skipNoSwap(g);
  } else toCall(g);
}

// Only the best hand at the table scores. Exactly equal best hands: nobody scores.
function scoreHands(g) {
  const ev = g.players.map(p => evaluate(p.hand));
  let best = -1, tie = false;
  ev.forEach((e, i) => {
    if (best < 0) { best = i; return; }
    const d = compare(e.score, ev[best].score);
    if (d > 0) { best = i; tie = false; } else if (d === 0) tie = true;
  });
  const e = ev[best], points = tie ? 0 : HANDS[e.cat].v;
  const entry = { swap: g.swap, seat: tie || !points ? -1 : best, cat: e.cat, points, tie: tie && e.cat > 0, cards: points ? e.cards : [] };
  if (entry.seat >= 0) g.players[best].score += points;
  g.counts.push(entry);
  return entry;
}

function toCall(g) { g.phase = "call"; g.turn = next(g, g.dealer); }

// Each player in turn says Chicago or not. The first to say it leads.
function call(g, seat, yes) {
  if (g.phase !== "call" || g.turn !== seat) throw new Error("not your call");
  if (yes) { g.chicago = seat; return startPlay(g, seat); }
  g.turn = next(g, g.turn);
  if (g.turn === next(g, g.dealer)) startPlay(g, g.turn);
}
function startPlay(g, leader) { g.phase = "play"; g.turn = g.lead = leader; g.trick = []; }

// Cards this player may play now: must follow the suit led if able.
function legal(g, seat) {
  const hand = g.players[seat].hand;
  if (!g.trick.length) return hand.slice();
  const led = g.trick[0].c.s, same = hand.filter(c => c.s === led);
  return same.length ? same : hand.slice();
}

function play(g, seat, id) {
  if (g.phase !== "play" || g.turn !== seat) throw new Error("not your turn");
  const p = g.players[seat], c = p.hand.find(x => x.id === id);
  if (!c) throw new Error("no card");
  if (!legal(g, seat).some(x => x.id === id)) throw new Error("must follow suit");
  p.hand = p.hand.filter(x => x.id !== id);
  g.trick.push({ seat, c });
  if (g.trick.length < g.players.length) { g.turn = next(g, seat); return null; }
  const led = g.trick[0].c.s;
  const win = g.trick.reduce((a, t) => t.c.s === led && t.c.r > a.c.r ? t : a, g.trick[0]).seat;
  g.players[win].tricks++;
  g.tricks.push({ cards: g.trick, winner: win });
  g.trick = [];
  g.turn = g.lead = win;
  if (g.tricks.length === 5) endDeal(g, win);
  return win;
}

function endDeal(g, last) {
  g.phase = "over"; g.dealOver = true;
  const before = g.players[last].score;
  let r;
  if (g.chicago >= 0) {
    const ok = g.players[g.chicago].tricks === 5;
    g.players[g.chicago].score += ok ? CHICAGO : -CHICAGO;
    r = { kind: "chicago", seat: g.chicago, ok, points: ok ? CHICAGO : -CHICAGO, last };
  } else {
    g.players[last].score += LAST_TRICK;
    r = { kind: "last", seat: last, points: LAST_TRICK, last };
  }
  g.result = r;
  // You need 50 before your last trick to win (a successful Chicago takes the last trick too).
  if (before >= GOAL && (g.chicago < 0 || (r.ok && g.chicago === last))) { g.winner = last; g.finished = true; }
}

function nextDeal(g, rnd) { if (!g.dealOver || g.finished) throw new Error("deal not over"); return newDeal(g, rnd); }

const api = {
  SUITS, RED, RANKS, HANDS, GOAL, LAST_TRICK, CHICAGO, label, shuffle, newDeck,
  evaluate, compare, sortHand, swapsFor, maySwap, newGame, nextDeal, swap, call, legal, play, total
};
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Chicago = api;
})(this);
