import { net, protocol } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MOTIONWALL_SCHEME = "motionwall";

export function registerMotionWallSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MOTIONWALL_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true
      }
    }
  ]);
}

export function registerMotionWallProtocol(): void {
  protocol.handle(MOTIONWALL_SCHEME, (request) => {
    const parsed = new URL(request.url);
    if (parsed.hostname !== "media") {
      return net.fetch("data:text/plain;charset=utf-8,MotionWall media route not found");
    }

    const filePath = decodeURIComponent(parsed.pathname.slice(1));
    const normalizedPath = path.resolve(filePath);
    return net.fetch(pathToFileURL(normalizedPath).toString());
  });
}

export function toMotionWallMediaUrl(filePath: string): string {
  return `${MOTIONWALL_SCHEME}://media/${encodeURIComponent(filePath)}`;
}
