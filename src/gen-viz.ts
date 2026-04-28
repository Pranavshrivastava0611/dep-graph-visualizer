import { readFile, writeFile } from "fs/promises";

async function main() {
  const graph = JSON.parse(await readFile("data/dep-graph.json", "utf-8"));
  const graphJSON = JSON.stringify(graph);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Composio Tool Dependency Graph</title>
<script src="https://d3js.org/d3.v7.min.js"><\/script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#0a0a1a;color:#e0e0e0;font-family:'Inter',system-ui,sans-serif;overflow:hidden}
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
#app{display:flex;height:100vh;width:100vw}
#sidebar{width:340px;background:linear-gradient(180deg,#0f0f2a 0%,#1a1a3e 100%);border-right:1px solid rgba(100,100,255,0.15);display:flex;flex-direction:column;z-index:10}
#sidebar h1{padding:20px;font-size:18px;font-weight:700;background:linear-gradient(135deg,#6366f1,#a855f7);-webkit-background-clip:text;-webkit-text-fill-color:transparent;border-bottom:1px solid rgba(100,100,255,0.15)}
#sidebar h1 span{display:block;font-size:12px;font-weight:400;color:#888;-webkit-text-fill-color:#888;margin-top:4px}
.stats{padding:16px 20px;display:grid;grid-template-columns:1fr 1fr;gap:8px;border-bottom:1px solid rgba(100,100,255,0.15)}
.stat{background:rgba(99,102,241,0.08);border:1px solid rgba(99,102,241,0.2);border-radius:8px;padding:10px 12px}
.stat .val{font-size:20px;font-weight:700;color:#a78bfa}
.stat .lbl{font-size:10px;color:#888;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px}
.controls{padding:16px 20px;border-bottom:1px solid rgba(100,100,255,0.15)}
.controls label{display:block;font-size:11px;color:#888;margin-bottom:6px;text-transform:uppercase;letter-spacing:0.5px}
.controls select,.controls input{width:100%;padding:8px 12px;background:rgba(255,255,255,0.05);border:1px solid rgba(100,100,255,0.2);border-radius:6px;color:#e0e0e0;font-size:13px;margin-bottom:12px;outline:none}
.controls select:focus,.controls input:focus{border-color:#6366f1}
.controls input[type=range]{padding:4px 0;background:transparent;border:none}
#search{margin-bottom:0}
#tool-list{flex:1;overflow-y:auto;padding:8px}
#tool-list::-webkit-scrollbar{width:4px}
#tool-list::-webkit-scrollbar-thumb{background:#333;border-radius:2px}
.tool-item{padding:8px 12px;border-radius:6px;cursor:pointer;font-size:12px;margin-bottom:2px;transition:all 0.15s}
.tool-item:hover{background:rgba(99,102,241,0.15)}
.tool-item.selected{background:rgba(99,102,241,0.25);border-left:3px solid #6366f1}
.tool-item .slug{font-weight:500;color:#c4b5fd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tool-item .name{color:#888;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#graph-container{flex:1;position:relative}
svg{width:100%;height:100%}
.link{stroke-opacity:0.3;fill:none}
.link.highlighted{stroke-opacity:0.9;stroke-width:2.5px!important}
.node circle{stroke-width:1.5px;cursor:pointer;transition:r 0.2s}
.node text{font-size:8px;fill:#aaa;pointer-events:none;font-family:'Inter',sans-serif}
.node.highlighted circle{stroke-width:3px}
.node.highlighted text{fill:#fff;font-weight:600;font-size:10px}
.node.dimmed circle{opacity:0.15}
.node.dimmed text{opacity:0.1}
.link.dimmed{stroke-opacity:0.03}
#tooltip{position:absolute;background:rgba(15,15,42,0.95);border:1px solid rgba(99,102,241,0.3);border-radius:8px;padding:12px 16px;font-size:12px;pointer-events:none;display:none;max-width:360px;backdrop-filter:blur(10px);z-index:100;box-shadow:0 8px 32px rgba(0,0,0,0.5)}
#tooltip .tt-slug{color:#a78bfa;font-weight:600;font-size:13px}
#tooltip .tt-name{color:#ccc;margin:4px 0}
#tooltip .tt-deps{margin-top:8px;font-size:11px;color:#888}
#tooltip .tt-deps span{color:#6366f1}
.legend{position:absolute;bottom:16px;right:16px;background:rgba(15,15,42,0.9);border:1px solid rgba(100,100,255,0.15);border-radius:8px;padding:12px 16px;font-size:11px;z-index:10}
.legend-item{display:flex;align-items:center;gap:8px;margin:4px 0}
.legend-dot{width:10px;height:10px;border-radius:50%;flex-shrink:0}
.confidence-filters{padding:12px 20px;border-bottom:1px solid rgba(100,100,255,0.15)}
.confidence-filters label{font-size:11px;display:flex;align-items:center;gap:6px;margin:4px 0;cursor:pointer;color:#aaa}
.confidence-filters input[type=checkbox]{accent-color:#6366f1}
#detail-panel{position:absolute;top:16px;right:16px;width:320px;background:rgba(15,15,42,0.95);border:1px solid rgba(99,102,241,0.3);border-radius:12px;padding:20px;display:none;z-index:20;backdrop-filter:blur(10px);max-height:70vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,0.5)}
#detail-panel h3{color:#a78bfa;font-size:14px;margin-bottom:4px}
#detail-panel .dp-name{color:#888;font-size:12px;margin-bottom:12px}
#detail-panel .dp-section{margin-top:12px}
#detail-panel .dp-section h4{font-size:11px;color:#6366f1;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px}
#detail-panel .dp-item{font-size:11px;padding:4px 8px;background:rgba(99,102,241,0.08);border-radius:4px;margin-bottom:3px;cursor:pointer;color:#ccc;transition:background 0.15s}
#detail-panel .dp-item:hover{background:rgba(99,102,241,0.2)}
#detail-panel .dp-item .param{color:#a78bfa;font-size:10px}
#detail-panel .close-btn{position:absolute;top:12px;right:12px;background:none;border:none;color:#888;cursor:pointer;font-size:16px}
</style>
</head>
<body>
<div id="app">
<div id="sidebar">
<h1>Composio Dep Graph<span id="meta-info"></span></h1>
<div class="stats"><div class="stat"><div class="val" id="stat-nodes">0</div><div class="lbl">Nodes</div></div><div class="stat"><div class="val" id="stat-edges">0</div><div class="lbl">Edges</div></div><div class="stat"><div class="val" id="stat-google">0</div><div class="lbl">Google</div></div><div class="stat"><div class="val" id="stat-github">0</div><div class="lbl">GitHub</div></div></div>
<div class="controls">
<label>Filter Toolkit</label>
<select id="toolkit-filter"><option value="all">All Toolkits</option><option value="googlesuper">Google Super</option><option value="github">GitHub</option></select>
<label>Filter Category</label>
<select id="category-filter"><option value="all">All Categories</option></select>
<label>Search Tools</label>
<input type="text" id="search" placeholder="Type to search...">
</div>
<div class="confidence-filters">
<label>Edge Confidence:</label>
<label><input type="checkbox" id="conf-high" checked> High</label>
<label><input type="checkbox" id="conf-medium" checked> Medium</label>
</div>
<div id="tool-list"></div>
</div>
<div id="graph-container">
<svg id="graph"></svg>
<div id="tooltip"></div>
<div id="detail-panel"><button class="close-btn" onclick="closeDetail()">&times;</button><h3 id="dp-slug"></h3><div class="dp-name" id="dp-name"></div><div id="dp-content"></div></div>
<div class="legend">
<div style="font-weight:600;margin-bottom:6px">Toolkit</div>
<div class="legend-item"><div class="legend-dot" style="background:#6366f1"></div>Google Super</div>
<div class="legend-item"><div class="legend-dot" style="background:#f59e0b"></div>GitHub</div>
<div style="font-weight:600;margin:8px 0 6px">Node Size = Connections</div>
</div>
</div>
</div>
<script>
const GRAPH = ${graphJSON};
const COLORS = {googlesuper:"#6366f1",github:"#f59e0b"};
const CAT_COLORS = {};
let catIdx = 0;
const CAT_PALETTE = ["#6366f1","#f59e0b","#10b981","#ef4444","#3b82f6","#ec4899","#14b8a6","#f97316","#8b5cf6","#06b6d4","#84cc16","#e879f9","#22d3ee","#fb923c","#a3e635"];

// Build adjacency
const adjOut = new Map();
const adjIn = new Map();
GRAPH.edges.forEach(e => {
  if(!adjOut.has(e.from)) adjOut.set(e.from,[]);
  adjOut.get(e.from).push(e);
  if(!adjIn.has(e.to)) adjIn.set(e.to,[]);
  adjIn.get(e.to).push(e);
});

// Assign category colors
const categories = [...new Set(GRAPH.nodes.map(n=>n.category))].sort();
categories.forEach(c => { CAT_COLORS[c] = CAT_PALETTE[catIdx % CAT_PALETTE.length]; catIdx++; });

// Populate category filter
const catFilter = document.getElementById("category-filter");
categories.forEach(c => { const o = document.createElement("option"); o.value=c; o.textContent=c; catFilter.appendChild(o); });

// Stats
document.getElementById("stat-nodes").textContent = GRAPH.nodes.length;
document.getElementById("stat-edges").textContent = GRAPH.edges.length;
document.getElementById("stat-google").textContent = GRAPH.nodes.filter(n=>n.toolkit==="googlesuper").length;
document.getElementById("stat-github").textContent = GRAPH.nodes.filter(n=>n.toolkit==="github").length;
document.getElementById("meta-info").textContent = GRAPH.metadata.analyzedTools+" tools analyzed";

// D3 Setup
const container = document.getElementById("graph-container");
const svg = d3.select("#graph");
const width = container.clientWidth;
const height = container.clientHeight;

const g = svg.append("g");
const zoom = d3.zoom().scaleExtent([0.1,8]).on("zoom",e=>g.attr("transform",e.transform));
svg.call(zoom);

// Degree for sizing
const degree = new Map();
GRAPH.nodes.forEach(n=>degree.set(n.slug,0));
GRAPH.edges.forEach(e=>{degree.set(e.from,(degree.get(e.from)||0)+1);degree.set(e.to,(degree.get(e.to)||0)+1);});
const maxDeg = Math.max(...degree.values(),1);

// State
let activeFilters = {toolkit:"all",category:"all",search:"",confHigh:true,confMedium:true};
let selectedNode = null;

function getFilteredData(){
  let nodes = GRAPH.nodes;
  let edges = GRAPH.edges;
  if(activeFilters.toolkit!=="all") nodes = nodes.filter(n=>n.toolkit===activeFilters.toolkit);
  if(activeFilters.category!=="all") nodes = nodes.filter(n=>n.category===activeFilters.category);
  if(activeFilters.search){
    const s = activeFilters.search.toLowerCase();
    const matched = nodes.filter(n=>n.slug.toLowerCase().includes(s)||n.name.toLowerCase().includes(s));
    // Expand to include neighbors of matched nodes
    const matchedSlugs = new Set(matched.map(n=>n.slug));
    const neighborSlugs = new Set(matchedSlugs);
    edges.forEach(e=>{
      if(matchedSlugs.has(e.from)) neighborSlugs.add(e.to);
      if(matchedSlugs.has(e.to)) neighborSlugs.add(e.from);
    });
    const allNodeSlugs = new Set(nodes.map(n=>n.slug));
    nodes = nodes.filter(n=>neighborSlugs.has(n.slug)&&allNodeSlugs.has(n.slug));
  }
  const slugs = new Set(nodes.map(n=>n.slug));
  edges = edges.filter(e=>slugs.has(e.from)&&slugs.has(e.to));
  if(!activeFilters.confHigh) edges = edges.filter(e=>e.confidence!=="high");
  if(!activeFilters.confMedium) edges = edges.filter(e=>e.confidence!=="medium");
  // Remove isolated nodes (no edges in filtered view)
  const connected = new Set();
  edges.forEach(e=>{connected.add(e.from);connected.add(e.to);});
  nodes = nodes.filter(n=>connected.has(n.slug));
  return {nodes,edges};
}

function render(){
  const {nodes,edges} = getFilteredData();
  g.selectAll("*").remove();

  const nodeMap = new Map(nodes.map(n=>[n.slug,{...n}]));
  const simNodes = nodes.map(n=>({...n,id:n.slug}));
  const simEdges = edges.map(e=>({...e,source:e.from,target:e.to}));

  const sim = d3.forceSimulation(simNodes)
    .force("link",d3.forceLink(simEdges).id(d=>d.id).distance(80).strength(0.3))
    .force("charge",d3.forceManyBody().strength(-120).distanceMax(400))
    .force("center",d3.forceCenter(width/2,height/2))
    .force("collision",d3.forceCollide().radius(d=>getRadius(d)+4))
    .force("x",d3.forceX(d=>d.toolkit==="googlesuper"?width*0.35:width*0.65).strength(0.08))
    .force("y",d3.forceY(height/2).strength(0.05));

  const link = g.append("g").selectAll("line").data(simEdges).join("line")
    .attr("class","link")
    .attr("stroke",d=>d.confidence==="high"?"#6366f1":"#444")
    .attr("stroke-width",d=>d.confidence==="high"?1.5:0.8)
    .attr("marker-end","url(#arrow)");

  // Arrow marker
  svg.select("defs").remove();
  svg.append("defs").append("marker").attr("id","arrow").attr("viewBox","0 -3 6 6")
    .attr("refX",12).attr("refY",0).attr("markerWidth",4).attr("markerHeight",4)
    .attr("orient","auto").append("path").attr("d","M0,-3L6,0L0,3").attr("fill","#555");

  const node = g.append("g").selectAll("g").data(simNodes).join("g")
    .attr("class","node")
    .call(d3.drag().on("start",dragStart).on("drag",dragged).on("end",dragEnd));

  node.append("circle")
    .attr("r",d=>getRadius(d))
    .attr("fill",d=>COLORS[d.toolkit]||"#666")
    .attr("stroke",d=>d3.color(COLORS[d.toolkit]||"#666").brighter(1))
    .attr("opacity",0.85);

  node.append("text")
    .attr("dx",d=>getRadius(d)+4).attr("dy",3)
    .text(d=>d.name.length>25?d.name.slice(0,22)+"...":d.name);

  // Interactions
  node.on("mouseover",function(ev,d){
    showTooltip(ev,d);
    highlightConnected(d,simEdges,node,link);
  }).on("mouseout",function(){
    hideTooltip();
    resetHighlight(node,link);
  }).on("click",function(ev,d){
    selectedNode = d;
    showDetail(d,simEdges);
  });

  sim.on("tick",()=>{
    link.attr("x1",d=>d.source.x).attr("y1",d=>d.source.y).attr("x2",d=>d.target.x).attr("y2",d=>d.target.y);
    node.attr("transform",d=>"translate("+d.x+","+d.y+")");
  });

  // Update tool list
  updateToolList(nodes);

  function dragStart(ev,d){if(!ev.active)sim.alphaTarget(0.3).restart();d.fx=d.x;d.fy=d.y;}
  function dragged(ev,d){d.fx=ev.x;d.fy=ev.y;}
  function dragEnd(ev,d){if(!ev.active)sim.alphaTarget(0);d.fx=null;d.fy=null;}
}

function getRadius(d){return Math.max(4,Math.min(18,3+Math.sqrt((degree.get(d.slug)||0))*1.8));}

function highlightConnected(d,edges,nodesSel,linksSel){
  const connected = new Set([d.slug||d.id]);
  edges.forEach(e=>{
    const s = typeof e.source==="object"?e.source.id:e.source;
    const t = typeof e.target==="object"?e.target.id:e.target;
    if(s===d.slug||s===d.id){connected.add(t);}
    if(t===d.slug||t===d.id){connected.add(s);}
  });
  nodesSel.classed("highlighted",n=>connected.has(n.slug||n.id));
  nodesSel.classed("dimmed",n=>!connected.has(n.slug||n.id));
  linksSel.classed("highlighted",e=>{
    const s=typeof e.source==="object"?e.source.id:e.source;
    const t=typeof e.target==="object"?e.target.id:e.target;
    return s===d.slug||s===d.id||t===d.slug||t===d.id;
  });
  linksSel.classed("dimmed",e=>{
    const s=typeof e.source==="object"?e.source.id:e.source;
    const t=typeof e.target==="object"?e.target.id:e.target;
    return s!==d.slug&&s!==d.id&&t!==d.slug&&t!==d.id;
  });
}

function resetHighlight(nodesSel,linksSel){
  nodesSel.classed("highlighted",false).classed("dimmed",false);
  linksSel.classed("highlighted",false).classed("dimmed",false);
}

function showTooltip(ev,d){
  const tt=document.getElementById("tooltip");
  const outEdges = adjOut.get(d.slug)||[];
  const inEdges = adjIn.get(d.slug)||[];
  tt.innerHTML='<div class="tt-slug">'+d.slug+'</div><div class="tt-name">'+d.name+'</div><div class="tt-deps">Provides data to <span>'+outEdges.length+'</span> tools | Depends on <span>'+inEdges.length+'</span> tools</div>';
  tt.style.display="block";
  tt.style.left=(ev.clientX-340+16)+"px";
  tt.style.top=(ev.clientY+16)+"px";
}

function hideTooltip(){document.getElementById("tooltip").style.display="none";}

function showDetail(d,edges){
  const panel=document.getElementById("detail-panel");
  document.getElementById("dp-slug").textContent=d.slug;
  document.getElementById("dp-name").textContent=d.name+" | "+d.toolkit;
  const outEdges=adjOut.get(d.slug)||[];
  const inEdges=adjIn.get(d.slug)||[];
  let html='<div class="dp-section"><h4>Depends On ('+inEdges.length+' tools provide data)</h4>';
  inEdges.slice(0,20).forEach(e=>{html+='<div class="dp-item">'+e.from+'<div class="param">param: '+e.paramName+' ('+e.confidence+')</div></div>';});
  if(inEdges.length>20) html+='<div class="dp-item" style="color:#888">...and '+(inEdges.length-20)+' more</div>';
  html+='</div><div class="dp-section"><h4>Provides Data To ('+outEdges.length+' tools)</h4>';
  outEdges.slice(0,20).forEach(e=>{html+='<div class="dp-item">'+e.to+'<div class="param">param: '+e.paramName+' ('+e.confidence+')</div></div>';});
  if(outEdges.length>20) html+='<div class="dp-item" style="color:#888">...and '+(outEdges.length-20)+' more</div>';
  html+='</div>';
  document.getElementById("dp-content").innerHTML=html;
  panel.style.display="block";
}

function closeDetail(){document.getElementById("detail-panel").style.display="none";}

function updateToolList(nodes){
  const list=document.getElementById("tool-list");
  list.innerHTML="";
  const sorted=[...nodes].sort((a,b)=>(degree.get(b.slug)||0)-(degree.get(a.slug)||0));
  sorted.slice(0,200).forEach(n=>{
    const div=document.createElement("div");
    div.className="tool-item";
    div.innerHTML='<div class="slug" style="color:'+(COLORS[n.toolkit]||"#aaa")+'">'+n.slug+'</div><div class="name">'+n.name+' ('+((degree.get(n.slug)||0))+' connections)</div>';
    div.onclick=()=>{selectedNode=n;showDetail(n,[]);};
    list.appendChild(div);
  });
}

// Filter handlers
document.getElementById("toolkit-filter").onchange=e=>{activeFilters.toolkit=e.target.value;render();};
document.getElementById("category-filter").onchange=e=>{activeFilters.category=e.target.value;render();};
document.getElementById("search").oninput=e=>{activeFilters.search=e.target.value;render();};
document.getElementById("conf-high").onchange=e=>{activeFilters.confHigh=e.target.checked;render();};
document.getElementById("conf-medium").onchange=e=>{activeFilters.confMedium=e.target.checked;render();};

// Initial render
render();
<\/script>
</body>
</html>`;

  await writeFile("visualization.html", html, "utf-8");
  console.log("Written visualization.html");
}

main().catch(console.error);
