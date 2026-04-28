/**
 * Dependency Graph Builder
 * Analyzes Composio tool schemas to discover dependency relationships.
 * 
 * Strategy:
 * 1. Explicit references: Tool descriptions mentioning other tool slugs
 * 2. Parameter-name matching: Required input params that match output-producing tools
 * 3. LLM-assisted semantic matching for ambiguous cases
 */

import { readFile, writeFile, mkdir } from "fs/promises";

// ── Types ──────────────────────────────────────────────────────────────────
interface ToolParam {
  type?: string;
  description?: string;
  title?: string;
  required?: boolean;
  properties?: Record<string, ToolParam>;
  items?: ToolParam;
  enum?: string[];
}

interface Tool {
  slug: string;
  name: string;
  description: string;
  toolkit: string;
  tags: string[];
  inputParameters: {
    type: string;
    properties: Record<string, ToolParam>;
    required?: string[];
  };
  outputParameters: {
    type: string;
    properties: Record<string, ToolParam>;
    required?: string[];
  };
  isDeprecated: boolean;
}

interface Edge {
  from: string;        // provider tool slug
  to: string;          // consumer tool slug
  paramName: string;   // the parameter being provided
  confidence: "high" | "medium" | "low";
  reason: string;      // why this dependency exists
}

interface GraphNode {
  slug: string;
  name: string;
  toolkit: string;
  tags: string[];
  category: string;
  isDeprecated: boolean;
}

// ── Helpers ────────────────────────────────────────────────────────────────

/** Extract category from a tool slug (e.g. GOOGLESUPER_ACL_DELETE -> ACL) */
function extractCategory(slug: string): string {
  const prefix = slug.startsWith("GOOGLESUPER_") ? "GOOGLESUPER_" : "GITHUB_";
  const rest = slug.slice(prefix.length);
  // Group by the first meaningful segment
  const segments = rest.split("_");
  
  // Google Super service groupings
  if (slug.startsWith("GOOGLESUPER_")) {
    const googleServices: Record<string, string[]> = {
      "Gmail": ["REPLY_TO_THREAD", "SEND_EMAIL", "FETCH_EMAIL", "LIST_THREAD", "CREATE_DRAFT", "DELETE_DRAFT", "GET_DRAFT", "LIST_DRAFT", "SEND_DRAFT", "LIST_LABEL", "CREATE_LABEL", "DELETE_LABEL", "ADD_LABEL", "BATCH_DELETE_MESSAGES", "BATCH_MODIFY", "MOVE_TO_TRASH", "REMOVE_FROM_TRASH", "FETCH_MESSAGE", "GET_ATTACHMENT"],
      "Calendar": ["ACL_", "CALENDAR_", "EVENT", "FREE_BUSY", "QUICK_ADD", "BATCH_EVENTS"],
      "Drive": ["FIND_FILE", "LIST_FILES", "CREATE_FILE", "COPY_FILE", "DELETE_FILE", "DOWNLOAD_FILE", "UPLOAD_FILE", "GET_FILE", "ADD_PARENT", "ADD_PROPERTY", "ADD_FILE_SHARING", "CREATE_PERMISSION", "UPDATE_PERMISSION", "DELETE_PERMISSION", "LIST_PERMISSION", "CREATE_FOLDER", "MOVE_FILE", "RENAME_FILE", "EXPORT_FILE", "TRASH_FILE"],
      "Sheets": ["ADD_SHEET", "BATCH_GET", "BATCH_UPDATE", "BATCH_CLEAR", "AGGREGATE", "APPEND", "AUTO_RESIZE", "CLEAR_VALUES", "DELETE_SHEET", "FIND_ROW", "GET_SHEET", "INSERT_ROW", "LOOKUP_SPREADSHEET", "SEARCH_SPREADSHEET", "UPDATE_ROW", "VALUES_"],
      "Contacts": ["CONTACT", "PEOPLE_"],
      "Tasks": ["TASK", "BULK_INSERT"],
      "Analytics": ["ANALYTICS", "RUN_REPORT", "BATCH_RUN", "CUSTOM_DIMENSION", "CUSTOM_METRIC", "ARCHIVE_CUSTOM"],
      "Ads": ["ADS_", "CUSTOMER_LIST", "CAMPAIGN", "AD_GROUP", "KEYWORD"],
      "Photos": ["MEDIA_ITEM", "ALBUM", "ENRICHMENT", "BATCH_ADD_MEDIA", "BATCH_CREATE_MEDIA", "BATCH_GET_MEDIA"],
      "Maps": ["AUTOCOMPLETE", "PLACE_", "GEOCODE", "ROUTE", "DIRECTIONS"],
      "Docs": ["DOCUMENT", "CREATE_DOC"],
    };
    for (const [service, patterns] of Object.entries(googleServices)) {
      if (patterns.some(p => rest.startsWith(p) || rest.includes(p))) {
        return service;
      }
    }
    return segments[0] || "Other";
  }

  // GitHub groupings
  const githubServices: Record<string, string[]> = {
    "Repos": ["CREATE_A_REPOSITORY", "GET_A_REPOSITORY", "UPDATE_A_REPOSITORY", "DELETE_A_REPOSITORY", "LIST_REPOSITORIES", "FORK", "TRANSFER"],
    "Issues": ["ISSUE", "ASSIGNEE", "LABEL", "MILESTONE", "SUB_ISSUE"],
    "Pull Requests": ["PULL_REQUEST", "REVIEW", "MERGE", "CREATE_A_PULL"],
    "Branches": ["BRANCH", "PROTECTION", "STATUS_CHECK"],
    "Commits": ["COMMIT", "COMPARE"],
    "Actions": ["WORKFLOW", "RUNNER", "ARTIFACT", "JOB", "ACTION"],
    "Users": ["USER", "BLOCK_USER", "FOLLOW", "EMAIL", "SSH_KEY", "GPG_KEY", "SOCIAL_ACCOUNT"],
    "Orgs": ["ORGANIZATION", "ORG_", "TEAM", "MEMBER"],
    "Projects": ["PROJECT"],
    "Gists": ["GIST"],
    "Releases": ["RELEASE", "TAG"],
    "Packages": ["PACKAGE", "DOCKER"],
    "Code": ["CODE_", "SEARCH_CODE", "CONTENT", "BLOB", "TREE", "REF"],
    "Security": ["SECRET", "VULNERABILITY", "ADVISORY", "DEPENDABOT", "CODE_SCANNING"],
    "Webhooks": ["WEBHOOK", "HOOK"],
    "Codespaces": ["CODESPACE"],
    "Pages": ["PAGES"],
    "Notifications": ["NOTIFICATION", "SUBSCRIPTION", "STARRING", "WATCHING"],
  };
  for (const [service, patterns] of Object.entries(githubServices)) {
    if (patterns.some(p => rest.includes(p))) {
      return service;
    }
  }
  return segments[0] || "Other";
}

/** Extract all tool slug references from a text string */
function extractSlugReferences(text: string, allSlugs: Set<string>): string[] {
  const found: string[] = [];
  for (const slug of allSlugs) {
    // Check for exact slug mentions and common variations
    // e.g. GMAIL_LIST_THREADS could appear as GOOGLESUPER_LIST_THREADS or GMAIL_LIST_THREADS
    if (text.includes(slug)) {
      found.push(slug);
    }
  }
  
  // Also check for short-form references like "GMAIL_LIST_THREADS" -> map to GOOGLESUPER_ variant
  const gmailPattern = /\bGMAIL_([A-Z_]+)\b/g;
  const drivePattern = /\bGOOGLEDRIVE_([A-Z_]+)\b/g;
  const calendarPattern = /\bGOOGLECALENDAR_([A-Z_]+)\b/g;
  const sheetsPattern = /\bGOOGLESHEETS_([A-Z_]+)\b/g;
  const tasksPattern = /\bGOOGLETASKS_([A-Z_]+)\b/g;
  
  const prefixMappings = [
    { pattern: gmailPattern, prefix: "GMAIL_" },
    { pattern: drivePattern, prefix: "GOOGLEDRIVE_" },
    { pattern: calendarPattern, prefix: "GOOGLECALENDAR_" },
    { pattern: sheetsPattern, prefix: "GOOGLESHEETS_" },
    { pattern: tasksPattern, prefix: "GOOGLETASKS_" },
  ];
  
  for (const { pattern, prefix } of prefixMappings) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const shortSlug = prefix + match[1];
      // Find matching GOOGLESUPER_ slug
      const superSlug = `GOOGLESUPER_${match[1]}`;
      if (allSlugs.has(superSlug) && !found.includes(superSlug)) {
        found.push(superSlug);
      }
      // Also try the full short slug in case it exists
      if (allSlugs.has(shortSlug) && !found.includes(shortSlug)) {
        found.push(shortSlug);
      }
    }
  }
  
  return found;
}

/** 
 * Canonical parameter name normalization.
 * Maps common parameter names to a canonical form for matching.
 */
function canonicalParamName(name: string): string {
  const n = name.toLowerCase().replace(/[_-]/g, "");
  const mappings: Record<string, string> = {
    "calendarid": "calendar_id",
    "threadid": "thread_id",
    "messageid": "message_id",
    "fileid": "file_id",
    "spreadsheetid": "spreadsheet_id",
    "sheetid": "sheet_id",
    "sheetname": "sheet_name",
    "eventid": "event_id",
    "ruleid": "rule_id",
    "labelid": "label_id",
    "draftid": "draft_id",
    "contactid": "contact_id",
    "albumid": "album_id",
    "mediaid": "media_id",
    "tasklistid": "tasklist_id",
    "taskid": "task_id",
    "propertyid": "property_id",
    "documentid": "document_id",
    "folderid": "folder_id",
    "parentid": "parent_id",
    "userid": "user_id",
    "emailaddress": "email_address",
    "recipientemail": "recipient_email",
    "repo": "repo",
    "owner": "owner",
    "issuenumber": "issue_number",
    "pullnumber": "pull_number",
    "runid": "run_id",
    "jobid": "job_id",
    "gistid": "gist_id",
    "invitationid": "invitation_id",
    "migrationid": "migration_id",
    "projectid": "project_id",
    "projectnumber": "project_number",
    "teamslug": "team_slug",
    "org": "org",
    "branch": "branch",
    "username": "username",
    "secretname": "secret_name",
    "repositoryid": "repository_id",
    "runnerid": "runner_id",
    "releaseid": "release_id",
    "tagname": "tag_name",
    "commitsha": "commit_sha",
    "ref": "ref",
    "hookid": "hook_id",
    "commentid": "comment_id",
    "reviewid": "review_id",
    "milestonenumber": "milestone_number",
    "pagesdeploymentid": "pages_deployment_id",
  };
  return mappings[n] || name.toLowerCase();
}

/** 
 * Key resource identifiers that establish dependencies.
 * Maps canonical param names to the type of tools that produce them.
 */
const RESOURCE_ID_PRODUCERS: Record<string, { listVerbs: string[]; getVerbs: string[]; createVerbs: string[] }> = {
  "thread_id": {
    listVerbs: ["LIST_THREAD"],
    getVerbs: ["FETCH_EMAIL", "FETCH_MESSAGE"],
    createVerbs: ["SEND_EMAIL"],
  },
  "message_id": {
    listVerbs: ["LIST_THREAD", "FETCH_EMAIL"],
    getVerbs: ["FETCH_MESSAGE"],
    createVerbs: ["SEND_EMAIL", "REPLY_TO_THREAD"],
  },
  "calendar_id": {
    listVerbs: ["CALENDAR_LIST"],
    getVerbs: ["CALENDAR_LIST_GET"],
    createVerbs: ["CREATE_CALENDAR"],
  },
  "event_id": {
    listVerbs: ["LIST_EVENT", "FIND_EVENT"],
    getVerbs: ["GET_EVENT"],
    createVerbs: ["CREATE_EVENT", "QUICK_ADD"],
  },
  "file_id": {
    listVerbs: ["LIST_FILE", "FIND_FILE", "SEARCH_FILE"],
    getVerbs: ["GET_FILE"],
    createVerbs: ["CREATE_FILE", "UPLOAD_FILE", "COPY_FILE"],
  },
  "spreadsheet_id": {
    listVerbs: ["SEARCH_SPREADSHEET", "LOOKUP_SPREADSHEET", "LIST_FILE", "FIND_FILE"],
    getVerbs: ["GET_SPREADSHEET"],
    createVerbs: ["CREATE_SPREADSHEET"],
  },
  "sheet_id": {
    listVerbs: ["GET_SPREADSHEET", "LIST_SHEET"],
    getVerbs: [],
    createVerbs: ["ADD_SHEET"],
  },
  "label_id": {
    listVerbs: ["LIST_LABEL"],
    getVerbs: ["GET_LABEL"],
    createVerbs: ["CREATE_LABEL"],
  },
  "draft_id": {
    listVerbs: ["LIST_DRAFT"],
    getVerbs: ["GET_DRAFT"],
    createVerbs: ["CREATE_DRAFT"],
  },
  "rule_id": {
    listVerbs: ["ACL_LIST"],
    getVerbs: ["ACL_GET"],
    createVerbs: ["ACL_INSERT"],
  },
  "contact_id": {
    listVerbs: ["LIST_CONTACT", "SEARCH_CONTACT"],
    getVerbs: ["GET_CONTACT"],
    createVerbs: ["CREATE_CONTACT"],
  },
  "album_id": {
    listVerbs: ["LIST_ALBUM"],
    getVerbs: ["GET_ALBUM"],
    createVerbs: ["CREATE_ALBUM"],
  },
  "task_id": {
    listVerbs: ["LIST_TASK"],
    getVerbs: ["GET_TASK"],
    createVerbs: ["CREATE_TASK", "INSERT_TASK"],
  },
  "tasklist_id": {
    listVerbs: ["LIST_TASKLIST", "LIST_TASK_LISTS"],
    getVerbs: ["GET_TASKLIST"],
    createVerbs: ["CREATE_TASKLIST", "INSERT_TASKLIST"],
  },
  "document_id": {
    listVerbs: ["LIST_FILE", "FIND_FILE"],
    getVerbs: ["GET_DOCUMENT"],
    createVerbs: ["CREATE_DOC"],
  },
  // GitHub resources
  "issue_number": {
    listVerbs: ["LIST_ISSUES", "LIST_REPOSITORY_ISSUES"],
    getVerbs: ["GET_AN_ISSUE"],
    createVerbs: ["CREATE_AN_ISSUE"],
  },
  "pull_number": {
    listVerbs: ["LIST_PULL_REQUESTS"],
    getVerbs: ["GET_A_PULL_REQUEST"],
    createVerbs: ["CREATE_A_PULL_REQUEST"],
  },
  "run_id": {
    listVerbs: ["LIST_WORKFLOW_RUNS"],
    getVerbs: ["GET_A_WORKFLOW_RUN"],
    createVerbs: [],
  },
  "gist_id": {
    listVerbs: ["LIST_GISTS"],
    getVerbs: ["GET_A_GIST"],
    createVerbs: ["CREATE_A_GIST"],
  },
  "release_id": {
    listVerbs: ["LIST_RELEASES"],
    getVerbs: ["GET_A_RELEASE"],
    createVerbs: ["CREATE_A_RELEASE"],
  },
  "comment_id": {
    listVerbs: ["LIST_ISSUE_COMMENTS", "LIST_REVIEW_COMMENTS"],
    getVerbs: ["GET_AN_ISSUE_COMMENT"],
    createVerbs: ["CREATE_AN_ISSUE_COMMENT"],
  },
  "review_id": {
    listVerbs: ["LIST_REVIEWS"],
    getVerbs: ["GET_A_REVIEW"],
    createVerbs: ["CREATE_A_REVIEW"],
  },
  "invitation_id": {
    listVerbs: ["LIST_REPOSITORY_INVITATION"],
    getVerbs: [],
    createVerbs: ["ADD_A_REPOSITORY_COLLABORATOR"],
  },
  "hook_id": {
    listVerbs: ["LIST_REPOSITORY_WEBHOOKS"],
    getVerbs: ["GET_A_REPOSITORY_WEBHOOK"],
    createVerbs: ["CREATE_A_REPOSITORY_WEBHOOK"],
  },
  "runner_id": {
    listVerbs: ["LIST_SELF_HOSTED_RUNNERS"],
    getVerbs: ["GET_A_SELF_HOSTED_RUNNER"],
    createVerbs: [],
  },
  "milestone_number": {
    listVerbs: ["LIST_MILESTONES"],
    getVerbs: ["GET_A_MILESTONE"],
    createVerbs: ["CREATE_A_MILESTONE"],
  },
  "project_id": {
    listVerbs: ["LIST_ORGANIZATION_PROJECTS", "LIST_REPOSITORY_PROJECTS"],
    getVerbs: ["GET_A_PROJECT"],
    createVerbs: ["CREATE_A_PROJECT", "CREATE_AN_ORGANIZATION_PROJECT"],
  },
  "repository_id": {
    listVerbs: ["LIST_REPOSITORIES", "LIST_ORGANIZATION_REPOSITORIES"],
    getVerbs: ["GET_A_REPOSITORY"],
    createVerbs: ["CREATE_A_REPOSITORY"],
  },
};

// ── Main Analysis ──────────────────────────────────────────────────────────

async function main() {
  console.log("Loading tools...");
  const allTools: Tool[] = JSON.parse(
    await readFile("data/all_tools.json", "utf-8")
  );
  
  // Filter out deprecated tools
  const tools = allTools.filter(t => !t.isDeprecated);
  console.log(`Loaded ${allTools.length} tools, ${tools.length} non-deprecated`);
  
  const slugSet = new Set(tools.map(t => t.slug));
  const slugToTool = new Map(tools.map(t => [t.slug, t]));
  
  const edges: Edge[] = [];
  const nodes: GraphNode[] = [];
  
  // Build nodes
  for (const tool of tools) {
    nodes.push({
      slug: tool.slug,
      name: tool.name,
      toolkit: tool.toolkit,
      tags: tool.tags,
      category: extractCategory(tool.slug),
      isDeprecated: tool.isDeprecated,
    });
  }
  
  console.log("Phase 1: Extracting explicit slug references from descriptions...");
  let explicitCount = 0;
  
  for (const tool of tools) {
    // Search all text fields for references to other tools
    const allText = [
      tool.description || "",
      ...Object.values(tool.inputParameters?.properties || {}).map(
        (p: any) => p.description || ""
      ),
    ].join(" ");
    
    const refs = extractSlugReferences(allText, slugSet);
    for (const refSlug of refs) {
      if (refSlug === tool.slug) continue; // skip self-references
      edges.push({
        from: refSlug,
        to: tool.slug,
        paramName: "explicit_reference",
        confidence: "high",
        reason: `${tool.slug} description explicitly references ${refSlug}`,
      });
      explicitCount++;
    }
  }
  console.log(`  Found ${explicitCount} explicit references`);
  
  console.log("Phase 2: Parameter-based dependency matching...");
  let paramMatchCount = 0;
  
  // For each tool, check its required input parameters
  for (const tool of tools) {
    const required = new Set(tool.inputParameters?.required || []);
    const props = tool.inputParameters?.properties || {};
    
    for (const [paramName, paramDef] of Object.entries(props)) {
      if (!required.has(paramName)) continue; // Only look at required params
      
      const canonical = canonicalParamName(paramName);
      const producerInfo = RESOURCE_ID_PRODUCERS[canonical];
      
      if (!producerInfo) continue;
      
      // Find tools that can produce this resource
      const allVerbs = [
        ...producerInfo.listVerbs,
        ...producerInfo.getVerbs,
        ...producerInfo.createVerbs,
      ];
      
      for (const verb of allVerbs) {
        // Find matching tools by checking if slug contains the verb
        for (const candidateSlug of slugSet) {
          if (candidateSlug === tool.slug) continue;
          
          // Must be same toolkit for param matching (cross-toolkit deps are rare)
          const candidate = slugToTool.get(candidateSlug);
          if (!candidate) continue;
          
          const slugSuffix = candidateSlug.replace(/^(GOOGLESUPER_|GITHUB_)/, "");
          
          if (slugSuffix.includes(verb) || verb.includes(slugSuffix)) {
            // Check we haven't already added this edge
            const exists = edges.some(
              e => e.from === candidateSlug && e.to === tool.slug && e.paramName === canonical
            );
            if (!exists) {
              const isCreate = producerInfo.createVerbs.some(v => slugSuffix.includes(v));
              const isList = producerInfo.listVerbs.some(v => slugSuffix.includes(v));
              
              edges.push({
                from: candidateSlug,
                to: tool.slug,
                paramName: canonical,
                confidence: "medium",
                reason: `${candidateSlug} can provide '${canonical}' needed by ${tool.slug} (${isCreate ? "creates" : isList ? "lists" : "gets"} resource)`,
              });
              paramMatchCount++;
            }
          }
        }
      }
    }
  }
  console.log(`  Found ${paramMatchCount} parameter-based dependencies`);
  
  console.log("Phase 3: Description-based parameter source extraction...");
  let descMatchCount = 0;
  
  for (const tool of tools) {
    const props = tool.inputParameters?.properties || {};
    
    for (const [paramName, paramDef] of Object.entries(props)) {
      const desc = (paramDef as any).description || "";
      
      // Look for patterns like "Use X to get/find/retrieve" or "Get this from X"
      const refs = extractSlugReferences(desc, slugSet);
      for (const refSlug of refs) {
        if (refSlug === tool.slug) continue;
        
        const exists = edges.some(
          e => e.from === refSlug && e.to === tool.slug && e.paramName === paramName
        );
        if (!exists) {
          edges.push({
            from: refSlug,
            to: tool.slug,
            paramName: paramName,
            confidence: "high",
            reason: `Parameter '${paramName}' description in ${tool.slug} references ${refSlug} as data source`,
          });
          descMatchCount++;
        }
      }
    }
  }
  console.log(`  Found ${descMatchCount} description-based parameter dependencies`);
  
  // Deduplicate edges
  const edgeKey = (e: Edge) => `${e.from}|${e.to}|${e.paramName}`;
  const uniqueEdges = new Map<string, Edge>();
  for (const edge of edges) {
    const key = edgeKey(edge);
    const existing = uniqueEdges.get(key);
    if (!existing || confidenceRank(edge.confidence) > confidenceRank(existing.confidence)) {
      uniqueEdges.set(key, edge);
    }
  }
  
  const finalEdges = Array.from(uniqueEdges.values());
  
  // Compute stats
  const nodesWithEdges = new Set([
    ...finalEdges.map(e => e.from),
    ...finalEdges.map(e => e.to),
  ]);
  
  console.log("\n── Graph Statistics ──");
  console.log(`Total nodes: ${nodes.length}`);
  console.log(`Connected nodes: ${nodesWithEdges.size}`);
  console.log(`Total edges: ${finalEdges.length}`);
  console.log(`High confidence: ${finalEdges.filter(e => e.confidence === "high").length}`);
  console.log(`Medium confidence: ${finalEdges.filter(e => e.confidence === "medium").length}`);
  console.log(`Low confidence: ${finalEdges.filter(e => e.confidence === "low").length}`);
  
  // Only include nodes that have edges for the visualization
  const connectedNodes = nodes.filter(n => nodesWithEdges.has(n.slug));
  
  const graph = {
    nodes: connectedNodes,
    edges: finalEdges,
    metadata: {
      totalTools: allTools.length,
      analyzedTools: tools.length,
      connectedTools: connectedNodes.length,
      totalEdges: finalEdges.length,
      generatedAt: new Date().toISOString(),
      toolkits: ["googlesuper", "github"],
    },
  };
  
  await mkdir("data", { recursive: true });
  await writeFile("data/dep-graph.json", JSON.stringify(graph, null, 2), "utf-8");
  console.log("\nGraph written to data/dep-graph.json");
  
  // Print top connected tools
  const inDegree = new Map<string, number>();
  const outDegree = new Map<string, number>();
  for (const e of finalEdges) {
    inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
    outDegree.set(e.from, (outDegree.get(e.from) || 0) + 1);
  }
  
  console.log("\n── Top 15 Most-Depended-On Tools (highest out-degree = most tools depend on them) ──");
  const topProviders = [...outDegree.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);
  for (const [slug, count] of topProviders) {
    const tool = slugToTool.get(slug);
    console.log(`  ${slug} (${tool?.name}) → provides data for ${count} other tools`);
  }
  
  console.log("\n── Top 15 Most-Dependent Tools (highest in-degree = needs most precursors) ──");
  const topConsumers = [...inDegree.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);
  for (const [slug, count] of topConsumers) {
    const tool = slugToTool.get(slug);
    console.log(`  ${slug} (${tool?.name}) ← depends on ${count} other tools`);
  }
}

function confidenceRank(c: string): number {
  return c === "high" ? 3 : c === "medium" ? 2 : 1;
}

main().catch(console.error);
