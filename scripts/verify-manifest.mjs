import { access, readFile } from "node:fs/promises";

const extensionDirectory = new URL("../apps/extension/dist/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", extensionDirectory), "utf8"));
const expectedPermissions = ["activeTab", "scripting", "storage"];
const expectedHosts = ["http://127.0.0.1:4318/*"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(manifest.manifest_version === 3, "Extension must use Manifest V3");
assert(JSON.stringify(manifest.permissions) === JSON.stringify(expectedPermissions), "Unexpected extension permissions");
assert(JSON.stringify(manifest.host_permissions) === JSON.stringify(expectedHosts), "Unexpected host permissions");
assert(!manifest.content_scripts, "Content scripts must be injected only into the explicitly selected tab");
assert(!manifest.permissions.includes("tabs"), "Broad tabs permission is not allowed");
assert(!manifest.host_permissions.includes("<all_urls>"), "Broad all-sites access is not allowed");
assert(manifest.background?.service_worker === "service-worker.js", "Service worker bundle is missing");

for (const file of ["service-worker.js", "content-script.js", "popup.html", "dashboard.html"]) {
  await access(new URL(file, extensionDirectory));
}

const contentScript = await readFile(new URL("content-script.js", extensionDirectory), "utf8");
assert(!/^\s*import\b/m.test(contentScript), "Programmatically injected content script must be a self-contained classic script");

console.log("Verified Manifest V3 permissions and required extension bundles.");
