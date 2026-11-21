import type { LocalizedGameTextMap } from "@open-party-lab/game-core";

export const wordTilesText = {
  "de": {
    "displayName": "Word Tiles",
    "description": "Lege Woerter auf ein gemeinsames Brett und nutze Premiumfelder geschickt.",
    "visual": {
      "eyebrow": "Wörter"
    }
  },
  "en": {
    "displayName": "Word Tiles",
    "description": "Place words on a shared board and use premium squares well.",
    "visual": {
      "eyebrow": "Words"
    }
  },
  es: { displayName: "Fichas de palabras", description: "Formen palabras en un tablero compartido y aprovechen las casillas de premio.", visual: { eyebrow: "Palabras" } },
  fr: { displayName: "Lettres en jeu", description: "Posez des mots sur un plateau commun et profitez des cases bonus.", visual: { eyebrow: "Mots" } },
  "pt-BR": { displayName: "Palavras no tabuleiro", description: "Formem palavras em um tabuleiro compartilhado e aproveitem as casas bônus.", visual: { eyebrow: "Palavras" } }
} as const satisfies LocalizedGameTextMap;
