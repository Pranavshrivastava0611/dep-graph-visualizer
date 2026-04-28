import { Composio } from "@composio/core";
import { writeFile } from "fs/promises";

const composio = new Composio();

async function fetchToolkit(toolkit: string) {
  console.log(`Fetching ${toolkit} tools...`);
  const tools = await composio.tools.getRawComposioTools({
    toolkits: [toolkit],
    limit: 1000,
  });
  console.log(`  Got ${tools.length} tools for ${toolkit}`);
  return tools;
}

async function main() {
  const googleTools = await fetchToolkit("googlesuper");
  const githubTools = await fetchToolkit("github");

  await writeFile(
    "data/googlesuper_tools.json",
    JSON.stringify(googleTools, null, 2),
    "utf-8"
  );
  console.log(`Wrote ${googleTools.length} Google Super tools`);

  await writeFile(
    "data/github_tools.json",
    JSON.stringify(githubTools, null, 2),
    "utf-8"
  );
  console.log(`Wrote ${githubTools.length} GitHub tools`);

  // Also write a combined minimal version for analysis
  const allTools = [...googleTools, ...githubTools].map((t: any) => ({
    slug: t.slug,
    name: t.name,
    description: t.description,
    toolkit: t.toolkit?.slug,
    tags: t.tags,
    inputParameters: t.inputParameters,
    outputParameters: t.outputParameters,
    isDeprecated: t.isDeprecated,
  }));

  await writeFile(
    "data/all_tools.json",
    JSON.stringify(allTools, null, 2),
    "utf-8"
  );
  console.log(`Wrote ${allTools.length} total tools to all_tools.json`);
}

main().catch(console.error);
