'use strict';
importScripts('checks.js','folder.js');
onmessage = async event => {
  try {
    postMessage({report:await StillTrue.scanFolder(event.data)});
  } catch (error) {
    postMessage({error:error.message});
  }
};
