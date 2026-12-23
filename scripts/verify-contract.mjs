import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const specPath = path.join(rootDir, "openapi", "openapi.json");
const digestPath = path.join(rootDir, "openapi", "contract.sha256");

const expectedLine = readFileSync(digestPath, "utf8").trim();
const expectedHash = expectedLine.split(/\s+/)[0];
const actualHash = createHash("sha256")
  .update(readFileSync(specPath))
  .digest("hex");

if (actualHash !== expectedHash) {
  console.error(
    `OpenAPI contract digest mismatch!\n  expected: ${expectedHash}\n  actual:   ${actualHash}`,
  );
  process.exit(1);
}

console.log(`OpenAPI contract digest verified (${actualHash}).`);
