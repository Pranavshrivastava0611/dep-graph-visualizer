import { readFile, writeFile } from "fs/promises";

interface Tool { slug:string; name:string; description:string; toolkit:string; tags:string[]; inputParameters:any; outputParameters:any; isDeprecated:boolean; }
interface Edge { from:string; to:string; paramName:string; confidence:"high"|"medium"|"low"; reason:string; }
interface GNode { slug:string; name:string; toolkit:string; category:string; tags:string[]; userInputParams:string[]; }

// Canonical param groupings - which params represent the same resource type
const PARAM_GROUPS: Record<string, string[]> = {
  "thread_id": ["thread_id","threadId","threadid"],
  "message_id": ["message_id","messageId","messageid","messageIds"],
  "calendar_id": ["calendar_id","calendarId","calendarid"],
  "event_id": ["event_id","eventId","eventid"],
  "file_id": ["file_id","fileId","fileid"],
  "spreadsheet_id": ["spreadsheet_id","spreadsheetId","spreadsheetid"],
  "sheet_id": ["sheet_id","sheetId","sheetid"],
  "sheet_name": ["sheet_name","sheetName"],
  "label_id": ["label_id","labelId","add_label_ids","remove_label_ids","addLabelIds","removeLabelIds"],
  "draft_id": ["draft_id","draftId"],
  "rule_id": ["rule_id","ruleId"],
  "album_id": ["album_id","albumId"],
  "task_id": ["task_id","taskId"],
  "tasklist_id": ["tasklist_id","tasklistId","tasklist"],
  "contact_id": ["contact_id","contactId","resourceName"],
  "document_id": ["document_id","documentId"],
  "email_address": ["recipient_email","email_address","emailAddress","email","emails","from_email","cc","bcc","to","extra_recipients"],
  "folder_id": ["folder_id","folderId","parent_id","parentId"],
  "media_item_id": ["mediaItemIds","mediaItemId"],
  "property_name": ["name","property_key"],
  // GitHub - only resource IDs that truly need precursor actions
  "issue_number": ["issue_number","issueNumber"],
  "pull_number": ["pull_number","pullNumber","pull_request_number"],
  "run_id": ["run_id","runId"],
  "job_id": ["job_id","jobId"],
  "gist_id": ["gist_id","gistId"],
  "release_id": ["release_id","releaseId"],
  "tag_name": ["tag","tag_name","tagName"],
  "comment_id": ["comment_id","commentId"],
  "review_id": ["review_id","reviewId"],
  "invitation_id": ["invitation_id","invitationId"],
  "hook_id": ["hook_id","hookId"],
  "runner_id": ["runner_id","runnerId"],
  "milestone_number": ["milestone_number","milestoneNumber"],
  "project_id": ["project_id","projectId"],
  "project_number": ["project_number","projectNumber"],
  "branch": ["branch","base","head"],
  "commit_sha": ["commit_sha","sha","tree_sha","base_sha","head_sha"],
  "secret_name": ["secret_name","secretName"],
  "workflow_id": ["workflow_id","workflowId"],
  "label_name": ["labels","label_name"],
};

// Which tool slug patterns PRODUCE each resource
const PRODUCERS: Record<string, string[]> = {
  "thread_id": ["LIST_THREAD","FETCH_EMAIL","SEND_EMAIL","REPLY_TO_THREAD"],
  "message_id": ["LIST_THREAD","FETCH_EMAIL","FETCH_MESSAGE","SEND_EMAIL","REPLY_TO_THREAD"],
  "calendar_id": ["CALENDAR_LIST","LIST_CALENDAR","CREATE_CALENDAR","GET_CALENDAR"],
  "event_id": ["LIST_EVENT","FIND_EVENT","CREATE_EVENT","QUICK_ADD","GET_EVENT"],
  "file_id": ["FIND_FILE","LIST_FILE","CREATE_FILE","UPLOAD_FILE","COPY_FILE","GET_FILE","GENERATE_FILE_ID","CREATE_FOLDER","CREATE_FILE_FROM_TEXT"],
  "spreadsheet_id": ["SEARCH_SPREADSHEET","LOOKUP_SPREADSHEET","FIND_FILE","LIST_FILE","CREATE_SPREADSHEET","GET_SPREADSHEET"],
  "sheet_id": ["GET_SPREADSHEET","ADD_SHEET","LIST_SHEET","GET_SHEET"],
  "sheet_name": ["GET_SPREADSHEET","ADD_SHEET","LIST_SHEET","GET_SHEET"],
  "label_id": ["LIST_LABEL","CREATE_LABEL","GET_LABEL"],
  "draft_id": ["LIST_DRAFT","CREATE_DRAFT","GET_DRAFT"],
  "rule_id": ["ACL_LIST","ACL_GET","ACL_INSERT"],
  "album_id": ["LIST_ALBUM","CREATE_ALBUM","GET_ALBUM"],
  "task_id": ["LIST_TASK","CREATE_TASK","INSERT_TASK","GET_TASK"],
  "tasklist_id": ["LIST_TASK_LIST","LIST_TASKLIST","CREATE_TASKLIST","INSERT_TASKLIST","GET_TASKLIST"],
  "contact_id": ["GET_CONTACT","LIST_CONTACT","SEARCH_CONTACT","SEARCH_PEOPLE","GET_PEOPLE","GET_OTHER_CONTACT"],
  "email_address": ["GET_CONTACT","LIST_CONTACT","SEARCH_CONTACT","SEARCH_PEOPLE","GET_PEOPLE","FETCH_EMAIL","GET_PROFILE"],
  "document_id": ["FIND_FILE","LIST_FILE","CREATE_DOC","GET_DOCUMENT"],
  "folder_id": ["FIND_FILE","LIST_FILE","CREATE_FOLDER","FIND_FOLDER"],
  "media_item_id": ["SEARCH_MEDIA","LIST_MEDIA","BATCH_CREATE_MEDIA","UPLOAD_MEDIA"],
  // GitHub - only resource IDs that need precursor tool calls
  "issue_number": ["LIST_ISSUES","LIST_REPOSITORY_ISSUES","CREATE_AN_ISSUE","GET_AN_ISSUE","SEARCH_ISSUES"],
  "pull_number": ["LIST_PULL_REQUEST","CREATE_A_PULL","GET_A_PULL"],
  "run_id": ["LIST_WORKFLOW_RUN","GET_A_WORKFLOW_RUN"],
  "job_id": ["LIST_JOBS","GET_A_JOB"],
  "gist_id": ["LIST_GIST","CREATE_A_GIST","GET_A_GIST"],
  "release_id": ["LIST_RELEASE","CREATE_A_RELEASE","GET_A_RELEASE","GET_LATEST_RELEASE"],
  "comment_id": ["LIST_ISSUE_COMMENT","CREATE_AN_ISSUE_COMMENT","LIST_REVIEW_COMMENT","CREATE_A_REVIEW_COMMENT"],
  "review_id": ["LIST_REVIEW","CREATE_A_REVIEW","GET_A_REVIEW"],
  "invitation_id": ["LIST_REPOSITORY_INVITATION","ADD_A_REPOSITORY_COLLABORATOR"],
  "hook_id": ["LIST_REPOSITORY_WEBHOOK","CREATE_A_REPOSITORY_WEBHOOK"],
  "runner_id": ["LIST_SELF_HOSTED_RUNNER","GET_A_SELF_HOSTED_RUNNER"],
  "milestone_number": ["LIST_MILESTONE","CREATE_A_MILESTONE"],
  "project_id": ["LIST_ORGANIZATION_PROJECT","LIST_REPOSITORY_PROJECT","CREATE_A_PROJECT","GET_A_PROJECT"],
  "project_number": ["LIST_ORGANIZATION_PROJECT","LIST_REPOSITORY_PROJECT","GET_A_PROJECT"],
  "branch": ["LIST_BRANCH","GET_A_BRANCH","CREATE_A_REFERENCE"],
  "commit_sha": ["LIST_COMMIT","GET_A_COMMIT","CREATE_A_COMMIT","LIST_PULL_REQUEST_COMMIT"],
  "secret_name": ["LIST_REPOSITORY_SECRET","LIST_ORGANIZATION_SECRET"],
  "workflow_id": ["LIST_REPOSITORY_WORKFLOW","GET_A_WORKFLOW"],
  "label_name": ["LIST_LABELS","CREATE_A_LABEL","GET_A_LABEL"],
  "tag_name": ["LIST_RELEASE","LIST_TAGS","CREATE_A_RELEASE"],
};

// Params that users always know directly — no precursor tool needed
const USER_ONLY_PARAMS = new Set([
  "body","message_body","subject","title","description","content","text","query",
  "role","permission","type","visibility","status","state","direction","sort",
  "per_page","page","limit","offset","maxResults","pageToken",
  "is_html","send_notifications","force_unique","include_values_in_response",
  // Context params users always know — not true "dependencies"
  "repo","owner","org","username","team_slug","teamSlug","ref",
  "repository_id","repositoryId","selected_usernames","assignees","reviewers",
]);

function getCanonicalParam(paramName: string): string|null {
  for (const [canonical, variants] of Object.entries(PARAM_GROUPS)) {
    if (variants.includes(paramName)) return canonical;
  }
  return null;
}

function extractSlugRefs(text: string, slugSet: Set<string>): string[] {
  const found: string[] = [];
  // Direct slug matches
  for (const slug of slugSet) {
    if (text.includes(slug)) found.push(slug);
  }
  // Short-form refs: GMAIL_X -> GOOGLESUPER_X, GOOGLEDRIVE_X -> GOOGLESUPER_X, etc
  const shortPrefixes = ["GMAIL_","GOOGLEDRIVE_","GOOGLECALENDAR_","GOOGLESHEETS_","GOOGLETASKS_","GOOGLECONTACTS_","GOOGLEDOCS_"];
  for (const prefix of shortPrefixes) {
    const regex = new RegExp(`\\b${prefix.replace("_","\\_")}([A-Z_]+)\\b`, "g");
    let m;
    while ((m = regex.exec(text)) !== null) {
      const superSlug = `GOOGLESUPER_${m[1]}`;
      if (slugSet.has(superSlug) && !found.includes(superSlug)) found.push(superSlug);
    }
  }
  return found;
}

function categorize(slug: string): string {
  const s = slug.replace(/^(GOOGLESUPER_|GITHUB_)/, "");
  if (slug.startsWith("GOOGLESUPER_")) {
    if (/^(REPLY|SEND_EMAIL|FETCH_EMAIL|LIST_THREAD|CREATE_DRAFT|DELETE_DRAFT|GET_DRAFT|LIST_DRAFT|SEND_DRAFT|LIST_LABEL|CREATE_LABEL|DELETE_LABEL|ADD_LABEL|BATCH_DELETE_MESSAGE|BATCH_MODIFY|MOVE_TO_TRASH|REMOVE_FROM_TRASH|FETCH_MESSAGE|GET_ATTACHMENT|MARK_|LIST_GMAIL|GET_GMAIL|DELETE_MESSAGE)/.test(s)) return "Gmail";
    if (/^(ACL_|CALENDAR|EVENT|FREE_BUSY|QUICK_ADD|BATCH_EVENTS|WATCH_EVENT)/.test(s)) return "Calendar";
    if (/^(FIND_FILE|LIST_FILE|CREATE_FILE|COPY_FILE|DELETE_FILE|DOWNLOAD|UPLOAD|GET_FILE|ADD_PARENT|ADD_PROPERTY|CREATE_PERMISSION|UPDATE_PERMISSION|DELETE_PERMISSION|LIST_PERMISSION|CREATE_FOLDER|MOVE_FILE|RENAME|EXPORT|TRASH_FILE|ADD_FILE|FILE_|GET_PROPERTY|LIST_PROPERTY|GENERATE_FILE|EMPTY_TRASH|CREATE_SHORTCUT|GET_REVISION|LIST_REVISION|FIND_FOLDER|CHANGES|COMMENT|START_PAGE)/.test(s)) return "Drive";
    if (/^(ADD_SHEET|BATCH_GET|BATCH_UPDATE|BATCH_CLEAR|AGGREGATE|APPEND|AUTO_RESIZE|CLEAR_|DELETE_SHEET|FIND_ROW|GET_SHEET|GET_SPREADSHEET|INSERT_ROW|LOOKUP|SEARCH_SPREADSHEET|UPDATE_ROW|VALUES_|DELETE_ROW|COPY_SHEET|FORMAT_|MERGE_|UNMERGE|SORT_|CONDITIONAL|ADD_CHART|CREATE_SPREADSHEET|SPREADSHEET|PIVOT|PROTECTED|SHEET_|DELETE_COLUMN|INSERT_COLUMN)/.test(s)) return "Sheets";
    if (/^(CONTACT|PEOPLE_|CREATE_CONTACT|DELETE_CONTACT|GET_CONTACT|LIST_CONTACT|UPDATE_CONTACT|SEARCH_CONTACT|GET_OTHER|LIST_OTHER|SEARCH_PEOPLE|GET_PEOPLE)/.test(s)) return "Contacts";
    if (/^(TASK|BULK_INSERT|BATCH_EXECUTE|LIST_TASK|CREATE_TASK|DELETE_TASK|GET_TASK|UPDATE_TASK|MOVE_TASK|COMPLETE|INSERT_TASK|CLEAR_TASK|PATCH_TASK)/.test(s)) return "Tasks";
    if (/^(DOCUMENT|CREATE_DOC|GET_DOC|BATCH_DOC|REPLACE_ALL|INSERT_|MERGE_TABLE|TABLE_CELL)/.test(s)) return "Docs";
    if (/^(MEDIA|ALBUM|ENRICHMENT|BATCH_ADD_MEDIA|BATCH_CREATE_MEDIA|BATCH_GET_MEDIA|SEARCH_MEDIA|LIST_ALBUM|CREATE_ALBUM|GET_ALBUM|SHARE_ALBUM|JOIN_ALBUM|LEAVE_ALBUM|UNSHARE_ALBUM|LIST_SHARED)/.test(s)) return "Photos";
    if (/^(RUN_REPORT|BATCH_RUN|CUSTOM_DIMENSION|CUSTOM_METRIC|ARCHIVE_CUSTOM|CHECK_COMPATIBILITY|GET_METADATA|REALTIME|FUNNEL|AUDIENCE)/.test(s)) return "Analytics";
    if (/^(AUTOCOMPLETE|PLACE_|GEOCODE|ROUTE|DIRECTION|SEARCH_NEARBY|GET_PLACE|SEARCH_TEXT|TEXT_SEARCH|COMPUTE_ROUTE)/.test(s)) return "Maps";
    return "Google Other";
  }
  if (/ISSUE|ASSIGNEE|LABEL|MILESTONE|SUB_ISSUE/.test(s)) return "Issues";
  if (/PULL_REQUEST|REVIEW|MERGE|CREATE_A_PULL/.test(s)) return "PRs";
  if (/WORKFLOW|RUNNER|ARTIFACT|ACTION|JOB/.test(s)) return "Actions";
  if (/BRANCH|PROTECTION|STATUS_CHECK/.test(s)) return "Branches";
  if (/COMMIT|COMPARE/.test(s)) return "Commits";
  if (/RELEASE|TAG/.test(s)) return "Releases";
  if (/REPO/.test(s)) return "Repos";
  if (/GIST/.test(s)) return "Gists";
  if (/TEAM|MEMBER|ORG/.test(s)) return "Orgs";
  if (/PROJECT/.test(s)) return "Projects";
  if (/WEBHOOK|HOOK/.test(s)) return "Webhooks";
  if (/SECRET|VARIABLE|DEPENDABOT|CODE_SCANNING|ADVISORY/.test(s)) return "Security";
  if (/CODESPACE/.test(s)) return "Codespaces";
  if (/NOTIFICATION|SUBSCRIPTION|STAR|WATCH/.test(s)) return "Notifications";
  if (/USER|BLOCK|FOLLOW|EMAIL|SSH|GPG|SOCIAL/.test(s)) return "Users";
  if (/CONTENT|BLOB|TREE|REF|GIT_/.test(s)) return "Git Data";
  if (/PACKAGE|DOCKER/.test(s)) return "Packages";
  if (/PAGE/.test(s)) return "Pages";
  return "GH Other";
}

async function main() {
  console.log("Loading tools...");
  const allTools: Tool[] = JSON.parse(await readFile("data/all_tools.json", "utf-8"));
  const tools = allTools.filter(t => !t.isDeprecated);
  console.log(`${tools.length} non-deprecated tools`);

  const slugSet = new Set(tools.map(t => t.slug));
  const slugMap = new Map(tools.map(t => [t.slug, t]));
  const edges: Edge[] = [];

  // Phase 1: Explicit slug references in descriptions
  console.log("Phase 1: Explicit references...");
  for (const tool of tools) {
    const texts = [tool.description || ""];
    for (const p of Object.values(tool.inputParameters?.properties || {})) {
      texts.push((p as any).description || "");
    }
    const allText = texts.join(" ");
    const refs = extractSlugRefs(allText, slugSet);
    for (const ref of refs) {
      if (ref === tool.slug) continue;
      // Determine which param this reference relates to
      let paramName = "workflow";
      for (const [pName, pDef] of Object.entries(tool.inputParameters?.properties || {})) {
        if (((pDef as any).description || "").includes(ref) || extractSlugRefs((pDef as any).description || "", slugSet).includes(ref)) {
          paramName = pName; break;
        }
      }
      edges.push({ from: ref, to: tool.slug, paramName, confidence: "high", reason: `${tool.slug} explicitly references ${ref}` });
    }
  }
  console.log(`  ${edges.length} explicit edges`);

  // Phase 2: Parameter-resource matching (ALL params, not just required)
  console.log("Phase 2: Parameter matching...");
  let phase2 = 0;
  for (const tool of tools) {
    const props = tool.inputParameters?.properties || {};
    const required = new Set(tool.inputParameters?.required || []);

    for (const [paramName] of Object.entries(props)) {
      if (USER_ONLY_PARAMS.has(paramName)) continue;
      const canonical = getCanonicalParam(paramName);
      if (!canonical) continue;
      const producerPatterns = PRODUCERS[canonical];
      if (!producerPatterns) continue;

      for (const pattern of producerPatterns) {
        for (const candidateSlug of slugSet) {
          if (candidateSlug === tool.slug) continue;
          const suffix = candidateSlug.replace(/^(GOOGLESUPER_|GITHUB_)/, "");
          if (!suffix.includes(pattern)) continue;

          // Same toolkit preference, but allow cross-toolkit for email_address
          const candidate = slugMap.get(candidateSlug)!;
          if (candidate.toolkit !== tool.toolkit && canonical !== "email_address") continue;

          const key = `${candidateSlug}|${tool.slug}|${canonical}`;
          if (edges.some(e => `${e.from}|${e.to}|${e.paramName}` === key)) continue;

          edges.push({
            from: candidateSlug, to: tool.slug, paramName: canonical,
            confidence: required.has(paramName) ? "high" : "medium",
            reason: `${candidateSlug} provides ${canonical} for ${tool.slug}`,
          });
          phase2++;
        }
      }
    }
  }
  console.log(`  ${phase2} param-matched edges`);

  // Phase 3: Cross-service dependencies (contacts→gmail, drive→sheets, etc.)
  console.log("Phase 3: Cross-service edges...");
  let phase3 = 0;
  const crossRules: Array<{fromPattern:string, toPattern:string, param:string, reason:string}> = [
    {fromPattern:"CONTACT|PEOPLE|SEARCH_PEOPLE|GET_PEOPLE|GET_CONTACT", toPattern:"SEND_EMAIL|REPLY_TO_THREAD|CREATE_DRAFT", param:"email_address", reason:"Contact provides email for email action"},
    {fromPattern:"FIND_FILE|LIST_FILE|CREATE_FILE|UPLOAD_FILE", toPattern:"GET_SPREADSHEET|ADD_SHEET|BATCH_GET|BATCH_UPDATE|GET_SHEET|INSERT_ROW|FIND_ROW|DELETE_ROW|UPDATE_ROW|AGGREGATE|CREATE_SPREADSHEET|SEARCH_SPREADSHEET|LOOKUP_SPREADSHEET", param:"file_id→spreadsheet_id", reason:"Drive file operations provide file IDs usable as spreadsheet IDs"},
    {fromPattern:"CREATE_SPREADSHEET|SEARCH_SPREADSHEET|LOOKUP_SPREADSHEET", toPattern:"ADD_SHEET|BATCH_GET|BATCH_UPDATE|GET_SHEET|INSERT_ROW|FIND_ROW|DELETE_ROW|UPDATE_ROW|AGGREGATE|GET_SPREADSHEET|CLEAR_|VALUES_|FORMAT_|SORT_|APPEND|AUTO_RESIZE|PROTECTED|PIVOT|CONDITIONAL|MERGE_|UNMERGE|COPY_SHEET|DELETE_SHEET", param:"spreadsheet_id", reason:"Spreadsheet lookup provides ID for sheet operations"},
    {fromPattern:"LIST_THREAD|FETCH_EMAIL", toPattern:"FETCH_MESSAGE_BY_THREAD|REPLY_TO_THREAD|ADD_LABEL_TO_EMAIL|BATCH_MODIFY|BATCH_DELETE|MOVE_TO_TRASH|MARK_|DELETE_MESSAGE", param:"thread_id/message_id", reason:"Thread/message listing provides IDs for message operations"},
    {fromPattern:"LIST_LABEL|CREATE_LABEL", toPattern:"ADD_LABEL|BATCH_MODIFY|DELETE_LABEL|GET_LABEL", param:"label_id", reason:"Label listing provides IDs for label operations"},
    {fromPattern:"CREATE_AN_ISSUE|GET_AN_ISSUE|LIST_REPOSITORY_ISSUES|LIST_ISSUES", toPattern:"UPDATE_AN_ISSUE|LOCK_AN_ISSUE|UNLOCK_AN_ISSUE|ADD_ASSIGNEES|REMOVE_ASSIGNEES|ADD_LABELS_TO_AN_ISSUE|REMOVE_A_LABEL|SET_LABELS|CREATE_AN_ISSUE_COMMENT|LIST_ISSUE_COMMENT|ADD_SUB_ISSUE|CREATE_A_PULL", param:"issue_number", reason:"Issue creation/listing provides issue numbers"},
    {fromPattern:"CREATE_A_PULL|GET_A_PULL|LIST_PULL_REQUEST", toPattern:"UPDATE_A_PULL|MERGE_A_PULL|LIST_REVIEW|CREATE_A_REVIEW|LIST_PULL_REQUEST_COMMIT|LIST_REVIEW_COMMENT|REQUEST_REVIEWERS|LIST_PULL_REQUEST_FILE", param:"pull_number", reason:"PR creation/listing provides PR numbers"},
    {fromPattern:"CREATE_A_REPOSITORY|GET_A_REPOSITORY|LIST_REPOSITORIES|LIST_ORGANIZATION_REPO", toPattern:"CREATE_AN_ISSUE|LIST_REPOSITORY_ISSUES|CREATE_A_PULL|LIST_PULL_REQUEST|LIST_BRANCH|CREATE_A_RELEASE|LIST_REPOSITORY_WEBHOOK|LIST_COMMIT|LIST_COLLABORATOR|GET_REPOSITORY_CONTENT|CREATE_OR_UPDATE_FILE_CONTENT|DELETE_FILE_CONTENT|LIST_REPOSITORY_WORKFLOW|LIST_REPOSITORY_SECRET|CREATE_A_FORK", param:"repo+owner", reason:"Repo info needed for repo-scoped operations"},
  ];

  for (const rule of crossRules) {
    const fromPats = rule.fromPattern.split("|");
    const toPats = rule.toPattern.split("|");
    const fromTools = tools.filter(t => fromPats.some(p => t.slug.includes(p)));
    const toTools = tools.filter(t => toPats.some(p => t.slug.includes(p)));

    for (const from of fromTools) {
      for (const to of toTools) {
        if (from.slug === to.slug) continue;
        // For cross-service, allow different toolkits for email_address, otherwise same toolkit
        if (from.toolkit !== to.toolkit && !rule.param.includes("email")) continue;
        const key = `${from.slug}|${to.slug}|${rule.param}`;
        if (edges.some(e => `${e.from}|${e.to}|${e.paramName}` === key)) continue;
        edges.push({ from: from.slug, to: to.slug, paramName: rule.param, confidence: "medium", reason: rule.reason });
        phase3++;
      }
    }
  }
  console.log(`  ${phase3} cross-service edges`);

  // Deduplicate - keep highest confidence
  const edgeMap = new Map<string, Edge>();
  for (const e of edges) {
    const key = `${e.from}|${e.to}|${e.paramName}`;
    const existing = edgeMap.get(key);
    if (!existing || (e.confidence === "high" && existing.confidence !== "high")) {
      edgeMap.set(key, e);
    }
  }
  const finalEdges = Array.from(edgeMap.values());

  // Build nodes with user-input params
  const connectedSlugs = new Set([...finalEdges.map(e=>e.from), ...finalEdges.map(e=>e.to)]);
  const nodes: GNode[] = [];
  for (const tool of tools) {
    if (!connectedSlugs.has(tool.slug)) continue;
    const props = tool.inputParameters?.properties || {};
    const userParams = Object.keys(props).filter(p => {
      if (USER_ONLY_PARAMS.has(p)) return true;
      const canonical = getCanonicalParam(p);
      return !canonical; // If no tool produces it, user must provide it
    });
    nodes.push({
      slug: tool.slug, name: tool.name, toolkit: tool.toolkit,
      category: categorize(tool.slug), tags: tool.tags || [],
      userInputParams: userParams.slice(0, 5), // top 5
    });
  }

  const graph = {
    nodes, edges: finalEdges,
    metadata: {
      totalTools: allTools.length, analyzedTools: tools.length,
      connectedTools: nodes.length, totalEdges: finalEdges.length,
      highConfidence: finalEdges.filter(e=>e.confidence==="high").length,
      mediumConfidence: finalEdges.filter(e=>e.confidence==="medium").length,
      generatedAt: new Date().toISOString(),
      toolkits: ["googlesuper","github"],
    }
  };

  await writeFile("data/dep-graph.json", JSON.stringify(graph, null, 2), "utf-8");

  // Stats
  const inDeg = new Map<string,number>(), outDeg = new Map<string,number>();
  finalEdges.forEach(e => { outDeg.set(e.from,(outDeg.get(e.from)||0)+1); inDeg.set(e.to,(inDeg.get(e.to)||0)+1); });

  console.log(`\n=== Final Graph ===`);
  console.log(`Nodes: ${nodes.length} | Edges: ${finalEdges.length}`);
  console.log(`High: ${graph.metadata.highConfidence} | Medium: ${graph.metadata.mediumConfidence}`);
  console.log(`\nTop providers:`);
  [...outDeg.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10).forEach(([s,c])=>console.log(`  ${s} → ${c} tools`));
  console.log(`\nTop consumers:`);
  [...inDeg.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10).forEach(([s,c])=>console.log(`  ${s} ← ${c} tools`));

  // Verify README examples
  console.log(`\n=== README Example Verification ===`);
  const replyEdges = finalEdges.filter(e=>e.to==="GOOGLESUPER_REPLY_TO_THREAD");
  console.log(`REPLY_TO_THREAD deps: ${replyEdges.map(e=>`${e.from}(${e.paramName})`).join(", ")}`);
  const sendEdges = finalEdges.filter(e=>e.to==="GOOGLESUPER_SEND_EMAIL");
  console.log(`SEND_EMAIL deps: ${sendEdges.map(e=>`${e.from}(${e.paramName})`).join(", ")}`);
}

main().catch(console.error);
