// Run: node chicagospill/engine.test.js
const assert = require("assert");
const C = require("./engine.js");

const SU = { "♠": 0, "♥": 1, "♦": 2, "♣": 3 }, RK = { J: 11, Q: 12, K: 13, A: 14 };
let nid = 1000;
const h = s => s.split(" ").map(t => ({ id: nid++, r: RK[t.slice(0, -1)] || +t.slice(0, -1), s: SU[t.slice(-1)] }));
const cat = s => C.HANDS[C.evaluate(h(s)).cat].k;
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Hand categories
assert.equal(cat("2♠ 5♥ 9♦ J♣ K♠"), "hoy");
assert.equal(cat("9♠ 9♥ 4♣ J♦ K♠"), "par");
assert.equal(cat("9♠ 9♥ 4♣ 4♦ K♠"), "topar");
assert.equal(cat("7♠ 7♥ 7♦ 2♣ K♠"), "tress");
assert.equal(cat("5♣ 6♦ 7♥ 8♠ 9♣"), "straight");
assert.equal(cat("A♣ 2♦ 3♥ 4♠ 5♣"), "straight");
assert.equal(cat("10♣ J♦ Q♥ K♠ A♣"), "straight");
assert.equal(cat("Q♣ K♦ A♥ 2♠ 3♣"), "hoy");     // no wrapping
assert.equal(cat("2♥ 6♥ 9♥ J♥ K♥"), "flush");
assert.equal(cat("K♠ K♥ K♦ 4♣ 4♥"), "hus");
assert.equal(cat("Q♠ Q♥ Q♦ Q♣ 3♥"), "fire");
assert.equal(cat("5♠ 6♠ 7♠ 8♠ 9♠"), "sf");
assert.equal(cat("A♠ 2♠ 3♠ 4♠ 5♠"), "sf");
assert.equal(cat("10♥ J♥ Q♥ K♥ A♥"), "royal");
assert.equal(C.HANDS[9].v, 52);

// Tie-breaks
const better = (a, b) => C.compare(C.evaluate(h(a)).score, C.evaluate(h(b)).score);
assert(better("A♠ A♥ 2♣ 3♦ 4♠", "K♠ K♥ Q♣ J♦ 9♠") > 0);
assert(better("9♠ 9♥ 4♣ 4♦ K♠", "9♣ 9♦ 4♠ 4♥ Q♠") > 0);       // kicker
assert(better("2♣ 3♦ 4♥ 5♠ 6♣", "A♣ 2♦ 3♥ 4♠ 5♣") > 0);        // 6-high beats the wheel
assert.equal(better("9♠ 9♥ 4♣ J♦ K♠", "9♣ 9♦ 4♠ J♥ K♣"), 0);
assert.deepEqual(C.evaluate(h("7♠ 7♥ 7♦ 2♣ K♠")).cards.map(C.label), ["7♠", "7♥", "7♦"]);

// Sorting: ♠ ♥ ♣ ♦, low to high, ace last in its suit
assert.deepEqual(C.sortHand(h("A♦ 3♣ K♠ 2♥ 9♠")).map(C.label), ["9♠", "K♠", "2♥", "3♣", "A♦"]);

// Set up a deal with known hands
function rig(g, hands) { hands.forEach((s, i) => { g.players[i].hand = h(s); }); }

// Swap flow: 2 swaps, hands counted after each, only the best scores
{
  const g = C.newGame(["A", "B"], {}, rng(1));
  assert.equal(g.phase, "swap"); assert.equal(g.dealer, 0); assert.equal(g.turn, 1);
  rig(g, ["9♠ 9♥ 4♣ J♦ K♠", "2♠ 5♥ 7♦ J♣ K♥"]);
  C.swap(g, 1, []);
  assert.throws(() => C.swap(g, 1, []));                 // not your turn any more
  rig(g, ["9♠ 9♥ 4♣ J♦ K♠", "2♠ 5♥ 7♦ J♣ K♥"]);
  C.swap(g, 0, []);
  assert.equal(g.counts.length, 1);
  assert.equal(g.counts[0].seat, 0); assert.equal(g.players[0].score, 1);
  assert.equal(g.swap, 2);
  const before = g.players[1].hand.map(c => c.id), out = before.slice(0, 3);
  const got = C.swap(g, 1, out);
  assert.equal(got.length, 3); assert.equal(g.players[1].hand.length, 5);
  assert(!g.players[1].hand.some(c => out.includes(c.id)));
  rig(g, ["9♠ 9♥ 4♣ J♦ K♠", "9♣ 9♦ 4♠ J♥ K♣"]);          // exact tie: nobody scores
  C.swap(g, 0, []);
  assert.equal(g.counts[1].seat, -1); assert.equal(g.players[0].score, 1);
  assert.equal(g.phase, "call"); assert.equal(g.turn, 1);
}

// 3 swaps once someone has 25, and 50+ may not swap
{
  const g = C.newGame(["A", "B"], {}, rng(2));
  g.players[0].score = 25;
  assert.equal(C.swapsFor(g), 3);
  g.players[0].score = 50;
  assert(!C.maySwap(g, 0)); assert(C.maySwap(g, 1));
  const g2 = C.newGame(["A", "B"], { three: false }, rng(2)); g2.players[0].score = 30;
  assert.equal(C.swapsFor(g2), 2);
  // Next deal with A at 50: A is skipped, B swaps three times
  const g3 = C.newGame(["A", "B"], {}, rng(3));
  g3.players[0].score = 50; g3.dealOver = true;
  C.nextDeal(g3, rng(3));                                  // dealer 1, A (seat 0) starts, but is stopped
  assert.equal(g3.turn, 1);
  for (let k = 0; k < 3; k++) { assert.equal(g3.phase, "swap"); C.swap(g3, 1, []); }
  assert.equal(g3.counts.length, 3); assert.equal(g3.phase, "call");
  // Everyone at 50: hands counted once, no swapping
  const g4 = C.newGame(["A", "B"], {}, rng(4));
  g4.players.forEach(p => { p.score = 55; }); g4.dealOver = true;
  C.nextDeal(g4, rng(4));
  assert.equal(g4.phase, "call"); assert.equal(g4.counts.length, 1);
  // Without the stop rule, 50+ still swaps
  const g5 = C.newGame(["A", "B"], { stop: false }, rng(5)); g5.players[0].score = 60;
  assert(C.maySwap(g5, 0));
}

// Tricks: follow suit, highest of the suit led wins, last trick 5 points
function toPlay(g) { while (g.phase === "swap") C.swap(g, g.turn, []); }
{
  const g = C.newGame(["A", "B"], {}, rng(6));
  toPlay(g);
  g.players.forEach(p => { p.score = 0; });
  C.call(g, 1, false); C.call(g, 0, false);
  assert.equal(g.phase, "play"); assert.equal(g.turn, 1);
  rig(g, ["2♠ 3♠ 4♥ 5♥ 6♦", "A♠ K♥ Q♣ 9♦ 8♦"]);
  const [A, B] = g.players;
  C.play(g, 1, B.hand.find(c => c.r === 14).id);           // B leads A♠
  assert.throws(() => C.play(g, 0, A.hand.find(c => c.s === 1).id), /follow/);
  assert.deepEqual(C.legal(g, 0).map(C.label), ["2♠", "3♠"]);
  assert.equal(C.play(g, 0, A.hand[0].id), 1);              // B wins, leads again
  C.play(g, 1, B.hand.find(c => c.s === 3).id);            // Q♣, A can't follow
  assert.equal(C.legal(g, 0).length, 4);
  assert.equal(C.play(g, 0, A.hand.find(c => c.r === 6).id), 1); // off-suit never wins
  C.play(g, 1, B.hand.find(c => c.r === 8).id);            // 8♦
  assert.equal(C.legal(g, 0).length, 3);                    // no ♦ left: anything goes
  while (g.phase === "play") C.play(g, g.turn, C.legal(g, g.turn)[0].id);
  assert.equal(g.tricks.length, 5); assert(g.dealOver);
  const last = g.tricks[4].winner;
  assert.equal(g.result.kind, "last"); assert.equal(g.players[last].score, 5);
  assert.equal(g.players.reduce((a, p) => a + p.tricks, 0), 5);
}

// Chicago: made and missed
{
  const g = C.newGame(["A", "B"], {}, rng(7));
  toPlay(g); g.players.forEach(p => { p.score = 0; });
  C.call(g, 1, true);
  assert.equal(g.phase, "play"); assert.equal(g.turn, 1); assert.equal(g.chicago, 1);
  rig(g, ["2♠ 3♠ 4♠ 5♠ 6♠", "A♠ K♠ Q♠ J♠ 10♠"]);
  while (g.phase === "play") C.play(g, g.turn, C.legal(g, g.turn)[0].id);
  assert.equal(g.result.kind, "chicago"); assert(g.result.ok);
  assert.equal(g.players[1].score, 15); assert.equal(g.players[0].score, 0);

  const m = C.newGame(["A", "B"], {}, rng(8));
  toPlay(m); m.players.forEach(p => { p.score = 0; });
  C.call(m, 1, false); C.call(m, 0, true);
  assert.equal(m.turn, 0);
  rig(m, ["2♠ 3♠ 4♠ 5♠ A♥", "A♠ K♠ Q♠ J♠ 10♠"]);
  while (m.phase === "play") C.play(m, m.turn, C.legal(m, m.turn)[0].id);
  assert(!m.result.ok); assert.equal(m.players[0].score, -15); assert.equal(m.players[1].score, 0); // no last-trick points
}

// Winning: needs 50 before the last trick
{
  const g = C.newGame(["A", "B"], {}, rng(9));
  toPlay(g); g.players[0].score = 48; g.players[1].score = 50;
  C.call(g, 1, false); C.call(g, 0, false);
  rig(g, ["A♠ A♥ A♦ A♣ K♠", "2♠ 3♥ 4♦ 5♣ 6♠"]);
  while (g.phase === "play") C.play(g, g.turn, C.legal(g, g.turn)[0].id);
  assert.equal(g.tricks[4].winner, 0);
  assert.equal(g.players[0].score, 53); assert(!g.finished);  // reached 50 on the last trick: not yet
  g.players[1].score = 0;
  C.nextDeal(g, rng(10)); toPlay(g); g.players[0].score = 53; g.players[1].score = 0;
  while (g.phase === "call") C.call(g, g.turn, false);
  rig(g, ["A♠ A♥ A♦ A♣ K♠", "2♠ 3♥ 4♦ 5♣ 6♠"]);
  while (g.phase === "play") C.play(g, g.turn, C.legal(g, g.turn)[0].id);
  assert(g.finished); assert.equal(g.winner, 0);
  assert.throws(() => C.nextDeal(g));
}

// Full random games for 2 to 6 players never break and always end
for (let n = 2; n <= 6; n++) for (let seed = 1; seed <= 40; seed++) {
  const r = rng(seed * 7 + n);
  const g = C.newGame(Array.from({ length: n }, (_, i) => "P" + i), {}, r);
  let deals = 0;
  while (!g.finished && deals < 400) {
    while (g.phase === "swap") { const hand = g.players[g.turn].hand; C.swap(g, g.turn, hand.filter(() => r() < .4).map(c => c.id)); }
    while (g.phase === "call") C.call(g, g.turn, r() < .05);
    while (g.phase === "play") { const l = C.legal(g, g.turn); C.play(g, g.turn, l[Math.floor(r() * l.length)].id); }
    const ids = [].concat(...g.tricks.map(t => t.cards.map(x => x.c.id)), g.stock.map(c => c.id), g.muck.map(c => c.id));
    assert.equal(g.tricks.length, 5);
    assert.equal(new Set(ids).size, ids.length, "no card twice");
    if (!g.finished) C.nextDeal(g, r);
    deals++;
  }
  assert(g.finished, "game ends (" + n + " players, seed " + seed + ")");
  assert(g.players[g.winner].score >= C.GOAL);
}

console.log("engine ok");
