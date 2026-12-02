import React, { useEffect, useState } from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import {
  getRecentPlays,
  getSubscriptions,
  initDatabaseAsync,
  restoreSubscriptionsFromBackup,
} from './src/db/storage';
import {
  applyKeepScreenAwake,
  getKeepScreenAwakeSetting,
} from './src/utils/keepAwake';
import { prewarmFeeds } from './src/services/rssParser';
import { refreshBookCatalogRemote } from './src/services/bookCatalogAdapter';
import {
  maybeAutoUpdateCurationPlugin,
  syncTagsFromRemote,
} from './src/services/summaryApi';
import { StyleSheet, View } from 'react-native';
import {
  BottomTabBar,
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AudioLines, Home, Library, Settings } from 'lucide-react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { FullPlayerModal } from './src/components/FullPlayerModal';
import { MiniPlayer } from './src/components/MiniPlayer';
import { WebActionSheetHost } from './src/components/WebActionSheetHost';
import { DesktopPlayerBar } from './src/components/web/DesktopPlayerBar';
import {
  DesktopSidebar,
  type DesktopTabKey,
} from './src/components/web/DesktopSidebar';
import { DownloadProvider, useDownloadBadge } from './src/context/DownloadContext';
import { PlayerProvider, usePlayer } from './src/context/PlayerContext';
import {
  DESKTOP_MAX_CONTENT_WIDTH,
  useDesktopLayout,
} from './src/hooks/useDesktopLayout';
import { usePlayerKeyboardShortcuts } from './src/hooks/usePlayerKeyboardShortcuts';
import { useWidgetDeepLink } from './src/hooks/useWidgetDeepLink';
import { ProProvider } from './src/context/ProContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { I18nProvider, useI18n } from './src/i18n';
import { EpisodeDetailScreen } from './src/screens/episode/EpisodeDetailScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import {
  LibraryDownloadsScreen,
  LibraryLatestScreen,
  LibraryMainScreen,
  LibrarySavedScreen,
  LibraryShowsScreen,
} from './src/screens/library';
import { MyHomeScreen } from './src/screens/MyHomeScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ShowDetailScreen } from './src/screens/show/ShowDetailScreen';
import type { StackParamList } from './src/types/navigation';

const Tab = createBottomTabNavigator();
const HomeStack = createNativeStackNavigator<StackParamList>();
const VoiceStack = createNativeStackNavigator<StackParamList>();
const BookmarksStack = createNativeStackNavigator<StackParamList>();

function HomeNavigator() {
  return (
    <HomeStack.Navigator screenOptions={{ headerShown: false, animation: 'default' }}>
      <HomeStack.Screen name="HomeMain" component={MyHomeScreen} />
      <HomeStack.Screen name="ShowDetail" component={ShowDetailScreen} />
      <HomeStack.Screen name="EpisodeDetail" component={EpisodeDetailScreen} />
    </HomeStack.Navigator>
  );
}

function VoiceNavigator() {
  return (
    <VoiceStack.Navigator screenOptions={{ headerShown: false, animation: 'default' }}>
      <VoiceStack.Screen name="VoiceMain" component={HomeScreen} />
      <VoiceStack.Screen name="ShowDetail" component={ShowDetailScreen} />
      <VoiceStack.Screen name="EpisodeDetail" component={EpisodeDetailScreen} />
    </VoiceStack.Navigator>
  );
}

function BookmarksNavigator() {
  return (
    <BookmarksStack.Navigator screenOptions={{ headerShown: false, animation: 'default' }}>
      <BookmarksStack.Screen name="BookmarksMain" component={LibraryMainScreen} />
      <BookmarksStack.Screen name="LibraryMain" component={LibraryMainScreen} />
      <BookmarksStack.Screen name="LibraryShows" component={LibraryShowsScreen} />
      <BookmarksStack.Screen name="LibrarySaved" component={LibrarySavedScreen} />
      <BookmarksStack.Screen name="LibraryDownloads" component={LibraryDownloadsScreen} />
      <BookmarksStack.Screen name="LibraryLatest" component={LibraryLatestScreen} />
      <BookmarksStack.Screen name="ShowDetail" component={ShowDetailScreen} />
      <BookmarksStack.Screen name="EpisodeDetail" component={EpisodeDetailScreen} />
    </BookmarksStack.Navigator>
  );
}

export const rootNavRef = createNavigationContainerRef<any>();

function AppShell() {
  const { colors, isDark } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { isDesktopWeb } = useDesktopLayout();
  const {
    currentEpisode,
    isPlayerExpanded,
    setPlayerExpanded,
    togglePlayPause,
    quickLoop,
    skipForward,
    prevAction,
    nextAction,
    toggleSegmentRepeat,
    replayCurrentSegment,
    keyboardShortcutsEnabled,
    keyboardArrowsMode,
    keyboardSecondaryMode,
  } = usePlayer();
  const activeCount = useDownloadBadge();
  const [activeTab, setActiveTab] = useState<DesktopTabKey>('Home');

  const syncActiveTab = () => {
    if (!rootNavRef.isReady()) return;
    const rootState = rootNavRef.getRootState();
    const activeRoute = rootState?.routes?.[rootState.index ?? 0];
    const name = activeRoute?.name;
    if (
      name === 'Home' ||
      name === 'Voice' ||
      name === 'Bookmarks' ||
      name === 'Settings'
    ) {
      setActiveTab(name);
    }
  };

  usePlayerKeyboardShortcuts({
    enabled: keyboardShortcutsEnabled,
    arrowsMode: keyboardArrowsMode,
    secondaryMode: keyboardSecondaryMode,
    hasEpisode: Boolean(currentEpisode),
    isPlayerExpanded,
    onClosePlayer: () => setPlayerExpanded(false),
    onTogglePlayPause: togglePlayPause,
    onQuickLoop: quickLoop,
    onSkipForward: skipForward,
    onPrevAction: prevAction,
    onNextAction: nextAction,
    onToggleSegmentRepeat: toggleSegmentRepeat,
    onReplaySegment: replayCurrentSegment,
  });

  // Listen to widget deep links (podnyangi://resume)
  useWidgetDeepLink();

  useEffect(() => {
    applyKeepScreenAwake(getKeepScreenAwakeSetting());

    // Sync curated book catalog + Git-backed curation catalog plugin & remote tags
    void refreshBookCatalogRemote();
    void maybeAutoUpdateCurationPlugin();
    void syncTagsFromRemote();

    // If subscriptions table is empty (e.g. fresh start or SQLite reset), auto-heal from backup
    if (getSubscriptions().length === 0) {
      void restoreSubscriptionsFromBackup();
    }

    const timer = setTimeout(() => {
      const candidates = [
        ...getSubscriptions().slice(0, 5),
        ...getRecentPlays(5)
          .map((item) => item.channel)
          .filter((ch): ch is NonNullable<typeof ch> => ch != null),
      ];
      if (candidates.length > 0) {
        void prewarmFeeds(candidates, 1);
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.bgPrimary,
      }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View
        style={{
          flex: 1,
          flexDirection: isDesktopWeb ? 'row' : 'column',
          paddingTop: insets.top,
        }}
      >
        {isDesktopWeb ? (
          <DesktopSidebar
            activeTab={activeTab}
            downloadBadgeCount={activeCount}
            onSelectTab={(tab) => {
              setActiveTab(tab);
              if (rootNavRef.isReady()) {
                (rootNavRef as any).navigate(tab);
              }
            }}
          />
        ) : null}

        <View style={{ flex: 1, minWidth: 0, backgroundColor: colors.bgPrimary }}>
          <View
            style={{
              flex: 1,
              width: '100%',
              maxWidth: isDesktopWeb ? DESKTOP_MAX_CONTENT_WIDTH : undefined,
              alignSelf: 'center',
            }}
          >
            <NavigationContainer
              ref={rootNavRef}
              onReady={syncActiveTab}
              onStateChange={syncActiveTab}
            >
              <Tab.Navigator
                initialRouteName="Home"
                detachInactiveScreens={false}
                tabBar={(tabProps) =>
                  isDesktopWeb ? null : (
                    <View
                      style={{
                        backgroundColor: colors.bgDock,
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.borderSubtle,
                      }}
                    >
                      <MiniPlayer onExpand={() => setPlayerExpanded(true)} />
                      <BottomTabBar {...tabProps} />
                    </View>
                  )
                }
            screenOptions={{
              freezeOnBlur: false,
              headerShown: false,
              tabBarActiveTintColor: colors.brandAccent,
              tabBarInactiveTintColor: colors.textSecondary,
              tabBarStyle: {
                backgroundColor: 'transparent',
                borderTopWidth: 0,
                elevation: 0,
                height: 56 + insets.bottom,
                paddingTop: 4,
              },
              tabBarLabelStyle: {
                fontSize: 11.5,
                fontWeight: '600',
              },
            }}
          >
            <Tab.Screen
              name="Home"
              component={HomeNavigator}
              options={{
                title: t('tabs.home'),
                tabBarIcon: ({ color, size }) => (
                  <Home size={size} color={color} />
                ),
              }}
            />
            <Tab.Screen
              name="Voice"
              component={VoiceNavigator}
              options={{
                title: t('tabs.voice'),
                tabBarIcon: ({ color, size }) => (
                  <AudioLines size={size} color={color} />
                ),
              }}
            />
            <Tab.Screen
              name="Bookmarks"
              component={BookmarksNavigator}
              options={{
                title: t('tabs.bookmarks'),
                tabBarIcon: ({ color, size }) => (
                  <Library size={size} color={color} />
                ),
                tabBarBadge: activeCount > 0 ? activeCount : undefined,
                tabBarBadgeStyle: {
                  backgroundColor: colors.brandAccent,
                  color: '#ffffff',
                  fontSize: 10,
                  fontWeight: '700',
                },
              }}
            />
            <Tab.Screen
              name="Settings"
              component={SettingsScreen}
              options={{
                title: t('tabs.settings'),
                tabBarIcon: ({ color, size }) => (
                  <Settings size={size} color={color} />
                ),
              }}
            />
              </Tab.Navigator>
            </NavigationContainer>
          </View>
        </View>
      </View>

      {isDesktopWeb && !isPlayerExpanded ? (
        <DesktopPlayerBar onExpand={() => setPlayerExpanded(true)} />
      ) : null}

      <FullPlayerModal
        visible={isPlayerExpanded}
        onClose={() => setPlayerExpanded(false)}
      />
      <WebActionSheetHost />
    </View>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    'Pretendard-Regular': require('./assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('./assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
  });
  const [dbReady, setDbReady] = useState(false);

  useEffect(() => {
    let active = true;
    void initDatabaseAsync().then(() => {
      if (active) setDbReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!fontsLoaded || !dbReady) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <ProProvider>
            <PlayerProvider>
              <DownloadProvider>
                <AppShell />
              </DownloadProvider>
            </PlayerProvider>
          </ProProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
