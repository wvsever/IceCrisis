// Code Mode recipe: use this source inside an authorized ChatGPT tool call.
// Set config before calling transfer(config). Never print or paste payload bytes.
// First use mode "upload" in batches of at most five parts; then "stage".
async function transfer(config) {
  const repo = "wvsever/IceCrisis";
  const check = (v, msg) => { if (!v) throw Error(msg); };
  const read = async (id, start, count) => {
    const r = await tools.files__read({read:[{ref_id:id,mode:"full",
      include_images:false,start_line:start,max_lines:count}]});
    check(r.results?.length === 1, "Missing file result");
    const x = r.results[0];
    check(x.content?.every(p => typeof p === "string"), "Nontext payload");
    check(x.start_line == null || x.start_line === start, "Wrong start line");
    return {x, value:x.content.join("\n")};
  };
  const {x:mr,value:raw} = await read(config.manifest_id,1,8);
  check(!mr.has_more, "Manifest truncated");
  const m = JSON.parse(raw);
  check(m.schema === 1 && /^[a-z0-9][a-z0-9-]{0,62}$/.test(m.id), "Invalid manifest");
  check(/^[0-9a-f]{40}$/.test(m.main) && Array.isArray(m.files) && m.files.length > 0 && m.files.length <= 64, "Invalid manifest");
  const pad = v => String(v).padStart(3,"0");
  const all = m.files.flatMap((f,i) => f.parts.map((p,j) => ({
    file:i, part:j, meta:p, path:"transfer-inbox/parts/"+pad(i)+"/"+pad(j)+".bin"
  })));
  check(all.every(p => /^[0-9a-f]{40}$/.test(p.meta.sha) &&
    Number.isInteger(p.meta.bytes) && p.meta.bytes > 0 && p.meta.bytes <= 393216), "Invalid part metadata");
  if (config.mode === "upload") {
    check(Number.isInteger(config.offset) && config.offset >= 0 && config.offset < all.length, "Invalid offset");
    const batch = all.slice(config.offset,config.offset+5);
    for (const p of batch) {
      const expected = 4*Math.ceil(p.meta.bytes/3);
      const lines = Math.ceil(expected/65536);
      const start = p.part*8+1;
      const {x,value} = await read(config.payload_ids[p.file],start,lines);
      check(x.end_line == null || x.end_line === start+lines-1,"Wrong end line");
      const content = value.replace(/\r?\n/g,"");
      check(content.length === expected && /^[A-Za-z0-9+/]+={0,2}$/.test(content),"Invalid/truncated payload");
      const b = await tools.mcp__GitHub__create_blob({repository_full_name:repo,content,encoding:"base64"});
      check(b.result?.sha === p.meta.sha,"Chunk SHA mismatch: "+p.path);
    }
    text({verified:batch.length,next_offset:config.offset+batch.length,total:all.length});
    return;
  }
  check(config.mode === "stage","Invalid transfer mode");
  // Only after every batch reports verified. GitHub rejects nonexistent blobs;
  // the trusted runner independently checks every part and reconstructed file.
  const current = await tools.mcp__GitHub__fetch_commit({repo_full_name:repo,commit_sha:"main"});
  check(current.result?.commit?.sha === m.main,"Main changed; reconcile and reprepare");
  const entries = all.map(p => ({path:p.path,mode:"100644",type:"blob",sha:p.meta.sha}));
  entries.push({path:"transfer-inbox/manifest.json",mode:"100644",type:"blob",content:JSON.stringify(m,null,2)+"\n"});
  const tree = await tools.mcp__GitHub__create_tree({repository_full_name:repo,base_tree_sha:m.main,tree_elements:entries});
  const commit = await tools.mcp__GitHub__create_commit({repository_full_name:repo,
    message:"Stage verified artwork transfer "+m.id,tree_sha:tree.result.sha,parent_sha:m.main});
  const branch = "transfer/"+m.id;
  // Create at main first: the subsequent fast-forward is an ordinary push
  // with an unambiguous inbox-only diff, even for newly created branches.
  // Recover a failed branch creation response only when the ref is still main.
  try {
    await tools.mcp__GitHub__create_branch({repository_full_name:repo,branch_name:branch,sha:m.main});
  } catch (error) {
    const existing = await tools.mcp__GitHub__fetch_commit({repo_full_name:repo,commit_sha:branch});
    check(existing.result?.commit?.sha === m.main,"Transfer ref already advanced; inspect the original run, do not overwrite");
  }
  const initial = await tools.mcp__GitHub__fetch_commit({repo_full_name:repo,commit_sha:branch});
  check(initial.result?.commit?.sha === m.main,"Staging branch is not pinned main");
  const latest = await tools.mcp__GitHub__fetch_commit({repo_full_name:repo,commit_sha:"main"});
  check(latest.result?.commit?.sha === m.main,"Main advanced before staging; use a fresh transfer id");
  const moved = await tools.mcp__GitHub__update_ref({repository_full_name:repo,branch_name:branch,sha:commit.result.sha,expected_sha:m.main,force:false});
  check(moved.result?.success === true,"Staging update failed; inspect branch before retry");
  const actual = await tools.mcp__GitHub__fetch_commit({repo_full_name:repo,commit_sha:branch});
  check(actual.result?.commit?.sha === commit.result.sha,"Staging branch mismatch");
  text({branch,commit:commit.result.sha,parts:all.length,workflow:"Artwork Transfer Import"});
}
// Example invocation (replace identifiers with exact Files results):
// await transfer({mode:"upload",manifest_id:"...",payload_ids:["..."],offset:0});
// await transfer({mode:"stage",manifest_id:"..."});
