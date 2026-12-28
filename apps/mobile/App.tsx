import { useEffect, useState } from 'react';
import {
  ActivityIndicator, AppState, BackHandler, FlatList, Pressable, StatusBar,
  StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { applicationId } from 'expo-application';
import { WebView } from 'react-native-webview';
import { canPlay, playerSource } from './src/player';
import { readTree, type Moment, type Tree } from './src/tree';

function Player({ moment, onBack }: { moment: Moment; onBack: () => void }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [state, setState] = useState(AppState.currentState);
  const [failed, setFailed] = useState(false);
  const source = playerSource(moment, applicationId);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setState);
    setState(AppState.currentState);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  return <>
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" style={styles.button} onPress={onBack}>
        <Text style={styles.action}>‹ 순간 목록</Text>
      </Pressable>
      <Text numberOfLines={1} style={styles.title}>{moment.title}</Text>
      <Text style={styles.time}>{moment.start}초</Text>
    </View>
    <View style={styles.fill} onLayout={event => setSize(event.nativeEvent.layout)}>
      {failed || !source ? <Text style={styles.body}>재생기를 열지 못했습니다. 목록에서 다시 골라 주세요.</Text>
        : canPlay(state, size.width, size.height) ? (
          <WebView
            source={source}
            style={styles.fill}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction
            allowsPictureInPictureMediaPlayback={false}
            allowsFullscreenVideo={false}
            incognito
            cacheEnabled={false}
            cacheMode="LOAD_NO_CACHE"
            onError={() => setFailed(true)}
          />
        ) : state === 'active' && size.width > 0 && (
          <Text style={styles.body}>재생 공간이 좁습니다. 앱 창을 넓혀 주세요.</Text>
        )}
    </View>
  </>;
}

function Moments() {
  const [tree, setTree] = useState<Tree | null>(null);
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [selected, select] = useState<Moment | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let current = true;
    readTree(controller.signal).then(result => {
      if (current) {
        setTree(result);
        setStatus('done');
      }
    }).catch(() => {
      if (current) setStatus('error');
    }).finally(() => clearTimeout(timeout));
    return () => {
      current = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  if (selected) return <Player moment={selected} onBack={() => select(null)} />;
  if (status === 'loading') return <ActivityIndicator style={styles.fill} color="#ffe04d" />;
  if (!tree?.moments.length) {
    return <View style={styles.center}>
      <Text style={styles.body}>{status === 'error' ? '공개 트리를 읽지 못했습니다.' : '재생할 공개 순간이 없습니다.'}</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => {
        setStatus('loading');
        setAttempt(value => value + 1);
      }}>
        <Text style={styles.action}>다시 읽기</Text>
      </Pressable>
    </View>;
  }
  return <FlatList
    data={tree.moments}
    keyExtractor={(_, index) => String(index)}
    ListHeaderComponent={<View style={styles.header}>
      <Text style={styles.action}>공개 트리 · 순간 {tree.moments.length}개</Text>
      <Text accessibilityRole="header" style={styles.heading}>{tree.title}</Text>
    </View>}
    renderItem={({ item }) => (
      <Pressable accessibilityRole="button" style={styles.row} onPress={() => select(item)}>
        <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.time}>{item.start}초부터</Text>
      </Pressable>
    )}
  />;
}

export default function App() {
  return <SafeAreaProvider>
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <Moments />
    </SafeAreaView>
  </SafeAreaProvider>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0d0e10' },
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { padding: 20, gap: 8 },
  heading: { color: '#faf9f3', fontSize: 24, fontWeight: '700' },
  body: { color: '#faf9f3', fontSize: 16, padding: 16 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 16 },
  button: { minHeight: 48, minWidth: 48, paddingHorizontal: 16, justifyContent: 'center' },
  action: { color: '#ffe04d', fontSize: 16, fontWeight: '600' },
  row: {
    flexDirection: 'row', alignItems: 'center', padding: 20, gap: 12,
    borderTopWidth: 1, borderColor: '#2b2d2c',
  },
  time: { color: '#a5a79f', fontSize: 14 },
  title: { flex: 1, color: '#faf9f3', fontSize: 17 },
});
