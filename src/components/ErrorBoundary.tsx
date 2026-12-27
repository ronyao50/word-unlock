import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

interface State {
  error: Error | null;
}

/**
 * 渲染层错误边界：任何子组件渲染抛错时显示诊断信息而不是闪退回桌面。
 */
export default class ErrorBoundary extends React.Component<React.PropsWithChildren<{}>, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error): void {
    try {
      const { saveJsCrash } = require('../services/nativeUnlock');
      saveJsCrash(`[ErrorBoundary] ${error?.message || ''}\n${error?.stack || ''}`);
    } catch {
      // ignore
    }
  }

  render() {
    if (this.state.error) {
      const e = this.state.error;
      return (
        <View style={styles.wrap}>
          <Text style={styles.title}>页面出现异常（已拦截，未闪退）</Text>
          <ScrollView style={styles.box}>
            <Text selectable style={styles.mono}>
              {String(e?.message || e)}{'\n\n'}{e?.stack || ''}
            </Text>
          </ScrollView>
          <Text style={styles.tip}>长按上方文字可复制，截图发给开发者即可定位。点下方按钮尝试恢复。</Text>
          <Pressable style={styles.btn} onPress={() => this.setState({ error: null })}>
            <Text style={styles.btnText}>尝试恢复界面</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 20, paddingTop: 48, backgroundColor: '#fff5f5' },
  title: { fontSize: 18, fontWeight: '800', color: '#b91c1c', marginBottom: 12 },
  box: { flex: 1, backgroundColor: '#ffffff', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#fecaca' },
  mono: { fontSize: 12, color: '#1f2937', fontFamily: 'monospace', lineHeight: 18 },
  tip: { fontSize: 12, color: '#6b7280', marginTop: 12, lineHeight: 18 },
  btn: { marginTop: 14, backgroundColor: '#1f3a5f', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
});
