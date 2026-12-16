/**
 * The games on kan-game.app, for the links between them: each game's top
 * page shows the other games, and links to the portal.
 *
 * Games import this file from the `kan-game` package (`kan-game/games`), so
 * it imports nothing. The portal cannot import TypeScript and keeps its own
 * copy (public/index.html, public/assets/lib.js and public/assets/games/);
 * test/games.test.ts checks that the two agree.
 *
 * List only the games released on kan-game.app, in the portal's order.
 */

export interface Game {
  /** The game's name in the repositories and the portal (`data-game`). */
  readonly id: string;
  readonly title: string;
  /** One line, as on the portal. */
  readonly description: string;
  readonly hosts: { readonly production: string; readonly development: string };
  /** The icon's SVG markup, the same as the portal's assets/games/<id>.svg. */
  readonly icon: string;
}

const PORTAL_HOSTS = {
  production: "kan-game.app",
  development: "dev.kan-game.app",
} as const;

export const GAMES = [
  {
    id: "tako-sen",
    title: "TAKO-SEN",
    description:
      "デフォルメされたタコがテーマの、Star Battle 系のロジックパズル",
    hosts: {
      production: "tako.kan-game.app",
      development: "tako-dev.kan-game.app",
    },
    icon: `<svg
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 64 64"
  width="64"
  height="64"
  fill="none"
>
  <path
    d="M14 34C11 28 11 22 14 16C18 10 24 7 32 7C40 7 46 10 50 16C53 22 53 28 50 34C52 36 56 34 57 31C61 34 60 41 55 44C58 48 55 53 51 52C47 51 47 47 45 46C46 52 43 57 39 57C35 57 34 53 32 49C30 53 29 57 25 57C21 57 18 52 19 46C17 47 17 51 13 52C9 53 6 48 9 44C4 41 3 34 7 31C8 34 12 36 14 34Z"
    fill="#e85d62"
    stroke="#692630"
    stroke-width="2"
    stroke-linejoin="round"
  />
  <ellipse cx="24" cy="25" rx="5" ry="6" fill="#fff7ec" />
  <ellipse cx="40" cy="25" rx="5" ry="6" fill="#fff7ec" />
  <ellipse cx="24" cy="26" rx="2.5" ry="3.5" fill="#2a1b14" />
  <ellipse cx="40" cy="26" rx="2.5" ry="3.5" fill="#2a1b14" />
  <circle cx="23" cy="24" r="1" fill="#fff" />
  <circle cx="39" cy="24" r="1" fill="#fff" />
  <ellipse cx="17" cy="33" rx="3" ry="2" fill="#ffaaaa" />
  <ellipse cx="47" cy="33" rx="3" ry="2" fill="#ffaaaa" />
  <path
    d="M28 34Q32 38 36 34"
    stroke="#692630"
    stroke-width="2"
    stroke-linecap="round"
  />
</svg>
`,
  },
  {
    id: "vegtab",
    title: "Vege-Table",
    description:
      "おじゃまタイルを消し切る手数を競う、野菜の 3 マッチのデイリーパズル",
    hosts: {
      production: "vegtab.kan-game.app",
      development: "vegtab-dev.kan-game.app",
    },
    icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" stroke="#2a1b14" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
  <rect x="8" y="8" width="496" height="496" rx="106" fill="#fff7ec" stroke-width="16"/>
  <g transform="translate(75 85) scale(3.4)" stroke-width="3.7058823529"><path d="M48 16C58 24 59 42 47 55C35 69 13 68 9 56C5 44 22 42 27 32C31 23 35 16 48 16Z" fill="#7b4faa" /><path d="M36 12L45 17L57 15L53 24L57 31L46 29L39 35L37 25L29 22Z" fill="#2e7d32" /><path d="M45 17Q45 9 53 6" fill="none" /><path d="M17 55Q22 56 27 52" fill="none" stroke="#fffdf8"/></g>
  <g transform="translate(248 85) scale(3)" stroke-width="4.2"><path d="M33 27C23 16 17 18 14 8C27 5 33 13 35 24C31 9 38 4 42 5C48 12 41 21 39 27C47 13 56 13 61 18C57 28 46 28 40 31Z" fill="#2e7d32" /><path d="M25 29C31 24 44 25 48 32C57 48 33 62 24 67C29 56 17 40 25 29Z" fill="#fffdf8" /><path d="M24 40L32 42M28 51L35 53" fill="none" /></g>
  <g transform="translate(126 210) scale(3.6)"><path d="M35 20C20 13 7 24 7 40C7 57 20 65 35 64C52 66 65 55 65 40C65 24 51 14 35 20Z" fill="#e8513f" /><path d="M35 25L22 30L25 21L15 18L29 16L34 8L40 16L55 17L45 23L49 31Z" fill="#2e7d32" /><path d="M35 16Q35 10 40 6" fill="none" /><path d="M18 39Q17 33 23 30" fill="#fffdf8" stroke="#fffdf8"/></g>
  <path d="M226 368Q250 388 274 368" stroke-width="10"/>
  <circle cx="217" cy="348" r="6" fill="#2a1b14" stroke="none"/>
  <circle cx="282" cy="348" r="6" fill="#2a1b14" stroke="none"/>
</svg>
`,
  },
  {
    id: "nyoro-rin",
    title: "NYORO-RIN",
    description:
      "デフォルメされたヘビがテーマの、スリザーリンク系のロジックパズル",
    hosts: {
      production: "nyoro.kan-game.app",
      development: "nyoro-dev.kan-game.app",
    },
    icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- NYORO-RIN: a snake holding its own tail (DESIGN.md chapter 10).
       The body is a circle round (32, 34) of radius 20, going clockwise
       from the tail's tip to the head at the top; the tail narrows in
       steps toward the tip. -->
  <g fill="none" stroke="#3f9e4d" stroke-linecap="round">
    <path stroke-width="3" d="M42 16.68A20 20 0 1 1 32 14" />
    <path stroke-width="5" d="M47.32 21.14A20 20 0 1 1 32 14" />
    <path stroke-width="7" d="M50.13 25.55A20 20 0 1 1 32 14" />
    <path stroke-width="9" d="M51.92 32.26A20 20 0 1 1 32 14" />
  </g>
  <ellipse cx="33" cy="14.2" rx="8.5" ry="6.6" fill="#3f9e4d" />
  <circle cx="35.6" cy="11.4" r="2.2" fill="#fff" />
  <circle cx="36.4" cy="11.4" r="1.2" fill="#1d2a22" />
</svg>
`,
  },
] as const satisfies readonly Game[];

export type GameId = (typeof GAMES)[number]["id"];

/**
 * Whether a page on this hostname is in production: the portal or a game on
 * its production host. Anything else (dev, localhost) links to dev.
 */
function isProduction(hostname: string): boolean {
  return (
    hostname === PORTAL_HOSTS.production ||
    GAMES.some((game) => game.hosts.production === hostname)
  );
}

/** A game's top page, in the environment of the page on `hostname`. */
export function gameUrl(game: Game, hostname: string): string {
  const host = isProduction(hostname)
    ? game.hosts.production
    : game.hosts.development;
  return `https://${host}/`;
}

/** The portal's top page, in the environment of the page on `hostname`. */
export function portalUrl(hostname: string): string {
  const host = isProduction(hostname)
    ? PORTAL_HOSTS.production
    : PORTAL_HOSTS.development;
  return `https://${host}/`;
}

/** The games other than `self`, in the portal's order. */
export function otherGames(self: GameId): readonly Game[] {
  return GAMES.filter((game) => game.id !== self);
}

/** A game's icon as a data: URL, for an `<img src>`. */
export function iconUrl(game: Game): string {
  return `data:image/svg+xml,${encodeURIComponent(game.icon)}`;
}
