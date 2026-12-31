const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  withAndroidColors,
  withAndroidManifest,
  withDangerousMod,
  withXcodeProject,
} = require('expo/config-plugins');

const DARK_ICON_SET_NAME = 'AppIconDark.appiconset';
const DARK_ICON_COLOR_NAME = 'iconBackgroundDark';
const DARK_ICON_COLOR_VALUE = '#111111';
const DARK_ICON_SOURCE = 'assets/app_icon_dark.png';

const ANDROID_DENSITY_SPECS = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
];

const APP_ICON_CONTENTS_JSON = {
  images: [
    {
      filename: 'App-Icon-1024x1024@1x.png',
      idiom: 'universal',
      platform: 'ios',
      size: '1024x1024',
    },
  ],
  info: {
    version: 1,
    author: 'expo',
  },
};

const DARK_ADAPTIVE_ICON_XML = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/${DARK_ICON_COLOR_NAME}"/>
    <foreground android:drawable="@mipmap/ic_launcher_dark_foreground"/>
</adaptive-icon>
`;

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function isLauncherIntentFilter(filter) {
  const actions = filter.action || [];
  const categories = filter.category || [];
  const hasMain = actions.some(
    action => action.$ && action.$['android:name'] === 'android.intent.action.MAIN',
  );
  const hasLauncher = categories.some(
    category =>
      category.$ &&
      category.$['android:name'] === 'android.intent.category.LAUNCHER',
  );
  return hasMain && hasLauncher;
}

function createLauncherAlias(name, enabled, icon, roundIcon) {
  return {
    $: {
      'android:name': name,
      'android:enabled': enabled ? 'true' : 'false',
      'android:exported': 'true',
      'android:icon': icon,
      'android:roundIcon': roundIcon,
      'android:label': '@string/app_name',
      'android:targetActivity': '.MainActivity',
    },
    'intent-filter': [
      {
        action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.LAUNCHER' } },
        ],
      },
    ],
  };
}

function withIosAlternateIcons(config) {
  config = withXcodeProject(config, modConfig => {
    const project = modConfig.modResults;
    const configurations = project.pbxXCBuildConfigurationSection();
    Object.keys(configurations).forEach(key => {
      const entry = configurations[key];
      if (
        entry &&
        typeof entry === 'object' &&
        entry.buildSettings &&
        entry.buildSettings.ASSETCATALOG_COMPILER_APPICON_NAME
      ) {
        entry.buildSettings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS =
          'YES';
      }
    });
    return modConfig;
  });

  config = withDangerousMod(config, [
    'ios',
    modConfig => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const projectName = modConfig.modRequest.projectName || 'Flowly';
      const sourcePath = path.join(projectRoot, DARK_ICON_SOURCE);
      if (!fs.existsSync(sourcePath)) {
        return modConfig;
      }

      const targetDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        projectName,
        'Images.xcassets',
        DARK_ICON_SET_NAME,
      );
      ensureDir(targetDir);
      fs.copyFileSync(
        sourcePath,
        path.join(targetDir, 'App-Icon-1024x1024@1x.png'),
      );
      fs.writeFileSync(
        path.join(targetDir, 'Contents.json'),
        `${JSON.stringify(APP_ICON_CONTENTS_JSON, null, 2)}\n`,
      );
      return modConfig;
    },
  ]);

  return config;
}

function withAndroidAlternateIcons(config) {
  config = withAndroidColors(config, modConfig => {
    const colors = modConfig.modResults.resources.color || [];
    const existing = colors.find(
      item => item.$ && item.$.name === DARK_ICON_COLOR_NAME,
    );
    if (existing) {
      existing._ = DARK_ICON_COLOR_VALUE;
    } else {
      colors.push({
        $: { name: DARK_ICON_COLOR_NAME },
        _: DARK_ICON_COLOR_VALUE,
      });
    }
    modConfig.modResults.resources.color = colors;
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    modConfig => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const resDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app/src/main/res',
      );
      const anyDpiDir = path.join(resDir, 'mipmap-anydpi-v26');
      ensureDir(anyDpiDir);
      fs.writeFileSync(
        path.join(anyDpiDir, 'ic_launcher_dark.xml'),
        DARK_ADAPTIVE_ICON_XML,
      );
      fs.writeFileSync(
        path.join(anyDpiDir, 'ic_launcher_dark_round.xml'),
        DARK_ADAPTIVE_ICON_XML,
      );

      const darkSource = path.join(projectRoot, DARK_ICON_SOURCE);
      if (process.platform === 'darwin' && fs.existsSync(darkSource)) {
        ANDROID_DENSITY_SPECS.forEach(([density, iconSize, fgSize]) => {
          const densityDir = path.join(resDir, `mipmap-${density}`);
          ensureDir(densityDir);
          [
            ['ic_launcher_dark.png', iconSize],
            ['ic_launcher_dark_round.png', iconSize],
            ['ic_launcher_dark_foreground.png', fgSize],
          ].forEach(([fileName, size]) => {
            execFileSync('sips', [
              '-s',
              'format',
              'png',
              '-z',
              String(size),
              String(size),
              darkSource,
              '--out',
              path.join(densityDir, fileName),
            ]);
          });
        });
      }
      return modConfig;
    },
  ]);

  config = withAndroidManifest(config, modConfig => {
    const application =
      modConfig.modResults.manifest.application &&
      modConfig.modResults.manifest.application[0];
    if (!application) {
      return modConfig;
    }

    const activities = application.activity || [];
    const mainActivity = activities.find(
      activity => activity.$ && activity.$['android:name'] === '.MainActivity',
    );
    if (mainActivity && Array.isArray(mainActivity['intent-filter'])) {
      mainActivity['intent-filter'] = mainActivity['intent-filter'].filter(
        filter => !isLauncherIntentFilter(filter),
      );
    }

    const existingAliases = application['activity-alias'] || [];
    const withoutManaged = existingAliases.filter(
      alias =>
        alias.$ &&
        alias.$['android:name'] !== '.MainActivityDefault' &&
        alias.$['android:name'] !== '.MainActivityDark',
    );

    application['activity-alias'] = [
      ...withoutManaged,
      createLauncherAlias(
        '.MainActivityDefault',
        true,
        '@mipmap/ic_launcher',
        '@mipmap/ic_launcher_round',
      ),
      createLauncherAlias(
        '.MainActivityDark',
        false,
        '@mipmap/ic_launcher_dark',
        '@mipmap/ic_launcher_dark_round',
      ),
    ];

    return modConfig;
  });

  return config;
}

module.exports = function withAlternateAppIcons(config) {
  config = withIosAlternateIcons(config);
  config = withAndroidAlternateIcons(config);
  return config;
};

