'use strict';
// The same as factory_paths.py, for the Node tools.
const fs=require('node:fs'),path=require('node:path');
function repositoryRoot(start=__dirname){
  // A linked worktree has a .git file, a clone a .git folder.
  for(let folder=start;;folder=path.dirname(folder)){
    if(fs.existsSync(path.join(folder,'.git')))return folder;
    if(folder===path.dirname(folder))throw new Error('The 3D Factory needs a Git checkout of the repository around it');
  }
}
const ROOT=repositoryRoot();
// As Git names it, with / on Windows too.
const FACTORY_PATH=path.relative(ROOT,__dirname).split(path.sep).join('/');
module.exports={ROOT,FACTORY_PATH,ASSETS:path.join(ROOT,'games/arctic-leap')};
