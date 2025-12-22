import { requireNativeView } from 'expo';
import * as React from 'react';

/**
 * @typedef {Object} OnLoadEventPayload
 * @property {string} url
 */

/**
 * @typedef {Object} MyModuleViewProps
 * @property {string} url
 * @property {(event: { nativeEvent: OnLoadEventPayload }) => void} onLoad
 * @property {Object} [style] - React Native ViewStyle
 */

const NativeView = requireNativeView('MyModule');

/**
 * @param {MyModuleViewProps} props
 */
export default function MyModuleView(props) {
  return <NativeView {...props} />;
}