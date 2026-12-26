// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Code shared with the server (protocol types and constants) lives in ../shared.
config.watchFolders = [path.resolve(__dirname, '../shared')];
// Files there still need packages (Babel helpers) from the app's node_modules.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

module.exports = config;
