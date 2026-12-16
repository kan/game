import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { gameUrl as portalGameUrl } from "../public/assets/lib.js";
import { GAMES, gameUrl, iconUrl, otherGames, portalUrl } from "../src/games";

/** The portal's game links, as written in public/index.html. */
function portalGames(html: string) {
  const links = html.matchAll(
    /<a\s+class="game"\s+data-game="([^"]+)"\s+href="([^"]+)"\s*>([\s\S]*?)<\/a>/g,
  );
  const text = (inner: string, className: string) => {
    const match = inner.match(
      new RegExp(`<span class="${className}"\\s*>([\\s\\S]*?)</span\\s*>`),
    );
    return match?.[1]?.replace(/\s+/g, " ").trim();
  };
  return [...links].map(([, id, href, inner = ""]) => ({
    id,
    href,
    icon: inner.match(/src="([^"]+)"/)?.[1],
    title: text(inner, "game-title"),
    description: text(inner, "game-description"),
  }));
}

const byId = (id: string) => GAMES.find((game) => game.id === id)!;

describe("kan-game/games", () => {
  it("lists the games the portal lists, in its order", () => {
    expect(portalGames(env.TEST_PORTAL_INDEX)).toEqual(
      GAMES.map((game) => ({
        id: game.id,
        href: gameUrl(game, "kan-game.app"),
        icon: `/assets/games/${game.id}.svg`,
        title: game.title,
        description: game.description,
      })),
    );
  });

  it("carries the portal's icons", () => {
    expect(env.TEST_PORTAL_ICONS).toEqual(
      Object.fromEntries(GAMES.map((game) => [game.id, game.icon])),
    );
  });

  it.each(["kan-game.app", "dev.kan-game.app", "localhost"])(
    "links to the games as the portal does on %s",
    (hostname) => {
      for (const game of GAMES) {
        expect(gameUrl(game, hostname)).toBe(portalGameUrl(game.id, hostname));
      }
    },
  );

  it("stays in a game's environment", () => {
    const tako = byId("tako-sen");
    expect(gameUrl(tako, "nyoro.kan-game.app")).toBe(
      "https://tako.kan-game.app/",
    );
    expect(gameUrl(tako, "nyoro-dev.kan-game.app")).toBe(
      "https://tako-dev.kan-game.app/",
    );
    expect(gameUrl(tako, "localhost")).toBe("https://tako-dev.kan-game.app/");
    expect(portalUrl("vegtab.kan-game.app")).toBe("https://kan-game.app/");
    expect(portalUrl("vegtab-dev.kan-game.app")).toBe(
      "https://dev.kan-game.app/",
    );
    expect(portalUrl("localhost")).toBe("https://dev.kan-game.app/");
  });

  it("lists the other games without the one asking", () => {
    expect(otherGames("vegtab").map((game) => game.id)).toEqual([
      "tako-sen",
      "nyoro-rin",
    ]);
  });

  it("makes each icon a data: URL", () => {
    const nyoro = byId("nyoro-rin");
    expect(iconUrl(nyoro)).toBe(
      `data:image/svg+xml,${encodeURIComponent(nyoro.icon)}`,
    );
  });
});
