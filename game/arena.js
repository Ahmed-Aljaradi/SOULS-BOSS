export const ARENA_LEFT = 145;
export const ARENA_RIGHT = 1295;

// Coordinates refer to each platform's walkable top in simulation space.
export const platforms = [
  { id: 'west', left: 255, right: 487, y: 104 },
  { id: 'choir', left: 596, right: 844, y: 218 },
  { id: 'east', left: 953, right: 1185, y: 129 }
];

export const onPlatform = (x, platform) => x >= platform.left && x <= platform.right;

export function landingPlatform(fromX, fromY, x, y, ignored) {
  if (y >= fromY) return null;
  let landing = null;
  for (const platform of platforms) {
    if (platform === ignored || fromY < platform.y || y > platform.y) continue;
    const crossingX = fromX + (x - fromX) * (fromY - platform.y) / (fromY - y);
    if (onPlatform(crossingX, platform) && onPlatform(x, platform) &&
        (!landing || landing.y < platform.y)) landing = platform;
  }
  return landing;
}
