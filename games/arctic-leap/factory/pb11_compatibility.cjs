'use strict';
// Moved to 3d-factory/pb11_compatibility.cjs. This file only forwards old review scripts to it (AF-R01).
const path=require('node:path'),Module=require('node:module');
// The old review workflows install the glTF validator next to this file.
process.env.NODE_PATH=[path.join(__dirname,'node_modules'),process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
Module._initPaths();
const target=path.resolve(__dirname,'../../../3d-factory/pb11_compatibility.cjs');
if(require.main===module){process.argv[1]=target;Module.runMain(target);}
else module.exports=require(target);
