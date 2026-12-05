const { contextBridge } = require('electron');

const portArg = process.argv.find((a) => a.startsWith('--ai-api-base='));
const apiBaseUrl = portArg
  ? portArg.slice('--ai-api-base='.length)
  : process.env.AI_BACKEND_URL || 'http://localhost:5000/api';

contextBridge.exposeInMainWorld('desktopApp', {
  isElectron: true,
  platform: process.platform,
  apiBaseUrl,
});
