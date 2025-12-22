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

/**
 * @param {MyModuleViewProps} props
 */
export default function MyModuleView(props) {
  return (
    <div>
      <iframe
        style={{ flex: 1 }}
        src={props.url}
        onLoad={() => props.onLoad({ nativeEvent: { url: props.url } })}
      />
    </div>
  );
}