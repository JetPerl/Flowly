const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.transformer.babelTransformerPath = require.resolve('react-native-svg-transformer/expo');
config.resolver.assetExts = Array.from(
  new Set([...config.resolver.assetExts.filter((ext) => ext !== 'svg'), 'mp4', 'pdf']),
);
config.resolver.sourceExts = [...config.resolver.sourceExts, 'svg'];

module.exports = config;
