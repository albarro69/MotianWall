# Contributing To MotionWall

Thanks for helping make MotionWall better.

## Development

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Run `npm run dev`.
4. Keep native Windows work isolated under `src/main/windows` or `scripts/windows`.

## Pull Requests

- Keep changes focused.
- Do not add copyrighted wallpapers, brand assets, or media from series, films, games, or anime.
- Prefer generated, original, or clearly licensed assets.
- Document native Windows behavior and fallbacks.
- Add tests or manual verification notes when changing import, database, or wallpaper behavior.

## Code Style

- TypeScript should stay strict.
- Renderer code should not access Node directly.
- Main process services should remain separated by responsibility.
- Shared contracts belong in `src/shared/types.ts`.

## Legal

By contributing, you confirm that your contribution can be distributed under the MIT license and does not include protected third-party assets without permission.
