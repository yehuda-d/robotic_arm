// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Code shared with the server (protocol types and constants) lives in ../shared.
config.watchFolders = [path.resolve(__dirname, '../shared')];

module.exports = config;
