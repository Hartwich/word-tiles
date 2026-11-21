import assert from "node:assert/strict";
import { test } from "node:test";
import { serverGame } from "../dist/server/index.js";

test("a language change preserves the board's starting alphabet and tile values", () => {
  const context = {
    roomCode: "TEST", roundNumber: 1, now: 1000, deltaMs: 0, language: "es",
    selectedGame: serverGame.manifest, roomSettings: {}, previousRound: null,
    players: [
      { id: "a", name: "Ada", connected: true, color: "#111111" },
      { id: "b", name: "Bob", connected: true, color: "#222222" }
    ]
  };
  const state = serverGame.startRound(serverGame.createInitialState(context), context);
  state.players.a.rack = [
    { id: "test-blank", letter: "?", score: 0, isBlank: true },
    { id: "test-a", letter: "A", score: 1, isBlank: false }
  ];

  const frenchContext = { ...context, language: "fr" };
  const view = serverGame.toControllerStateForPlayer(state, frenchContext, "a");
  assert.ok(view.blankLetters.includes("Ñ"));
  assert.equal(view.tileValues["Ñ"], 8);
  assert.ok(!view.blankLetters.includes("Ç"));

  const played = serverGame.handleInput(state, {
    type: "word-tiles:play",
    playerId: "a",
    placements: [
      { x: 7, y: 7, tileId: "test-blank", letter: "n\u0303" },
      { x: 8, y: 7, tileId: "test-a", letter: "A" }
    ]
  }, frenchContext);
  assert.equal(played.pendingMove?.words[0]?.word, "ÑA");
});
