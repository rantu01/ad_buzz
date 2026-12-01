import { pathToFileURL, fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
export async function resolve(specifier, context, nextResolve) {
  let resolved = specifier === "next/server" ? "next/server.js" : specifier;
  if (resolved.startsWith("@/")) resolved = pathToFileURL(`${process.cwd()}/${resolved.slice(2)}`).href;
  else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) resolved = new URL(specifier, context.parentURL).href;
  if (resolved.startsWith("file:") && !/\.[a-z]+$/i.test(resolved)) {
    const withJs = `${resolved}.js`;
    if (existsSync(fileURLToPath(withJs))) resolved = withJs;
  }
  return nextResolve(resolved, context);
}
