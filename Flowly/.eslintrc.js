module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      files: ['app/**/*.{ts,tsx}', 'src/features/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'react-native',
                importNames: ['SafeAreaView'],
                message:
                  'Use SafeAreaView from react-native-safe-area-context or ScreenContainer from @/shared/ui.',
              },
              {
                name: '@/services/http',
                importNames: ['apiRequest', 'httpRequest', 'apiMultipartRequest'],
                message:
                  'Screens and features must call typed @/entities/*/api or @/entities/*/queries instead of raw HTTP transport.',
              },
              {
                name: '@/api/client',
                importNames: ['apiRequest', 'httpRequest', 'apiMultipartRequest'],
                message:
                  'Screens and features must call typed @/entities/*/api or @/entities/*/queries instead of raw HTTP transport.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/entities/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'expo-router',
                message: 'Entities must stay navigation-agnostic; do not import expo-router.',
              },
            ],
            patterns: [
              {
                group: ['@/features/*'],
                message: 'Entities cannot depend on feature modules.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/services/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'expo-router',
                message: 'Services must stay navigation-agnostic.',
              },
            ],
            patterns: [
              {
                group: ['@/features/*', '@/entities/*'],
                message: 'Services cannot depend on entities or features.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/shared/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: [
                  '@/features/*',
                  '@/entities/*',
                  '@/services/http/httpClient',
                  '@/services/http/tokenStore',
                  '@/services/media/*',
                ],
                message: 'Shared UI/theme primitives cannot depend on features, entities, or transport.',
              },
            ],
          },
        ],
      },
    },
  ],
};
