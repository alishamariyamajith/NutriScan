import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { StyleSheet, View } from 'react-native';

// Import your new BarcodeScannerScreen component (ensure .js extension if not implicitly handled)
import BarcodeScannerScreen from './screens/BarcodeScannerScreen';

export default function App() {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      {/* Render your BarcodeScannerScreen here */}
      <BarcodeScannerScreen />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});