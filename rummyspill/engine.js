/* Rummy engine: cards, melds and the round contracts.
   No DOM in here, so it can be tested on its own. */
(function (root) {
"use strict";

const SUITS = ["♠", "♥", "♦", "♣"];
const RED = [false, true, true, false];
const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];

// ✱ = stjerne (three alike), ▬ = stripe (four in a row, same suit)
const ROUNDS = [
  { s: 2, t: 0, cards: 8 }, { s: 1, t: 1, cards: 9 }, { s: 0, t: 2, cards: 10 },
  { s: 3, t: 0, cards: 10 }, { s: 2, t: 1, cards: 10 }, { s: 1, t: 2, cards: 10 }
];
const cardsFor = (round, nPlayers) => nPlayers >= 3 ? 10 : ROUNDS[round].cards;

const isWild = c => c.r === 0 || c.r === 2;
const points = c => (c.r === 0 || c.r === 2) ? 25 : c.r === 1 ? 15 : c.r >= 10 ? 10 : 5;
const label = c => c.r === 0 ? "Joker" : RANKS[c.r] + SUITS[c.s];

function shuffle(a, rnd) {
  rnd = rnd || Math.random;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Two decks plus four jokers: 108 cards.
function newDeck(rnd) {
  const d = []; let id = 0;
  for (let k = 0; k < 2; k++) {
    for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) d.push({ id: id++, r, s });
    for (let j = 0; j < 2; j++) d.push({ id: id++, r: 0, s: -1 });
  }
  return shuffle(d, rnd);
}

/* ---------- Melds ---------- */

// A star: 3+ cards of one rank. Never more wild cards than real ones.
function setLayout(cards) {
  if (cards.length < 3) return null;
  const nat = cards.filter(c => !isWild(c)), w = cards.length - nat.length;
  if (!nat.length || w > nat.length) return null;
  const r = nat[0].r;
  if (nat.some(c => c.r !== r)) return null;
  return { rank: r, order: nat.concat(cards.filter(isWild)).map(c => ({ c, as: r })) };
}

// A stripe: 4+ cards in a row in one suit. Ace is low (A-2-3-4) or high (J-Q-K-A), no wrapping.
// Wild cards fill the gaps first, then extend upwards, then downwards.
function runLayout(cards) {
  if (cards.length < 4) return null;
  const nat = cards.filter(c => !isWild(c)), wild = cards.filter(isWild), n = cards.length;
  if (nat.length < wild.length) return null;
  const suit = nat[0].s;
  if (nat.some(c => c.s !== suit)) return null;
  for (const aceHigh of [false, true]) {
    const rank = c => c.r === 1 && aceHigh ? 14 : c.r;
    const rs = nat.map(rank);
    if (new Set(rs).size !== rs.length) continue;
    const lo = Math.min(...rs), hi = Math.max(...rs), span = hi - lo + 1;
    if (span > n) continue;
    const extra = n - span, up = Math.min(extra, 14 - hi), down = extra - up;
    if (lo - down < 1) continue;
    const start = lo - down, byRank = new Map(nat.map(c => [rank(c), c])), ws = wild.slice(), order = [];
    for (let p = start; p < start + n; p++) order.push({ c: byRank.get(p) || ws.shift(), as: p, wild: !byRank.has(p) });
    return { suit, start, order };
  }
  return null;
}

const layout = (type, cards) => type === "set" ? setLayout(cards) : runLayout(cards);
const canAdd = (meld, card) => !!layout(meld.type, meld.cards.concat([card]));

/* ---------- Sorting a hand ---------- */

// Star-only rounds: by number, suit doesn't matter. Rounds with stripes: by suit,
// alternating black and red (♠ ♥ ♣ ♦), then by number. Jokers and twos always last.
const SUIT_ORDER = [0, 1, 3, 2];
function sortHand(hand, round) {
  const starsOnly = !ROUNDS[round].t;
  const key = c => {
    if (isWild(c)) return 1000 + (c.r === 0 ? 10 : 0) + Math.max(c.s, 0);
    const r = c.r === 1 ? 14 : c.r;
    return starsOnly ? r * 10 + SUIT_ORDER.indexOf(c.s) : SUIT_ORDER.indexOf(c.s) * 100 + r;
  };
  return hand.slice().sort((a, b) => key(a) - key(b));
}

/* ---------- Finding the round's contract in a hand ---------- */

function candidates(type, cards) {
  const nat = cards.filter(c => !isWild(c)), wild = cards.filter(isWild), out = [];
  if (type === "set") {
    const by = new Map();
    for (const c of nat) { if (!by.has(c.r)) by.set(c.r, []); by.get(c.r).push(c); }
    for (const [, cs] of by) {
      if (cs.length >= 3) out.push(cs.slice(0, 3));
      if (cs.length >= 2 && wild.length) out.push(cs.slice(0, 2).concat(wild.slice(0, 1)));
    }
  } else {
    for (let s = 0; s < 4; s++) {
      const bySuit = new Map();
      for (const c of nat) if (c.s === s && !bySuit.has(c.r)) bySuit.set(c.r, c);
      for (let a = 1; a <= 11; a++) {
        const got = [];
        for (let p = a; p < a + 4; p++) { const c = bySuit.get(p === 14 ? 1 : p); if (c) got.push(c); }
        const miss = 4 - got.length;
        if (miss <= 2 && miss <= wild.length && got.length >= miss) out.push(got.concat(wild.slice(0, miss)));
      }
    }
  }
  return out;
}

// Returns the melds that make up the contract, using as few wild cards as possible
// and getting rid of as many points as possible. null if the hand can't do it.
function findContract(hand, round) {
  const need = [].concat(Array(ROUNDS[round].t).fill("run"), Array(ROUNDS[round].s).fill("set"));
  let best = null, bestScore = Infinity;
  (function rec(i, rest, melds) {
    if (i === need.length) {
      const used = melds.flatMap(m => m.cards);
      const score = used.filter(isWild).length * 1000 - used.reduce((a, c) => a + points(c), 0);
      if (score < bestScore) { bestScore = score; best = melds.slice(); }
      return;
    }
    for (const cs of candidates(need[i], rest)) {
      const ids = new Set(cs.map(c => c.id));
      melds.push({ type: need[i], cards: cs });
      rec(i + 1, rest.filter(c => !ids.has(c.id)), melds);
      melds.pop();
    }
  })(0, hand, []);
  return best;
}

/* ---------- Game state ---------- */

function newRound(game, rnd) {
  const n = game.players.length, deal = cardsFor(game.round, n), deck = newDeck(rnd);
  game.players.forEach(p => { p.hand = deck.splice(0, deal); p.down = false; });
  game.discard = [deck.shift()];
  game.stock = deck;
  game.melds = [];
  game.dealer = (game.round) % n;
  game.turn = (game.dealer + 1) % n;
  game.phase = "draw";
  game.drewFrom = null;
  game.roundOver = false;
  game.log = [];
  return game;
}

function newGame(players, rnd) {
  const game = {
    v: 1, round: 0, nextMeldId: 1,
    players: players.map(p => ({ name: p.name, hand: [], down: false, scores: [] }))
  };
  return newRound(game, rnd);
}

const current = g => g.players[g.turn];
const total = p => p.scores.reduce((a, b) => a + b, 0);

function refillStock(g, rnd) {
  if (g.stock.length || g.discard.length < 2) return;
  const top = g.discard.pop();
  g.stock = shuffle(g.discard, rnd);
  g.discard = [top];
}

function draw(g, from, rnd) {
  if (g.phase !== "draw") throw new Error("not draw phase");
  const p = current(g);
  let c;
  if (from === "discard" && g.discard.length) c = g.discard.pop();
  else { refillStock(g, rnd); c = g.stock.shift(); from = "stock"; }
  if (!c) { endRound(g, -1); return null; }
  p.hand.push(c);
  g.phase = "play"; g.drewFrom = from; g.drawn = c.id;
  return c;
}

function takeCards(p, ids) {
  const set = new Set(ids), out = [];
  p.hand = p.hand.filter(c => set.has(c.id) ? (out.push(c), false) : true);
  return out;
}

function layDown(g, melds) {
  const p = current(g);
  if (g.phase !== "play" || p.down) throw new Error("cannot lay down");
  const r = ROUNDS[g.round];
  const sets = melds.filter(m => m.type === "set").length, runs = melds.filter(m => m.type === "run").length;
  if (sets !== r.s || runs !== r.t) throw new Error("wrong contract");
  const ids = melds.flatMap(m => m.cards.map(c => c.id));
  if (new Set(ids).size !== ids.length || ids.some(id => !p.hand.some(c => c.id === id))) throw new Error("bad cards");
  if (!melds.every(m => layout(m.type, m.cards))) throw new Error("invalid meld");
  for (const m of melds) g.melds.push({ id: g.nextMeldId++, type: m.type, owner: g.turn, cards: takeCards(p, m.cards.map(c => c.id)) });
  p.down = true;
  checkOut(g);
}

function layOff(g, cardId, meldId) {
  const p = current(g), m = g.melds.find(x => x.id === meldId), c = p.hand.find(x => x.id === cardId);
  if (g.phase !== "play" || !p.down || !m || !c || !canAdd(m, c)) return false;
  takeCards(p, [cardId]);
  m.cards.push(c);
  checkOut(g);
  return true;
}

function discard(g, cardId) {
  const p = current(g);
  if (g.phase !== "play") throw new Error("not play phase");
  const [c] = takeCards(p, [cardId]);
  if (!c) throw new Error("no card");
  g.discard.push(c);
  if (!checkOut(g)) { g.turn = (g.turn + 1) % g.players.length; g.phase = "draw"; g.drewFrom = null; g.drawn = null; }
  return c;
}

function checkOut(g) {
  const p = current(g);
  if (p.hand.length) return false;
  endRound(g, g.turn);
  return true;
}

function endRound(g, winner) {
  g.roundOver = true; g.phase = "over"; g.winner = winner;
  g.players.forEach((p, i) => p.scores[g.round] = i === winner ? 0 : p.hand.reduce((a, c) => a + points(c), 0));
}

function nextRound(g, rnd) {
  g.round++;
  if (g.round >= ROUNDS.length) { g.finished = true; return g; }
  return newRound(g, rnd);
}

const api = {
  SUITS, RED, RANKS, ROUNDS, cardsFor, isWild, points, label, newDeck, shuffle,
  setLayout, runLayout, layout, canAdd, findContract, sortHand,
  newGame, newRound, nextRound, draw, layDown, layOff, discard, current, total
};
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Rummy = api;
})(this);
