import Phaser from "phaser";
import { wordTilesManifest } from "../manifest.js";
import type { WordTilesBoardCellState, WordTilesPublicState } from "../protocol.js";
import { renderRoundScreens } from "./roundScreens.js";
import { bindPlatformTheme, tokenColor, tokens } from "./platformTheme.js";

type SupportedLanguage = "de" | "en";

/**
 * Word Tiles' host palette, following the platform theme.
 *
 * Getters rather than fixed values: the platform mutates its tokens in place
 * when the room switches skin, so reading at draw time is what keeps the board
 * in step with the phones.
 */
const hostTheme = {
  get bodyFont() {
    return tokens().font.body;
  },
  get titleFont() {
    return tokens().font.display;
  },
  get text() {
    return tokens().color.text;
  },
  get muted() {
    return tokens().color.muted;
  },
  get accent() {
    return tokens().color.accent;
  },
  get warning() {
    return tokens().color.warning;
  },
  get danger() {
    return tokens().color.danger;
  }
};

interface HostClientLike {
  subscribe(callback: (state: HostAppStateLike) => void): () => void;
}

interface HostAppStateLike {
  game?: {
    state?: unknown;
    message?: string;
  } | null;
  room?: {
    language?: SupportedLanguage;
    players?: Array<{ id: string; name: string; color: string; connected: boolean }>;
  } | null;
}

const boardSize = 15;

function bonusFill(bonus: WordTilesBoardCellState["bonus"]): number {
  switch (bonus) {
    case "double_letter":
      return 0x1d4ed8;
    case "triple_letter":
      return 0x0284c7;
    case "double_word":
    case "center":
      return 0xbe185d;
    case "triple_word":
      return 0xb91c1c;
    default:
      return tokenColor((theme) => theme.color.surfaceMuted);
  }
}

function bonusLabel(bonus: WordTilesBoardCellState["bonus"]): string {
  switch (bonus) {
    case "double_letter":
      return "2L";
    case "triple_letter":
      return "3L";
    case "double_word":
      return "2W";
    case "triple_word":
      return "3W";
    case "center":
      return "*";
    default:
      return "";
  }
}

function text(language?: SupportedLanguage) {
  const t = (de: string, en: string, es: string, fr: string, pt: string) => ({ de, en, es, fr, "pt-BR": pt })[language ?? "de"];

  return {
    active: t("Am Zug", "Turn", "Turno", "Tour", "Vez"),
    bag: t("Beutel", "Bag", "Bolsa", "Sac", "Saco"),
    move: t("Zug", "Move", "Jugada", "Coup", "Jogada"),
    pendingMove: t("Offener Zug", "Open move", "Jugada pendiente", "Coup en attente", "Jogada pendente"),
    challengedBy: t("Angezweifelt von", "Challenged by", "Impugnada por", "Contesté par", "Questionada por"),
    accepted: t("akzeptiert", "accepted", "aceptada", "accepté", "aceita"),
    activeTurn: t("Dieser Zug", "This turn", "Esta jugada", "Ce tour", "Esta jogada"),
    lastMove: t("Letzter Zug", "Last move", "Última jugada", "Dernier coup", "Última jogada"),
    waiting: t("Warte auf Word-Tiles-Zustand.", "Waiting for Word Tiles state.", "Esperando el estado de Fichas de palabras.", "En attente de l’état de Lettres en jeu.", "Aguardando o estado de Palavras no tabuleiro."),
    rack: t("Rack", "Rack", "Atril", "Chevalet", "Suporte"),
    points: t("Pkt.", "pts", "pts", "pts", "pts"),
    noMove: t("Noch kein Zug.", "No move yet.", "Aún no hay jugadas.", "Aucun coup pour le moment.", "Ainda não houve jogadas.")
  };
}

function buildFallbackState(players: Array<{ id: string; name: string; color: string; connected: boolean }>): WordTilesPublicState {
  return {
    boardSize,
    board: Array.from({ length: boardSize * boardSize }, (_, index) => ({
      x: index % boardSize,
      y: Math.floor(index / boardSize),
      bonus: "normal",
      tile: null
    })),
    players: players.map((player) => ({
      playerId: player.id,
      name: player.name,
      color: player.color,
      score: 0,
      rackCount: 7,
      connected: player.connected
    })),
    activePlayerId: players[0]?.id ?? null,
    activePlayerName: players[0]?.name ?? null,
    moveNumber: 0,
    bagCount: 0,
    consecutivePasses: 0,
    gameOver: false,
    tileValues: {}
  };
}

export class WordTilesHostScene extends Phaser.Scene {
  private unsubscribe?: () => void;
  private resizeHandler?: () => void;
  private lastState: HostAppStateLike | null = null;
  private renderSignature = "";

  constructor() {
    super(wordTilesManifest.hostView);
  }

  create(): void {
    bindPlatformTheme(this.registry);
    const client = this.registry.get("hostClient") as HostClientLike;

    this.unsubscribe = client.subscribe((state) => {
      this.lastState = state;
      this.renderState(state);
    });

    this.resizeHandler = () => {
      if (this.lastState) {
        this.renderSignature = "";
        this.renderState(this.lastState);
      }
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeHandler);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribe?.();
      this.unsubscribe = undefined;
      if (this.resizeHandler) {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeHandler);
        this.resizeHandler = undefined;
      }
      this.lastState = null;
      this.renderSignature = "";
    });
  }

  private renderState(state: HostAppStateLike): void {
    // Intro and result screens belong to this game, not the platform.
    if (renderRoundScreens(this, state)) {
      this.renderSignature = "";
      return;
    }

    const language = state.room?.language;
    const labels = text(language);
    const gameState =
      (state.game?.state as WordTilesPublicState | undefined) ??
      buildFallbackState((state.room?.players ?? []).map((player) => ({
        id: player.id,
        name: player.name,
        color: player.color,
        connected: player.connected
      })));

    const signature = this.buildRenderSignature(gameState, state.game?.message, language);
    if (signature === this.renderSignature) {
      return;
    }
    this.renderSignature = signature;

    this.children.removeAll(true);
    this.cameras.main.setBackgroundColor(tokens().color.background);

    if (!gameState.board.length) {
      this.add
        .text(this.scale.width / 2, this.scale.height / 2, labels.waiting, {
          fontFamily: hostTheme.bodyFont,
          fontSize: "28px",
          color: hostTheme.text
        })
        .setOrigin(0.5);
      return;
    }

    this.renderBoard(gameState);
    this.renderPanel(gameState, state.game?.message, language);
  }

  private buildRenderSignature(
    gameState: WordTilesPublicState,
    message?: string,
    language?: SupportedLanguage
  ): string {
    const theme = tokens();
    const boardSig = gameState.board
      .filter((cell) => cell.tile || cell.recent)
      .map((cell) =>
        `${cell.x},${cell.y}:${cell.recent ? 1 : 0}:${cell.tile ? `${cell.tile.letter}:${cell.tile.score}:${cell.tile.isBlank ? 1 : 0}` : ""}`
      )
      .join(";");
    const playersSig = gameState.players
      .map((p) => `${p.playerId}:${p.name}:${p.score}:${p.rackCount}:${p.connected ? 1 : 0}`)
      .join(",");
    const activeTurnSig = gameState.activeTurn
      ? `${gameState.activeTurn.playerName}:${gameState.activeTurn.score}:${gameState.activeTurn.bingoEligible ? 1 : 0}:${gameState.activeTurn.words.map((w) => `${w.word}:${w.score}`).join(",")}`
      : "";
    const pendingSig = gameState.pendingMove
      ? `${gameState.pendingMove.playerName}:${gameState.pendingMove.score}:${gameState.pendingMove.challengedByName ?? ""}:${gameState.pendingMove.acceptedByPlayerIds.join(",")}:${gameState.pendingMove.requiredAcceptancePlayerIds.join(",")}:${gameState.pendingMove.words.map((w) => `${w.word}:${w.score}`).join(",")}`
      : "";
    const lastMoveSig = gameState.lastMove
      ? `${gameState.lastMove.playerName}:${gameState.lastMove.score}:${gameState.lastMove.reason ?? ""}:${gameState.lastMove.bingo ? 1 : 0}:${gameState.lastMove.words.map((w) => `${w.word}:${w.score}`).join(",")}`
      : "";

    return [
      this.scale.width,
      this.scale.height,
      theme.color.background,
      theme.color.surface,
      language ?? "de",
      message ?? "",
      gameState.board.length,
      gameState.boardSize,
      gameState.activePlayerId ?? "",
      gameState.activePlayerName ?? "",
      gameState.bagCount,
      gameState.moveNumber,
      gameState.consecutivePasses,
      gameState.gameOver ? 1 : 0,
      gameState.lastError ?? "",
      boardSig,
      playersSig,
      activeTurnSig,
      pendingSig,
      lastMoveSig
    ].join("|");
  }

  private renderBoard(state: WordTilesPublicState): void {
    const width = this.scale.width;
    const height = this.scale.height;
    const sidePanelWidth = Math.max(360, width * 0.28);
    const maxBoard = Math.min(height - 72, width - sidePanelWidth - 92);
    const boardPixels = Math.max(420, maxBoard);
    const cell = boardPixels / state.boardSize;
    const boardX = 38;
    const boardY = (height - boardPixels) / 2 + 22;

    this.add.rectangle(boardX + boardPixels / 2, boardY + boardPixels / 2, boardPixels + 18, boardPixels + 18, tokenColor((theme) => theme.color.surfaceRaised), 1)
      .setStrokeStyle(2, tokenColor((theme) => theme.color.lineStrong), 0.9);

    for (const boardCell of state.board) {
      const x = boardX + boardCell.x * cell;
      const y = boardY + boardCell.y * cell;
      const centerX = x + cell / 2;
      const centerY = y + cell / 2;

      // Premium hues tint the current board surface, keeping theme ink legible
      // on both paper and slate. Tile colours describe game pieces, not chrome.
      const fillAlpha = boardCell.tile ? 0.22 : boardCell.bonus === "normal" ? 1 : 0.24;
      this.add.rectangle(centerX, centerY, cell - 2, cell - 2, bonusFill(boardCell.bonus), fillAlpha)
        .setStrokeStyle(boardCell.recent ? 3 : 1, tokenColor((theme) => boardCell.recent ? theme.color.warning : theme.color.lineStrong), boardCell.recent ? 1 : 0.6);

      if (boardCell.tile) {
        this.add.rectangle(centerX, centerY, cell - 6, cell - 6, boardCell.tile.isBlank ? 0xe0f2fe : 0xf1d38d, 1)
          .setStrokeStyle(1, boardCell.tile.isBlank ? 0x38bdf8 : 0x854d0e, 0.92);
        this.add
          .text(centerX, centerY - cell * 0.04, boardCell.tile.letter, {
            fontFamily: hostTheme.titleFont,
            fontSize: `${Math.max(16, Math.floor(cell * 0.5))}px`,
            color: "#3b2208"
          })
          .setOrigin(0.5);
        this.add
          .text(centerX + cell * 0.26, centerY + cell * 0.24, `${boardCell.tile.score}`, {
            fontFamily: hostTheme.bodyFont,
            fontSize: `${Math.max(8, Math.floor(cell * 0.18))}px`,
            color: "#5f370e"
          })
          .setOrigin(0.5);
      } else {
        const label = bonusLabel(boardCell.bonus);

        if (label) {
          this.add
            .text(centerX, centerY, label, {
              fontFamily: hostTheme.bodyFont,
              fontSize: `${Math.max(9, Math.floor(cell * 0.22))}px`,
              color: tokens().color.textSoft,
              fontStyle: "bold"
            })
            .setOrigin(0.5);
        }
      }
    }
  }

  private renderPanel(state: WordTilesPublicState, message?: string, language?: SupportedLanguage): void {
    const labels = text(language);
    const width = this.scale.width;
    const height = this.scale.height;
    const panelX = Math.max(width - 390, width * 0.68);
    const panelWidth = Math.min(360, width - panelX - 24);
    const panelTop = 56;
    const panelHeight = height - 96;

    this.add.rectangle(panelX + panelWidth / 2, panelTop + panelHeight / 2, panelWidth, panelHeight, tokenColor((theme) => theme.color.surface), 0.88)
      .setStrokeStyle(1, tokenColor((theme) => theme.color.lineStrong), 0.9);

    this.add
      .text(panelX + 22, panelTop + 22, "Word Tiles", {
        fontFamily: hostTheme.titleFont,
        fontSize: "42px",
        color: hostTheme.text
      })
      .setOrigin(0, 0);

    this.add
      .text(panelX + 22, panelTop + 80, `${labels.active}: ${state.activePlayerName ?? "-"}`, {
        fontFamily: hostTheme.bodyFont,
        fontSize: "23px",
        color: hostTheme.accent
      })
      .setOrigin(0, 0);

    this.add
      .text(panelX + 22, panelTop + 116, `${labels.bag}: ${state.bagCount} | ${labels.move}: ${state.moveNumber + 1}`, {
        fontFamily: hostTheme.bodyFont,
        fontSize: "18px",
        color: hostTheme.muted
      })
      .setOrigin(0, 0);

    let y = panelTop + 154;

    if (state.activeTurn) {
      const turnWords = state.activeTurn.words.map((word) => `${word.word} (${word.score})`).join(", ");

      this.add
        .text(panelX + 22, y, labels.activeTurn, {
          fontFamily: hostTheme.titleFont,
          fontSize: "20px",
          color: hostTheme.accent
        })
        .setOrigin(0, 0);
      this.add
        .text(panelX + 22, y + 28, [
          `${state.activeTurn.playerName}: ${state.activeTurn.score} ${labels.points}${state.activeTurn.bingoEligible ? " +50" : ""}`,
          turnWords
        ].filter(Boolean).join("\n"), {
          fontFamily: hostTheme.bodyFont,
          fontSize: "15px",
          color: hostTheme.muted,
          lineSpacing: 5,
          wordWrap: { width: panelWidth - 44 }
        })
        .setOrigin(0, 0);
      y += 82;
    }

    if (state.pendingMove) {
      const challengeStatus = state.pendingMove.challengedByName
        ? `${labels.challengedBy}: ${state.pendingMove.challengedByName}`
        : `${state.pendingMove.acceptedByPlayerIds.length}/${state.pendingMove.requiredAcceptancePlayerIds.length} ${labels.accepted}`;
      const pendingWords = state.pendingMove.words.map((word) => `${word.word} (${word.score})`).join(", ");

      this.add
        .text(panelX + 22, y, labels.pendingMove, {
          fontFamily: hostTheme.titleFont,
          fontSize: "20px",
          color: state.pendingMove.challengedByName ? hostTheme.danger : hostTheme.warning
        })
        .setOrigin(0, 0);
      this.add
        .text(panelX + 22, y + 28, [
          `${state.pendingMove.playerName}: ${state.pendingMove.score} ${labels.points}`,
          pendingWords,
          challengeStatus
        ].filter(Boolean).join("\n"), {
          fontFamily: hostTheme.bodyFont,
          fontSize: "15px",
          color: hostTheme.muted,
          lineSpacing: 5,
          wordWrap: { width: panelWidth - 44 }
        })
        .setOrigin(0, 0);
      y += 88;
    }

    const sortedPlayers = [...state.players].sort((left, right) => right.score - left.score);
    y += 10;

    sortedPlayers.forEach((player, index) => {
      const active = player.playerId === state.activePlayerId;
      this.add.rectangle(panelX + panelWidth / 2, y + 24, panelWidth - 36, 48, tokenColor((theme) => active ? theme.color.successSoft : theme.color.surfaceMuted), active ? 0.72 : 0.58)
        .setStrokeStyle(1, tokenColor((theme) => active ? theme.color.success : theme.color.lineStrong), active ? 0.9 : 0.5);
      this.add
        .text(panelX + 28, y + 9, `${index + 1}. ${player.name}`, {
          fontFamily: hostTheme.bodyFont,
          fontSize: "18px",
          color: player.connected ? hostTheme.text : hostTheme.muted
        })
        .setOrigin(0, 0);
      this.add
        .text(panelX + panelWidth - 118, y + 9, `${player.score} ${labels.points}`, {
          fontFamily: hostTheme.bodyFont,
          fontSize: "18px",
          color: hostTheme.warning,
          align: "right"
        })
        .setOrigin(0, 0);
      this.add
        .text(panelX + panelWidth - 66, y + 30, `${labels.rack}: ${player.rackCount}`, {
          fontFamily: hostTheme.bodyFont,
          fontSize: "13px",
          color: hostTheme.muted,
          align: "right"
        })
        .setOrigin(0, 0);
      y += 58;
    });

    const lastMoveText = state.lastMove
      ? [
          `${state.lastMove.playerName}: ${state.lastMove.score} ${labels.points}`,
          state.lastMove.words.length > 0 ? state.lastMove.words.map((word) => `${word.word} (${word.score})`).join(", ") : state.lastMove.reason ?? "",
          state.lastMove.bingo ? "Bingo +50" : ""
        ].filter(Boolean).join("\n")
      : labels.noMove;

    y += 18;
    this.add
      .text(panelX + 22, y, labels.lastMove, {
        fontFamily: hostTheme.titleFont,
        fontSize: "22px",
        color: hostTheme.text
      })
      .setOrigin(0, 0);

    this.add
      .text(panelX + 22, y + 34, lastMoveText, {
        fontFamily: hostTheme.bodyFont,
        fontSize: "17px",
        color: hostTheme.muted,
        lineSpacing: 8,
        wordWrap: { width: panelWidth - 44 }
      })
      .setOrigin(0, 0);

    this.add
      .text(panelX + 22, panelTop + panelHeight - 110, message ?? "", {
        fontFamily: hostTheme.bodyFont,
        fontSize: "18px",
        color: state.lastError ? hostTheme.danger : hostTheme.text,
        lineSpacing: 6,
        wordWrap: { width: panelWidth - 44 }
      })
      .setOrigin(0, 0);
  }
}

export const hostGame = {
  id: wordTilesManifest.id,
  displayName: wordTilesManifest.displayName,
  sceneKey: wordTilesManifest.hostView,
  scene: WordTilesHostScene
} as const;
