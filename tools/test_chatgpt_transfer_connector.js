// Mocked Code Mode regression tests: no network or credentials.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "chatgpt_transfer_connector.js"), "utf8");
const main = "a".repeat(40), staged = "b".repeat(40);
const manifest = {schema:1,id:"test",main,files:[{parts:[{bytes:1,sha:"c".repeat(40)}]}]};
async function scenario(opts={}) {
  let branch = opts.initial, reads=0;
  const calls=[], receipts=[];
  const tools = {
    files__read: async () => ({results:[{content:[JSON.stringify(manifest)],has_more:false}]}),
    mcp__GitHub__fetch_commit: async ({commit_sha}) => {
      if(commit_sha==="main") { reads++; return {result:{commit:{sha:opts.stale && reads>1 ? "d".repeat(40):main}}}; }
      assert.equal(commit_sha,"transfer/test");
      return {result:{commit:{sha:branch}}};
    },
    mcp__GitHub__create_tree: async ({base_tree_sha,tree_elements}) => {
      assert.equal(base_tree_sha,main);
      assert.equal(tree_elements.length,2);
      assert.ok(tree_elements.every(e=>e.path.startsWith("transfer-inbox/")));
      return {result:{sha:"e".repeat(40)}};
    },
    mcp__GitHub__create_commit: async ({parent_sha}) => {
      assert.equal(parent_sha,main); return {result:{sha:staged}};
    },
    mcp__GitHub__create_branch: async ({branch_name,sha}) => {
      calls.push("create"); assert.equal(branch_name,"transfer/test"); assert.equal(sha,main);
      if(branch!==undefined) throw Error("already exists");
      branch=sha;
      if(opts.lostCreateResponse) throw Error("lost response");
      return {result:{branch:branch_name}};
    },
    mcp__GitHub__update_ref: async ({branch_name,sha,expected_sha,force}) => {
      calls.push("update"); assert.equal(branch_name,"transfer/test");
      assert.equal(expected_sha,main); assert.equal(force,false);
      assert.equal(branch,main); assert.equal(sha,staged);
      if(opts.rejectUpdate) return {result:{success:false}};
      branch=sha; return {result:{success:true}};
    }
  };
  const ctx=vm.createContext({tools,text:x=>receipts.push(x)});
  vm.runInContext(source,ctx);
  let error;
  try { await ctx.transfer({mode:"stage",manifest_id:"test"}); } catch(e) { error=String(e); }
  return {calls,receipts,error,branch};
}
(async()=>{
  for(const opts of [{},{initial:main},{lostCreateResponse:true}]) {
    const s=await scenario(opts);
    assert.equal(s.error,undefined);
    assert.deepEqual(s.calls,["create","update"]);
    assert.equal(s.branch,staged);
    assert.equal(s.receipts[0].commit,staged);
  }
  for(const opts of [{initial:staged},{stale:true}]) {
    const s=await scenario(opts);
    assert.ok(s.error); assert.deepEqual(s.calls,["create"]);
    assert.equal(s.receipts.length,0);
  }
  const rejected=await scenario({rejectUpdate:true});
  assert.match(rejected.error,/Staging update failed/);
  assert.equal(rejected.branch,main); assert.equal(rejected.receipts.length,0);
})().catch(error=>{console.error(error);process.exitCode=1;});
