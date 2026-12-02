const { getDefaultConfig } = require('expo/metro-config');
const os = require('os');

const config = getDefaultConfig(__dirname);

config.maxWorkers = os.cpus().length;

module.exports = config;
