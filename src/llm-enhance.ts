/**
 * LLM-enhanced dependency refinement.
 * Uses OpenRouter to analyze tool clusters and discover semantic dependencies
 * that pure pattern matching misses.
 */
import { readFile, writeFile } from "fs/promises";

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
if (!OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY not set");

interface Tool {
  slug: string;
  name: string;
  description: string;
  toolkit: string;
  inputParameters: { properties: Record<string, any>; required?: string[] };
}

interface Edge {
  from: string;
  to: string;
  paramName: string;
  confidence: "high" | "medium" | "low";
  reason: string;
}

async function callLLM(prompt: string): Promise<string> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-2.0-flash-001",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1,
      max_tokens: 4000,
    }),
  });
  const data = await res.json() as any;
  return data.choices?.[0]?.message?.content || "";
}

async function main() {
  const graph = JSON.parse(await readFile("data/dep-graph.json", "utf-8"));
  const allTools: Tool[] = JSON.parse(await readFile("data/all_tools.json", "utf-8"));
  const toolMap = new Map(allTools.map(t => [t.slug, t]));

  // Group tools by service category for focused LLM analysis
  const serviceGroups: Record<string, Tool[]> = {};
  for (const tool of allTools) {
    if (tool.toolkit === "googlesuper") {
      // Group by Google service
      const slug = tool.slug.replace("GOOGLESUPER_", "");
      let service = "Other";
      if (/^(REPLY|SEND_EMAIL|FETCH_EMAIL|LIST_THREAD|CREATE_DRAFT|DELETE_DRAFT|GET_DRAFT|LIST_DRAFT|SEND_DRAFT|LIST_LABEL|CREATE_LABEL|DELETE_LABEL|ADD_LABEL|BATCH_DELETE|BATCH_MODIFY|MOVE_TO_TRASH|REMOVE_FROM_TRASH|FETCH_MESSAGE|GET_ATTACHMENT)/.test(slug)) service = "Gmail";
      else if (/^(ACL_|CALENDAR|EVENT|FREE_BUSY|QUICK_ADD|BATCH_EVENTS)/.test(slug)) service = "Calendar";
      else if (/^(FIND_FILE|LIST_FILE|CREATE_FILE|COPY_FILE|DELETE_FILE|DOWNLOAD|UPLOAD|GET_FILE|ADD_PARENT|ADD_PROPERTY|CREATE_PERMISSION|UPDATE_PERMISSION|DELETE_PERMISSION|LIST_PERMISSION|CREATE_FOLDER|MOVE_FILE|RENAME|EXPORT|TRASH_FILE|ADD_FILE_SHARING|FILE_|GET_PROPERTY|LIST_PROPERTY|GENERATE_FILE_ID)/.test(slug)) service = "Drive";
      else if (/^(ADD_SHEET|BATCH_GET|BATCH_UPDATE|BATCH_CLEAR|AGGREGATE|APPEND|AUTO_RESIZE|CLEAR_VALUES|DELETE_SHEET|FIND_ROW|GET_SHEET|GET_SPREADSHEET|INSERT_ROW|LOOKUP|SEARCH_SPREADSHEET|UPDATE_ROW|VALUES_|DELETE_ROW|COPY_SHEET|SHEET_|FORMAT_|MERGE_|UNMERGE|SORT_|CONDITIONAL|ADD_CHART|CREATE_SPREADSHEET|SPREADSHEET|PIVOT|PROTECTED)/.test(slug)) service = "Sheets";
      else if (/^(CONTACT|PEOPLE_|CREATE_CONTACT|DELETE_CONTACT|GET_CONTACT|LIST_CONTACT|UPDATE_CONTACT|SEARCH_CONTACT|GET_OTHER_CONTACT|LIST_OTHER)/.test(slug)) service = "Contacts";
      else if (/^(TASK|BULK_INSERT|BATCH_EXECUTE|LIST_TASK|CREATE_TASK|DELETE_TASK|GET_TASK|UPDATE_TASK|MOVE_TASK|COMPLETE_TASK|INSERT_TASK|CLEAR_TASK|PATCH_TASK)/.test(slug)) service = "Tasks";
      else service = "Other_Google";

      if (!serviceGroups[`google_${service}`]) serviceGroups[`google_${service}`] = [];
      serviceGroups[`google_${service}`].push(tool);
    } else {
      const slug = tool.slug.replace("GITHUB_", "");
      let service = "Other";
      if (/ISSUE|ASSIGNEE|LABEL|MILESTONE|SUB_ISSUE/.test(slug)) service = "Issues";
      else if (/PULL_REQUEST|REVIEW|MERGE|CREATE_A_PULL/.test(slug)) service = "PRs";
      else if (/WORKFLOW|RUNNER|ARTIFACT|ACTION/.test(slug)) service = "Actions";
      else if (/BRANCH|PROTECTION|STATUS_CHECK/.test(slug)) service = "Branches";
      else if (/COMMIT|COMPARE/.test(slug)) service = "Commits";
      else if (/RELEASE|TAG/.test(slug)) service = "Releases";
      else if (/REPO/.test(slug)) service = "Repos";
      else service = "Other_GH";

      if (!serviceGroups[`github_${service}`]) serviceGroups[`github_${service}`] = [];
      serviceGroups[`github_${service}`].push(tool);
    }
  }

  console.log("Service groups:", Object.entries(serviceGroups).map(([k, v]) => `${k}: ${v.length}`).join(", "));

  // Use LLM for key service groups to find workflow-level dependencies
  const keyGroups = ["google_Gmail", "google_Calendar", "google_Drive", "google_Sheets", "google_Contacts", "google_Tasks", "github_Issues", "github_PRs", "github_Actions", "github_Branches", "github_Releases", "github_Repos"];

  const newEdges: Edge[] = [];

  for (const groupName of keyGroups) {
    const tools = serviceGroups[groupName];
    if (!tools || tools.length === 0) continue;

    // Create a concise summary of tools for LLM
    const toolSummaries = tools.slice(0, 40).map(t => {
      const requiredParams = t.inputParameters?.required || [];
      const paramDescs = requiredParams.map(p => {
        const prop = t.inputParameters?.properties?.[p];
        return `${p} (${prop?.type || "?"})`;
      });
      return `- ${t.slug}: ${t.name} | Required: [${paramDescs.join(", ")}]`;
    }).join("\n");

    const prompt = `You are analyzing Composio tool dependencies for the "${groupName}" service group.

Below are tools with their required parameters. Identify WORKFLOW DEPENDENCIES - which tools must be called BEFORE other tools to obtain required parameter values.

TOOLS:
${toolSummaries}

For each dependency, output a JSON line like:
{"from":"PROVIDER_SLUG","to":"CONSUMER_SLUG","param":"parameter_name","reason":"brief reason"}

Rules:
- "from" provides data that "to" needs
- Only include dependencies where "from" genuinely produces a value needed by "to"
- Focus on resource ID dependencies (e.g., list/search provides IDs that get/update/delete needs)
- Also include cross-service dependencies if relevant (e.g., Contacts providing emails for Gmail)
- Output ONLY the JSON lines, one per line, no other text
- Maximum 30 most important dependencies`;

    console.log(`\nAnalyzing ${groupName} (${tools.length} tools)...`);
    
    try {
      const response = await callLLM(prompt);
      const lines = response.split("\n").filter(l => l.trim().startsWith("{"));
      
      for (const line of lines) {
        try {
          const dep = JSON.parse(line);
          if (dep.from && dep.to && dep.param) {
            // Validate slugs exist
            if (toolMap.has(dep.from) && toolMap.has(dep.to) && dep.from !== dep.to) {
              newEdges.push({
                from: dep.from,
                to: dep.to,
                paramName: dep.param,
                confidence: "high",
                reason: `[LLM] ${dep.reason}`,
              });
            }
          }
        } catch {}
      }
      console.log(`  Found ${lines.length} LLM-identified dependencies`);
    } catch (err) {
      console.error(`  Error analyzing ${groupName}:`, err);
    }
    
    // Rate limit
    await new Promise(r => setTimeout(r, 1000));
  }

  // Also ask LLM about cross-service dependencies
  const crossPrompt = `Identify the most important CROSS-SERVICE dependencies between these Composio tool services:

Google Services: Gmail, Calendar, Drive, Sheets, Contacts, Tasks, Photos, Docs, Ads, Analytics, Maps
GitHub Services: Repos, Issues, Pull Requests, Actions/Workflows, Branches, Commits, Releases, Users, Orgs

For example:
- Contacts → Gmail (contact email needed to send email)
- Drive → Sheets (file_id needed to access spreadsheet)
- Repos → Issues (repo name needed to create issues)
- Issues → Pull Requests (issue number referenced in PR)

List the top 20 cross-service dependencies as JSON lines:
{"from_service":"ServiceA","to_service":"ServiceB","param":"parameter_name","from_action_pattern":"LIST_*","to_action_pattern":"*","reason":"brief reason"}

Output ONLY JSON lines.`;

  console.log("\nAnalyzing cross-service dependencies...");
  try {
    const crossResponse = await callLLM(crossPrompt);
    const lines = crossResponse.split("\n").filter(l => l.trim().startsWith("{"));
    console.log(`  Found ${lines.length} cross-service dependency patterns`);
    
    // We'll use these patterns to find specific tool-to-tool edges
    for (const line of lines) {
      try {
        const pattern = JSON.parse(line);
        console.log(`  ${pattern.from_service} → ${pattern.to_service}: ${pattern.reason}`);
      } catch {}
    }
  } catch (err) {
    console.error("  Error:", err);
  }

  // Merge new LLM edges with existing graph
  const existingEdgeKeys = new Set(
    graph.edges.map((e: Edge) => `${e.from}|${e.to}|${e.paramName}`)
  );

  let added = 0;
  for (const edge of newEdges) {
    const key = `${edge.from}|${edge.to}|${edge.paramName}`;
    if (!existingEdgeKeys.has(key)) {
      graph.edges.push(edge);
      existingEdgeKeys.add(key);
      added++;
    }
  }

  // Update connected nodes
  const connectedSlugs = new Set([
    ...graph.edges.map((e: Edge) => e.from),
    ...graph.edges.map((e: Edge) => e.to),
  ]);
  
  const existingNodeSlugs = new Set(graph.nodes.map((n: any) => n.slug));
  for (const slug of connectedSlugs) {
    if (!existingNodeSlugs.has(slug)) {
      const tool = toolMap.get(slug);
      if (tool) {
        graph.nodes.push({
          slug: tool.slug,
          name: tool.name,
          toolkit: tool.toolkit,
          tags: tool.tags || [],
          category: slug.startsWith("GOOGLESUPER_") ? "Google" : "GitHub",
          isDeprecated: false,
        });
      }
    }
  }

  graph.metadata.llmEnhanced = true;
  graph.metadata.llmEdgesAdded = added;
  graph.metadata.totalEdges = graph.edges.length;
  graph.metadata.connectedTools = connectedSlugs.size;

  await writeFile("data/dep-graph.json", JSON.stringify(graph, null, 2), "utf-8");
  console.log(`\nAdded ${added} new LLM-identified edges`);
  console.log(`Final graph: ${connectedSlugs.size} nodes, ${graph.edges.length} edges`);
}

main().catch(console.error);
